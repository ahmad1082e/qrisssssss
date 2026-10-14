package id.qrisku.forwarder

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.service.notification.NotificationListenerService
import android.util.Log

/**
 * Menerima alarm restart dari AlarmManager saat task/aplikasi di-swipe oleh pengguna (onTaskRemoved)
 * atau saat service terhenti di latar belakang.
 * Memastikan service NotificationListener langsung dihubungkan kembali tanpa perlu buka aplikasi manual.
 */
class RestartReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        Log.d("Factqris", "RestartReceiver triggered ($action)")
        Prefs.appendLog(context, "[RESTART] Resusitasi otomatis diaktifkan ($action)")

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                NotificationListenerService.requestRebind(
                    ComponentName(context, PaymentNotificationListener::class.java)
                )
            } catch (e: Exception) {
                Log.e("Factqris", "RestartReceiver requestRebind failed: ${e.message}")
            }
        }
        ForegroundService.start(context)
        try {
            val serviceIntent = Intent(context, PaymentNotificationListener::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent)
            } else {
                context.startService(serviceIntent)
            }
        } catch (_: Exception) {}
    }
}
