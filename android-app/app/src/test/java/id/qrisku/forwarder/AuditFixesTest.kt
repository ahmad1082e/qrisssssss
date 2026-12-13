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
}
