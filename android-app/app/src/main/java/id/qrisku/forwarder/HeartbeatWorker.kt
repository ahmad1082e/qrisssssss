package id.qrisku.forwarder

import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.service.notification.NotificationListenerService
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Request
import java.net.URLEncoder
import java.util.UUID
import java.util.concurrent.TimeUnit

/**
 * Background WorkManager Worker (Heartbeat Siaga 24/7).
 * Berjalan berkala setiap 15 menit melalui Android WorkManager untuk memastikan:
 * 1. Listener service tetap terikat ke sistem Android (auto-rebind).
 * 2. Antrean transaksi offline langsung terkirim ke server jika ada.
 * 3. Heartbeat PING terkirim ke server beserta info baterai dan status perangkat.
 */
class HeartbeatWorker(
    private val context: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(context, workerParams) {

    companion object {
        private const val WORK_NAME = "factqris_heartbeat_worker"

        fun schedulePeriodic(context: Context) {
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
        }
    }

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        try {
            // 1. Pastikan NotificationListenerService tetap terhubung
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                try {
                    NotificationListenerService.requestRebind(
                        ComponentName(context, PaymentNotificationListener::class.java)
                    )
                } catch (_: Exception) {}
            }

            // 2. Kuras antrean offline jika ada
            val pendingList = OfflineQueue.getPending(context, limit = 20)
            if (pendingList.isNotEmpty()) {
                QueueSyncWorker.enqueue(context)
            }

            // 3. Kirim Heartbeat Ping ke server
            val license = Prefs.getLicense(context)
            var base = Prefs.getBaseUrl(context).trim().trimEnd('/')
            if (license.isNotBlank() && base.isNotBlank()) {
                if (!base.startsWith("http://") && !base.startsWith("https://")) base = "https://$base"

                val (batteryPct, isCharging) = DeviceManager.getBatteryInfo(context)
                val deviceId = DeviceManager.getDeviceId(context)
                val deviceName = DeviceManager.getDeviceName()
                val networkType = DeviceManager.getNetworkType(context)
                val appVersion = DeviceManager.getAppVersion()

                val url = "$base/api/public/ingest/notification" +
                        "?key=" + URLEncoder.encode(license, "UTF-8") +
                        "&source=HEARTBEAT" +
                        "&text=PING" +
                        "&battery=$batteryPct" +
                        "&charging=$isCharging" +
                        "&network=" + URLEncoder.encode(networkType, "UTF-8") +
                        "&device_id=" + URLEncoder.encode(deviceId, "UTF-8")

                val request = Request.Builder()
                    .url(url)
                    .header("Connection", "Keep-Alive")
                    .header("User-Agent", "Factqris-Forwarder/$appVersion")
                    .header("X-Device-Id", deviceId)
                    .header("X-Device-Name", deviceName)
                    .header("X-Idempotency-Key", "hb_" + UUID.randomUUID())
                    .build()

                ApiClient.client.newCall(request).execute().close()
            }

            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }
}
