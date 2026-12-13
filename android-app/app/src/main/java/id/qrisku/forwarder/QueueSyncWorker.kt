package id.qrisku.forwarder

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

/**
 * WorkManager Worker untuk menguras antrean offline transaksi secara aman di latar belakang.
 * Mendelegasikan penuh ke NotificationDeliveryManager agar selalu memakai API Key terbaru dan menghindari pengiriman ganda.
 */
class QueueSyncWorker(
    private val context: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(context, workerParams) {

    companion object {
        private const val UNIQUE_WORK_NAME = "factqris_queue_sync"

        fun cancel(context: Context) {
            try {
                WorkManager.getInstance(context).cancelUniqueWork(UNIQUE_WORK_NAME)
            } catch (_: Exception) {}
        }

        fun enqueue(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()

            val request = OneTimeWorkRequestBuilder<QueueSyncWorker>()
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()

            WorkManager.getInstance(context).enqueueUniqueWork(
                UNIQUE_WORK_NAME,
                ExistingWorkPolicy.KEEP,
                request
            )
        }
    }

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        if (!Prefs.isCaptureEnabled(context) || Prefs.getLicense(context).isBlank()) {
            return@withContext Result.success()
        }
        val summary = NotificationDeliveryManager.flushPendingQueue(context, limit = 30)
        val activeHash = QueueIdentity.keyHash(Prefs.getLicense(context))
        when {
            // 401: berhenti, item tetap tersimpan menunggu key benar.
            summary.pausedByAuthError -> Result.success()
            summary.pausedByNetworkError -> Result.retry()
            // Masih ada item milik key aktif (mis. menunggu backoff
            // per item): coba lagi dengan backoff WorkManager.
            OfflineQueue.countForKey(context, activeHash) > 0 -> Result.retry()
            // Item key lain saja tidak memicu retry tanpa akhir.
            else -> Result.success()
        }
    }
}
