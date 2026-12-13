package id.qrisku.forwarder

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Menerima broadcast resmi sistem saat perangkat dinyalakan ulang (BOOT_COMPLETED / QUICKBOOT_POWERON)
 * atau setelah aplikasi diperbarui (MY_PACKAGE_REPLACED).
 * Menggunakan mekanisme resmi requestRebind + WorkManager tanpa startForegroundService paksa.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED ||
            action == Intent.ACTION_MY_PACKAGE_REPLACED ||
            action == "android.intent.action.PACKAGE_REPLACED" ||
            action == "android.intent.action.QUICKBOOT_POWERON" ||
            action == "com.htc.intent.action.QUICKBOOT_POWERON"
        ) {
            Prefs.appendLog(context, "[SYSTEM] Event $action — memeriksa binding NotificationListener & antrean")

            OfflineQueue.recordDiagnosticEvent(
                context = context,
                packageName = context.packageName,
                appName = "System Boot",
                outcome = NotificationDiagnostics.Outcome.RECEIVED,
                reasonCode = "SYSTEM_BOOT_REBIND",
                detail = "Menjalankan requestRebind resmi setelah $action"
            )

            ListenerLifecycleHelper.ensureBoundIfPermitted(context, forceManualRebind = false)
            HeartbeatWorker.schedulePeriodic(context)

            if (Prefs.isCaptureEnabled(context) &&
                OfflineQueue.countForKey(
                    context, QueueIdentity.keyHash(Prefs.getLicense(context))
                ) > 0
            ) {
                QueueSyncWorker.enqueue(context)
            }
        }
    }
}
