package id.qrisku.forwarder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Unit Test JVM untuk Whitelist, Klasifikasi Notifikasi (Sukses/Gagal/OTP/Biasa),
 * Extraction BigText/Inbox/Messaging/RemoteViews, dan Privacy Filter.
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
    fun `2_only_manually_selected_apps_are_allowed`() {
        val allowed = listOf("id.dana", "com.bca")

        assertTrue(WhitelistMatcher.isPackageAllowed("id.dana", "id.qrisku.forwarder", allowed))
        assertFalse(WhitelistMatcher.isPackageAllowed("com.whatsapp", "id.qrisku.forwarder", allowed))
        assertFalse(WhitelistMatcher.isPackageAllowed("id.qrisku.forwarder", "id.qrisku.forwarder", allowed))

        // Daftar kosong = tidak ada yang dipantau, tanpa pengecualian apa pun
        assertFalse(WhitelistMatcher.isPackageAllowed("id.dana", "id.qrisku.forwarder", emptyList()))
        assertFalse(WhitelistMatcher.isPackageAllowed("com.whatsapp", "id.qrisku.forwarder", emptyList()))
        assertFalse(WhitelistMatcher.isPackageAllowed("com.shopee.id", "id.qrisku.forwarder", emptyList()))
        assertFalse(WhitelistMatcher.isPackageAllowed("com.auralyst.app", "id.qrisku.forwarder", emptyList()))
        assertFalse(WhitelistMatcher.isPackageAllowed("android", "id.qrisku.forwarder", emptyList()))

        // Aplikasi yang dihapus dari daftar langsung nonaktif
        val afterRemove = WhitelistMatcher.removePackagePreservingOthers(allowed, "id.dana")
        assertFalse(WhitelistMatcher.isPackageAllowed("id.dana", "id.qrisku.forwarder", afterRemove))
        assertTrue(WhitelistMatcher.isPackageAllowed("com.bca", "id.qrisku.forwarder", afterRemove))
    }

    @Test
    fun `3_bigtext_notification_extraction_parses_bank_variants`() {
        val bcaFields = RawNotificationFields(
            title = "myBCA",
            text = "Transaksi masuk...",
            bigText = "Pembayaran QRIS berhasil diterima sebesar IDR 125,450.00 dari BUDI INV2026ABC"
        )
        val parsedBca = ModularPaymentParser.process("com.bca.mybca.omni.android", bcaFields)
        assertEquals(NotificationCategory.PAYMENT_SUCCESS, parsedBca.category)
        assertTrue(parsedBca.isPaymentCandidate)
        assertEquals(125450L, parsedBca.parsedAmount)
        assertEquals("INV2026ABC", parsedBca.transactionRef)
        assertEquals("BcaMyBcaParser", parsedBca.parserName)

        val mandiriFields = RawNotificationFields(
            title = "Livin' Merchant",
            bigText = "Saldo Anda Rp 2.500.000. Kamu menerima pembayaran QRIS Rp 48.500,00"
        )
        val parsedMandiri = ModularPaymentParser.process("id.co.bankmandiri.livinmerchant", mandiriFields)
        assertEquals(NotificationCategory.PAYMENT_SUCCESS, parsedMandiri.category)
        assertEquals(48500L, parsedMandiri.parsedAmount)
        assertEquals("MandiriLivinParser", parsedMandiri.parserName)

        val balanceFirstBca = RawNotificationFields(
            title = "myBCA",
            bigText = "Saldo Rp 5.000.000. Terima transfer berhasil Rp 48.500,00."
        )
        val parsedBalanceBca = ModularPaymentParser.process("com.bca.mybca.omni.android", balanceFirstBca)
        assertEquals(NotificationCategory.PAYMENT_SUCCESS, parsedBalanceBca.category)
        assertEquals(48500L, parsedBalanceBca.parsedAmount)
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
        assertEquals(NotificationCategory.PAYMENT_SUCCESS, parsedInbox.category)
        assertEquals(15200L, parsedInbox.parsedAmount)

        val messagingFields = RawNotificationFields(
            title = "ShopeePay Merchant",
            messagingMessages = listOf("ShopeePay: Kamu menerima pembayaran Rp 77.123")
        )
        val parsedMsg = ModularPaymentParser.process("com.shopeepay.merchant.id", messagingFields)
        assertEquals(NotificationCategory.PAYMENT_SUCCESS, parsedMsg.category)
        assertEquals(77123L, parsedMsg.parsedAmount)

        val remoteViewFields = RawNotificationFields(
            title = "DANA Bisnis",
            remoteViewTexts = listOf("Pembayaran QRIS Masuk", "Rp 33.400")
        )
        val parsedRv = ModularPaymentParser.process("id.dana", remoteViewFields)
        assertEquals(NotificationCategory.PAYMENT_SUCCESS, parsedRv.category)
        assertEquals(33400L, parsedRv.parsedAmount)
        assertTrue(parsedRv.metadataSummary.contains("RemoteViews(2)"))
    }

    @Test
    fun `5_empty_notification_detected_and_marked_empty`() {
        val emptyFields = RawNotificationFields(title = "", text = "  ", bigText = "")
        val parsed = ModularPaymentParser.process("id.dana", emptyFields)
        assertEquals(NotificationCategory.EMPTY, parsed.category)
        assertTrue(parsed.isEmpty)
        assertEquals(0L, parsed.parsedAmount)
    }

    @Test
    fun `6_otp_security_failed_tx_and_regular_promo_are_never_classified_as_payment_success`() {
        // OTP / Keamanan harus diblokir total tanpa teks mentah tersimpan
        val otpFields = RawNotificationFields(
            title = "DANA",
            bigText = "Kode OTP 884210 untuk transaksi Rp 50.000. Jangan berikan kode rahasia!"
        )
        val parsedOtp = ModularPaymentParser.process("id.dana", otpFields)
        assertEquals(NotificationCategory.OTP_OR_SECURITY, parsedOtp.category)
        assertTrue(parsedOtp.isSecurityAlert)
        assertEquals("", parsedOtp.sanitizedText)
        assertEquals(0L, parsedOtp.parsedAmount)

        // Transaksi gagal / keluar harus dipisahkan sebagai TRANSACTION_FAILED
        val failedFields = RawNotificationFields(
            title = "BCA Mobile",
            bigText = "Transaksi QRIS gagal sebesar Rp 75.000 karena saldo tidak cukup"
        )
        val parsedFailed = ModularPaymentParser.process("com.bca", failedFields)
        assertEquals(NotificationCategory.TRANSACTION_FAILED, parsedFailed.category)
        assertFalse(parsedFailed.isPaymentCandidate)

        val outgoingFields = RawNotificationFields(
            title = "BRImo",
            bigText = "Kamu telah membayar Rp 120.000 ke Toko Lain"
        )
        val parsedOut = ModularPaymentParser.process("id.co.bri.brimo", outgoingFields)
        assertEquals(NotificationCategory.TRANSACTION_FAILED, parsedOut.category)
        assertFalse(parsedOut.isPaymentCandidate)

        // Notifikasi biasa / promosi bukan pembayaran
        val promoFields = RawNotificationFields(
            title = "GoPay Promo",
            bigText = "Klaim cashback voucher Rp 25.000 hanya hari ini!"
        )
        val parsedPromo = ModularPaymentParser.process("com.gojek.app", promoFields)
        assertEquals(NotificationCategory.REGULAR_NOTIFICATION, parsedPromo.category)
        assertFalse(parsedPromo.isPaymentCandidate)
    }

    @Test
    fun `8_auralys_notification_parses_payment`() {
        val auralysFields = RawNotificationFields(
            title = "Auralys",
            bigText = "Pembayaran QRIS berhasil diterima Rp 50.000 dari pelanggan INV998822"
        )
        val parsed = ModularPaymentParser.process("com.auralyst.app", auralysFields)
        assertEquals(NotificationCategory.PAYMENT_SUCCESS, parsed.category)
        assertEquals(50000L, parsed.parsedAmount)
        assertEquals("INV998822", parsed.transactionRef)
        assertEquals("AuralysParser", parsed.parserName)
    }

    @Test
    fun `9_picker_draft_toggle_only_changes_draft_until_saved`() {
        // Draf dimulai dari pilihan tersimpan; centang mengubah draf saja.
        var draft = listOf("id.dana")
        draft = WhitelistMatcher.togglePackage(draft, "com.bca")
        assertEquals(listOf("id.dana", "com.bca"), draft)
        // Centang ulang = hapus dari draf (berhenti dipantau setelah disimpan)
        draft = WhitelistMatcher.togglePackage(draft, "ID.DANA")
        assertEquals(listOf("com.bca"), draft)
        assertFalse(
            WhitelistMatcher.isPackageAllowed("id.dana", "id.qrisku.forwarder", draft)
        )
        // Toggle package kosong tidak mengubah apa pun
        assertEquals(draft, WhitelistMatcher.togglePackage(draft, "  "))
    }

    @Test
    fun `10_normalize_selection_never_adds_apps_and_empty_stays_empty`() {
        assertEquals(emptyList<String>(), WhitelistMatcher.normalizeSelection(emptyList()))
        assertEquals(
            emptyList<String>(),
            WhitelistMatcher.normalizeSelection(listOf("", "  "))
        )
        assertEquals(
            listOf("id.dana", "com.bca"),
            WhitelistMatcher.normalizeSelection(
                listOf(" id.dana ", "ID.DANA", "", "com.bca")
            )
        )
        // Yang dihapus tidak kembali lewat normalisasi/simpan ulang
        val afterRemoveAll = WhitelistMatcher.normalizeSelection(emptyList())
        assertFalse(
            WhitelistMatcher.isPackageAllowed(
                "id.dana", "id.qrisku.forwarder", afterRemoveAll
            )
        )
    }

    @Test
    fun `11_supported_list_is_information_only_and_known_apps_not_auto_selected`() {
        // Daftar didukung ada untuk ditampilkan, tapi tidak
        // mengaktifkan pemantauan apa pun dengan sendirinya.
        assertTrue(SupportedPaymentApps.displayNames.isNotEmpty())
        val knownPackages = listOf(
            "com.whatsapp", "com.bca", "com.bca.mybca.omni.android",
            "id.dana", "com.gojek.app", "com.gojek.gopaymerchant",
            "com.shopee.id", "com.shopeepay.merchant.id", "ovo.id",
            "id.co.bri.brimo", "id.co.bankmandiri.livinmerchant"
        )
        for (pkg in knownPackages) {
            assertFalse(
                "$pkg tidak boleh terpilih otomatis",
                WhitelistMatcher.isPackageAllowed(pkg, "id.qrisku.forwarder", emptyList())
            )
        }
    }
}
