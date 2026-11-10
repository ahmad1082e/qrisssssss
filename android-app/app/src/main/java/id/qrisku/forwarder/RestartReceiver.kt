package id.qrisku.forwarder

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Receiver pemulihan aman menggunakan requestRebind resmi Android (tanpa startForegroundService/loop).
 */
class RestartReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        Prefs.appendLog(context, "[LIFECYCLE] Pemulihan listener diminta ($action)")
        ListenerLifecycleHelper.ensureBoundIfPermitted(context, forceManualRebind = false)
        HeartbeatWorker.schedulePeriodic(context)
    }
}
