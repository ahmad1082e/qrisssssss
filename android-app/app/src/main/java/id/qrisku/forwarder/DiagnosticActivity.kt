package id.qrisku.forwarder

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Typeface
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.View
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Halaman Notification Diagnostic Center.
 * Menampilkan seluruh metrik diagnostik real-time, mendeteksi akar penyebab masalah,
 * menyediakan Test Listener ujung-ke-ujung melalui OS NotificationManager,
 * serta menampilkan riwayat event terfilter/terkirim secara non-sensitif.
 */
class DiagnosticActivity : AppCompatActivity() {

    private lateinit var btnDiagBack: View
    private lateinit var diagRootCauseContainer: LinearLayout
    private lateinit var btnDiagTestListener: Button
    private lateinit var btnDiagRefresh: Button
    private lateinit var btnDiagOpenSettings: Button
    private lateinit var diagSelfTestStatusBanner: TextView

    private lateinit var diagPermStatus: TextView
    private lateinit var diagConnStatus: TextView
    private lateinit var diagServerStatus: TextView
    private lateinit var diagMaskedApiKey: TextView
    private lateinit var diagLastNotifTime: TextView
    private lateinit var diagLastPackage: TextView
    private lateinit var diagTotalReceived: TextView
    private lateinit var diagTotalFiltered: TextView
    private lateinit var diagRejectionReasons: TextView
    private lateinit var diagTotalSent: TextView
    private lateinit var diagPendingQueueCount: TextView
    private lateinit var diagTotalFailed: TextView
    private lateinit var diagLastSync: TextView
    private lateinit var diagErrorDetails: TextView

    private lateinit var btnDiagToggleHistory: Button
    private lateinit var btnDiagClearHistory: Button
    private lateinit var diagHistoryList: LinearLayout
    private lateinit var diagHistoryEmptyText: TextView

    private val mainHandler = Handler(Looper.getMainLooper())
    private val dbExecutor: ExecutorService = Executors.newSingleThreadExecutor()
    private var historyExpanded = true
    private var selfTestPendingTimeout: Runnable? = null

    private val selfTestListener = NotificationDiagnostics.SelfTestListener { latencyMs, detail ->
        runOnUiThread {
            if (isFinishing || isDestroyed) return@runOnUiThread
            selfTestPendingTimeout?.let { mainHandler.removeCallbacks(it) }
            selfTestPendingTimeout = null
            cancelTestNotification()

            diagSelfTestStatusBanner.visibility = View.VISIBLE
            diagSelfTestStatusBanner.setBackgroundResource(R.drawable.bg_pill_connected)
            diagSelfTestStatusBanner.setTextColor(getColor(R.color.color_emerald_text))
            diagSelfTestStatusBanner.text =
                getString(R.string.diag_self_test_ok, latencyMs, detail)
            btnDiagTestListener.isEnabled = true
            renderDiagnostics()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_diagnostic)

        bindViews()
        setupListeners()
        NotificationDiagnostics.addSelfTestListener(selfTestListener)
    }

    override fun onResume() {
        super.onResume()
        renderDiagnostics()
    }

    override fun onDestroy() {
        super.onDestroy()
        selfTestPendingTimeout?.let { mainHandler.removeCallbacks(it) }
        dbExecutor.shutdownNow()
        NotificationDiagnostics.removeSelfTestListener(selfTestListener)
    }

    private fun bindViews() {
        btnDiagBack = findViewById(R.id.btnDiagBack)
        diagRootCauseContainer = findViewById(R.id.diagRootCauseContainer)
        btnDiagTestListener = findViewById(R.id.btnDiagTestListener)
        btnDiagRefresh = findViewById(R.id.btnDiagRefresh)
        btnDiagOpenSettings = findViewById(R.id.btnDiagOpenSettings)
        diagSelfTestStatusBanner = findViewById(R.id.diagSelfTestStatusBanner)

        diagPermStatus = findViewById(R.id.diagPermStatus)
        diagConnStatus = findViewById(R.id.diagConnStatus)
        diagServerStatus = findViewById(R.id.diagServerStatus)
        diagMaskedApiKey = findViewById(R.id.diagMaskedApiKey)
        diagLastNotifTime = findViewById(R.id.diagLastNotifTime)
        diagLastPackage = findViewById(R.id.diagLastPackage)
        diagTotalReceived = findViewById(R.id.diagTotalReceived)
        diagTotalFiltered = findViewById(R.id.diagTotalFiltered)
        diagRejectionReasons = findViewById(R.id.diagRejectionReasons)
        diagTotalSent = findViewById(R.id.diagTotalSent)
        diagPendingQueueCount = findViewById(R.id.diagPendingQueueCount)
        diagTotalFailed = findViewById(R.id.diagTotalFailed)
        diagLastSync = findViewById(R.id.diagLastSync)
        diagErrorDetails = findViewById(R.id.diagErrorDetails)

        btnDiagToggleHistory = findViewById(R.id.btnDiagToggleHistory)
        btnDiagClearHistory = findViewById(R.id.btnDiagClearHistory)
        diagHistoryList = findViewById(R.id.diagHistoryList)
        diagHistoryEmptyText = findViewById(R.id.diagHistoryEmptyText)
    }

    private fun setupListeners() {
        btnDiagBack.setOnClickListener { finish() }

        btnDiagTestListener.setOnClickListener {
            runListenerSelfTest()
        }

        btnDiagRefresh.setOnClickListener {
            ListenerLifecycleHelper.ensureBoundIfPermitted(this, forceManualRebind = true)
            ConnectionMonitor.pingServer(this) { _, _ ->
                runOnUiThread { renderDiagnostics() }
            }
            renderDiagnostics()
            toast(getString(R.string.toast_diag_refreshing))
        }

        btnDiagOpenSettings.setOnClickListener {
            try {
                startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
            } catch (_: Exception) {
                toast(getString(R.string.toast_diag_open_settings_failed))
            }
        }

        btnDiagToggleHistory.setOnClickListener {
            historyExpanded = !historyExpanded
            diagHistoryList.visibility = if (historyExpanded) View.VISIBLE else View.GONE
            btnDiagToggleHistory.text = getString(if (historyExpanded) R.string.action_hide else R.string.diag_history_show)
            if (historyExpanded) renderHistory()
        }

        btnDiagClearHistory.setOnClickListener {
            AlertDialog.Builder(this)
                .setTitle(R.string.dialog_clear_diag_title)
                .setMessage(R.string.dialog_clear_diag_message)
                .setPositiveButton(R.string.action_clear) { _, _ ->
                    if (dbExecutor.isShutdown) return@setPositiveButton
                    dbExecutor.execute {
                        NotificationDiagnostics.clearAll(applicationContext)
                        runOnUiThread {
                            if (isFinishing || isDestroyed) return@runOnUiThread
                            renderDiagnostics()
                            toast(getString(R.string.toast_diag_cleared))
                        }
                    }
                }
                .setNegativeButton(R.string.action_cancel, null)
                .show()
        }
    }

    @SuppressLint("SetTextI18n")
    private fun renderDiagnostics() {
        if (dbExecutor.isShutdown) return
        dbExecutor.execute {
            val snap = NotificationDiagnostics.getSnapshot(applicationContext)
            val rejectionSummary = NotificationDiagnostics.getRejectionReasonsSummary(applicationContext)
            val issues = NotificationDiagnostics.diagnoseRootCauses(applicationContext)

            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread

                // 1. Permission
                if (snap.permissionEnabled) {
                    diagPermStatus.text = getString(R.string.diag_status_on)
                    diagPermStatus.setBackgroundResource(R.drawable.bg_pill_connected)
                    diagPermStatus.setTextColor(getColor(R.color.color_emerald_text))
                } else {
                    diagPermStatus.text = getString(R.string.diag_status_off)
                    diagPermStatus.setBackgroundResource(R.drawable.bg_pill_disconnected)
                    diagPermStatus.setTextColor(getColor(R.color.color_rose_text))
                }

                // 2. Real Connection Status (Jangan pernah tampilkan aktif jika belum terikat OS)
                if (snap.listenerConnected) {
                    diagConnStatus.text = getString(R.string.diag_status_connected)
                    diagConnStatus.setBackgroundResource(R.drawable.bg_pill_connected)
                    diagConnStatus.setTextColor(getColor(R.color.color_emerald_text))
                } else if (snap.permissionEnabled) {
                    diagConnStatus.text = getString(R.string.diag_status_unbound)
                    diagConnStatus.setBackgroundResource(R.drawable.bg_pill_pending)
                    diagConnStatus.setTextColor(getColor(R.color.color_amber_text))
                } else {
                    diagConnStatus.text = getString(R.string.diag_status_disconnected)
                    diagConnStatus.setBackgroundResource(R.drawable.bg_pill_disconnected)
                    diagConnStatus.setTextColor(getColor(R.color.color_rose_text))
                }

                // 3. Server Connection Status
                if (snap.serverConnected) {
                    diagServerStatus.text = if (snap.lastPingMs >= 0) getString(R.string.diag_status_server_ping, snap.lastPingMs) else getString(R.string.diag_status_connected)
                    diagServerStatus.setBackgroundResource(R.drawable.bg_pill_connected)
                    diagServerStatus.setTextColor(getColor(R.color.color_emerald_text))
                } else {
                    diagServerStatus.text = getString(R.string.diag_status_server_unreachable)
                    diagServerStatus.setBackgroundResource(R.drawable.bg_pill_disconnected)
                    diagServerStatus.setTextColor(getColor(R.color.color_rose_text))
                }

                // 4. Masked API Key
                diagMaskedApiKey.text = if (snap.sessionValid) {
                    snap.maskedApiKey
                } else {
                    getString(R.string.diag_api_key_invalid, snap.maskedApiKey)
                }

                // 5. Last notification received
                diagLastNotifTime.text = NotificationDiagnostics.formatTimestamp(this, snap.lastNotificationAtMs)

                // 6. Last detected package
                diagLastPackage.text = if (snap.lastDetectedPackage.isNotBlank()) {
                    getString(R.string.diag_last_notif_app, snap.lastDetectedAppName, snap.lastDetectedPackage)
                } else {
                    getString(R.string.diag_last_notif_none)
                }

                // 7-9. Totals & rejection breakdown & pending queue
                diagTotalReceived.text = getString(R.string.diag_total_received, snap.totalReceived)
                diagTotalSent.text = getString(R.string.diag_total_sent, snap.totalSent)
                diagTotalFiltered.text = snap.totalFiltered.toString()
                diagRejectionReasons.text = rejectionSummary
                diagPendingQueueCount.text = getString(R.string.diag_pending, snap.pendingQueueCount)
                diagTotalFailed.text = getString(R.string.diag_failed_count, snap.totalFailed)

                // 10. Last synchronization
                diagLastSync.text = if (snap.lastSyncAtMs > 0L) {
                    getString(
                        R.string.diag_last_sync,
                        NotificationDiagnostics.formatTimestamp(this, snap.lastSyncAtMs),
                        snap.lastSyncSummary.ifBlank { getString(R.string.diag_last_sync_done) }
                    )
                } else {
                    getString(R.string.diag_last_sync_none)
                }

                // 10. Error details
                diagErrorDetails.text = snap.lastErrorDetail.ifBlank { getString(R.string.diag_error_none) }
                diagErrorDetails.setTextColor(
                    getColor(
                        if (snap.lastErrorDetail.isNotBlank()) R.color.color_rose_text else R.color.color_text_muted
                    )
                )

                renderRootCauses(issues)
                if (historyExpanded) {
                    renderHistory()
                }
            }
        }
    }

    @SuppressLint("SetTextI18n")
    private fun renderRootCauses(issues: List<NotificationDiagnostics.RootCauseIssue>) {
        diagRootCauseContainer.removeAllViews()

        if (issues.isEmpty()) {
            diagRootCauseContainer.visibility = View.GONE
            return
        }

        diagRootCauseContainer.visibility = View.VISIBLE
        val titleHeader = TextView(this).apply {
            text = getString(R.string.diag_root_cause_title)
            textSize = 10f
            setTypeface(null, Typeface.BOLD)
            setTextColor(getColor(R.color.color_text_muted))
            setPadding(0, 0, 0, 12)
        }
        diagRootCauseContainer.addView(titleHeader)

        for (issue in issues) {
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setBackgroundResource(
                    when (issue.severity) {
                        "CRITICAL" -> R.drawable.bg_pill_disconnected
                        "WARNING" -> R.drawable.bg_pill_pending
                        else -> R.drawable.bg_card_surface
                    }
                )
                setPadding(28, 22, 28, 22)
                val lp = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
                lp.bottomMargin = 16
                layoutParams = lp
            }

            val textColor = when (issue.severity) {
                "CRITICAL" -> getColor(R.color.color_rose_text)
                "WARNING" -> getColor(R.color.color_amber_text)
                else -> getColor(R.color.color_text_primary)
            }

            val titleView = TextView(this).apply {
                text = getString(R.string.diag_issue_title, issue.severity, issue.title)
                textSize = 12f
                setTypeface(null, Typeface.BOLD)
                setTextColor(textColor)
            }
            val descView = TextView(this).apply {
                text = issue.description
                textSize = 11f
                setTextColor(textColor)
                setPadding(0, 6, 0, 4)
            }
            val hintView = TextView(this).apply {
                text = getString(R.string.diag_issue_hint, issue.actionHint)
                textSize = 11f
                setTypeface(null, Typeface.ITALIC)
                setTextColor(getColor(R.color.color_text_secondary))
            }

            card.addView(titleView)
            card.addView(descView)
            card.addView(hintView)
            diagRootCauseContainer.addView(card)
        }
    }

    @SuppressLint("SetTextI18n")
    private fun renderHistory() {
        if (dbExecutor.isShutdown) return
        dbExecutor.execute {
            val events = OfflineQueue.getDiagnosticEvents(applicationContext, limit = 50)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                bindDiagnosticHistoryViews(events)
            }
        }
    }

    @SuppressLint("SetTextI18n")
    private fun bindDiagnosticHistoryViews(events: List<DiagnosticEventItem>) {
        diagHistoryList.removeAllViews()

        if (events.isEmpty()) {
            diagHistoryEmptyText.visibility = View.VISIBLE
            diagHistoryList.addView(diagHistoryEmptyText)
            btnDiagToggleHistory.text = getString(R.string.action_hide)
            return
        }

        btnDiagToggleHistory.text = getString(R.string.diag_history_reload, events.size)
        val timeFmt = SimpleDateFormat("dd/MM HH:mm:ss", Locale.getDefault())

        for (ev in events) {
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(8, 12, 8, 12)
            }

            val topRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
            }

            val titleTv = TextView(this).apply {
                text = getString(R.string.diag_event_title, ev.appName, ev.reasonCode)
                textSize = 12f
                setTypeface(null, Typeface.BOLD)
                setTextColor(getColor(R.color.color_text_primary))
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            }

            val timeTv = TextView(this).apply {
                text = timeFmt.format(Date(ev.timestamp))
                textSize = 10f
                setTextColor(getColor(R.color.color_text_muted))
            }

            topRow.addView(titleTv)
            topRow.addView(timeTv)

            val pkgTv = TextView(this).apply {
                text = getString(R.string.diag_event_pkg, ev.outcome, ev.packageName)
                textSize = 10f
                typeface = Typeface.MONOSPACE
                setTextColor(
                    when (ev.outcome) {
                        NotificationDiagnostics.Outcome.SENT -> getColor(R.color.color_emerald_text)
                        NotificationDiagnostics.Outcome.FILTERED -> getColor(R.color.color_amber_text)
                        NotificationDiagnostics.Outcome.FAILED -> getColor(R.color.color_rose_text)
                        else -> getColor(R.color.color_text_secondary)
                    }
                )
            }

            val detailTv = TextView(this).apply {
                text = if (ev.correlationId.isNotBlank()) getString(R.string.diag_event_detail, ev.detail, ev.correlationId.take(14)) else ev.detail
                textSize = 11f
                setTextColor(getColor(R.color.color_text_secondary))
            }

            row.addView(topRow)
            row.addView(pkgTv)
            row.addView(detailTv)

            if (ev.reasonCode == NotificationDiagnostics.FilterReason.PACKAGE_NOT_ALLOWED && ev.packageName.isNotBlank()) {
                val actionBtn = Button(this, null, 0, R.style.Factqris_Button_Outline).apply {
text = getString(R.string.diag_allow_package, ev.packageName, ev.appName)
                    textSize = 11f
                    setTypeface(null, Typeface.BOLD)
                    layoutParams = LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT,
                        (48 * resources.displayMetrics.density).toInt()
                    ).apply {
                        topMargin = (8 * resources.displayMetrics.density).toInt()
                        bottomMargin = (4 * resources.displayMetrics.density).toInt()
                    }
                    setOnClickListener {
                        val added = Prefs.addPackage(this@DiagnosticActivity, ev.packageName)
toast(getString(if (added) R.string.toast_package_allowed else R.string.toast_package_already, ev.packageName))
                        renderDiagnostics()
                    }
                }
                row.addView(actionBtn)
            }

            val divider = View(this).apply {
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 1).apply {
                    topMargin = (10 * resources.displayMetrics.density).toInt()
                }
                setBackgroundColor(getColor(R.color.color_stroke))
            }
            row.addView(divider)
            diagHistoryList.addView(row)
        }
    }

    @SuppressLint("SetTextI18n")
    private fun runListenerSelfTest() {
        if (!NotificationDiagnostics.isNotificationPermissionEnabled(this)) {
            diagSelfTestStatusBanner.visibility = View.VISIBLE
            diagSelfTestStatusBanner.setBackgroundResource(R.drawable.bg_pill_disconnected)
            diagSelfTestStatusBanner.setTextColor(getColor(R.color.color_rose_text))
            diagSelfTestStatusBanner.text =
                getString(R.string.diag_self_test_no_permission)
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED
        ) {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1002)
            toast(getString(R.string.toast_post_notifications_permission))
            return
        }

        btnDiagTestListener.isEnabled = false
        diagSelfTestStatusBanner.visibility = View.VISIBLE
        diagSelfTestStatusBanner.setBackgroundResource(R.drawable.bg_pill_pending)
        diagSelfTestStatusBanner.setTextColor(getColor(R.color.color_amber_text))
        diagSelfTestStatusBanner.text = getString(R.string.diag_self_test_sending)

        NotificationDiagnostics.markSelfTestStarted()
        ListenerLifecycleHelper.ensureBoundIfPermitted(this, forceManualRebind = false)

        try {
            val channelId = "falyzx_test_channel"
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val ch = NotificationChannel(
                    channelId,
                    getString(R.string.diag_channel_name),
                    NotificationManager.IMPORTANCE_DEFAULT
                )
                nm.createNotificationChannel(ch)
            }

            val notif = NotificationCompat.Builder(this, channelId)
                .setSmallIcon(R.mipmap.ic_launcher_round)
                .setContentTitle(getString(R.string.diag_test_notif_title))
                .setContentText(getString(R.string.diag_test_notif_text))
                .setAutoCancel(true)
                .build()

            nm.notify(9901, notif)
        } catch (e: Exception) {
            btnDiagTestListener.isEnabled = true
            diagSelfTestStatusBanner.setBackgroundResource(R.drawable.bg_pill_disconnected)
            diagSelfTestStatusBanner.setTextColor(getColor(R.color.color_rose_text))
            diagSelfTestStatusBanner.text = getString(R.string.diag_self_test_post_failed, e.message ?: "")
            return
        }

        selfTestPendingTimeout?.let { mainHandler.removeCallbacks(it) }
        val timeoutTask = Runnable {
            if (isFinishing || isDestroyed) return@Runnable
            btnDiagTestListener.isEnabled = true
            cancelTestNotification()
            diagSelfTestStatusBanner.setBackgroundResource(R.drawable.bg_pill_disconnected)
            diagSelfTestStatusBanner.setTextColor(getColor(R.color.color_rose_text))
            diagSelfTestStatusBanner.text =
                getString(R.string.diag_self_test_timeout)
            if (!dbExecutor.isShutdown) {
                val connected = NotificationDiagnostics.isListenerTrulyConnected(applicationContext)
                dbExecutor.execute {
                    OfflineQueue.recordDiagnosticEvent(
                        context = applicationContext,
                        packageName = packageName,
                        appName = getString(R.string.diag_self_test_app_name),
                        outcome = NotificationDiagnostics.Outcome.FAILED,
                        reasonCode = "LISTENER_TEST_TIMEOUT",
                        detail = "Tidak menerima callback OS dalam 2.5s (connected=$connected)"
                    )
                    runOnUiThread {
                        if (!isFinishing && !isDestroyed) {
                            renderDiagnostics()
                        }
                    }
                }
            }
        }
        selfTestPendingTimeout = timeoutTask
        mainHandler.postDelayed(timeoutTask, 2500L)
    }

    private fun cancelTestNotification() {
        try {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(9901)
        } catch (_: Exception) {}
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
}
