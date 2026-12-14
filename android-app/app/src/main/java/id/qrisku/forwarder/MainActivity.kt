package id.qrisku.forwarder

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PersistableBundle
import android.provider.Settings
import android.text.Editable
import android.text.TextWatcher
import android.text.method.HideReturnsTransformationMethod
import android.text.method.PasswordTransformationMethod
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.SwitchCompat
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import com.google.android.material.bottomnavigation.BottomNavigationView
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.concurrent.thread

/**
 * Layar utama FALYZX Gateway.
 * Navigasi bawah 4 menu: Beranda, Pilih Aplikasi, Aktivitas, Pengaturan.
 * Pemeriksaan & perangkat (diagnostik) adalah sub-layar dari Pengaturan,
 * bukan menu utama. Mesin notifikasi/antrean/pengiriman tidak diubah di sini.
 */
class MainActivity : AppCompatActivity(), ConnectionMonitor.ConnectionListener {

    private lateinit var bottomNavigation: BottomNavigationView

    // Container 4 menu utama + 1 sub-layar pemeriksaan
    private lateinit var swipeRefreshHome: SwipeRefreshLayout
    private lateinit var tabActivityContainer: LinearLayout
    private lateinit var tabNotificationsContainer: ScrollView
    private lateinit var tabDiagnosticContainer: ScrollView
    private lateinit var tabSettingsContainer: ScrollView

    // Beranda Views (satu status besar + total hari ini + transaksi terakhir)
    private lateinit var homeGreetingText: TextView
    private lateinit var homeOnlineBadge: TextView
    private lateinit var homeStatusIcon: ImageView
    private lateinit var homeStatusTitle: TextView
    private lateinit var homeStatusDesc: TextView
    private lateinit var btnHomeFix: Button
    private lateinit var homeTodayAmount: TextView
    private lateinit var homeTodayDetail: TextView
    private lateinit var btnViewAllActivity: TextView
    private lateinit var homeRecentList: LinearLayout
    private lateinit var homeEmptyActivityText: TextView
    private lateinit var homeMonitoringValue: TextView
    private lateinit var homeServerValue: TextView
    private lateinit var homePermissionValue: TextView
    private lateinit var homeAppsValue: TextView
    private lateinit var homeLastSyncValue: TextView
    private lateinit var btnTestConnection: Button
    private lateinit var homeTestConnectionResult: TextView

    // Aksi teknis + log (tab Diagnostik, pindahan dari beranda)
    private lateinit var btnQuickFlush: Button
    private lateinit var btnQuickTest: Button
    private lateinit var btnQuickPing: Button
    private lateinit var btnToggleHomeLog: LinearLayout
    private lateinit var iconToggleHomeLog: ImageView
    private lateinit var btnClearLog: TextView
    private lateinit var homeLogView: TextView
    private lateinit var homeLogScrollView: ScrollView

    // Aktivitas Views
    private lateinit var swipeRefreshActivity: SwipeRefreshLayout
    private lateinit var activitySearchInput: EditText
    private lateinit var activityRecyclerView: RecyclerView
    private lateinit var activityEmptyState: LinearLayout
    private lateinit var chipFilterAll: Button
    private lateinit var chipFilterSuccess: Button
    private lateinit var chipFilterPending: Button
    private lateinit var chipFilterIgnored: Button
    private lateinit var activitySyncValue: TextView
    private lateinit var activitySyncPendingValue: TextView
    private lateinit var historyAdapter: NotificationHistoryAdapter
    private var currentStatusFilter = "ALL"
    private var currentSearchQuery = ""

    // Pilih Aplikasi Views
    private lateinit var whitelistModeSubtext: TextView
    private lateinit var btnPickInstalledApp: Button
    private lateinit var supportedAppsText: TextView
    private lateinit var whitelistPackagesContainer: LinearLayout
    private lateinit var btnRemoveAllApps: Button

    // Pemeriksaan & Perangkat Views (sub-layar)
    private lateinit var notifPermSubtext: TextView
    private lateinit var notifListenerConnSubtext: TextView
    private lateinit var notifBatterySubtext: TextView
    private lateinit var btnOpenNotifPerm: Button
    private lateinit var btnRebindService: Button
    private lateinit var btnOpenBatteryPerm: Button
    private lateinit var btnOemGuide: TextView
    private lateinit var btnOpenDiagnosticCenterMain: Button
    private lateinit var deviceModelText: TextView
    private lateinit var deviceOsText: TextView
    private lateinit var deviceRegBadge: TextView
    private lateinit var deviceIdText: TextView
    private lateinit var btnCopyDeviceId: Button
    private lateinit var deviceBatteryDetail: TextView
    private lateinit var deviceNetworkDetail: TextView
    private lateinit var deviceSyncDetail: TextView
    private lateinit var btnDiagBack: Button

    // Pengaturan Views
    private lateinit var settingsStoreName: TextView
    private lateinit var settingsEmail: TextView
    private lateinit var settingsKeyStatusBadge: TextView
    private lateinit var settingsLicenseKeyText: TextView
    private lateinit var btnToggleRevealLicenseKey: Button
    private lateinit var btnCopyLicenseKey: Button
    private lateinit var btnChangeApiKey: Button
    private lateinit var settingsUrlInput: EditText
    private lateinit var btnSaveServerUrl: Button
    private lateinit var rowSettingPaymentApps: LinearLayout
    private lateinit var rowSettingNotifPermission: LinearLayout
    private lateinit var switchKeepScreenOn: SwitchCompat
    private lateinit var rowSettingDiagnostics: LinearLayout
    private lateinit var settingsAppVersionText: TextView
    private lateinit var btnCheckAppUpdate: Button
    private lateinit var btnRevokeDevice: Button
    private lateinit var btnLogout: Button

    private var currentTab = 0
    private var isLicenseRevealed = false
    private var isHomeLogExpanded = false
    // Status terakhir yang dilaporkan heartbeat; berubah = kirim lagi.
    private var lastReportedPermission: Boolean? = null
    private var lastReportedMonitoredCount: Int? = null

    private val dbExecutor: ExecutorService = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private var searchDebounceRunnable: Runnable? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (Prefs.getLicense(this).isBlank()) {
            goToLogin()
            return
        }

        setContentView(R.layout.activity_main)

        bindViews()
        setupBottomNavigation()
        setupHomeTab()
        setupActivityTab()
        setupAppsTab()
        setupDiagnosticsTab()
        setupSettingsTab()

        ConnectionMonitor.register(applicationContext)
        ConnectionMonitor.addListener(this)

        ListenerLifecycleHelper.ensureBoundIfPermitted(this, forceManualRebind = false)
        HeartbeatWorker.schedulePeriodic(this)
        // Heartbeat saat app dibuka supaya perangkat langsung
        // tercatat/terlihat online di dashboard web.
        reportDeviceHeartbeat(force = true)
    }

    /**
     * Kirim heartbeat perangkat. Paksa kirim bila izin notifikasi
     * atau jumlah aplikasi dipantau berubah sejak laporan terakhir;
     * selain itu sendHeartbeat membatasi semenit sekali.
     */
    private fun reportDeviceHeartbeat(force: Boolean = false) {
        val permission = ListenerLifecycleHelper.isPermissionGranted(this)
        val monitoredCount = Prefs.getPackages(this).size
        val changed = permission != lastReportedPermission ||
            monitoredCount != lastReportedMonitoredCount
        lastReportedPermission = permission
        lastReportedMonitoredCount = monitoredCount
        NotificationDeliveryManager.sendHeartbeat(applicationContext, force = force || changed)
    }

    override fun onResume() {
        super.onResume()
        // Selalu sembunyikan key penuh kembali saat kembali ke layar Settings
        isLicenseRevealed = false
        ListenerLifecycleHelper.ensureBoundIfPermitted(this, forceManualRebind = false)
        reportDeviceHeartbeat()
        refreshAllData()
        // Hanya tab yang terlihat yang dimuat; tab lain dimuat saat dibuka.
        when (currentTab) {
            1 -> loadAppsTab()
            2 -> loadActivityHistory()
            3 -> loadSettingsTab()
            4 -> loadDiagnosticsTab()
        }
        applyKeepScreenOn(Prefs.isKeepScreenOn(this))
    }

    override fun onDestroy() {
        super.onDestroy()
        searchDebounceRunnable?.let { mainHandler.removeCallbacks(it) }
        dbExecutor.shutdown()
        ConnectionMonitor.removeListener(this)
    }

    private fun bindViews() {
        bottomNavigation = findViewById(R.id.bottomNavigation)

        swipeRefreshHome = findViewById(R.id.swipeRefreshHome)
        tabActivityContainer = findViewById(R.id.tabActivityContainer)
        tabNotificationsContainer = findViewById(R.id.tabNotificationsContainer)
        tabDiagnosticContainer = findViewById(R.id.tabDiagnosticContainer)
        tabSettingsContainer = findViewById(R.id.tabSettingsContainer)

        // Beranda
        homeGreetingText = findViewById(R.id.homeGreetingText)
        homeOnlineBadge = findViewById(R.id.homeOnlineBadge)
        homeStatusIcon = findViewById(R.id.homeStatusIcon)
        homeStatusTitle = findViewById(R.id.homeStatusTitle)
        homeStatusDesc = findViewById(R.id.homeStatusDesc)
        btnHomeFix = findViewById(R.id.btnHomeFix)
        homeTodayAmount = findViewById(R.id.homeTodayAmount)
        homeTodayDetail = findViewById(R.id.homeTodayDetail)
        btnViewAllActivity = findViewById(R.id.btnViewAllActivity)
        homeRecentList = findViewById(R.id.homeRecentList)
        homeEmptyActivityText = findViewById(R.id.homeEmptyActivityText)
        homeMonitoringValue = findViewById(R.id.homeMonitoringValue)
        homeServerValue = findViewById(R.id.homeServerValue)
        homePermissionValue = findViewById(R.id.homePermissionValue)
        homeAppsValue = findViewById(R.id.homeAppsValue)
        homeLastSyncValue = findViewById(R.id.homeLastSyncValue)
        btnTestConnection = findViewById(R.id.btnTestConnection)
        homeTestConnectionResult = findViewById(R.id.homeTestConnectionResult)

        // Aksi teknis + log (tab Diagnostik)
        btnQuickFlush = findViewById(R.id.btnQuickFlush)
        btnQuickTest = findViewById(R.id.btnQuickTest)
        btnQuickPing = findViewById(R.id.btnQuickPing)
        btnToggleHomeLog = findViewById(R.id.btnToggleHomeLog)
        iconToggleHomeLog = findViewById(R.id.iconToggleHomeLog)
        btnClearLog = findViewById(R.id.btnClearLog)
        homeLogView = findViewById(R.id.homeLogView)
        homeLogScrollView = findViewById(R.id.homeLogScrollView)

        // Riwayat Transaksi
        swipeRefreshActivity = findViewById(R.id.swipeRefreshActivity)
        activitySearchInput = findViewById(R.id.activitySearchInput)
        activityRecyclerView = findViewById(R.id.activityRecyclerView)
        activityEmptyState = findViewById(R.id.activityEmptyState)
        chipFilterAll = findViewById(R.id.chipFilterAll)
        chipFilterSuccess = findViewById(R.id.chipFilterSuccess)
        chipFilterPending = findViewById(R.id.chipFilterPending)
        chipFilterIgnored = findViewById(R.id.chipFilterIgnored)
        activitySyncValue = findViewById(R.id.activitySyncValue)
        activitySyncPendingValue = findViewById(R.id.activitySyncPendingValue)

        // Aplikasi Pembayaran
        whitelistModeSubtext = findViewById(R.id.whitelistModeSubtext)
        btnPickInstalledApp = findViewById(R.id.btnPickInstalledApp)
        supportedAppsText = findViewById(R.id.supportedAppsText)
        whitelistPackagesContainer = findViewById(R.id.whitelistPackagesContainer)
        btnRemoveAllApps = findViewById(R.id.btnRemoveAllApps)

        // Diagnostik & Perangkat
        notifPermSubtext = findViewById(R.id.notifPermSubtext)
        notifListenerConnSubtext = findViewById(R.id.notifListenerConnSubtext)
        notifBatterySubtext = findViewById(R.id.notifBatterySubtext)
        btnOpenNotifPerm = findViewById(R.id.btnOpenNotifPerm)
        btnRebindService = findViewById(R.id.btnRebindService)
        btnOpenBatteryPerm = findViewById(R.id.btnOpenBatteryPerm)
        btnOemGuide = findViewById(R.id.btnOemGuide)
        btnOpenDiagnosticCenterMain = findViewById(R.id.btnOpenDiagnosticCenterMain)
        deviceModelText = findViewById(R.id.deviceModelText)
        deviceOsText = findViewById(R.id.deviceOsText)
        deviceRegBadge = findViewById(R.id.deviceRegBadge)
        deviceIdText = findViewById(R.id.deviceIdText)
        btnCopyDeviceId = findViewById(R.id.btnCopyDeviceId)
        deviceBatteryDetail = findViewById(R.id.deviceBatteryDetail)
        deviceNetworkDetail = findViewById(R.id.deviceNetworkDetail)
        deviceSyncDetail = findViewById(R.id.deviceSyncDetail)
        btnDiagBack = findViewById(R.id.btnDiagBack)

        // Pengaturan
        settingsStoreName = findViewById(R.id.settingsStoreName)
        settingsEmail = findViewById(R.id.settingsEmail)
        settingsKeyStatusBadge = findViewById(R.id.settingsKeyStatusBadge)
        settingsLicenseKeyText = findViewById(R.id.settingsLicenseKeyText)
        btnToggleRevealLicenseKey = findViewById(R.id.btnToggleRevealLicenseKey)
        btnCopyLicenseKey = findViewById(R.id.btnCopyLicenseKey)
        btnChangeApiKey = findViewById(R.id.btnChangeApiKey)
        settingsUrlInput = findViewById(R.id.settingsUrlInput)
        btnSaveServerUrl = findViewById(R.id.btnSaveServerUrl)
        rowSettingPaymentApps = findViewById(R.id.rowSettingPaymentApps)
        rowSettingNotifPermission = findViewById(R.id.rowSettingNotifPermission)
        switchKeepScreenOn = findViewById(R.id.switchKeepScreenOn)
        rowSettingDiagnostics = findViewById(R.id.rowSettingDiagnostics)
        settingsAppVersionText = findViewById(R.id.settingsAppVersionText)
        btnCheckAppUpdate = findViewById(R.id.btnCheckAppUpdate)
        btnRevokeDevice = findViewById(R.id.btnRevokeDevice)
        btnLogout = findViewById(R.id.btnLogout)
    }

    // ──────────────── BOTTOM NAVIGATION ────────────────

    private fun setupBottomNavigation() {
        bottomNavigation.setOnItemSelectedListener { item ->
            when (item.itemId) {
                R.id.nav_home -> {
                    showTab(0)
                    refreshAllData()
                    true
                }
                R.id.nav_notifications -> {
                    showTab(1)
                    loadAppsTab()
                    true
                }
                R.id.nav_activity -> {
                    showTab(2)
                    loadActivityHistory()
                    true
                }
                R.id.nav_settings -> {
                    showTab(3)
                    isLicenseRevealed = false
                    loadSettingsTab()
                    true
                }
                else -> false
            }
        }
    }

    private fun showTab(index: Int) {
        currentTab = index
        // Indeks: 0 Beranda, 1 Pilih Aplikasi, 2 Aktivitas,
        // 3 Pengaturan, 4 Pemeriksaan & perangkat (sub-layar).
        val tabs = listOf(
            swipeRefreshHome,
            tabNotificationsContainer,
            tabActivityContainer,
            tabSettingsContainer,
            tabDiagnosticContainer
        )
        tabs.forEachIndexed { idx, view ->
            view.animate().cancel()
            if (idx == index) {
                if (view.visibility != View.VISIBLE) {
                    view.alpha = 0f
                    view.visibility = View.VISIBLE
                    view.animate().alpha(1f).setDuration(120L).start()
                }
            } else {
                view.visibility = View.GONE
            }
        }
    }

    // ──────────────── BERANDA CONTROLLER ────────────────

    private fun setupHomeTab() {
        swipeRefreshHome.setOnRefreshListener {
            refreshAllData()
            swipeRefreshHome.isRefreshing = false
        }

        btnQuickFlush.setOnClickListener {
            btnQuickFlush.isEnabled = false
            if (dbExecutor.isShutdown) {
                btnQuickFlush.isEnabled = true
                return@setOnClickListener
            }
            dbExecutor.execute {
                val activeHash = QueueIdentity.keyHash(Prefs.getLicense(applicationContext))
                val count = OfflineQueue.countForKey(applicationContext, activeHash)
                if (count == 0) {
                    runOnUiThread {
                        if (isFinishing || isDestroyed) return@runOnUiThread
                        btnQuickFlush.isEnabled = true
                        toast(getString(R.string.toast_queue_clean))
                    }
                    return@execute
                }
                runOnUiThread {
                    if (isFinishing || isDestroyed) return@runOnUiThread
                    toast(getString(R.string.toast_queue_sending, count))
                }
                OfflineQueue.requeueAllFailed(applicationContext, activeHash)
                val summary = NotificationDeliveryManager.flushPendingQueue(
                    applicationContext, limit = 30, force = true
                )
                runOnUiThread {
                    if (isFinishing || isDestroyed) return@runOnUiThread
                    btnQuickFlush.isEnabled = true
                    refreshAllData()
                    val msg = when {
                        summary.pausedByAuthError -> getString(R.string.toast_queue_auth_failed)
                        summary.savedCount > 0 -> getString(R.string.toast_queue_saved, summary.savedCount, summary.attempted)
                        summary.otherKeyCount > 0 -> getString(
                            R.string.toast_queue_other_key, summary.otherKeyCount
                        )
                        else -> getString(R.string.toast_queue_failed, summary.lastMessage)
                    }
                    toast(msg)
                }
            }
        }

        btnQuickTest.setOnClickListener { showQueueAttentionDialog() }

        btnQuickPing.setOnClickListener {
            btnQuickPing.isEnabled = false
            ConnectionMonitor.pingServer(this) { ms, ok ->
                runOnUiThread {
                    btnQuickPing.isEnabled = true
                    refreshAllData()
                    toast(
                        if (ok) getString(R.string.toast_ping_ok, ms)
                        else getString(R.string.toast_ping_failed)
                    )
                }
            }
        }

        btnViewAllActivity.setOnClickListener {
            bottomNavigation.selectedItemId = R.id.nav_activity
        }

        btnTestConnection.setOnClickListener {
            btnTestConnection.isEnabled = false
            homeTestConnectionResult.visibility = View.VISIBLE
            homeTestConnectionResult.text = getString(R.string.test_connection_running)
            homeTestConnectionResult.setTextColor(getColor(R.color.color_text_secondary))
            // Tes nyata ke server yang sama dengan pengiriman
            // pembayaran (ConnectionMonitor.pingServer), bukan
            // sekadar memeriksa internet HP.
            ConnectionMonitor.pingServer(this) { ms, ok ->
                runOnUiThread {
                    if (isFinishing || isDestroyed) return@runOnUiThread
                    btnTestConnection.isEnabled = true
                    if (ok) {
                        homeTestConnectionResult.text =
                            getString(R.string.test_connection_ok, ms)
                        homeTestConnectionResult.setTextColor(
                            getColor(R.color.color_emerald_text)
                        )
                    } else {
                        homeTestConnectionResult.text =
                            getString(R.string.test_connection_failed)
                        homeTestConnectionResult.setTextColor(
                            getColor(R.color.color_rose_text)
                        )
                    }
                    refreshAllData()
                }
            }
        }

        btnToggleHomeLog.setOnClickListener {
            isHomeLogExpanded = !isHomeLogExpanded
            homeLogScrollView.visibility = if (isHomeLogExpanded) View.VISIBLE else View.GONE
            btnClearLog.visibility = if (isHomeLogExpanded) View.VISIBLE else View.GONE
            iconToggleHomeLog.animate().rotation(if (isHomeLogExpanded) 90f else 0f).setDuration(140L).start()
        }

        btnClearLog.setOnClickListener {
            Prefs.clearLog(this)
            renderLog()
            toast(getString(R.string.toast_log_cleared))
        }
    }

    /**
     * Beranda: satu status besar. Masalah paling penting ditampilkan dulu,
     * dengan satu tombol untuk memperbaikinya. Di bawahnya total hari ini
     * dan transaksi terakhir dari riwayat lokal (baca saja).
     */
    private fun refreshAllData() {
        val store = Prefs.getStoreName(this).ifBlank { getString(R.string.merchant_default) }
        homeGreetingText.text = getString(R.string.home_greeting, store)
        renderLog()

        if (dbExecutor.isShutdown) return
        dbExecutor.execute {
            val snap = NotificationDiagnostics.getSnapshot(applicationContext)
            val metrics = OfflineQueue.getTodayMetricsBreakdown(applicationContext)
            val history = OfflineQueue.getNotificationHistory(applicationContext, limit = 4)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                renderHomeStatus(snap)
                renderHomeStatusDetail(snap)
                renderHomeToday(metrics.matchedAmountToday, metrics.totalToday, metrics.pendingCount)
                renderRecentActivity(history)
            }
        }
    }

    private fun renderHomeStatus(snap: NotificationDiagnostics.Snapshot) {
        // Prioritas: izin notifikasi, layanan tersambung, aplikasi dipantau,
        // API key, koneksi server, terakhir penghemat baterai.
        val issue: Triple<Int, Int, () -> Unit>? = when {
            !snap.permissionEnabled -> Triple(
                R.string.home_issue_permission_desc,
                R.string.home_fix_permission
            ) { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
            !snap.listenerConnected -> Triple(
                R.string.home_issue_listener_desc,
                R.string.home_fix_listener
            ) { startActivity(Intent(this, DiagnosticActivity::class.java)) }
            snap.monitoredCount == 0 -> Triple(
                R.string.home_issue_apps_desc,
                R.string.home_fix_apps
            ) { bottomNavigation.selectedItemId = R.id.nav_notifications }
            !snap.sessionValid && snap.apiKeyConfigured -> Triple(
                R.string.home_issue_api_key_desc,
                R.string.home_fix_api_key
            ) { bottomNavigation.selectedItemId = R.id.nav_settings }
            !snap.serverConnected -> Triple(
                R.string.home_issue_server_desc,
                R.string.home_fix_server
            ) {
                ConnectionMonitor.pingServer(this) { _, _ ->
                    runOnUiThread { refreshAllData() }
                }
            }
            !snap.batteryOptimizedIgnored -> Triple(
                R.string.home_issue_battery_desc,
                R.string.home_fix_battery
            ) { requestIgnoreBatteryOptimizations() }
            else -> null
        }

        if (issue == null) {
            homeStatusTitle.text = getString(R.string.home_ready_title)
            homeStatusDesc.text = getString(R.string.home_ready_desc)
            homeStatusIcon.setImageResource(R.drawable.ic_check_circle)
            homeStatusIcon.setColorFilter(getColor(R.color.color_emerald_text))
            btnHomeFix.visibility = View.GONE
            applyStatusPill(
                homeOnlineBadge, getString(R.string.status_connected),
                R.drawable.bg_pill_connected, R.color.color_emerald_text
            )
        } else {
            homeStatusTitle.text = getString(R.string.home_issue_title)
            homeStatusDesc.text = getString(issue.first)
            homeStatusIcon.setImageResource(R.drawable.ic_alert_triangle)
            homeStatusIcon.setColorFilter(getColor(R.color.color_amber_text))
            btnHomeFix.text = getString(issue.second)
            btnHomeFix.visibility = View.VISIBLE
            btnHomeFix.setOnClickListener { issue.third() }
            applyStatusPill(
                homeOnlineBadge, getString(R.string.status_not_connected),
                R.drawable.bg_pill_pending, R.color.color_amber_text
            )
        }
    }

    /**
     * Rincian status di Beranda, semua dari snapshot nyata:
     * pemantauan, koneksi server, izin notifikasi, jumlah aplikasi
     * dipantau, dan sinkronisasi terakhir.
     */
    private fun renderHomeStatusDetail(snap: NotificationDiagnostics.Snapshot) {
        val okColor = getColor(R.color.color_emerald_text)
        val warnColor = getColor(R.color.color_amber_text)
        val errColor = getColor(R.color.color_rose_text)

        when {
            snap.permissionEnabled && snap.listenerConnected -> {
                homeMonitoringValue.text = getString(R.string.home_monitoring_on)
                homeMonitoringValue.setTextColor(okColor)
            }
            snap.permissionEnabled -> {
                homeMonitoringValue.text = getString(R.string.home_monitoring_waiting)
                homeMonitoringValue.setTextColor(warnColor)
            }
            else -> {
                homeMonitoringValue.text = getString(R.string.home_monitoring_off)
                homeMonitoringValue.setTextColor(errColor)
            }
        }

        if (snap.serverConnected) {
            homeServerValue.text = if (snap.lastPingMs >= 0L) {
                getString(R.string.home_server_on_ms, snap.lastPingMs)
            } else {
                getString(R.string.home_server_on)
            }
            homeServerValue.setTextColor(okColor)
        } else {
            homeServerValue.text = getString(R.string.home_server_off)
            homeServerValue.setTextColor(warnColor)
        }

        if (snap.permissionEnabled) {
            homePermissionValue.text = getString(R.string.home_permission_on)
            homePermissionValue.setTextColor(okColor)
        } else {
            homePermissionValue.text = getString(R.string.home_permission_off)
            homePermissionValue.setTextColor(errColor)
        }

        if (snap.monitoredCount > 0) {
            homeAppsValue.text = getString(R.string.home_apps_count, snap.monitoredCount)
            homeAppsValue.setTextColor(getColor(R.color.color_text_primary))
        } else {
            homeAppsValue.text = getString(R.string.home_apps_none)
            homeAppsValue.setTextColor(warnColor)
        }

        homeLastSyncValue.text = when {
            snap.lastSyncAtMs <= 0L -> getString(R.string.home_sync_never)
            snap.pendingQueueCount > 0 -> getString(
                R.string.home_sync_at_pending,
                formatSyncTime(snap.lastSyncAtMs),
                snap.pendingQueueCount
            )
            else -> getString(R.string.home_sync_at, formatSyncTime(snap.lastSyncAtMs))
        }
        homeLastSyncValue.setTextColor(
            if (snap.pendingQueueCount > 0) warnColor
            else getColor(R.color.color_text_primary)
        )
    }

    private fun formatSyncTime(ms: Long): String {
        return SimpleDateFormat("dd MMM yyyy, HH:mm", Locale("id", "ID")).format(Date(ms))
    }

    private fun renderHomeToday(todayAmount: Long, totalToday: Int, pendingCount: Int) {
        if (totalToday == 0 && todayAmount <= 0L) {
            homeTodayAmount.text = getString(R.string.home_today_empty)
            homeTodayDetail.text = getString(R.string.home_today_empty_detail)
            return
        }
        homeTodayAmount.text = TransactionUiFormatter.formatRupiah(
            this, todayAmount, getString(R.string.home_today_empty)
        )
        homeTodayDetail.text = if (pendingCount > 0) {
            getString(R.string.home_today_detail_pending, totalToday, pendingCount)
        } else {
            getString(R.string.home_today_detail, totalToday)
        }
    }

    private fun applyStatusPill(badge: TextView, label: String, bgRes: Int, colorRes: Int) {
        badge.text = label
        badge.setBackgroundResource(bgRes)
        badge.setTextColor(getColor(colorRes))
    }

    private fun loadRecentActivity() {
        if (dbExecutor.isShutdown) return
        dbExecutor.execute {
            val history = OfflineQueue.getNotificationHistory(applicationContext, limit = 4)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                renderRecentActivity(history)
            }
        }
    }

    private fun renderRecentActivity(history: List<NotificationHistoryItem>) {
        homeRecentList.removeAllViews()

        if (history.isEmpty()) {
            homeEmptyActivityText.visibility = View.VISIBLE
            homeRecentList.addView(homeEmptyActivityText)
            return
        }

        homeEmptyActivityText.visibility = View.GONE
        val inflater = LayoutInflater.from(this)
        for (item in history) {
            val itemView = inflater.inflate(R.layout.item_notification_history, homeRecentList, false)
            TransactionUiFormatter.bindHistoryCard(itemView, item, timePattern = "HH:mm")
            itemView.setOnClickListener { TransactionUiFormatter.showDetailDialog(this, item) }
            homeRecentList.addView(itemView)
        }
    }

    private fun renderLog() {
        val log = Prefs.getLog(this)
        homeLogView.text = if (log.isBlank()) getString(R.string.log_empty) else log
        homeLogScrollView.post { homeLogScrollView.fullScroll(ScrollView.FOCUS_UP) }
    }

    // ──────────────── AKTIVITAS CONTROLLER ────────────────

    private fun setupActivityTab() {
        historyAdapter = NotificationHistoryAdapter { item ->
            TransactionUiFormatter.showDetailDialog(this, item)
        }

        activityRecyclerView.layoutManager = LinearLayoutManager(this)
        activityRecyclerView.adapter = historyAdapter

        swipeRefreshActivity.setOnRefreshListener {
            loadActivityHistory()
            swipeRefreshActivity.isRefreshing = false
        }

        activitySearchInput.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                currentSearchQuery = s?.toString() ?: ""
                searchDebounceRunnable?.let { mainHandler.removeCallbacks(it) }
                val runnable = Runnable { loadActivityHistory() }
                searchDebounceRunnable = runnable
                mainHandler.postDelayed(runnable, 250L)
            }
            override fun afterTextChanged(s: Editable?) {}
        })

        chipFilterAll.setOnClickListener { setStatusFilter("ALL") }
        chipFilterSuccess.setOnClickListener { setStatusFilter("SUCCESS") }
        chipFilterPending.setOnClickListener { setStatusFilter("PENDING") }
        chipFilterIgnored.setOnClickListener { setStatusFilter("FAILED") }
    }

    private fun setStatusFilter(filter: String) {
        currentStatusFilter = filter
        val activeColor = getColor(R.color.color_button_primary_text)
        val inactiveColor = getColor(R.color.color_text_secondary)

        val chipMappings = listOf(
            chipFilterAll to "ALL",
            chipFilterSuccess to "SUCCESS",
            chipFilterPending to "PENDING",
            chipFilterIgnored to "FAILED"
        )
        for ((chip, key) in chipMappings) {
            val selected = filter == key
            chip.setBackgroundResource(if (selected) R.drawable.bg_button_primary else R.drawable.bg_button_outline)
            chip.setTextColor(if (selected) activeColor else inactiveColor)
        }

        loadActivityHistory()
    }

    private fun loadActivityHistory() {
        if (dbExecutor.isShutdown) return
        val querySnapshot = currentSearchQuery
        val filterSnapshot = currentStatusFilter
        dbExecutor.execute {
            val results = OfflineQueue.searchAndFilterHistory(
                context = applicationContext,
                query = querySnapshot,
                statusFilter = filterSnapshot,
                dateFilter = "ALL",
                limit = 100
            )
            val snap = NotificationDiagnostics.getSnapshot(applicationContext)

            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                renderActivitySync(snap)
                historyAdapter.submitList(results)
                if (results.isEmpty()) {
                    activityEmptyState.visibility = View.VISIBLE
                    activityRecyclerView.visibility = View.GONE
                } else {
                    activityEmptyState.visibility = View.GONE
                    activityRecyclerView.visibility = View.VISIBLE
                }
            }
        }
    }

    /**
     * Status sinkronisasi di Aktivitas: kapan terakhir terkirim ke
     * server dan berapa yang masih menunggu di antrean HP ini.
     * Error sinkronisasi tidak menghapus data — item menunggu tetap
     * tersimpan dan dikirim otomatis (antrean offline existing).
     */
    private fun renderActivitySync(snap: NotificationDiagnostics.Snapshot) {
        activitySyncValue.text = if (snap.lastSyncAtMs > 0L) {
            getString(R.string.activity_sync_summary, formatSyncTime(snap.lastSyncAtMs))
        } else {
            getString(R.string.activity_sync_never)
        }
        if (snap.pendingQueueCount > 0) {
            activitySyncPendingValue.text =
                getString(R.string.activity_sync_pending, snap.pendingQueueCount)
            activitySyncPendingValue.setTextColor(getColor(R.color.color_amber_text))
        } else {
            activitySyncPendingValue.text = getString(R.string.activity_sync_clean)
            activitySyncPendingValue.setTextColor(getColor(R.color.color_emerald_text))
        }
    }

    // ──────────────── MENU PILIH APLIKASI CONTROLLER ────────────────

    private fun setupAppsTab() {
        btnPickInstalledApp.setOnClickListener { showInstalledAppsPickerDialog() }
        // Daftar didukung hanya informasi nama; tidak ada tombol/
        // centang di sini dan tidak pernah mengaktifkan pemantauan.
        supportedAppsText.text =
            SupportedPaymentApps.displayNames.joinToString("\n") { "•  $it" }
        btnRemoveAllApps.setOnClickListener { showRemoveAllAppsConfirmation() }
    }

    private fun showRemoveAllAppsConfirmation() {
        if (Prefs.getPackages(this).isEmpty()) {
            toast(getString(R.string.apps_empty))
            return
        }
        AlertDialog.Builder(this)
            .setTitle(R.string.apps_remove_all_title)
            .setMessage(R.string.apps_remove_all_message)
            .setNegativeButton(R.string.action_cancel, null)
            .setPositiveButton(R.string.apps_remove_all_confirm) { _, _ ->
                // Simpan daftar kosong secara permanen. Yang dihapus
                // tidak kembali lewat default/cache/backend: tidak
                // ada jalur yang mengisi ulang daftar ini.
                Prefs.setPackagesList(this, emptyList())
                renderWhitelistPackages()
                updateWhitelistModeText()
                reportDeviceHeartbeat()
                toast(getString(R.string.toast_apps_cleared))
            }
            .show()
    }

    private fun loadAppsTab() {
        updateWhitelistModeText()
        renderWhitelistPackages()
    }

    private fun updateWhitelistModeText() {
        val count = Prefs.getPackages(this).size
        whitelistModeSubtext.text = if (count == 0) {
            getString(R.string.apps_empty)
        } else {
            getString(R.string.apps_mode_on, count)
        }
        whitelistModeSubtext.setTextColor(
            getColor(if (count == 0) R.color.color_amber_text else R.color.color_text_secondary)
        )
        btnRemoveAllApps.visibility = if (count == 0) View.GONE else View.VISIBLE
    }

    private fun renderWhitelistPackages() {
        // Lookup PackageManager per baris di thread latar.
        if (dbExecutor.isShutdown) return
        dbExecutor.execute {
            val entries = WhitelistManager.getWhitelistedEntries(applicationContext)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                renderWhitelistEntries(entries)
            }
        }
    }

    @SuppressLint("SetTextI18n")
    private fun renderWhitelistEntries(entries: List<InstalledAppEntry>) {
        whitelistPackagesContainer.removeAllViews()

        if (entries.isEmpty()) {
            val emptyTv = TextView(this).apply {
                text = getString(R.string.apps_empty)
                textSize = 12f
                setTextColor(getColor(R.color.color_amber_text))
                setPadding(12, 24, 12, 24)
            }
            whitelistPackagesContainer.addView(emptyTv)
            return
        }

        val density = resources.displayMetrics.density
        entries.forEachIndexed { index, entry ->
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
                setPadding(4, (10 * density).toInt(), 4, (10 * density).toInt())
            }

            val textCol = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            }

            val statusSuffix = getString(if (entry.isInstalled) R.string.app_installed else R.string.app_not_installed)
            val nameTv = TextView(this).apply {
                text = getString(R.string.app_row_title, entry.appName, statusSuffix)
                textSize = 13f
                setTypeface(null, Typeface.BOLD)
                setTextColor(
                    getColor(
                        if (entry.isInstalled) R.color.color_text_primary else R.color.color_amber_text
                    )
                )
            }

            val pkgTv = TextView(this).apply {
                text = entry.packageName
                textSize = 11f
                typeface = Typeface.MONOSPACE
                setTextColor(getColor(R.color.color_text_muted))
            }

            textCol.addView(nameTv)
            textCol.addView(pkgTv)

            val btnSize = (48 * density).toInt()
            val iconPad = (10 * density).toInt()
            val btnRemove = ImageView(this).apply {
                setImageResource(R.drawable.ic_trash)
                setColorFilter(getColor(R.color.color_rose_text))
                setBackgroundResource(R.drawable.bg_button_outline)
                contentDescription = getString(R.string.cd_remove_app, entry.appName)
                setPadding(iconPad, iconPad, iconPad, iconPad)
                layoutParams = LinearLayout.LayoutParams(btnSize, btnSize).apply {
                    marginStart = (10 * density).toInt()
                }
                setOnClickListener {
                    // Penghapusan langsung menonaktifkan: listener
                    // membaca daftar tersimpan pada setiap notifikasi.
                    Prefs.removePackage(this@MainActivity, entry.packageName)
                    renderWhitelistPackages()
                    updateWhitelistModeText()
                    reportDeviceHeartbeat()
                    toast(getString(R.string.toast_app_removed, entry.appName))
                }
            }

            row.addView(textCol)
            row.addView(btnRemove)
            whitelistPackagesContainer.addView(row)

            if (index < entries.lastIndex) {
                val divider = View(this).apply {
                    layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 1)
                    setBackgroundColor(getColor(R.color.color_stroke))
                }
                whitelistPackagesContainer.addView(divider)
            }
        }
    }

    /**
     * Pemilih aplikasi terpasang dengan draf pilihan.
     *
     * Centang hanya mengubah draf di dialog. Pilihan baru berlaku
     * dan tersimpan permanen setelah "Simpan pilihan" ditekan;
     * "Batal"/menutup dialog membuang draf dan pilihan tersimpan
     * sebelumnya tetap berlaku. Gagal memuat daftar aplikasi tidak
     * mengubah pilihan apa pun (apalagi mengaktifkan semua).
     */
    private fun showInstalledAppsPickerDialog() {
        val dialogView = LayoutInflater.from(this).inflate(R.layout.dialog_app_picker, null)
        val searchInput: EditText = dialogView.findViewById(R.id.pickerSearchInput)
        val listView: ListView = dialogView.findViewById(R.id.pickerAppsListView)
        val btnClose: Button = dialogView.findViewById(R.id.btnClosePicker)
        val btnSave: Button = dialogView.findViewById(R.id.btnSavePicker)
        val selectedCountText: TextView = dialogView.findViewById(R.id.pickerSelectedCount)

        // Draf dimulai persis dari pilihan tersimpan (kosong bila
        // belum pernah memilih). Tidak ada tambahan otomatis.
        var draft: List<String> = Prefs.getPackages(this)
        fun renderSelectedCount() {
            selectedCountText.text = getString(R.string.picker_selected_count, draft.size)
        }
        renderSelectedCount()

        // Daftar aplikasi terpasang dimuat di thread latar; dialog
        // tampil dulu agar HP kasir kelas bawah tidak macet.
        val allApps = mutableListOf<InstalledAppEntry>()
        val filtered = mutableListOf<InstalledAppEntry>()
        searchInput.isEnabled = false
        btnSave.isEnabled = false
        searchInput.hint = getString(R.string.picker_loading)

        val dialog = AlertDialog.Builder(this)
            .setView(dialogView)
            .create()

        val adapter = object : ArrayAdapter<InstalledAppEntry>(this, 0, filtered) {
            @SuppressLint("SetTextI18n")
            override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
                val container = (convertView as? LinearLayout) ?: LinearLayout(context).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = android.view.Gravity.CENTER_VERTICAL
                    setPadding(12, 16, 12, 16)

                    val col = LinearLayout(context).apply {
                        orientation = LinearLayout.VERTICAL
                        layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                        tag = "col"
                    }
                    val title = TextView(context).apply {
                        textSize = 13f
                        setTypeface(null, Typeface.BOLD)
                        setTextColor(getColor(R.color.color_text_primary))
                        tag = "title"
                    }
                    val sub = TextView(context).apply {
                        textSize = 11f
                        typeface = Typeface.MONOSPACE
                        setTextColor(getColor(R.color.color_text_muted))
                        tag = "sub"
                    }
                    col.addView(title)
                    col.addView(sub)

                    val cb = CheckBox(context).apply {
                        isFocusable = false
                        isClickable = false
                        tag = "cb"
                    }

                    addView(col)
                    addView(cb)
                }

                val item = filtered[position]
                val titleTv = container.findViewWithTag<TextView>("title")
                val subTv = container.findViewWithTag<TextView>("sub")
                val cb = container.findViewWithTag<CheckBox>("cb")

                titleTv.text = when {
                    !item.isInstalled -> getString(R.string.picker_title_not_installed, item.appName)
                    item.isLikelyFinancial -> getString(R.string.picker_title_financial, item.appName)
                    else -> item.appName
                }
                subTv.text = item.packageName
                cb.isChecked = draft.any { it.equals(item.packageName, ignoreCase = true) }

                container.setOnClickListener {
                    // Hanya draf yang berubah; belum tersimpan.
                    draft = WhitelistMatcher.togglePackage(draft, item.packageName)
                    cb.isChecked = draft.any {
                        it.equals(item.packageName, ignoreCase = true)
                    }
                    renderSelectedCount()
                }
                return container
            }
        }

        listView.adapter = adapter

        searchInput.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                val q = s?.toString()?.trim()?.lowercase() ?: ""
                filtered.clear()
                if (q.isEmpty()) {
                    filtered.addAll(allApps)
                } else {
                    filtered.addAll(
                        allApps.filter {
                            it.appName.lowercase().contains(q) || it.packageName.lowercase().contains(q)
                        }
                    )
                }
                adapter.notifyDataSetChanged()
            }
            override fun afterTextChanged(s: Editable?) {}
        })

        btnClose.setOnClickListener {
            dialog.dismiss()
            toast(getString(R.string.toast_picker_cancelled))
        }

        btnSave.setOnClickListener {
            // Simpan permanen (commit sinkron di Prefs). Aplikasi
            // yang dicentang hilang dari draf benar-benar berhenti
            // dipantau; yang tidak dicentang tidak pernah ditambah.
            val saved = WhitelistMatcher.normalizeSelection(draft)
            Prefs.setPackagesList(this, saved)
            dialog.dismiss()
            renderWhitelistPackages()
            updateWhitelistModeText()
            reportDeviceHeartbeat()
            toast(
                if (saved.isEmpty()) getString(R.string.toast_apps_saved_empty)
                else getString(R.string.toast_apps_saved, saved.size)
            )
        }

        dialog.show()
        if (!dbExecutor.isShutdown) {
            dbExecutor.execute {
                val loaded = try {
                    WhitelistManager.getInstalledAppsForPicker(applicationContext)
                } catch (_: Exception) {
                    null
                }
                runOnUiThread {
                    if (isFinishing || isDestroyed || !dialog.isShowing) {
                        return@runOnUiThread
                    }
                    if (loaded == null) {
                        // Gagal muat: pilihan tersimpan tidak berubah.
                        searchInput.hint = getString(R.string.picker_load_failed)
                        toast(getString(R.string.picker_load_failed))
                        return@runOnUiThread
                    }
                    allApps.clear()
                    allApps.addAll(loaded)
                    filtered.clear()
                    filtered.addAll(loaded)
                    searchInput.isEnabled = true
                    btnSave.isEnabled = true
                    searchInput.hint = getString(R.string.picker_cari_nama_atau_package)
                    adapter.notifyDataSetChanged()
                }
            }
        }
    }

    // ──────────────── SUB-LAYAR PEMERIKSAAN & PERANGKAT ────────────────

    private fun setupDiagnosticsTab() {
        btnDiagBack.setOnClickListener {
            bottomNavigation.selectedItemId = R.id.nav_settings
        }

        btnOpenNotifPerm.setOnClickListener {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }

        btnRebindService.setOnClickListener {
            if (!ListenerLifecycleHelper.isPermissionGranted(this)) {
                toast(getString(R.string.toast_permission_needed))
                startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
                return@setOnClickListener
            }
            val requested = ListenerLifecycleHelper.ensureBoundIfPermitted(this, forceManualRebind = true)
            loadDiagnosticsTab()
            toast(
                getString(
                    if (requested) R.string.toast_rebind_sent
                    else R.string.toast_rebind_failed
                )
            )
        }

        btnOpenBatteryPerm.setOnClickListener { requestIgnoreBatteryOptimizations() }

        btnOemGuide.setOnClickListener { showOemBackgroundTransparencyDialog() }

        btnOpenDiagnosticCenterMain.setOnClickListener {
            startActivity(Intent(this, DiagnosticActivity::class.java))
        }

        btnCopyDeviceId.setOnClickListener {
            val id = DeviceManager.getDeviceId(this)
            copyToClipboard("Device ID", id)
            toast(getString(R.string.toast_device_id_copied))
        }
    }

    @SuppressLint("SetTextI18n")
    private fun loadDiagnosticsTab() {
        // Perangkat info (non-DB)
        deviceModelText.text = DeviceManager.getDeviceName()
        deviceOsText.text = DeviceManager.getOsVersion()
        val deviceId = DeviceManager.getDeviceId(this)
        deviceIdText.text = if (deviceId.length > 12) {
            deviceId.take(8) + "••••••••" + deviceId.takeLast(4)
        } else {
            deviceId
        }

        if (Prefs.isDeviceRegistered(this)) {
            applyStatusPill(deviceRegBadge, getString(R.string.device_registered), R.drawable.bg_pill_connected, R.color.color_emerald_text)
        } else {
            applyStatusPill(deviceRegBadge, getString(R.string.device_not_synced), R.drawable.bg_pill_pending, R.color.color_amber_text)
        }

        // Status sinkronisasi perangkat dari heartbeat terakhir,
        // apa adanya dari server (tercatat / belum aktif / diputuskan).
        val heartbeatMs = Prefs.getLastHeartbeatMs(this)
        val heartbeatTime = if (heartbeatMs > 0) {
            java.text.SimpleDateFormat("HH:mm", java.util.Locale("id", "ID"))
                .format(java.util.Date(heartbeatMs))
        } else {
            ""
        }
        deviceSyncDetail.text = when (Prefs.getLastHeartbeatStatus(this)) {
            "recorded" -> getString(R.string.device_sync_recorded, heartbeatTime)
            "not_recorded_migration_pending" ->
                getString(R.string.device_sync_migration_pending, heartbeatTime)
            "not_recorded" -> getString(R.string.device_sync_not_recorded, heartbeatTime)
            "revoked" -> getString(R.string.device_sync_revoked)
            else -> getString(R.string.device_sync_never)
        }

        val (battery, charging) = DeviceManager.getBatteryInfo(this)
        deviceBatteryDetail.text = if (battery >= 0) getString(R.string.battery_detail, battery, getString(if (charging) R.string.battery_charging else R.string.battery_label)) else getString(R.string.battery_unknown)
        deviceNetworkDetail.text = DeviceManager.getNetworkType(this)

        if (dbExecutor.isShutdown) return
        dbExecutor.execute {
            val snap = NotificationDiagnostics.getSnapshot(applicationContext)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread

                if (snap.permissionEnabled) {
                    notifPermSubtext.text = getString(R.string.diag_permission_on)
                    notifPermSubtext.setTextColor(getColor(R.color.color_emerald_text))
                    btnOpenNotifPerm.text = getString(R.string.status_active)
                } else {
                    notifPermSubtext.text = getString(R.string.diag_permission_off)
                    notifPermSubtext.setTextColor(getColor(R.color.color_rose_text))
                    btnOpenNotifPerm.text = getString(R.string.action_open_permission)
                }

                when {
                    snap.listenerConnected -> {
                        notifListenerConnSubtext.text = getString(R.string.diag_listener_on)
                        notifListenerConnSubtext.setTextColor(getColor(R.color.color_emerald_text))
                    }
                    snap.permissionEnabled -> {
                        notifListenerConnSubtext.text = getString(R.string.diag_listener_waiting)
                        notifListenerConnSubtext.setTextColor(getColor(R.color.color_amber_text))
                    }
                    else -> {
                        notifListenerConnSubtext.text = getString(R.string.diag_listener_off)
                        notifListenerConnSubtext.setTextColor(getColor(R.color.color_rose_text))
                    }
                }

                if (snap.batteryOptimizedIgnored) {
                    notifBatterySubtext.text = getString(R.string.diag_battery_ok)
                    notifBatterySubtext.setTextColor(getColor(R.color.color_emerald_text))
                    btnOpenBatteryPerm.text = getString(R.string.action_battery_optimal)
                } else {
                    notifBatterySubtext.text = getString(R.string.diag_battery_limited)
                    notifBatterySubtext.setTextColor(getColor(R.color.color_amber_text))
                    btnOpenBatteryPerm.text = getString(R.string.action_battery_set)
                }
            }
        }
    }

    private fun showOemBackgroundTransparencyDialog() {
        AlertDialog.Builder(this)
            .setTitle(R.string.dialog_oem_title)
            .setMessage(R.string.dialog_oem_message)
            .setPositiveButton(R.string.action_close, null)
            .setNeutralButton(R.string.action_open_battery_settings) { _, _ ->
                requestIgnoreBatteryOptimizations()
            }
            .show()
    }

    // ──────────────── PENGATURAN CONTROLLER ────────────────

    private fun setupSettingsTab() {
        btnToggleRevealLicenseKey.setOnClickListener {
            val fullKey = Prefs.getLicense(this)
            if (fullKey.isBlank()) return@setOnClickListener
            isLicenseRevealed = !isLicenseRevealed
            if (isLicenseRevealed) {
                settingsLicenseKeyText.text = fullKey
                btnToggleRevealLicenseKey.text = getString(R.string.action_hide)
            } else {
                settingsLicenseKeyText.text = Prefs.maskLicenseKey(fullKey)
                btnToggleRevealLicenseKey.text = getString(R.string.action_show)
            }
        }

        btnCopyLicenseKey.setOnClickListener {
            val key = Prefs.getLicense(this)
            copyToClipboard("API Key", key, isSensitive = true)
            toast(getString(R.string.toast_api_key_copied))
        }

        btnChangeApiKey.setOnClickListener {
            showChangeApiKeyDialog()
        }

        btnSaveServerUrl.setOnClickListener {
            val rawUrl = settingsUrlInput.text.toString()
            val url = NotificationDeliveryManager.normalizeBaseUrl(rawUrl)
            if (url.isBlank()) {
                toast(getString(R.string.toast_server_url_invalid))
                return@setOnClickListener
            }
            if (!Prefs.setBaseUrl(this, url)) {
                toast(getString(R.string.toast_server_url_invalid))
                return@setOnClickListener
            }
            settingsUrlInput.setText(Prefs.getBaseUrl(this))
            toast(getString(R.string.toast_server_url_saved))
            ConnectionMonitor.pingServer(this)
        }

        rowSettingPaymentApps.setOnClickListener {
            bottomNavigation.selectedItemId = R.id.nav_notifications
        }

        rowSettingNotifPermission.setOnClickListener {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }

        switchKeepScreenOn.setOnCheckedChangeListener { _, isChecked ->
            Prefs.setKeepScreenOn(this, isChecked)
            applyKeepScreenOn(isChecked)
            toast(getString(if (isChecked) R.string.toast_screen_on else R.string.toast_screen_off))
        }

        rowSettingDiagnostics.setOnClickListener {
            // Sub-layar pemeriksaan & perangkat; pusat diagnostik
            // mendalam tetap bisa dibuka dari dalam sub-layar ini.
            showTab(4)
            loadDiagnosticsTab()
        }

        btnCheckAppUpdate.setOnClickListener {
            btnCheckAppUpdate.isEnabled = false
            AppUpdateChecker.checkForUpdate(this) { update ->
                runOnUiThread {
                    btnCheckAppUpdate.isEnabled = true
                    showUpdateDialog(update)
                }
            }
        }

        findViewById<View?>(R.id.rowAboutApp)?.setOnClickListener {
            AlertDialog.Builder(this)
                .setTitle(R.string.brand_name)
                .setMessage(getString(R.string.about_message, DeviceManager.getAppVersion(this)))
                .setPositiveButton(R.string.action_close, null)
                .show()
        }

        btnRevokeDevice.setOnClickListener { showRevokeDeviceConfirmation() }

        btnLogout.setOnClickListener { showLogoutConfirmation() }
    }

    @SuppressLint("SetTextI18n")
    private fun loadSettingsTab() {
        // Dekripsi Keystore di thread latar, bukan main thread.
        if (dbExecutor.isShutdown) return
        dbExecutor.execute {
            val store = Prefs.getStoreName(applicationContext)
                .ifBlank { getString(R.string.merchant_default) }
            val email = Prefs.getEmail(applicationContext)
                .ifBlank { getString(R.string.account_key_label) }
            val license = Prefs.getLicense(applicationContext)
            val valid = Prefs.isSessionValid(applicationContext)
            val baseUrl = Prefs.getBaseUrl(applicationContext)
            val keepScreenOn = Prefs.isKeepScreenOn(applicationContext)
            val version = DeviceManager.getAppVersion(applicationContext)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                settingsStoreName.text = store
                settingsEmail.text = email
                if (valid) {
                    applyStatusPill(settingsKeyStatusBadge, getString(R.string.settings_key_verified), R.drawable.bg_pill_connected, R.color.color_emerald_text)
                } else {
                    applyStatusPill(settingsKeyStatusBadge, getString(R.string.settings_key_invalid), R.drawable.bg_pill_disconnected, R.color.color_rose_text)
                }
                settingsLicenseKeyText.text =
                    if (isLicenseRevealed) license else Prefs.maskLicenseKey(license)
                btnToggleRevealLicenseKey.text =
                    getString(if (isLicenseRevealed) R.string.action_hide else R.string.action_show)
                settingsUrlInput.setText(baseUrl)
                switchKeepScreenOn.isChecked = keepScreenOn
                settingsAppVersionText.text = getString(R.string.settings_version, version)
            }
        }
    }

    /**
     * Dialog aman untuk mengganti API Key tanpa logout, tanpa menghapus antrean offline,
     * dan tanpa menghapus master key Android Keystore.
     * Key baru diverifikasi ke server terlebih dahulu; jika gagal, key lama dipertahankan 100%.
     */
    @SuppressLint("SetTextI18n")
    private fun showChangeApiKeyDialog() {
        val view = LayoutInflater.from(this).inflate(R.layout.dialog_change_api_key, null)
        val currentMaskedTv: TextView = view.findViewById(R.id.changeKeyCurrentMasked)
        val errorBanner: LinearLayout = view.findViewById(R.id.changeKeyErrorBanner)
        val errorText: TextView = view.findViewById(R.id.changeKeyErrorText)
        val inputNewKey: EditText = view.findViewById(R.id.inputNewApiKey)
        val btnToggleNewKey: ImageView = view.findViewById(R.id.btnToggleNewKeyVisibility)
        val progressContainer: LinearLayout = view.findViewById(R.id.changeKeyProgressContainer)
        val progressText: TextView = view.findViewById(R.id.changeKeyProgressText)
        val btnCancel: Button = view.findViewById(R.id.btnCancelChangeKey)
        val btnVerifySave: Button = view.findViewById(R.id.btnVerifySaveApiKey)

        val currentLicense = Prefs.getLicense(this)
        currentMaskedTv.text = Prefs.maskLicenseKey(currentLicense)

        var isNewKeyVisible = false
        btnToggleNewKey.setOnClickListener {
            isNewKeyVisible = !isNewKeyVisible
            if (isNewKeyVisible) {
                inputNewKey.transformationMethod = HideReturnsTransformationMethod.getInstance()
                btnToggleNewKey.setImageResource(R.drawable.ic_visibility_off)
            } else {
                inputNewKey.transformationMethod = PasswordTransformationMethod.getInstance()
                btnToggleNewKey.setImageResource(R.drawable.ic_visibility)
            }
            inputNewKey.setSelection(inputNewKey.text.length)
        }

        val dialog = AlertDialog.Builder(this)
            .setView(view)
            .setCancelable(true)
            .create()

        btnCancel.setOnClickListener { dialog.dismiss() }

        btnVerifySave.setOnClickListener {
            errorBanner.visibility = View.GONE

            var rawInput = inputNewKey.text.toString().trim()
            var candidateUrl = Prefs.getBaseUrl(this)
            var urlChangedFromJson = false

            if (rawInput.startsWith("{") && rawInput.endsWith("}")) {
                try {
                    val json = JSONObject(rawInput)
                    val parsedKey = json.optString("key", "").trim()
                    val parsedUrl = json.optString("url", "").trim()
                    if (parsedKey.isNotBlank()) {
                        rawInput = parsedKey
                    }
                    if (parsedUrl.isNotBlank()) {
                        val safeParsedUrl = NotificationDeliveryManager.normalizeBaseUrl(parsedUrl)
                        if (safeParsedUrl.isBlank()) {
                            errorBanner.visibility = View.VISIBLE
                            errorText.text = getString(R.string.change_key_error_url)
                            return@setOnClickListener
                        }
                        candidateUrl = safeParsedUrl
                        urlChangedFromJson = true
                    }
                } catch (_: Exception) {}
            }

            val candidateKey = rawInput
            if (candidateKey.length < 8) {
                errorBanner.visibility = View.VISIBLE
                errorText.text = getString(R.string.change_key_error_short)
                return@setOnClickListener
            }

            btnVerifySave.isEnabled = false
            btnCancel.isEnabled = false
            inputNewKey.isEnabled = false
            dialog.setCancelable(false)
            progressContainer.visibility = View.VISIBLE
            progressText.text = getString(R.string.change_key_progress)

            NotificationDeliveryManager.verifyApiKeyAsync(this, candidateUrl, candidateKey) { result ->
                if (isFinishing || isDestroyed) return@verifyApiKeyAsync
                progressContainer.visibility = View.GONE
                btnVerifySave.isEnabled = true
                btnCancel.isEnabled = true
                inputNewKey.isEnabled = true
                dialog.setCancelable(true)

                if (!result.isValid) {
                    errorBanner.visibility = View.VISIBLE
                    errorText.text = getString(R.string.change_key_error_kept, result.errorMessage)
                    return@verifyApiKeyAsync
                }

                val previousMerchantId = Prefs.getMerchantId(this)
                if (previousMerchantId.isNotBlank() && previousMerchantId != result.merchantId) {
                    AlertDialog.Builder(this)
                        .setTitle(R.string.dialog_change_store_title)
                        .setMessage(
                            getString(
                                R.string.dialog_change_store_message,
                                result.storeName,
                                Prefs.getStoreName(this)
                            )
                        )
                        .setPositiveButton(R.string.action_use_new_key) { _, _ ->
                            commitVerifiedApiKey(
                                dialog = dialog,
                                newKey = candidateKey,
                                newUrl = if (urlChangedFromJson) candidateUrl else null,
                                verification = result
                            )
                        }
                        .setNegativeButton(R.string.action_cancel, null)
                        .show()
                } else {
                    commitVerifiedApiKey(
                        dialog = dialog,
                        newKey = candidateKey,
                        newUrl = if (urlChangedFromJson) candidateUrl else null,
                        verification = result
                    )
                }
            }
        }

        dialog.show()
    }

    private fun commitVerifiedApiKey(
        dialog: AlertDialog,
        newKey: String,
        newUrl: String?,
        verification: KeyVerificationResult
    ) {
        val existingEmail = Prefs.getEmail(this).ifBlank { getString(R.string.account_key_label) }
        val saved = Prefs.saveCredentialsAtomic(
            c = this,
            baseUrl = newUrl,
            license = newKey,
            merchantId = verification.merchantId,
            email = existingEmail,
            storeName = verification.storeName
        )
        if (!saved) {
            AlertDialog.Builder(this)
                .setTitle(R.string.dialog_key_updated_title)
                .setMessage(R.string.credentials_save_failed)
                .setPositiveButton(R.string.action_ok, null)
                .show()
            return
        }

        val effectiveBase = Prefs.getBaseUrl(this)
        DeviceManager.registerDeviceAsync(this, newKey, effectiveBase) { _, _ -> }

        val time = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
        Prefs.appendLog(this, "[$time] API KEY DIGANTI: Terverifikasi untuk ${verification.storeName} (${Prefs.maskLicenseKey(newKey)})")

        if (dbExecutor.isShutdown) return
        dbExecutor.execute {
            val activeHash = QueueIdentity.keyHash(Prefs.getLicense(applicationContext))
            val pendingCount = OfflineQueue.countForKey(applicationContext, activeHash)
            val otherKeyCount = OfflineQueue.countOtherKey(applicationContext, activeHash)
            if (pendingCount > 0) {
                OfflineQueue.requeueAllFailed(applicationContext, activeHash)
                thread { NotificationDeliveryManager.flushPendingQueue(applicationContext) }
                QueueSyncWorker.enqueue(applicationContext)
            }

            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                isLicenseRevealed = false
                if (dialog.isShowing) dialog.dismiss()
                loadSettingsTab()
                loadDiagnosticsTab()
                refreshAllData()

                AlertDialog.Builder(this)
                    .setTitle(R.string.dialog_key_updated_title)
                    .setMessage(
                        getString(
                            R.string.dialog_key_updated_message,
                            verification.storeName,
                            when {
                                otherKeyCount > 0 -> getString(
                                    R.string.key_updated_other_key, otherKeyCount
                                )
                                pendingCount > 0 -> getString(
                                    R.string.key_updated_pending, pendingCount
                                )
                                else -> getString(R.string.key_updated_ready)
                            }
                        )
                    )
                    .setPositiveButton(R.string.action_ok, null)
                    .show()
            }
        }
    }

    // ──────────────── ANTREAN BELUM TERKIRIM ────────────────

    /**
     * Tombol uji transaksi dummy ke server produksi dihapus: event
     * buatan bisa cocok dengan invoice aktif dan menandainya lunas.
     * Cek koneksi cukup lewat ping/heartbeat (source PING/HEARTBEAT
     * tidak pernah masuk pencocokan pembayaran di server). Tombol ini
     * sekarang membuka daftar antrean yang belum terkirim.
     */
    private fun showQueueAttentionDialog() {
        if (dbExecutor.isShutdown) return
        dbExecutor.execute {
            val items = OfflineQueue.getAttentionItems(applicationContext, limit = 50)
            val activeHash = QueueIdentity.keyHash(Prefs.getLicense(applicationContext))
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                if (items.isEmpty()) {
                    AlertDialog.Builder(this)
                        .setTitle(R.string.queue_attention_title)
                        .setMessage(R.string.toast_queue_clean)
                        .setPositiveButton(R.string.action_close, null)
                        .show()
                    return@runOnUiThread
                }
                val labels = items.map { item ->
                    val owner = when {
                        QueueIdentity.belongsToKey(item.keyHash, activeHash) ->
                            getString(R.string.queue_owner_current)
                        item.keyHash.isBlank() -> getString(R.string.queue_owner_unknown)
                        else -> getString(R.string.queue_owner_other)
                    }
                    val amount = TransactionUiFormatter.formatRupiah(
                        this, item.amount, getString(R.string.amount_info)
                    )
                    val whenText = TransactionUiFormatter.formatTimestamp(
                        if (item.notificationTime > 0L) item.notificationTime else item.createdAt
                    )
                    getString(
                        R.string.queue_item_label,
                        amount, item.status, owner, whenText,
                        item.lastError.ifBlank { "-" }
                    )
                }.toTypedArray()
                AlertDialog.Builder(this)
                    .setTitle(R.string.queue_attention_title)
                    .setItems(labels) { _, which ->
                        showQueueItemActions(items[which], activeHash)
                    }
                    .setNegativeButton(R.string.action_close, null)
                    .show()
            }
        }
    }

    private fun showQueueItemActions(item: PendingNotification, activeHash: String) {
        val ownKey = QueueIdentity.belongsToKey(item.keyHash, activeHash)
        val unknownOwner = item.keyHash.isBlank()
        val message = when {
            ownKey -> getString(R.string.queue_item_own_message, item.status, item.lastError)
            unknownOwner -> getString(R.string.queue_item_unknown_message)
            else -> getString(R.string.queue_item_other_message)
        }
        val builder = AlertDialog.Builder(this)
            .setTitle(R.string.queue_attention_title)
            .setMessage(message)
            .setNegativeButton(R.string.action_cancel, null)
            .setNeutralButton(R.string.action_delete_queue_item) { _, _ ->
                AlertDialog.Builder(this)
                    .setTitle(R.string.queue_delete_title)
                    .setMessage(R.string.queue_delete_message)
                    .setPositiveButton(R.string.action_delete_queue_item) { _, _ ->
                        if (!dbExecutor.isShutdown) {
                            dbExecutor.execute {
                                OfflineQueue.remove(applicationContext, item.id)
                                runOnUiThread {
                                    if (isFinishing || isDestroyed) return@runOnUiThread
                                    toast(getString(R.string.toast_queue_item_deleted))
                                    refreshAllData()
                                }
                            }
                        }
                    }
                    .setNegativeButton(R.string.action_cancel, null)
                    .show()
            }
        if (ownKey || unknownOwner) {
            builder.setPositiveButton(R.string.action_retry_queue_item) { _, _ ->
                if (dbExecutor.isShutdown) return@setPositiveButton
                dbExecutor.execute {
                    // Item pemilik tidak diketahui hanya dialihkan ke
                    // toko aktif atas pernyataan manual pengguna di
                    // dialog ini; item key lain yang dikenal tidak.
                    OfflineQueue.requeueItem(
                        applicationContext, item.id,
                        assignKeyHash = if (unknownOwner) activeHash else "",
                        assignMerchantId = if (unknownOwner) {
                            Prefs.getMerchantId(applicationContext)
                        } else {
                            ""
                        }
                    )
                    val summary = NotificationDeliveryManager.flushPendingQueue(
                        applicationContext, limit = 30, force = true
                    )
                    runOnUiThread {
                        if (isFinishing || isDestroyed) return@runOnUiThread
                        toast(
                            if (summary.savedCount > 0) {
                                getString(
                                    R.string.toast_queue_saved,
                                    summary.savedCount, summary.attempted
                                )
                            } else {
                                getString(R.string.toast_queue_failed, summary.lastMessage)
                            }
                        )
                        refreshAllData()
                    }
                }
            }
        }
        builder.show()
    }

    // ──────────────── CONNECTION MONITOR CALLBACK ────────────────

    override fun onNetworkChanged(isConnected: Boolean, networkType: String) {
        runOnUiThread { refreshAllData() }
    }

    override fun onPingCompleted(latencyMs: Long, isSuccess: Boolean) {
        runOnUiThread { refreshAllData() }
    }

    // ──────────────── DIALOGS & ACTION HELPERS ────────────────

    private fun showRevokeDeviceConfirmation() {
        if (dbExecutor.isShutdown) return
        dbExecutor.execute {
            val queueCount = OfflineQueue.count(applicationContext)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                val builder = AlertDialog.Builder(this)
                    .setTitle(R.string.dialog_revoke_title)
                    .setMessage(
                        if (queueCount > 0) {
                            getString(R.string.dialog_revoke_queue_message, queueCount)
                        } else {
                            getString(R.string.dialog_revoke_message)
                        }
                    )
                    .setNegativeButton(R.string.action_cancel, null)
                if (queueCount > 0) {
                    builder.setNeutralButton(R.string.action_revoke_keep_queue) { _, _ ->
                        doRevoke(deleteQueue = false)
                    }
                    builder.setPositiveButton(R.string.action_revoke_delete_queue) { _, _ ->
                        doRevoke(deleteQueue = true)
                    }
                } else {
                    builder.setPositiveButton(R.string.action_revoke) { _, _ ->
                        doRevoke(deleteQueue = false)
                    }
                }
                builder.show()
            }
        }
    }

    private fun doRevoke(deleteQueue: Boolean, forceLocalLogout: Boolean = false) {
        toast(getString(R.string.toast_revoking))
        DeviceManager.revokeDeviceAsync(
            this, deleteQueue = deleteQueue, forceLocalLogout = forceLocalLogout
        ) { serverOk, message ->
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                if (serverOk || forceLocalLogout) {
                    toast(message)
                    goToLogin()
                } else {
                    // Jujur: server belum menerima revoke. Pengguna
                    // memilih keluar lokal saja atau tetap di sini;
                    // antrean tidak dihapus diam-diam.
                    AlertDialog.Builder(this)
                        .setTitle(R.string.dialog_revoke_failed_title)
                        .setMessage(
                            getString(R.string.dialog_revoke_failed_message, message)
                        )
                        .setPositiveButton(R.string.action_local_logout) { _, _ ->
                            doRevoke(deleteQueue = deleteQueue, forceLocalLogout = true)
                        }
                        .setNegativeButton(R.string.action_cancel, null)
                        .show()
                }
            }
        }
    }

    private fun showLogoutConfirmation() {
        if (dbExecutor.isShutdown) return
        dbExecutor.execute {
            val queueCount = OfflineQueue.count(applicationContext)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                AlertDialog.Builder(this)
                    .setTitle(R.string.dialog_logout_title)
                    .setMessage(
                        if (queueCount > 0) {
                            getString(R.string.dialog_logout_queue_message, queueCount)
                        } else {
                            getString(R.string.dialog_logout_message)
                        }
                    )
                    .setPositiveButton(R.string.action_logout) { _, _ ->
                        // Penangkapan berhenti dan pekerjaan terjadwal
                        // dibatalkan; antrean tetap tersimpan terikat
                        // key toko ini.
                        Prefs.setCaptureEnabled(this, false)
                        QueueSyncWorker.cancel(this)
                        HeartbeatWorker.cancel(this)
                        Prefs.clearAccount(this)
                        toast(getString(R.string.toast_logged_out))
                        goToLogin()
                    }
                    .setNegativeButton(R.string.action_cancel, null)
                    .show()
            }
        }
    }

    private fun showUpdateDialog(update: UpdateInfo) {
        if (update.hasUpdate) {
            AlertDialog.Builder(this)
                .setTitle(getString(R.string.dialog_update_title, update.latestVersionName))
                .setMessage(getString(R.string.dialog_update_message, update.changelog))
                .setPositiveButton(R.string.action_download) { _, _ ->
                    if (update.downloadUrl.isNotBlank()) {
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(update.downloadUrl)))
                    }
                }
                .setNegativeButton(R.string.action_later, null)
                .show()
        } else {
            AlertDialog.Builder(this)
                .setTitle(R.string.dialog_up_to_date_title)
                .setMessage(getString(R.string.dialog_up_to_date_message, update.latestVersionName, update.changelog))
                .setPositiveButton(R.string.action_ok, null)
                .show()
        }
    }

    private fun requestIgnoreBatteryOptimizations() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                    data = Uri.parse("package:$packageName")
                }
                startActivity(intent)
            } catch (_: Exception) {
                try {
                    startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
                } catch (_: Exception) {}
            }
        }
    }

    private fun applyKeepScreenOn(keepOn: Boolean) {
        if (keepOn) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    private fun copyToClipboard(label: String, text: String, isSensitive: Boolean = false) {
        val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val clip = ClipData.newPlainText(label, text)
        if (isSensitive && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            clip.description.extras = PersistableBundle().apply {
                putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true)
            }
        }
        clipboard.setPrimaryClip(clip)
    }

    private fun goToLogin() {
        startActivity(Intent(this, LoginActivity::class.java))
        finish()
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
}
