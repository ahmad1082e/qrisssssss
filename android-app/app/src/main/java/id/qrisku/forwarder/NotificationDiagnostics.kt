package id.qrisku.forwarder

import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.CopyOnWriteArrayList

/**
 * Pusat penyimpanan metrik diagnostik & status koneksi real-time NotificationListenerService.
 * Tidak pernah menyimpan isi notifikasi sensitif (OTP/PIN/rekening) ke dalam log diagnostik.
 */
object NotificationDiagnostics {

    object FilterReason {
        const val PACKAGE_NOT_ALLOWED = "PACKAGE_NOT_ALLOWED"
        const val EMPTY_NOTIFICATION = "EMPTY_NOTIFICATION"
        const val SECURITY_NOTIFICATION = "SECURITY_NOTIFICATION"
        const val FAILED_OR_OUTGOING = "FAILED_OR_OUTGOING"
        const val NON_PAYMENT_NOTIFICATION = "NON_PAYMENT_NOTIFICATION"
        const val DUPLICATE_NOTIFICATION = "DUPLICATE_NOTIFICATION"
        const val LISTENER_DISABLED = "LISTENER_DISABLED"
        const val API_KEY_MISSING = "API_KEY_MISSING"
        const val DELIVERY_FAILED = "DELIVERY_FAILED"
        const val SELF_OR_ONGOING = "SELF_OR_ONGOING"
    }

    object Outcome {
        const val RECEIVED = "RECEIVED"
        const val FILTERED = "FILTERED"
        const val SENT = "SENT"
        const val FAILED = "FAILED"
    }

    data class Snapshot(
        val permissionEnabled: Boolean,
        val listenerConnected: Boolean,
        val serverConnected: Boolean,
        val lastPingMs: Long,
        val batteryOptimizedIgnored: Boolean,
        val monitoredCount: Int,
        val apiKeyConfigured: Boolean,
        val maskedApiKey: String,
        val sessionValid: Boolean,
        val lastConnectedAtMs: Long,
        val lastDisconnectedAtMs: Long,
        val lastNotificationAtMs: Long,
        val lastDetectedPackage: String,
        val lastDetectedAppName: String,
        val totalReceived: Long,
        val totalFiltered: Long,
        val totalSent: Long,
        val totalFailed: Long,
        val lastSyncAtMs: Long,
        val lastSyncSummary: String,
        val lastErrorDetail: String,
        val pendingQueueCount: Int
    )

    data class RootCauseIssue(
        val severity: String, // "CRITICAL", "WARNING", "INFO"
        val title: String,
        val description: String,
        val actionHint: String
    )

    fun interface SelfTestListener {
        fun onSelfTestReceived(latencyMs: Long, detail: String)
    }

    private const val PREF_FILE = "qrisku_diagnostics"
    private const val K_CONNECTED_AT = "last_connected_at"
    private const val K_DISCONNECTED_AT = "last_disconnected_at"
    private const val K_DISCONNECT_REASON = "disconnect_reason"
    private const val K_LAST_NOTIF_AT = "last_notif_at"
    private const val K_LAST_PKG = "last_pkg"
    private const val K_LAST_APP = "last_app"
    private const val K_TOTAL_RECEIVED = "total_received"
    private const val K_TOTAL_FILTERED = "total_filtered"
    private const val K_TOTAL_SENT = "total_sent"
    private const val K_TOTAL_FAILED = "total_failed"
    private const val K_LAST_SYNC_AT = "last_sync_at"
    private const val K_LAST_SYNC_SUMMARY = "last_sync_summary"
    private const val K_LAST_ERROR = "last_error"
    private const val K_SERVER_REACHABLE = "server_reachable"

    @Volatile
    private var runtimeConnected: Boolean = false

    @Volatile
    private var lastRebindAttemptMs: Long = 0L

    @Volatile
    private var activeSelfTestStartedAtMs: Long = 0L

    private val selfTestListeners = CopyOnWriteArrayList<SelfTestListener>()

    /**
     * Agregat memori saja untuk aplikasi tidak terpilih: metadata
     * aplikasi lain tidak ditulis ke database/prefs. Hilang saat
     * proses dimulai ulang, itu disengaja demi privasi.
     */
    private val unselectedCounts = java.util.concurrent.ConcurrentHashMap<String, Long>()

    fun recordUnselectedInMemory(pkg: String) {
        if (unselectedCounts.size < 100 || unselectedCounts.containsKey(pkg)) {
            unselectedCounts.merge(pkg, 1L) { a, b -> a + b }
        }
    }

    fun getUnselectedSummary(): List<String> {
        return unselectedCounts.entries
            .sortedByDescending { it.value }
            .take(5)
            .map { it.key }
    }

    private fun sp(c: Context) = c.getSharedPreferences(PREF_FILE, Context.MODE_PRIVATE)

    fun addSelfTestListener(listener: SelfTestListener) {
        selfTestListeners.add(listener)
    }

    fun removeSelfTestListener(listener: SelfTestListener) {
        selfTestListeners.remove(listener)
    }

    fun markSelfTestStarted() {
        activeSelfTestStartedAtMs = System.currentTimeMillis()
    }

    fun notifySelfTestArrived(context: Context, detail: String) {
        val started = activeSelfTestStartedAtMs
        val latency = if (started > 0L) (System.currentTimeMillis() - started).coerceAtLeast(1L) else 0L
        activeSelfTestStartedAtMs = 0L
        OfflineQueue.recordDiagnosticEvent(
            context = context,
            packageName = context.packageName,
            appName = "FALYZX Self-Test",
            outcome = Outcome.RECEIVED,
            reasonCode = "LISTENER_TEST_OK",
            detail = "Test listener diterima (${latency}ms): $detail"
        )
        for (l in selfTestListeners) {
            l.onSelfTestReceived(latency, detail)
        }
    }

    fun setListenerConnected(context: Context, connected: Boolean, reason: String = "") {
        runtimeConnected = connected
        val now = System.currentTimeMillis()
        val ed = sp(context).edit()
        if (connected) {
            ed.putLong(K_CONNECTED_AT, now)
        } else {
            ed.putLong(K_DISCONNECTED_AT, now)
            if (reason.isNotBlank()) {
                ed.putString(K_DISCONNECT_REASON, reason.take(160))
                ed.putString(K_LAST_ERROR, reason.take(200))
            }
        }
        ed.apply()
    }

    fun isListenerTrulyConnected(context: Context): Boolean {
        return runtimeConnected && isNotificationPermissionEnabled(context)
    }

    fun canAttemptRebind(): Boolean {
        val now = System.currentTimeMillis()
        if (now - lastRebindAttemptMs < 5_000L) return false
        lastRebindAttemptMs = now
        return true
    }

    fun isNotificationPermissionEnabled(context: Context): Boolean {
        return try {
            val cn = ComponentName(context, PaymentNotificationListener::class.java)
            val flat = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
            flat != null && flat.contains(cn.flattenToString())
        } catch (_: Exception) {
            false
        }
    }

    fun isBatteryOptimizationIgnored(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
                pm?.isIgnoringBatteryOptimizations(context.packageName) ?: false
            } catch (_: Exception) {
                false
            }
        } else {
            true
        }
    }

    @Synchronized
    fun recordReceived(context: Context, pkg: String, appName: String) {
        val now = System.currentTimeMillis()
        val p = sp(context)
        val count = p.getLong(K_TOTAL_RECEIVED, 0L) + 1L
        p.edit()
            .putLong(K_LAST_NOTIF_AT, now)
            .putString(K_LAST_PKG, pkg)
            .putString(K_LAST_APP, appName)
            .putLong(K_TOTAL_RECEIVED, count)
            .apply()
    }

    @Synchronized
    fun recordFiltered(
        context: Context,
        pkg: String,
        appName: String,
        reasonCode: String,
        nonSensitiveDetail: String
    ) {
        val p = sp(context)
        val count = p.getLong(K_TOTAL_FILTERED, 0L) + 1L
        val ed = p.edit().putLong(K_TOTAL_FILTERED, count)
        if (reasonCode == FilterReason.API_KEY_MISSING || reasonCode == FilterReason.LISTENER_DISABLED) {
            ed.putString(K_LAST_ERROR, "$reasonCode: $nonSensitiveDetail".take(200))
        }
        ed.apply()

        OfflineQueue.recordDiagnosticEvent(
            context = context,
            packageName = pkg,
            appName = appName,
            outcome = Outcome.FILTERED,
            reasonCode = reasonCode,
            detail = nonSensitiveDetail
        )
    }

    @Synchronized
    fun recordSent(
        context: Context,
        pkg: String,
        appName: String,
        serverStatus: String,
        correlationId: String,
        detail: String
    ) {
        val now = System.currentTimeMillis()
        val p = sp(context)
        val count = p.getLong(K_TOTAL_SENT, 0L) + 1L
        p.edit()
            .putLong(K_TOTAL_SENT, count)
            .putLong(K_LAST_SYNC_AT, now)
            .putString(K_LAST_SYNC_SUMMARY, "[$serverStatus] $appName")
            .apply()

        OfflineQueue.recordDiagnosticEvent(
            context = context,
            packageName = pkg,
            appName = appName,
            outcome = Outcome.SENT,
            reasonCode = serverStatus,
            detail = detail,
            correlationId = correlationId
        )
    }

    @Synchronized
    fun recordFailed(
        context: Context,
        pkg: String,
        appName: String,
        reasonCode: String,
        correlationId: String,
        errorDetail: String
    ) {
        val now = System.currentTimeMillis()
        val p = sp(context)
        val count = p.getLong(K_TOTAL_FAILED, 0L) + 1L
        p.edit()
            .putLong(K_TOTAL_FAILED, count)
            .putLong(K_LAST_SYNC_AT, now)
            .putString(K_LAST_SYNC_SUMMARY, "[$reasonCode] $appName")
            .putString(K_LAST_ERROR, errorDetail.take(200))
            .apply()

        OfflineQueue.recordDiagnosticEvent(
            context = context,
            packageName = pkg,
            appName = appName,
            outcome = Outcome.FAILED,
            reasonCode = reasonCode,
            detail = errorDetail,
            correlationId = correlationId
        )
    }

    @Synchronized
    fun clearAll(context: Context) {
        sp(context).edit()
            .remove(K_TOTAL_RECEIVED)
            .remove(K_TOTAL_FILTERED)
            .remove(K_TOTAL_SENT)
            .remove(K_TOTAL_FAILED)
            .remove(K_LAST_ERROR)
            .remove(K_LAST_NOTIF_AT)
            .remove(K_LAST_PKG)
            .remove(K_LAST_APP)
            .remove(K_LAST_SYNC_AT)
            .remove(K_LAST_SYNC_SUMMARY)
            .apply()
        OfflineQueue.clearDiagnosticEvents(context)
    }

    fun setServerReachable(context: Context, reachable: Boolean, detail: String = "") {
        val ed = sp(context).edit().putBoolean(K_SERVER_REACHABLE, reachable)
        if (!reachable && detail.isNotBlank()) {
            ed.putString(K_LAST_ERROR, detail.take(200))
        }
        ed.apply()
    }

    fun getRejectionReasonsSummary(context: Context): String {
        val events = OfflineQueue.getDiagnosticEvents(context, limit = 300)
            .filter { it.outcome == Outcome.FILTERED }
        if (events.isEmpty()) return "Belum ada notifikasi ditolak"
        val counts = linkedMapOf<String, Int>()
        for (ev in events) {
            counts[ev.reasonCode] = (counts[ev.reasonCode] ?: 0) + 1
        }
        return counts.entries.joinToString(", ") { "${it.key}: ${it.value}" }
    }

    fun getSnapshot(context: Context): Snapshot {
        val p = sp(context)
        val permEnabled = isNotificationPermissionEnabled(context)
        val conn = permEnabled && runtimeConnected
        val syncHistory = OfflineQueue.getSyncHistory(context, limit = 1)
        val savedSyncAt = p.getLong(K_LAST_SYNC_AT, 0L)
        val effectiveSyncAt = maxOf(savedSyncAt, syncHistory.firstOrNull()?.timestamp ?: 0L)
        val syncSummary = p.getString(K_LAST_SYNC_SUMMARY, "")
            ?.ifBlank { syncHistory.firstOrNull()?.message ?: "" } ?: ""
        val license = Prefs.getLicense(context)

        return Snapshot(
            permissionEnabled = permEnabled,
            listenerConnected = conn,
            serverConnected = p.getBoolean(K_SERVER_REACHABLE, Prefs.getLastPingMs(context) >= 0L),
            lastPingMs = Prefs.getLastPingMs(context),
            batteryOptimizedIgnored = isBatteryOptimizationIgnored(context),
            monitoredCount = Prefs.getPackages(context).size,
            apiKeyConfigured = license.isNotBlank(),
            maskedApiKey = Prefs.maskLicenseKey(license),
            sessionValid = Prefs.isSessionValid(context),
            lastConnectedAtMs = p.getLong(K_CONNECTED_AT, 0L),
            lastDisconnectedAtMs = p.getLong(K_DISCONNECTED_AT, 0L),
            lastNotificationAtMs = p.getLong(K_LAST_NOTIF_AT, 0L),
            lastDetectedPackage = p.getString(K_LAST_PKG, "") ?: "",
            lastDetectedAppName = p.getString(K_LAST_APP, "") ?: "",
            totalReceived = p.getLong(K_TOTAL_RECEIVED, 0L),
            totalFiltered = p.getLong(K_TOTAL_FILTERED, 0L),
            totalSent = p.getLong(K_TOTAL_SENT, 0L),
            totalFailed = p.getLong(K_TOTAL_FAILED, 0L),
            lastSyncAtMs = effectiveSyncAt,
            lastSyncSummary = syncSummary,
            lastErrorDetail = p.getString(K_LAST_ERROR, "") ?: "",
            pendingQueueCount = OfflineQueue.count(context)
        )
    }

    /**
     * Menganalisis penyebab nyata jika notifikasi tidak terdeteksi atau gagal dikirim.
     */
    fun diagnoseRootCauses(context: Context): List<RootCauseIssue> {
        val snap = getSnapshot(context)
        val issues = mutableListOf<RootCauseIssue>()

        if (!snap.permissionEnabled) {
            issues.add(
                RootCauseIssue(
                    severity = "CRITICAL",
                    title = context.getString(R.string.diag_cause_permission_title),
                    description = context.getString(R.string.diag_cause_permission_desc),
                    actionHint = context.getString(R.string.diag_cause_permission_hint)
                )
            )
        } else if (!snap.listenerConnected) {
            issues.add(
                RootCauseIssue(
                    severity = "CRITICAL",
                    title = context.getString(R.string.diag_cause_listener_title),
                    description = context.getString(R.string.diag_cause_listener_desc),
                    actionHint = context.getString(R.string.diag_cause_listener_hint)
                )
            )
        }

        if (!snap.apiKeyConfigured) {
            issues.add(
                RootCauseIssue(
                    severity = "CRITICAL",
                    title = context.getString(R.string.diag_cause_api_missing_title),
                    description = context.getString(
                        R.string.diag_cause_api_missing_desc,
                        FilterReason.API_KEY_MISSING
                    ),
                    actionHint = context.getString(R.string.diag_cause_api_missing_hint)
                )
            )
        } else if (!snap.sessionValid) {
            issues.add(
                RootCauseIssue(
                    severity = "CRITICAL",
                    title = context.getString(R.string.diag_cause_api_invalid_title),
                    description = Prefs.getLastSessionError(context).ifBlank {
                        context.getString(R.string.diag_cause_api_invalid_desc)
                    },
                    actionHint = context.getString(R.string.diag_cause_api_invalid_hint)
                )
            )
        }

        if (snap.monitoredCount == 0) {
            issues.add(
                RootCauseIssue(
                    severity = "CRITICAL",
                    title = context.getString(R.string.diag_cause_apps_empty_title),
                    description = context.getString(R.string.diag_cause_apps_empty_desc),
                    actionHint = context.getString(R.string.diag_cause_apps_empty_hint)
                )
            )
        }

        val blockedPkgs = getUnselectedSummary()
        if (blockedPkgs.isNotEmpty()) {
            issues.add(
                RootCauseIssue(
                    severity = "WARNING",
                    title = context.getString(R.string.diag_cause_blocked_title),
                    description = context.getString(
                        R.string.diag_cause_blocked_desc,
                        blockedPkgs.joinToString(", ")
                    ),
                    actionHint = context.getString(R.string.diag_cause_blocked_hint)
                )
            )
        }

        if (!snap.batteryOptimizedIgnored) {
            issues.add(
                RootCauseIssue(
                    severity = "WARNING",
                    title = context.getString(R.string.diag_cause_battery_title),
                    description = context.getString(R.string.diag_cause_battery_desc),
                    actionHint = context.getString(R.string.diag_cause_battery_hint)
                )
            )
        }

        if (issues.isEmpty() && snap.totalReceived == 0L) {
            issues.add(
                RootCauseIssue(
                    severity = "INFO",
                    title = context.getString(R.string.diag_cause_none_title),
                    description = context.getString(R.string.diag_cause_none_desc),
                    actionHint = context.getString(R.string.diag_cause_none_hint)
                )
            )
        }

        return issues
    }

    fun formatTimestamp(context: Context, ms: Long): String {
        if (ms <= 0L) return context.getString(R.string.diag_never)
        return SimpleDateFormat("dd/MM HH:mm:ss", Locale.getDefault()).format(Date(ms))
    }
}
