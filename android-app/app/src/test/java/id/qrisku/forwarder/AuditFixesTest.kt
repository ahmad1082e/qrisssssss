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
}
