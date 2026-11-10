package id.qrisku.forwarder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Unit Test JVM untuk Bagian B, C, F, & H (Whitelist, Extraction BigText/Inbox/Messaging/RemoteViews, Privacy Filter).
 */
class NotificationParserAndWhitelistTest {

    @Test
    fun `1_whitelist_preserves_other_packages_when_adding_or_removing_individual_package`() {
        val initial = listOf("id.dana", "com.bca.mybca.omni.android", "id.co.bankmandiri.livinmerchant")
        val afterAdd = WhitelistMatcher.addPackagePreservingExisting(initial, "com.custom.bank")
        assertEquals(4, afterAdd.size)
        assertTrue(afterAdd.contains("id.dana"))
        assertTrue(afterAdd.contains("com.bca.mybca.omni.android"))
        assertTrue(afterAdd.contains("com.custom.bank"))

        val afterRemove = WhitelistMatcher.removePackagePreservingOthers(afterAdd, "com.custom.bank")
        assertEquals(3, afterRemove.size)
        assertTrue(afterRemove.contains("id.dana"))
        assertTrue(afterRemove.contains("id.co.bankmandiri.livinmerchant"))
        assertFalse(afterRemove.contains("com.custom.bank"))
    }

    @Test
    fun `2_whitelist_blocks_disallowed_when_enabled_and_allows_when_disabled`() {
        val allowed = listOf("id.dana", "com.bca")

        assertTrue(WhitelistMatcher.isPackageAllowed("id.dana", "id.qrisku.forwarder", true, allowed))
        assertFalse(WhitelistMatcher.isPackageAllowed("com.whatsapp", "id.qrisku.forwarder", true, allowed))
        assertFalse(WhitelistMatcher.isPackageAllowed("id.qrisku.forwarder", "id.qrisku.forwarder", true, allowed))

        // Saat whitelist filter dimatikan pengguna, package bank non-terdaftar tetap diterima
        assertTrue(WhitelistMatcher.isPackageAllowed("com.newbank.qris", "id.qrisku.forwarder", false, allowed))
        // Sistem UI dan diri sendiri tetap diabaikan
        assertFalse(WhitelistMatcher.isPackageAllowed("android", "id.qrisku.forwarder", false, allowed))
        assertFalse(WhitelistMatcher.isPackageAllowed("id.qrisku.forwarder", "id.qrisku.forwarder", false, allowed))
    }

    @Test
    fun `3_bigtext_notification_extraction_parses_bank_variants`() {
        val bcaFields = RawNotificationFields(
            title = "myBCA",
            text = "Transaksi masuk...",
            bigText = "Pembayaran QRIS berhasil diterima sebesar IDR 125,450.00 dari BUDI"
        )
        val parsedBca = ModularPaymentParser.process("com.bca.mybca.omni.android", bcaFields)
        assertFalse(parsedBca.isEmpty)
        assertEquals(125450L, parsedBca.parsedAmount)
        assertEquals("BcaMyBcaParser", parsedBca.parserName)
        assertTrue(parsedBca.sanitizedText.contains("125,450.00"))

        val mandiriFields = RawNotificationFields(
            title = "Livin' Merchant",
            bigText = "Kamu menerima pembayaran QRIS Rp 48.500,00 pada 10 Nov 2026"
        )
        val parsedMandiri = ModularPaymentParser.process("id.co.bankmandiri.livinmerchant", mandiriFields)
        assertEquals(48500L, parsedMandiri.parsedAmount)
        assertEquals("MandiriLivinParser", parsedMandiri.parserName)
    }

    @Test
    fun `4_inbox_style_messaging_style_and_remote_views_are_extracted`() {
        val inboxFields = RawNotificationFields(
            title = "GoBiz",
            inboxLines = listOf(
                "GoPay QRIS Masuk Rp 15.200",
                "Total hari ini: 3 transaksi"
            )
        )
        val parsedInbox = ModularPaymentParser.process("com.gojek.gopaymerchant", inboxFields)
        assertEquals(15200L, parsedInbox.parsedAmount)
        assertTrue(parsedInbox.sanitizedText.contains("GoPay QRIS Masuk"))

        val messagingFields = RawNotificationFields(
            title = "ShopeePay Merchant",
            messagingMessages = listOf("ShopeePay: Kamu menerima pembayaran Rp 77.123")
        )
        val parsedMsg = ModularPaymentParser.process("com.shopeepay.merchant.id", messagingFields)
        assertEquals(77123L, parsedMsg.parsedAmount)

        // Title terisi ("DANA") sementara nominal hanya ada di custom RemoteViews
        val remoteViewFields = RawNotificationFields(
            title = "DANA Bisnis",
            remoteViewTexts = listOf("Pembayaran QRIS Masuk", "Rp 33.400")
        )
        val parsedRv = ModularPaymentParser.process("id.dana", remoteViewFields)
        assertEquals(33400L, parsedRv.parsedAmount)
        assertTrue(parsedRv.metadataSummary.contains("RemoteViews(2)"))
    }

    @Test
    fun `5_empty_notification_detected_and_marked_empty`() {
        val emptyFields = RawNotificationFields(title = "", text = "  ", bigText = "")
        val parsed = ModularPaymentParser.process("id.dana", emptyFields)
        assertTrue(parsed.isEmpty)
        assertEquals(0L, parsed.parsedAmount)
    }

    @Test
    fun `6_security_alerts_and_otp_pin_are_masked_and_filtered`() {
        val securityFields = RawNotificationFields(
            title = "BRImo Keamanan",
            bigText = "Peringatan: Login dari perangkat baru terdeteksi. Jangan berikan kode OTP 884210."
        )
        val parsedSec = ModularPaymentParser.process("id.co.bri.brimo", securityFields)
        assertTrue(parsedSec.isSecurityAlert)

        val paymentWithPinNoise = RawNotificationFields(
            title = "OVO",
            bigText = "Pembayaran masuk Rp 20.000 dengan kode otp 123456 dan kartu 4111 2222 3333 4444"
        )
        val parsedSafe = ModularPaymentParser.process("ovo.id", paymentWithPinNoise)
        assertFalse(parsedSafe.isSecurityAlert)
        assertEquals(20000L, parsedSafe.parsedAmount)
        assertFalse(parsedSafe.sanitizedText.contains("123456"))
        assertFalse(parsedSafe.sanitizedText.contains("4111 2222"))
        assertTrue(parsedSafe.sanitizedText.contains("[KODE-TERLINDUNGI]"))
        assertTrue(parsedSafe.sanitizedText.contains("****-****-****-4444"))
    }
}
