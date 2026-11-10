package id.qrisku.forwarder

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.service.notification.NotificationListenerService

/**
 * Pengelola lifecycle resmi NotificationListenerService sesuai arsitektur Android (tanpa startForegroundService).
 */
object ListenerLifecycleHelper {

    fun isPermissionGranted(context: Context): Boolean {
        return NotificationDiagnostics.isNotificationPermissionEnabled(context)
    }

    /**
     * Meminta sistem Android menyambungkan kembali NotificationListenerService HANYA bila:
     * 1. Izin Notification Listener benar-benar aktif, dan
     * 2. Listener belum terhubung (atau pengguna secara manual menekan Sambung Ulang), dan
     * 3. Lolos throttling cooldown (jika bukan panggilan manual) agar tidak terjadi restart loop.
     */
    fun ensureBoundIfPermitted(context: Context, forceManualRebind: Boolean = false): Boolean {
        if (!isPermissionGranted(context)) {
            NotificationDiagnostics.setListenerConnected(
                context,
                connected = false,
                reason = "Izin Notification Listener belum diaktifkan di Pengaturan Android."
            )
            return false
        }

        if (!forceManualRebind && NotificationDiagnostics.isListenerTrulyConnected(context)) {
            return true
        }

        if (!forceManualRebind && !NotificationDiagnostics.canAttemptRebind()) {
            return false
        }

        return try {
            if (forceManualRebind) {
                // Toggle component state singkat bila rebind standar macet di beberapa ROM OEM
                toggleComponentSafe(context)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                NotificationListenerService.requestRebind(
                    ComponentName(context, PaymentNotificationListener::class.java)
                )
            }
            Prefs.appendLog(context, "[LIFECYCLE] Meminta sistem Android menyambungkan NotificationListener (requestRebind).")
            true
        } catch (e: Exception) {
            NotificationDiagnostics.setListenerConnected(
                context,
                connected = false,
                reason = "Gagal requestRebind: ${e.message ?: "Error"}"
            )
            false
        }
    }

    private fun toggleComponentSafe(context: Context) {
        try {
            val pm = context.packageManager
            val componentName = ComponentName(context, PaymentNotificationListener::class.java)
            pm.setComponentEnabledSetting(
                componentName,
                PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                PackageManager.DONT_KILL_APP
            )
            pm.setComponentEnabledSetting(
                componentName,
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                PackageManager.DONT_KILL_APP
            )
        } catch (_: Exception) {}
    }
}
