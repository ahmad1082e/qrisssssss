package id.qrisku.forwarder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Unit test perbaikan audit Android v2.3.7: status UNMATCHED,
 * identitas antrean per key, idempotency deterministik, filter
 * privasi, dan parsing nominal.
 */
class AuditFixesTest {

    // K2: UNMATCHED tidak boleh tampil Lunas.
    @Test
    fun `unmatched_is_failed_never_paid`() {
        assertEquals(
            TransactionUiFormatter.StatusKind.UNMATCHED,
            TransactionUiFormatter.resolveStatusKind("UNMATCHED")
        )
        assertEquals(
            TransactionUiFormatter.StatusKind.PAID,
            TransactionUiFormatter.resolveStatusKind("MATCHED")
        )
        assertEquals(
            TransactionUiFormatter.StatusKind.PAID,
            TransactionUiFormatter.resolveStatusKind(" matched ")
        )
        assertEquals(
            TransactionUiFormatter.StatusKind.FAILED,
            TransactionUiFormatter.resolveStatusKind("DELIVERY_FAILED")
        )
        assertEquals(
            TransactionUiFormatter.StatusKind.FAILED,
            TransactionUiFormatter.resolveStatusKind("FAILED_PERMANENT")
        )
        assertEquals(
            TransactionUiFormatter.StatusKind.WAITING_REVIEW,
            TransactionUiFormatter.resolveStatusKind("NEEDS_VERIFICATION")
        )
        assertEquals(
            TransactionUiFormatter.StatusKind.UNKNOWN,
            TransactionUiFormatter.resolveStatusKind("SOMETHING_NEW")
        )
    }

    // K3: antrean terikat hash key, bukan key mentah.
    @Test
    fun `queue_item_only_belongs_to_its_own_key`() {
        val hashA = QueueIdentity.keyHash("csk_live_key_toko_a_123456")
        val hashB = QueueIdentity.keyHash("csk_live_key_toko_b_123456")
        assertEquals(32, hashA.length)
        assertFalse(hashA.contains("toko_a"))
        assertTrue(QueueIdentity.belongsToKey(hashA, hashA))
        assertFalse(QueueIdentity.belongsToKey(hashA, hashB))
        // Item lama pemilik tidak diketahui tidak terkirim otomatis.
        assertFalse(QueueIdentity.belongsToKey("", hashA))
        assertFalse(QueueIdentity.belongsToKey(hashA, ""))
        assertEquals("", QueueIdentity.keyHash("  "))
    }

    // T1: idempotency deterministik; kembar sah tidak dibuang.
    @Test
    fun `idempotency_is_deterministic_and_twins_survive`() {
        val text = "Pembayaran QRIS Rp 10.000 berhasil diterima"
        val first = EventIdentity.idempotencyKey(
            "merch_a", "id.dana", 10_000L, "", text, 1_700_000_000_000L, "key1"
        )
        val repostSame = EventIdentity.idempotencyKey(
            "merch_a", "id.dana", 10_000L, "", text, 1_700_000_000_000L, "key1"
        )
        val twin = EventIdentity.idempotencyKey(
            "merch_a", "id.dana", 10_000L, "", text, 1_700_000_045_000L, "key2"
        )
        assertEquals(first, repostSame)
        assertNotEquals(first, twin)

        // Dengan referensi: posting ulang kapan pun sama, referensi
        // berbeda (pembayaran berbeda) berbeda.
        val refA = EventIdentity.idempotencyKey(
            "merch_a", "id.dana", 10_000L, "INV-111", text, 1_700_000_000_000L
        )
        val refARepost = EventIdentity.idempotencyKey(
            "merch_a", "id.dana", 10_000L, "inv-111", "teks lain", 1_700_009_999_000L
        )
        val refB = EventIdentity.idempotencyKey(
            "merch_a", "id.dana", 10_000L, "INV-222", text, 1_700_000_000_000L
        )
        assertEquals(refA, refARepost)
        assertNotEquals(refA, refB)
        // Merchant lain dengan referensi sama tidak bertabrakan.
        assertNotEquals(
            refA,
            EventIdentity.idempotencyKey(
                "merch_b", "id.dana", 10_000L, "INV-111", text, 1_700_000_000_000L
            )
        )
        assertEquals(30L * 60_000L, EventIdentity.dedupWindowMs("INV-111"))
        assertEquals(2L * 60_000L, EventIdentity.dedupWindowMs(""))
    }

    // T4: backoff naik dan terbatas.
    @Test
    fun `backoff_grows_and_is_capped`() {
        val b0 = QueueIdentity.backoffMs(0, 7L)
        val b3 = QueueIdentity.backoffMs(3, 7L)
        val b20 = QueueIdentity.backoffMs(20, 7L)
        assertTrue(b0 in 30_000L until 45_000L)
        assertTrue(b3 > b0)
        assertTrue(b20 <= 30L * 60_000L + 15_000L)
    }

    // T3/S2: event_id tanpa saved tidak menghapus antrean.
    @Test
    fun `event_id_without_saved_is_not_saved`() {
        val resp = DeliveryResponseParser.parseIngestResponse(
            200,
            """{"ok":true,"saved":false,"status":"MATCHED","matched":true,"event_id":"evt_1"}""",
            "corr"
        )
        assertFalse(resp.saved)
        assertFalse(resp.matched)
        assertEquals("DELIVERY_FAILED", resp.status)
    }

    @Test
    fun `permanent_and_rate_limit_classification`() {
        for (code in listOf(400, 404, 405, 410, 413, 422)) {
            val r = DeliveryResponseParser.parseIngestResponse(code, "{}", "c")
            assertTrue("$code permanen", r.isPermanentBadRequest)
        }
        val r429 = DeliveryResponseParser.parseIngestResponse(429, "{}", "c")
        assertTrue(r429.isRateLimited)
        assertFalse(r429.isPermanentBadRequest)
        val r500 = DeliveryResponseParser.parseIngestResponse(500, "{}", "c")
        assertFalse(r500.isPermanentBadRequest)
    }

    // T5: redaksi OTP/PIN bervariasi terblokir; pembayaran sah lolos.
    @Test
    fun `security_variants_blocked_payment_text_allowed`() {
        val blocked = listOf(
            "123456 adalah kode untuk masuk akun kamu",
            "Your code is 884210, do not share it",
            "Kode: 123456 berlaku 5 menit",
            "Kode rahasia kamu 998877",
            "Jangan bagikan kepada siapa pun. 123456",
            "PIN: 1234 jangan berikan ke orang lain",
            "Token 123456 untuk verifikasi",
            "Kode masuk 445566",
            "Aktifkan 2FA authenticator kamu"
        )
        for (text in blocked) {
            assertTrue(text, NotificationPrivacyFilter.isSecurityAlert(text))
        }
        val allowed = listOf(
            "Pembayaran QRIS sebesar Rp 10.000 berhasil diterima",
            "Pembayaran token listrik Rp 50.000 berhasil",
            "Kode QRIS Rp 100000 berhasil diterima dari pelanggan",
            "Transfer masuk Rp 25.000 dari BUDI"
        )
        for (text in allowed) {
            assertFalse(text, NotificationPrivacyFilter.isSecurityAlert(text))
        }
    }

    @Test
    fun `sanitize_masks_pii_but_keeps_amount`() {
        val raw = "Transfer masuk Rp 25.000 dari 081234567890 " +
            "rekening 1234567890123 email budi@example.com kartu 1234 5678 9012 3456"
        val clean = NotificationPrivacyFilter.sanitize(raw)
        assertFalse(clean.contains("081234567890"))
        assertFalse(clean.contains("1234567890123"))
        assertFalse(clean.contains("budi@example.com"))
        assertFalse(clean.contains("1234 5678"))
        assertTrue(clean.contains("Rp 25.000"))
        assertTrue(clean.contains("7890"))
    }

    // T6: saldo bukan nominal, desimal, satuan, summary, promo.
    @Test
    fun `balance_is_not_amount_and_decimals_parse`() {
        assertEquals(
            0L,
            ModularPaymentParser.extractAmountDefault(
                "Pembayaran berhasil. Saldo Rp500.000"
            )
        )
        assertEquals(
            48500L,
            ModularPaymentParser.extractAmountDefault(
                "Saldo Rp 5.000.000. Terima transfer berhasil Rp 48.500,00."
            )
        )
        assertEquals(1500L, ModularPaymentParser.normalizeAmount("1.500,50"))
        assertEquals(125450L, ModularPaymentParser.normalizeAmount("125,450.00"))
        assertEquals(1500000L, ModularPaymentParser.normalizeAmount("1.500.000"))
        assertEquals(10000L, ModularPaymentParser.normalizeAmount("10.000"))
        assertEquals(
            1500000L,
            ModularPaymentParser.extractAmountDefault(
                "Pembayaran QRIS Rp1,5 juta berhasil diterima"
            )
        )
        assertEquals(
            10000L,
            ModularPaymentParser.extractAmountDefault(
                "Kamu menerima pembayaran sebesar 10 ribu"
            )
        )
    }

    @Test
    fun `summary_text_amount_and_promo_cashback`() {
        val summaryOnly = RawNotificationFields(
            title = "DANA Bisnis",
            summaryText = "Pembayaran QRIS masuk Rp 33.000"
        )
        val parsed = ModularPaymentParser.process("id.dana", summaryOnly)
        assertEquals(NotificationCategory.PAYMENT_SUCCESS, parsed.category)
        assertEquals(33000L, parsed.parsedAmount)

        val promo = RawNotificationFields(
            title = "GoPay",
            bigText = "Cashback masuk Rp10.000 ke akun kamu. Klaim sekarang!"
        )
        val parsedPromo = ModularPaymentParser.process("com.gojek.app", promo)
        assertEquals(NotificationCategory.REGULAR_NOTIFICATION, parsedPromo.category)

        val infoOnly = RawNotificationFields(
            title = "myBCA",
            infoText = "Transfer masuk Rp 75.000"
        )
        val parsedInfo = ModularPaymentParser.process("com.bca", infoOnly)
        assertEquals(75000L, parsedInfo.parsedAmount)
    }
}
