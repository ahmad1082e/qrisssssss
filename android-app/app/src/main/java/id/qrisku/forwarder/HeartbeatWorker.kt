package id.qrisku.forwarder

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

/**
 * Background WorkManager Worker (Heartbeat berkala setiap 15 menit sesuai batasan resmi Android).
 * Memastikan:
 * 1. Meminta requestRebind bila izin aktif dan listener terputus.
 * 2. Mengirimkan antrean offline tertunda saat koneksi & sesi valid tersedia.
 * 3. Mengirim heartbeat status perangkat melalui POST JSON + Bearer Auth.
 */
class HeartbeatWorker(
    private val context: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(context, workerParams) {

    companion object {
        private const val WORK_NAME = "factqris_heartbeat_worker"

        fun cancel(context: Context) {
            try {
                WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME)
            } catch (_: Exception) {}
        }

        fun schedulePeriodic(context: Context) {
            try {
                val constraints = Constraints.Builder()
                    .setRequiredNetworkType(NetworkType.CONNECTED)
                    .build()

                val request = PeriodicWorkRequestBuilder<HeartbeatWorker>(15, TimeUnit.MINUTES)
                    .setConstraints(constraints)
                    .build()

                WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                    WORK_NAME,
                    ExistingPeriodicWorkPolicy.KEEP,
                    request
                )
            } catch (_: Exception) {}
        }
    }

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        try {
            ListenerLifecycleHelper.ensureBoundIfPermitted(context, forceManualRebind = false)

            val activeHash = QueueIdentity.keyHash(Prefs.getLicense(context))
            if (Prefs.isCaptureEnabled(context) &&
                OfflineQueue.countForKey(context, activeHash) > 0 &&
                Prefs.isSessionValid(context)
            ) {
                QueueSyncWorker.enqueue(context)
            }

            NotificationDeliveryManager.sendHeartbeat(context)
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }
}
