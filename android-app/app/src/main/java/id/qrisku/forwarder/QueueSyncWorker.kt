package id.qrisku.forwarder

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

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

        fun enqueue(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()

            val request = OneTimeWorkRequestBuilder<QueueSyncWorker>()
                .setConstraints(constraints)
                .build()

            WorkManager.getInstance(context).enqueueUniqueWork(
                UNIQUE_WORK_NAME,
                ExistingWorkPolicy.KEEP,
                request
            )
        }
    }

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val summary = NotificationDeliveryManager.flushPendingQueue(context, limit = 30)
        when {
            summary.attempted == 0 -> Result.success()
            summary.pausedByNetworkError -> Result.retry()
            // Bila terhenti karena API Key 401, hentikan retry loop; item tetap tersimpan menunggu penggantian key
            summary.pausedByAuthError -> Result.success()
            OfflineQueue.count(context) > 0 -> Result.retry()
            else -> Result.success()
        }
    }
}
