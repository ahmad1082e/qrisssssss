package id.qrisku.forwarder

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.service.notification.NotificationListenerService
import android.util.Log

/**
 * Menerima broadcast saat HP menyala kembali (BOOT_COMPLETED / QUICKBOOT_POWERON).
 * Memastikan NotificationListenerService langsung aktif tanpa perlu buka aplikasi manual.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED ||
            action == "android.intent.action.QUICKBOOT_POWERON" ||
            action == "com.htc.intent.action.QUICKBOOT_POWERON"
        ) {
            Log.d("Factqris", "Boot detected ($action) — NotificationListenerService auto-rebind")
            Prefs.appendLog(context, "[BOOT] HP menyala — menghubungkan kembali service listener 24/7")

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                try {
                    NotificationListenerService.requestRebind(
                        ComponentName(context, PaymentNotificationListener::class.java)
                    )
                } catch (e: Exception) {
                    Log.e("Factqris", "requestRebind failed on boot: ${e.message}")
                }
            }
        }
    }
}
