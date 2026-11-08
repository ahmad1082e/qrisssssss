package id.qrisku.forwarder

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.service.notification.NotificationListenerService
import android.util.Log

/**
 * Menerima broadcast saat HP menyala kembali (BOOT_COMPLETED / QUICKBOOT_POWERON),
 * saat aplikasi di-update (MY_PACKAGE_REPLACED), atau saat charger dicolok (ACTION_POWER_CONNECTED).
 * Memastikan NotificationListenerService langsung aktif tanpa perlu buka aplikasi manual.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED ||
            action == Intent.ACTION_MY_PACKAGE_REPLACED ||
            action == "android.intent.action.PACKAGE_REPLACED" ||
            action == Intent.ACTION_POWER_CONNECTED ||
            action == "android.intent.action.QUICKBOOT_POWERON" ||
            action == "com.htc.intent.action.QUICKBOOT_POWERON"
        ) {
            Log.d("Factqris", "System event triggered ($action) — NotificationListenerService auto-rebind")
            Prefs.appendLog(context, "[SYSTEM] Event $action — memastikan service standby 24/7 aktif")

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                try {
                    NotificationListenerService.requestRebind(
                        ComponentName(context, PaymentNotificationListener::class.java)
                    )
                } catch (e: Exception) {
                    Log.e("Factqris", "requestRebind failed: ${e.message}")
                }
            }

            try {
                val serviceIntent = Intent(context, PaymentNotificationListener::class.java)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(serviceIntent)
                } else {
                    context.startService(serviceIntent)
                }
                HeartbeatWorker.schedulePeriodic(context)
                QueueSyncWorker.enqueue(context)
            } catch (_: Exception) {}
        }
    }
}
