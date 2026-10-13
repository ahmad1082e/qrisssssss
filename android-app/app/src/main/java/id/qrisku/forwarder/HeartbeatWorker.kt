package id.qrisku.forwarder

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.service.notification.NotificationListenerService
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Request
import java.net.URLEncoder

/**
 * Background WorkManager Worker (setara dengan HeartbeatWorker di Casaku).
 * Berjalan berkala setiap 15 menit melalui Android JobScheduler untuk memastikan:
 * 1. Listener service tetap terikat ke sistem Android (auto-rebind).
 * 2. Antrean transaksi offline langsung terkirim ke server jika ada.
 * 3. Heartbeat PING terkirim ke server bahkan saat aplikasi sedang tidak dibuka.
 */
class HeartbeatWorker(
    private val context: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(context, workerParams) {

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
                var base = Prefs.getBaseUrl(context).trim().trimEnd('/')
                if (!base.startsWith("http://") && !base.startsWith("https://")) base = "http://$base"
                for (item in pendingList) {
                    try {
                        val url = "$base/api/public/ingest/notification?key=${enc(item.license)}&source=${enc(item.pkg)}&text=${enc(item.payload)}"
                        val request = Request.Builder()
                            .url(url)
                            .header("Connection", "Keep-Alive")
                            .header("Bypassed-Tunnel-Reminder", "true")
                            .header("bypass-tunnel-reminder", "true")
                            .build()
                        val res = ApiClient.client.newCall(request).execute()
                        if (res.code in 200..299) {
                            OfflineQueue.remove(context, item.id)
                        } else {
                            OfflineQueue.incrementRetry(context, item.id, item.retryCount)
                            break
                        }
                    } catch (_: Exception) {
                        break
                    }
                }
            }

            // 3. Kirim Heartbeat Ping ke server
            val license = Prefs.getLicense(context)
            var base = Prefs.getBaseUrl(context).trim().trimEnd('/')
            if (license.isNotBlank() && base.isNotBlank()) {
                if (!base.startsWith("http://") && !base.startsWith("https://")) base = "http://$base"
                val batteryStatus: Intent? = IntentFilter(Intent.ACTION_BATTERY_CHANGED).let { filter ->
                    context.registerReceiver(null, filter)
                }
                val level = batteryStatus?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
                val scale = batteryStatus?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
                val batteryPct = if (level >= 0 && scale > 0) (level * 100 / scale) else -1
                val status = batteryStatus?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
                val isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
                                 status == BatteryManager.BATTERY_STATUS_FULL

                val url = "$base/api/public/ingest/notification?key=${enc(license)}&source=HEARTBEAT&text=PING&battery=$batteryPct&charging=$isCharging"
                val request = Request.Builder()
                    .url(url)
                    .header("Connection", "Keep-Alive")
                    .header("Bypassed-Tunnel-Reminder", "true")
                    .header("bypass-tunnel-reminder", "true")
                    .build()
                ApiClient.client.newCall(request).execute().close()
            }

            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }

    private fun enc(v: String) = URLEncoder.encode(v, "UTF-8")
}
