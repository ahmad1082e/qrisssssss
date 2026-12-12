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
 * Main Dashboard FALYZX Gateway.
 * Mengelola navigasi 5 tab (Dashboard, Riwayat, Aplikasi, Diagnostik, Pengaturan),
 * pemantauan status layanan real-time, whitelist aplikasi pembayaran, serta manajemen API Key aman.
 */
class MainActivity : AppCompatActivity(), ConnectionMonitor.ConnectionListener {

    private lateinit var bottomNavigation: BottomNavigationView

    // Container 5 Tabs
    private lateinit var swipeRefreshHome: SwipeRefreshLayout
    private lateinit var tabActivityContainer: LinearLayout
    private lateinit var tabNotificationsContainer: ScrollView
    private lateinit var tabDiagnosticContainer: ScrollView
    private lateinit var tabSettingsContainer: ScrollView

    // Tab 1: Dashboard Views
    private lateinit var homeAlertBanner: LinearLayout
    private lateinit var homeAlertTitle: TextView
    private lateinit var homeAlertDesc: TextView
    private lateinit var homeGreetingText: TextView
    private lateinit var homeLastSyncText: TextView
    private lateinit var homeOnlineBadge: TextView
    private lateinit var homeServerStatusTitle: TextView
    private lateinit var homeServerStatusDesc: TextView
    private lateinit var homeServerStatusIcon: ImageView
    private lateinit var homePingBadge: TextView
    private lateinit var rowHomeListenerStatus: LinearLayout
    private lateinit var homeListenerStatusText: TextView
    private lateinit var homeListenerBadge: TextView
    private lateinit var rowHomeApiKeyStatus: LinearLayout
    private lateinit var homeApiKeyStatusText: TextView
    private lateinit var homeApiKeyBadge: TextView
    private lateinit var rowHomeAutoDetectStatus: LinearLayout
    private lateinit var homeAutoDetectStatusText: TextView
    private lateinit var homeAutoDetectBadge: TextView
    private lateinit var homeLastDetectedText: TextView
    private lateinit var metricTotalToday: TextView
    private lateinit var metricSuccessToday: TextView
    private lateinit var metricPendingCount: TextView
    private lateinit var metricPendingStatus: TextView
    private lateinit var metricBatteryText: TextView
    private lateinit var metricDeviceSubtext: TextView
    private lateinit var btnQuickFlush: Button
    private lateinit var btnQuickTest: Button
    private lateinit var btnQuickPing: Button
    private lateinit var btnViewAllActivity: TextView
    private lateinit var homeRecentList: LinearLayout
    private lateinit var homeEmptyActivityText: TextView
    private lateinit var btnToggleHomeLog: LinearLayout
    private lateinit var iconToggleHomeLog: ImageView
    private lateinit var btnClearLog: TextView
    private lateinit var homeLogView: TextView
    private lateinit var homeLogScrollView: ScrollView

    // Tab 2: Riwayat Transaksi Views
    private lateinit var swipeRefreshActivity: SwipeRefreshLayout
    private lateinit var activitySearchInput: EditText
    private lateinit var activityRecyclerView: RecyclerView
    private lateinit var activityEmptyState: LinearLayout
    private lateinit var chipFilterAll: Button
    private lateinit var chipFilterSuccess: Button
    private lateinit var chipFilterPending: Button
    private lateinit var chipFilterIgnored: Button
    private lateinit var historyAdapter: NotificationHistoryAdapter
    private var currentStatusFilter = "ALL"
    private var currentSearchQuery = ""

    // Tab 3: Aplikasi Pembayaran Views
    private lateinit var switchWhitelistEnabled: SwitchCompat
    private lateinit var whitelistModeSubtext: TextView
    private lateinit var btnPickInstalledApp: Button
    private lateinit var btnAddManualPackage: Button
    private lateinit var btnResetDefaultPackages: Button
    private lateinit var whitelistPackagesContainer: LinearLayout

    // Tab 4: Diagnostik & Perangkat Views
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

    // Tab 5: Pengaturan Views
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

    private var isLicenseRevealed = false
    private var isHomeLogExpanded = false
    private var suppressWhitelistToggleCallback = false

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
    }

    override fun onResume() {
        super.onResume()
        // Selalu sembunyikan key penuh kembali saat kembali ke layar Settings
        isLicenseRevealed = false
        ListenerLifecycleHelper.ensureBoundIfPermitted(this, forceManualRebind = false)
        refreshAllData()
        loadActivityHistory()
        loadAppsTab()
        loadDiagnosticsTab()
        loadSettingsTab()
        applyKeepScreenOn(Prefs.isKeepScreenOn(this))
    }

    override fun onDestroy() {
        super.onDestroy()
        searchDebounceRunnable?.let { mainHandler.removeCallbacks(it) }
        dbExecutor.shutdownNow()
        ConnectionMonitor.removeListener(this)
    }

    private fun bindViews() {
        bottomNavigation = findViewById(R.id.bottomNavigation)

        swipeRefreshHome = findViewById(R.id.swipeRefreshHome)
        tabActivityContainer = findViewById(R.id.tabActivityContainer)
        tabNotificationsContainer = findViewById(R.id.tabNotificationsContainer)
        tabDiagnosticContainer = findViewById(R.id.tabDiagnosticContainer)
        tabSettingsContainer = findViewById(R.id.tabSettingsContainer)

        // Dashboard
        homeAlertBanner = findViewById(R.id.homeAlertBanner)
        homeAlertTitle = findViewById(R.id.homeAlertTitle)
        homeAlertDesc = findViewById(R.id.homeAlertDesc)
        homeGreetingText = findViewById(R.id.homeGreetingText)
        homeLastSyncText = findViewById(R.id.homeLastSyncText)
        homeOnlineBadge = findViewById(R.id.homeOnlineBadge)
        homeServerStatusTitle = findViewById(R.id.homeServerStatusTitle)
        homeServerStatusDesc = findViewById(R.id.homeServerStatusDesc)
        homeServerStatusIcon = findViewById(R.id.homeServerStatusIcon)
        homePingBadge = findViewById(R.id.homePingBadge)
        rowHomeListenerStatus = findViewById(R.id.rowHomeListenerStatus)
        homeListenerStatusText = findViewById(R.id.homeListenerStatusText)
        homeListenerBadge = findViewById(R.id.homeListenerBadge)
        rowHomeApiKeyStatus = findViewById(R.id.rowHomeApiKeyStatus)
        homeApiKeyStatusText = findViewById(R.id.homeApiKeyStatusText)
        homeApiKeyBadge = findViewById(R.id.homeApiKeyBadge)
        rowHomeAutoDetectStatus = findViewById(R.id.rowHomeAutoDetectStatus)
        homeAutoDetectStatusText = findViewById(R.id.homeAutoDetectStatusText)
        homeAutoDetectBadge = findViewById(R.id.homeAutoDetectBadge)
        homeLastDetectedText = findViewById(R.id.homeLastDetectedText)
        metricTotalToday = findViewById(R.id.metricTotalToday)
        metricSuccessToday = findViewById(R.id.metricSuccessToday)
        metricPendingCount = findViewById(R.id.metricPendingCount)
        metricPendingStatus = findViewById(R.id.metricPendingStatus)
        metricBatteryText = findViewById(R.id.metricBatteryText)
        metricDeviceSubtext = findViewById(R.id.metricDeviceSubtext)
        btnQuickFlush = findViewById(R.id.btnQuickFlush)
        btnQuickTest = findViewById(R.id.btnQuickTest)
        btnQuickPing = findViewById(R.id.btnQuickPing)
        btnViewAllActivity = findViewById(R.id.btnViewAllActivity)
        homeRecentList = findViewById(R.id.homeRecentList)
        homeEmptyActivityText = findViewById(R.id.homeEmptyActivityText)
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

        // Aplikasi Pembayaran
        switchWhitelistEnabled = findViewById(R.id.switchWhitelistEnabled)
        whitelistModeSubtext = findViewById(R.id.whitelistModeSubtext)
        btnPickInstalledApp = findViewById(R.id.btnPickInstalledApp)
        btnAddManualPackage = findViewById(R.id.btnAddManualPackage)
        btnResetDefaultPackages = findViewById(R.id.btnResetDefaultPackages)
        whitelistPackagesContainer = findViewById(R.id.whitelistPackagesContainer)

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
                R.id.nav_activity -> {
                    showTab(1)
                    loadActivityHistory()
                    true
                }
                R.id.nav_notifications -> {
                    showTab(2)
                    loadAppsTab()
                    true
                }
                R.id.nav_diagnostic -> {
                    showTab(3)
                    loadDiagnosticsTab()
                    true
                }
                R.id.nav_settings -> {
                    showTab(4)
                    isLicenseRevealed = false
                    loadSettingsTab()
                    true
                }
                else -> false
            }
        }
    }

    private fun showTab(index: Int) {
        val tabs = listOf(
            swipeRefreshHome,
            tabActivityContainer,
            tabNotificationsContainer,
            tabDiagnosticContainer,
            tabSettingsContainer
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

    // ──────────────── TAB 1: DASHBOARD CONTROLLER ────────────────

    private fun setupHomeTab() {
        swipeRefreshHome.setOnRefreshListener {
            refreshAllData()
            swipeRefreshHome.isRefreshing = false
        }

        rowHomeListenerStatus.setOnClickListener {
            bottomNavigation.selectedItemId = R.id.nav_diagnostic
        }
        rowHomeApiKeyStatus.setOnClickListener {
            bottomNavigation.selectedItemId = R.id.nav_settings
        }
        rowHomeAutoDetectStatus.setOnClickListener {
            bottomNavigation.selectedItemId = R.id.nav_notifications
        }

        btnQuickFlush.setOnClickListener {
            btnQuickFlush.isEnabled = false
            if (dbExecutor.isShutdown) {
                btnQuickFlush.isEnabled = true
                return@setOnClickListener
            }
            dbExecutor.execute {
                val count = OfflineQueue.count(applicationContext)
                if (count == 0) {
                    runOnUiThread {
                        if (isFinishing || isDestroyed) return@runOnUiThread
                        btnQuickFlush.isEnabled = true
                        toast("Antrean offline bersih, tidak ada transaksi tertunda.")
                    }
                    return@execute
                }
                runOnUiThread {
                    if (isFinishing || isDestroyed) return@runOnUiThread
                    toast("Mengirim $count transaksi tertunda ke server...")
                }
                OfflineQueue.requeueAllFailed(applicationContext)
                val summary = NotificationDeliveryManager.flushPendingQueue(applicationContext, limit = 30)
                runOnUiThread {
                    if (isFinishing || isDestroyed) return@runOnUiThread
                    btnQuickFlush.isEnabled = true
                    refreshAllData()
                    val msg = when {
                        summary.pausedByAuthError -> "Gagal: API Key ditolak server (401). Ganti API Key di Pengaturan."
                        summary.savedCount > 0 -> "${summary.savedCount} dari ${summary.attempted} transaksi tersimpan ke server."
                        else -> "Antrean gagal disinkronkan: ${summary.lastMessage}"
                    }
                    toast(msg)
                }
            }
        }

        btnQuickTest.setOnClickListener { sendTestNotification() }

        btnQuickPing.setOnClickListener {
            homePingBadge.text = "Ping..."
            ConnectionMonitor.pingServer(this) { ms, ok ->
                runOnUiThread {
                    refreshAllData()
                    if (ok) {
                        toast("Server merespon dalam ${ms}ms")
                        homePingBadge.text = "${ms}ms"
                    } else {
                        toast("Server tidak merespon (Timeout)")
                        homePingBadge.text = "Timeout"
                    }
                }
            }
        }

        btnViewAllActivity.setOnClickListener {
            bottomNavigation.selectedItemId = R.id.nav_activity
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
            toast("Catatan aktivitas dibersihkan.")
        }
    }

    @SuppressLint("SetTextI18n")
    private fun refreshAllData() {
        val store = Prefs.getStoreName(this).ifBlank { "Merchant" }
        homeGreetingText.text = "Halo, $store"

        val (battery, charging) = DeviceManager.getBatteryInfo(this)
        metricBatteryText.text = if (battery >= 0) "$battery%" else "100%"
        metricDeviceSubtext.text = if (charging) "Mengisi" else "Baterai"
        renderLog()

        if (dbExecutor.isShutdown) return
        dbExecutor.execute {
            val snap = NotificationDiagnostics.getSnapshot(applicationContext)
            val syncs = OfflineQueue.getSyncHistory(applicationContext, limit = 1)
            val metrics = OfflineQueue.getTodayMetricsBreakdown(applicationContext)
            val history = OfflineQueue.getNotificationHistory(applicationContext, limit = 4)
            val recent = history.firstOrNull()

            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread

                when {
                    !snap.sessionValid && snap.apiKeyConfigured -> {
                        homeAlertBanner.visibility = View.VISIBLE
                        homeAlertTitle.text = "API Key Ditolak Server (401)"
                        homeAlertDesc.text = "Ketuk untuk mengganti API Key di Pengaturan tanpa kehilangan antrean offline."
                        homeAlertBanner.setOnClickListener {
                            bottomNavigation.selectedItemId = R.id.nav_settings
                        }
                    }
                    !snap.permissionEnabled -> {
                        homeAlertBanner.visibility = View.VISIBLE
                        homeAlertTitle.text = "Izin Notification Listener Mati"
                        homeAlertDesc.text = "Ketuk untuk mengaktifkan izin baca notifikasi di menu Diagnostik."
                        homeAlertBanner.setOnClickListener {
                            bottomNavigation.selectedItemId = R.id.nav_diagnostic
                        }
                    }
                    !snap.listenerConnected -> {
                        homeAlertBanner.visibility = View.VISIBLE
                        homeAlertTitle.text = "Notification Listener Belum Terhubung ke OS"
                        homeAlertDesc.text = "Izin aktif namun service terputus. Ketuk untuk membuka Diagnostik."
                        homeAlertBanner.setOnClickListener {
                            startActivity(Intent(this, DiagnosticActivity::class.java))
                        }
                    }
                    else -> {
                        homeAlertBanner.visibility = View.GONE
                    }
                }

                if (syncs.isNotEmpty()) {
                    val fmt = SimpleDateFormat("HH:mm:ss", Locale.getDefault())
                    homeLastSyncText.text = "Sinkronisasi terakhir ${fmt.format(Date(syncs[0].timestamp))}"
                } else {
                    val statusTxt = if (snap.listenerConnected) "Listener siap" else "Listener terputus"
                    homeLastSyncText.text = "$statusTxt · ${snap.whitelistedCount} aplikasi dipantau"
                }

                // Status Layanan 2: NotificationListener
                when {
                    snap.listenerConnected -> {
                        homeListenerStatusText.text = "Terikat ke OS Android"
                        applyStatusPill(homeListenerBadge, "Aktif", R.drawable.bg_pill_connected, R.color.color_emerald_text)
                    }
                    snap.permissionEnabled -> {
                        homeListenerStatusText.text = "Izin aktif · Menunggu binding OS"
                        applyStatusPill(homeListenerBadge, "Tertunda", R.drawable.bg_pill_pending, R.color.color_amber_text)
                    }
                    else -> {
                        homeListenerStatusText.text = "Izin Akses Notifikasi belum aktif"
                        applyStatusPill(homeListenerBadge, "Nonaktif", R.drawable.bg_pill_disconnected, R.color.color_rose_text)
                    }
                }

                // Status Layanan 3: API Key
                homeApiKeyStatusText.text = snap.maskedApiKey.ifBlank { "Belum diatur" }
                if (!snap.apiKeyConfigured) {
                    applyStatusPill(homeApiKeyBadge, "Kosong", R.drawable.bg_pill_disconnected, R.color.color_rose_text)
                } else if (snap.sessionValid) {
                    applyStatusPill(homeApiKeyBadge, "Valid", R.drawable.bg_pill_connected, R.color.color_emerald_text)
                } else {
                    applyStatusPill(homeApiKeyBadge, "401 Error", R.drawable.bg_pill_disconnected, R.color.color_rose_text)
                }

                // Status Layanan 4: Deteksi Otomatis
                if (snap.whitelistEnabled && snap.whitelistedCount == 0) {
                    homeAutoDetectStatusText.text = "Whitelist aktif tapi belum ada aplikasi"
                    applyStatusPill(homeAutoDetectBadge, "Kosong", R.drawable.bg_pill_pending, R.color.color_amber_text)
                } else if (snap.whitelistEnabled) {
                    homeAutoDetectStatusText.text = "Whitelist · ${snap.whitelistedCount} aplikasi pembayaran"
                    applyStatusPill(homeAutoDetectBadge, "Otomatis", R.drawable.bg_pill_connected, R.color.color_emerald_text)
                } else {
                    homeAutoDetectStatusText.text = "Memeriksa semua aplikasi non-sistem"
                    applyStatusPill(homeAutoDetectBadge, "Otomatis", R.drawable.bg_pill_connected, R.color.color_emerald_text)
                }

                // Metrik Hari Ini & Waktu Deteksi Terakhir
                metricSuccessToday.text = metrics.successToday.toString()
                metricTotalToday.text = metrics.totalToday.toString()
                metricPendingCount.text = metrics.pendingCount.toString()
                metricPendingStatus.text = if (metrics.pendingCount == 0) "Antrean bersih" else "${metrics.pendingCount} transaksi tertunda"

                homeLastDetectedText.text = when {
                    snap.lastNotificationAtMs > 0L -> {
                        val ts = TransactionUiFormatter.formatTimestamp(snap.lastNotificationAtMs, "dd MMM, HH:mm:ss")
                        if (snap.lastDetectedAppName.isNotBlank()) "$ts · ${snap.lastDetectedAppName}" else ts
                    }
                    recent != null -> {
                        val ts = TransactionUiFormatter.formatTimestamp(recent.timestamp, "dd MMM, HH:mm")
                        "$ts · ${recent.sourceName.ifBlank { recent.pkg }}"
                    }
                    else -> "Belum ada deteksi"
                }

                renderRecentActivity(history)
            }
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
        homeLogView.text = if (log.isBlank()) "Belum ada aktivitas mutasi tercatat." else log
        homeLogScrollView.post { homeLogScrollView.fullScroll(ScrollView.FOCUS_UP) }
    }

    // ──────────────── TAB 2: RIWAYAT TRANSAKSI CONTROLLER ────────────────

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

            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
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

    // ──────────────── TAB 3: APLIKASI PEMBAYARAN CONTROLLER ────────────────

    private fun setupAppsTab() {
        switchWhitelistEnabled.setOnCheckedChangeListener { _, isChecked ->
            if (suppressWhitelistToggleCallback) return@setOnCheckedChangeListener
            Prefs.setWhitelistEnabled(this, isChecked)
            updateWhitelistModeText(isChecked)
            toast(
                if (isChecked) "Filter whitelist diaktifkan (${Prefs.getPackages(this).size} aplikasi)."
                else "Filter whitelist dimatikan: semua aplikasi non-sistem diperiksa parser lokal."
            )
        }

        btnPickInstalledApp.setOnClickListener { showInstalledAppsPickerDialog() }

        btnAddManualPackage.setOnClickListener { showAddManualPackageDialog() }

        btnResetDefaultPackages.setOnClickListener {
            AlertDialog.Builder(this)
                .setTitle("Kembalikan Daftar Default?")
                .setMessage("Daftar aplikasi dipantau saat ini akan diganti dengan daftar default bank dan e-wallet Indonesia.")
                .setPositiveButton("Reset Default") { _, _ ->
                    Prefs.resetPackagesToDefault(this)
                    renderWhitelistPackages()
                    toast("Daftar aplikasi dikembalikan ke default.")
                }
                .setNegativeButton("Batal", null)
                .show()
        }
    }

    private fun loadAppsTab() {
        val whitelistOn = Prefs.isWhitelistEnabled(this)
        suppressWhitelistToggleCallback = true
        switchWhitelistEnabled.isChecked = whitelistOn
        suppressWhitelistToggleCallback = false
        updateWhitelistModeText(whitelistOn)
        renderWhitelistPackages()
    }

    @SuppressLint("SetTextI18n")
    private fun updateWhitelistModeText(enabled: Boolean) {
        if (enabled) {
            whitelistModeSubtext.text =
                "Aktif (${Prefs.getPackages(this).size} aplikasi diizinkan). Notifikasi luar daftar diabaikan."
            whitelistModeSubtext.setTextColor(getColor(R.color.color_text_secondary))
        } else {
            whitelistModeSubtext.text =
                "Whitelist nonaktif: semua aplikasi non-sistem diperiksa otomatis (filter OTP tetap aktif)."
            whitelistModeSubtext.setTextColor(getColor(R.color.color_amber_text))
        }
    }

    @SuppressLint("SetTextI18n")
    private fun renderWhitelistPackages() {
        val entries = WhitelistManager.getWhitelistedEntries(this)
        whitelistPackagesContainer.removeAllViews()

        if (entries.isEmpty()) {
            val emptyTv = TextView(this).apply {
                text = "Daftar whitelist kosong. Tekan 'Pilih Aplikasi Terpasang' atau matikan filter whitelist di atas."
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

            val statusSuffix = if (entry.isInstalled) "Terpasang" else "Belum terpasang"
            val nameTv = TextView(this).apply {
                text = "${entry.appName} · $statusSuffix"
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

            val btnSize = (40 * density).toInt()
            val iconPad = (10 * density).toInt()
            val btnRemove = ImageView(this).apply {
                setImageResource(R.drawable.ic_trash)
                setColorFilter(getColor(R.color.color_rose_text))
                setBackgroundResource(R.drawable.bg_button_outline)
                contentDescription = "Hapus ${entry.appName}"
                setPadding(iconPad, iconPad, iconPad, iconPad)
                layoutParams = LinearLayout.LayoutParams(btnSize, btnSize).apply {
                    marginStart = (10 * density).toInt()
                }
                setOnClickListener {
                    Prefs.removePackage(this@MainActivity, entry.packageName)
                    renderWhitelistPackages()
                    updateWhitelistModeText(Prefs.isWhitelistEnabled(this@MainActivity))
                    toast("${entry.appName} dihapus dari daftar pemantauan.")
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

    private fun showInstalledAppsPickerDialog() {
        val dialogView = LayoutInflater.from(this).inflate(R.layout.dialog_app_picker, null)
        val searchInput: EditText = dialogView.findViewById(R.id.pickerSearchInput)
        val listView: ListView = dialogView.findViewById(R.id.pickerAppsListView)
        val btnClose: Button = dialogView.findViewById(R.id.btnClosePicker)

        val allApps = WhitelistManager.getInstalledAppsForPicker(this).toMutableList()
        val filtered = allApps.toMutableList()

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

                val tagLabel = when {
                    !item.isInstalled -> " · Belum terpasang"
                    item.isLikelyFinancial -> " · Bank/E-Wallet"
                    else -> ""
                }
                titleTv.text = "${item.appName}$tagLabel"
                subTv.text = item.packageName
                val currentSaved = Prefs.getPackages(this@MainActivity)
                cb.isChecked = currentSaved.any { it.equals(item.packageName, ignoreCase = true) }

                container.setOnClickListener {
                    val isCurrentlySaved = Prefs.getPackages(this@MainActivity)
                        .any { it.equals(item.packageName, ignoreCase = true) }
                    if (isCurrentlySaved) {
                        Prefs.removePackage(this@MainActivity, item.packageName)
                        cb.isChecked = false
                    } else {
                        Prefs.addPackage(this@MainActivity, item.packageName)
                        cb.isChecked = true
                    }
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
            renderWhitelistPackages()
            updateWhitelistModeText(Prefs.isWhitelistEnabled(this))
        }

        dialog.setOnDismissListener {
            renderWhitelistPackages()
            updateWhitelistModeText(Prefs.isWhitelistEnabled(this))
        }

        dialog.show()
    }

    private fun showAddManualPackageDialog() {
        if (dbExecutor.isShutdown) return
        dbExecutor.execute {
            val blocked = OfflineQueue.getRecentBlockedPackages(applicationContext, limit = 5)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread

                val input = EditText(this).apply {
                    hint = "Contoh: com.bca.mybca.omni.android"
                    setPadding(40, 24, 40, 24)
                }

                val hintMsg = if (blocked.isNotEmpty()) {
                    "Masukkan nama package aplikasi Android secara persis.\n\nPackage terblokir terbaru yang terdeteksi:\n• " +
                        blocked.joinToString("\n• ")
                } else {
                    "Masukkan nama package aplikasi Android secara persis (dapat dilihat pada Detail Aplikasi / Pusat Diagnostik)."
                }

                AlertDialog.Builder(this)
                    .setTitle("Tambah Package Manual")
                    .setMessage(hintMsg)
                    .setView(input)
                    .setPositiveButton("Tambahkan") { _, _ ->
                        val pkg = input.text.toString().trim()
                        if (pkg.length < 3 || !pkg.contains(".")) {
                            toast("Format package name tidak valid (contoh: id.dana).")
                            return@setPositiveButton
                        }
                        val added = Prefs.addPackage(this, pkg)
                        renderWhitelistPackages()
                        updateWhitelistModeText(Prefs.isWhitelistEnabled(this))
                        toast(if (added) "Package '$pkg' ditambahkan." else "'$pkg' sudah ada di daftar.")
                    }
                    .setNegativeButton("Batal", null)
                    .show()
            }
        }
    }

    // ──────────────── TAB 4: DIAGNOSTIK & PERANGKAT CONTROLLER ────────────────

    private fun setupDiagnosticsTab() {
        btnOpenNotifPerm.setOnClickListener {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }

        btnRebindService.setOnClickListener {
            if (!ListenerLifecycleHelper.isPermissionGranted(this)) {
                toast("Izin Akses Notifikasi belum aktif. Membuka pengaturan...")
                startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
                return@setOnClickListener
            }
            val requested = ListenerLifecycleHelper.ensureBoundIfPermitted(this, forceManualRebind = true)
            loadDiagnosticsTab()
            toast(
                if (requested) "Permintaan sambung ulang listener dikirim ke sistem Android."
                else "Gagal mengirim permintaan sambung ulang."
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
            toast("Device ID disalin.")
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
            applyStatusPill(deviceRegBadge, "Terdaftar", R.drawable.bg_pill_connected, R.color.color_emerald_text)
        } else {
            applyStatusPill(deviceRegBadge, "Belum Sinkron", R.drawable.bg_pill_pending, R.color.color_amber_text)
        }

        val (battery, charging) = DeviceManager.getBatteryInfo(this)
        deviceBatteryDetail.text = if (battery >= 0) "$battery% (${if (charging) "Mengisi" else "Baterai"})" else "100%"
        deviceNetworkDetail.text = DeviceManager.getNetworkType(this)

        if (dbExecutor.isShutdown) return
        dbExecutor.execute {
            val snap = NotificationDiagnostics.getSnapshot(applicationContext)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread

                if (snap.permissionEnabled) {
                    notifPermSubtext.text = "Izin sistem aktif"
                    notifPermSubtext.setTextColor(getColor(R.color.color_emerald_text))
                    btnOpenNotifPerm.text = "Aktif"
                } else {
                    notifPermSubtext.text = "Izin baca notifikasi belum diberikan"
                    notifPermSubtext.setTextColor(getColor(R.color.color_rose_text))
                    btnOpenNotifPerm.text = "Buka Izin"
                }

                when {
                    snap.listenerConnected -> {
                        notifListenerConnSubtext.text = "Terhubung ke sistem Android · Siaga menerima notifikasi"
                        notifListenerConnSubtext.setTextColor(getColor(R.color.color_emerald_text))
                    }
                    snap.permissionEnabled -> {
                        notifListenerConnSubtext.text = "Izin aktif namun service belum terikat OS"
                        notifListenerConnSubtext.setTextColor(getColor(R.color.color_amber_text))
                    }
                    else -> {
                        notifListenerConnSubtext.text = "Terputus · Izin Notification Listener mati"
                        notifListenerConnSubtext.setTextColor(getColor(R.color.color_rose_text))
                    }
                }

                if (snap.batteryOptimizedIgnored) {
                    notifBatterySubtext.text = "Tidak dibatasi OS (Unrestricted)"
                    notifBatterySubtext.setTextColor(getColor(R.color.color_emerald_text))
                    btnOpenBatteryPerm.text = "Optimal"
                } else {
                    notifBatterySubtext.text = "Dibatasi penghemat daya OS (berisiko tertunda)"
                    notifBatterySubtext.setTextColor(getColor(R.color.color_amber_text))
                    btnOpenBatteryPerm.text = "Atur"
                }
            }
        }
    }

    private fun showOemBackgroundTransparencyDialog() {
        AlertDialog.Builder(this)
            .setTitle("Pengaturan Latar Belakang Perangkat")
            .setMessage(
                "Sistem Android OEM tertentu membatasi proses latar belakang untuk menghemat baterai.\n\n" +
                    "Agar NotificationListenerService tetap berjalan stabil:\n" +
                    "1. Pengaturan > Aplikasi > FALYZX Gateway > Baterai > Pilih 'Tidak Dibatasi (Unrestricted)'.\n" +
                    "2. Xiaomi / POCO / Redmi: Aktifkan 'Mulai Otomatis (Autostart)' dan kunci di Recent Apps.\n" +
                    "3. Oppo / Realme / Vivo: Izinkan 'Auto-launch' & 'Jalan di Latar Belakang'.\n" +
                    "4. Samsung: Keluarkan aplikasi dari daftar 'Sleeping Apps'."
            )
            .setPositiveButton("Tutup", null)
            .setNeutralButton("Buka Setelan Baterai") { _, _ ->
                requestIgnoreBatteryOptimizations()
            }
            .show()
    }

    // ──────────────── TAB 5: PENGATURAN CONTROLLER ────────────────

    private fun setupSettingsTab() {
        btnToggleRevealLicenseKey.setOnClickListener {
            val fullKey = Prefs.getLicense(this)
            if (fullKey.isBlank()) return@setOnClickListener
            isLicenseRevealed = !isLicenseRevealed
            if (isLicenseRevealed) {
                settingsLicenseKeyText.text = fullKey
                btnToggleRevealLicenseKey.text = "Sembunyikan"
            } else {
                settingsLicenseKeyText.text = Prefs.maskLicenseKey(fullKey)
                btnToggleRevealLicenseKey.text = "Lihat"
            }
        }

        btnCopyLicenseKey.setOnClickListener {
            val key = Prefs.getLicense(this)
            copyToClipboard("API Key", key, isSensitive = true)
            toast("API Key disalin ke clipboard.")
        }

        btnChangeApiKey.setOnClickListener {
            showChangeApiKeyDialog()
        }

        btnSaveServerUrl.setOnClickListener {
            val rawUrl = settingsUrlInput.text.toString()
            val url = NotificationDeliveryManager.normalizeBaseUrl(rawUrl)
            if (url.isBlank()) {
                toast("URL Server wajib menggunakan HTTPS yang valid.")
                return@setOnClickListener
            }
            Prefs.setBaseUrl(this, url)
            settingsUrlInput.setText(Prefs.getBaseUrl(this))
            toast("Server URL berhasil disimpan.")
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
            toast(if (isChecked) "Layar kasir tetap menyala diaktifkan" else "Mode layar normal aktif")
        }

        rowSettingDiagnostics.setOnClickListener {
            startActivity(Intent(this, DiagnosticActivity::class.java))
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
                .setTitle("FALYZX Gateway")
                .setMessage(
                    "Versi ${DeviceManager.getAppVersion(this)} (Build 15)\n\n" +
                    "Sistem Gateway Notifikasi Pembayaran QRIS Real-time.\n" +
                    "Dilengkapi enkripsi Android Keystore AES-256 GCM, antrean sinkronisasi offline SQLite, dan filter privasi transaksi otomatis.\n\n" +
                    "Hak Cipta © 2026 FALYZX Gateway. Seluruh hak cipta dilindungi."
                )
                .setPositiveButton("Tutup", null)
                .show()
        }

        btnRevokeDevice.setOnClickListener { showRevokeDeviceConfirmation() }

        btnLogout.setOnClickListener { showLogoutConfirmation() }
    }

    @SuppressLint("SetTextI18n")
    private fun loadSettingsTab() {
        val store = Prefs.getStoreName(this).ifBlank { "Merchant" }
        val email = Prefs.getEmail(this).ifBlank { "merchant@falyzx.com" }
        val license = Prefs.getLicense(this)
        val valid = Prefs.isSessionValid(this)

        settingsStoreName.text = store
        settingsEmail.text = email

        if (valid) {
            applyStatusPill(settingsKeyStatusBadge, "Terverifikasi", R.drawable.bg_pill_connected, R.color.color_emerald_text)
        } else {
            applyStatusPill(settingsKeyStatusBadge, "Tidak Valid (401)", R.drawable.bg_pill_disconnected, R.color.color_rose_text)
        }

        settingsLicenseKeyText.text = if (isLicenseRevealed) license else Prefs.maskLicenseKey(license)
        btnToggleRevealLicenseKey.text = if (isLicenseRevealed) "Sembunyikan" else "Lihat"
        settingsUrlInput.setText(Prefs.getBaseUrl(this))
        switchKeepScreenOn.isChecked = Prefs.isKeepScreenOn(this)
        settingsAppVersionText.text = "FALYZX Gateway ${DeviceManager.getAppVersion(this)}"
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
                            errorText.text = "URL server dari konfigurasi JSON wajib memakai HTTPS yang aman."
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
                errorText.text = "Masukkan API Key baru yang valid (minimal 8 karakter)."
                return@setOnClickListener
            }

            btnVerifySave.isEnabled = false
            btnCancel.isEnabled = false
            inputNewKey.isEnabled = false
            dialog.setCancelable(false)
            progressContainer.visibility = View.VISIBLE
            progressText.text = "Memverifikasi key baru & akses merchant ke server..."

            NotificationDeliveryManager.verifyApiKeyAsync(this, candidateUrl, candidateKey) { result ->
                progressContainer.visibility = View.GONE
                btnVerifySave.isEnabled = true
                btnCancel.isEnabled = true
                inputNewKey.isEnabled = true
                dialog.setCancelable(true)

                if (!result.isValid) {
                    errorBanner.visibility = View.VISIBLE
                    errorText.text = result.errorMessage + "\n\nAPI Key lama tetap dipertahankan."
                    return@verifyApiKeyAsync
                }

                val previousMerchantId = Prefs.getMerchantId(this)
                if (previousMerchantId.isNotBlank() && previousMerchantId != result.merchantId) {
                    AlertDialog.Builder(this)
                        .setTitle("Konfirmasi Perubahan Merchant")
                        .setMessage(
                            "API Key baru valid untuk merchant '${result.storeName}', yang berbeda dari merchant sebelumnya ('${Prefs.getStoreName(this)}').\n\n" +
                                "Lanjutkan mengganti ke API Key ini? Data antrean offline lokal tetap dipertahankan."
                        )
                        .setPositiveButton("Ya, Gunakan Key Baru") { _, _ ->
                            commitVerifiedApiKey(
                                dialog = dialog,
                                newKey = candidateKey,
                                newUrl = if (urlChangedFromJson) candidateUrl else null,
                                verification = result
                            )
                        }
                        .setNegativeButton("Batal", null)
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
        if (!newUrl.isNullOrBlank()) {
            Prefs.setBaseUrl(this, newUrl)
        }
        Prefs.setLicense(this, newKey)
        Prefs.setMerchantId(this, verification.merchantId)
        val existingEmail = Prefs.getEmail(this).ifBlank { "Kunci Gateway" }
        Prefs.setAccount(this, existingEmail, verification.storeName)
        Prefs.setSessionValid(this, true)

        val effectiveBase = Prefs.getBaseUrl(this)
        DeviceManager.registerDeviceAsync(this, newKey, effectiveBase) { _, _ -> }

        val time = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
        Prefs.appendLog(this, "[$time] API KEY DIGANTI: Terverifikasi untuk ${verification.storeName} (${Prefs.maskLicenseKey(newKey)})")

        if (dbExecutor.isShutdown) return
        dbExecutor.execute {
            val pendingCount = OfflineQueue.count(applicationContext)
            if (pendingCount > 0) {
                OfflineQueue.requeueAllFailed(applicationContext)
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
                    .setTitle("API Key Berhasil Diperbarui")
                    .setMessage(
                        "Kunci baru terverifikasi aktif untuk merchant '${verification.storeName}'.\n" +
                            if (pendingCount > 0) "$pendingCount transaksi di antrean offline sedang disinkronkan menggunakan API Key baru."
                            else "Perangkat siap memproses notifikasi QRIS."
                    )
                    .setPositiveButton("OK", null)
                    .show()
            }
        }
    }

    // ──────────────── TEST NOTIFIKASI SERVER ────────────────

    private fun sendTestNotification() {
        val license = Prefs.getLicense(this)
        val base = NotificationDeliveryManager.normalizeBaseUrl(Prefs.getBaseUrl(this))
        if (license.isBlank() || base.isBlank()) {
            toast("API Key atau URL server belum diisi.")
            return
        }

        btnQuickTest.isEnabled = false
        val dummyText = "Pembayaran QRIS sebesar Rp 2.500 berhasil diterima dari TEST MERCHANT JOY"
        val idempotency = "test_idemp_" + UUID.randomUUID().toString()
        val correlationId = "test_corr_" + UUID.randomUUID().toString()

        thread {
            val res = NotificationDeliveryManager.deliverNotificationWithRetries(
                context = applicationContext,
                pkg = "id.dana.test",
                appName = "DANA (Uji Transaksi)",
                sanitizedPayload = dummyText,
                extractedAmount = 2500L,
                correlationId = correlationId,
                idempotencyKey = idempotency
            )

            val msg = "Uji Server HTTP ${res.httpCode} (${res.status})"
            val time = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
            Prefs.appendLog(applicationContext, "[$time] $msg | ${res.message}")

            runOnUiThread {
                btnQuickTest.isEnabled = true
                refreshAllData()
                toast(msg)
            }
        }
    }

    // ──────────────── CONNECTION MONITOR CALLBACK ────────────────

    override fun onNetworkChanged(isConnected: Boolean, networkType: String) {
        runOnUiThread {
            if (isConnected) {
                applyStatusPill(homeOnlineBadge, "Online", R.drawable.bg_pill_connected, R.color.color_emerald_text)
                homeServerStatusIcon.setColorFilter(getColor(R.color.color_emerald_text))
                homeServerStatusTitle.text = "Tersambung ($networkType)"
                homeServerStatusDesc.text = "Koneksi gateway aktif · Siaga memproses mutasi"
            } else {
                applyStatusPill(homeOnlineBadge, "Offline", R.drawable.bg_pill_disconnected, R.color.color_rose_text)
                homeServerStatusIcon.setColorFilter(getColor(R.color.color_rose_text))
                homeServerStatusTitle.text = "Perangkat Offline"
                homeServerStatusDesc.text = "Mutasi disimpan di antrean SQLite lokal"
                homePingBadge.text = "-- ms"
            }
        }
    }

    override fun onPingCompleted(latencyMs: Long, isSuccess: Boolean) {
        runOnUiThread {
            if (isSuccess && latencyMs >= 0) {
                homePingBadge.text = "${latencyMs}ms"
                homeServerStatusDesc.text = "Latensi respons ${latencyMs}ms · Gateway normal"
            } else {
                homePingBadge.text = "Timeout"
                homeServerStatusDesc.text = "Server lambat atau tidak merespon"
            }
            refreshAllData()
        }
    }

    // ──────────────── DIALOGS & ACTION HELPERS ────────────────

    private fun showRevokeDeviceConfirmation() {
        AlertDialog.Builder(this)
            .setTitle("Cabut Registrasi Perangkat?")
            .setMessage("Tindakan ini akan menghapus master key Keystore di HP ini, mencabut registrasi dari server gateway, dan membersihkan seluruh riwayat antrean offline.")
            .setPositiveButton("Cabut Sekarang") { _, _ ->
                toast("Mencabut perangkat dari server...")
                DeviceManager.revokeDeviceAsync(this) {
                    runOnUiThread {
                        toast("Perangkat berhasil dicabut.")
                        goToLogin()
                    }
                }
            }
            .setNegativeButton("Batal", null)
            .show()
    }

    private fun showLogoutConfirmation() {
        AlertDialog.Builder(this)
            .setTitle("Keluar Akun?")
            .setMessage("Jika hanya ingin mengganti API Key tanpa keluar akun, gunakan tombol 'Ganti API Key'. Keluar akun akan memutuskan forwarder dari akun merchant.")
            .setPositiveButton("Keluar") { _, _ ->
                Prefs.clearAccount(this)
                toast("Telah keluar dari akun.")
                goToLogin()
            }
            .setNegativeButton("Batal", null)
            .show()
    }

    private fun showUpdateDialog(update: UpdateInfo) {
        if (update.hasUpdate) {
            AlertDialog.Builder(this)
                .setTitle("Pembaruan Tersedia: ${update.latestVersionName}")
                .setMessage("${update.changelog}\n\nIngin mengunduh versi terbaru sekarang?")
                .setPositiveButton("Unduh APK") { _, _ ->
                    if (update.downloadUrl.isNotBlank()) {
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(update.downloadUrl)))
                    }
                }
                .setNegativeButton("Nanti", null)
                .show()
        } else {
            AlertDialog.Builder(this)
                .setTitle("Aplikasi Sudah Versi Terbaru")
                .setMessage("Versi ${update.latestVersionName}\n${update.changelog}")
                .setPositiveButton("OK", null)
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
