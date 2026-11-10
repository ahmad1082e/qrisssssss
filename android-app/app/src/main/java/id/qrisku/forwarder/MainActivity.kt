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
import kotlin.concurrent.thread

/**
 * Main Dashboard Factqris Joy Forwarder.
 * Mengelola navigasi 5 tab, manajemen penggantian API Key aman tanpa logout,
 * whitelist aplikasi dinamis berbasis PackageManager, serta pintasan ke Diagnostic Center.
 */
class MainActivity : AppCompatActivity(), ConnectionMonitor.ConnectionListener {

    private lateinit var bottomNavigation: BottomNavigationView

    // Container 5 Tabs
    private lateinit var swipeRefreshHome: SwipeRefreshLayout
    private lateinit var tabActivityContainer: LinearLayout
    private lateinit var tabDevicesContainer: ScrollView
    private lateinit var tabNotificationsContainer: ScrollView
    private lateinit var tabSettingsContainer: ScrollView

    // Tab 1: Home Views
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
    private lateinit var btnClearLog: TextView
    private lateinit var homeLogView: TextView
    private lateinit var homeLogScrollView: ScrollView

    // Tab 2: Activity Views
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

    // Tab 3: Devices Views
    private lateinit var deviceModelText: TextView
    private lateinit var deviceOsText: TextView
    private lateinit var deviceRegBadge: TextView
    private lateinit var deviceIdText: TextView
    private lateinit var btnCopyDeviceId: Button
    private lateinit var deviceBatteryDetail: TextView
    private lateinit var deviceNetworkDetail: TextView
    private lateinit var btnRebindService: Button
    private lateinit var btnRevokeDevice: Button

    // Tab 4: Notifications, Diagnostics & Dynamic Whitelist Views
    private lateinit var notifPermSubtext: TextView
    private lateinit var notifListenerConnSubtext: TextView
    private lateinit var notifBatterySubtext: TextView
    private lateinit var btnOpenNotifPerm: Button
    private lateinit var btnQuickDiagnosticCenter: Button
    private lateinit var btnOpenBatteryPerm: Button
    private lateinit var btnOemGuide: TextView
    private lateinit var switchKeepScreenOn: SwitchCompat
    private lateinit var btnOpenDiagnosticCenterMain: Button
    private lateinit var switchWhitelistEnabled: SwitchCompat
    private lateinit var whitelistModeSubtext: TextView
    private lateinit var btnPickInstalledApp: Button
    private lateinit var btnAddManualPackage: Button
    private lateinit var btnResetDefaultPackages: Button
    private lateinit var whitelistPackagesContainer: LinearLayout

    // Tab 5: Settings Views
    private lateinit var settingsStoreName: TextView
    private lateinit var settingsEmail: TextView
    private lateinit var settingsKeyStatusBadge: TextView
    private lateinit var settingsLicenseKeyText: TextView
    private lateinit var btnToggleRevealLicenseKey: Button
    private lateinit var btnCopyLicenseKey: Button
    private lateinit var btnChangeApiKey: Button
    private lateinit var settingsUrlInput: EditText
    private lateinit var btnSaveServerUrl: Button
    private lateinit var settingsAppVersionText: TextView
    private lateinit var btnCheckAppUpdate: Button
    private lateinit var btnLogout: Button

    private var isLicenseRevealed = false
    private var suppressWhitelistToggleCallback = false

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
        setupDevicesTab()
        setupNotificationsTab()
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
        loadNotificationsTab()
        loadSettingsTab()
        applyKeepScreenOn(Prefs.isKeepScreenOn(this))
    }

    override fun onDestroy() {
        super.onDestroy()
        ConnectionMonitor.removeListener(this)
    }

    private fun bindViews() {
        bottomNavigation = findViewById(R.id.bottomNavigation)

        swipeRefreshHome = findViewById(R.id.swipeRefreshHome)
        tabActivityContainer = findViewById(R.id.tabActivityContainer)
        tabDevicesContainer = findViewById(R.id.tabDevicesContainer)
        tabNotificationsContainer = findViewById(R.id.tabNotificationsContainer)
        tabSettingsContainer = findViewById(R.id.tabSettingsContainer)

        // Home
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
        btnClearLog = findViewById(R.id.btnClearLog)
        homeLogView = findViewById(R.id.homeLogView)
        homeLogScrollView = findViewById(R.id.homeLogScrollView)

        // Activity
        swipeRefreshActivity = findViewById(R.id.swipeRefreshActivity)
        activitySearchInput = findViewById(R.id.activitySearchInput)
        activityRecyclerView = findViewById(R.id.activityRecyclerView)
        activityEmptyState = findViewById(R.id.activityEmptyState)
        chipFilterAll = findViewById(R.id.chipFilterAll)
        chipFilterSuccess = findViewById(R.id.chipFilterSuccess)
        chipFilterPending = findViewById(R.id.chipFilterPending)
        chipFilterIgnored = findViewById(R.id.chipFilterIgnored)

        // Devices
        deviceModelText = findViewById(R.id.deviceModelText)
        deviceOsText = findViewById(R.id.deviceOsText)
        deviceRegBadge = findViewById(R.id.deviceRegBadge)
        deviceIdText = findViewById(R.id.deviceIdText)
        btnCopyDeviceId = findViewById(R.id.btnCopyDeviceId)
        deviceBatteryDetail = findViewById(R.id.deviceBatteryDetail)
        deviceNetworkDetail = findViewById(R.id.deviceNetworkDetail)
        btnRebindService = findViewById(R.id.btnRebindService)
        btnRevokeDevice = findViewById(R.id.btnRevokeDevice)

        // Notifications & Whitelist
        notifPermSubtext = findViewById(R.id.notifPermSubtext)
        notifListenerConnSubtext = findViewById(R.id.notifListenerConnSubtext)
        notifBatterySubtext = findViewById(R.id.notifBatterySubtext)
        btnOpenNotifPerm = findViewById(R.id.btnOpenNotifPerm)
        btnQuickDiagnosticCenter = findViewById(R.id.btnQuickDiagnosticCenter)
        btnOpenBatteryPerm = findViewById(R.id.btnOpenBatteryPerm)
        btnOemGuide = findViewById(R.id.btnOemGuide)
        switchKeepScreenOn = findViewById(R.id.switchKeepScreenOn)
        btnOpenDiagnosticCenterMain = findViewById(R.id.btnOpenDiagnosticCenterMain)
        switchWhitelistEnabled = findViewById(R.id.switchWhitelistEnabled)
        whitelistModeSubtext = findViewById(R.id.whitelistModeSubtext)
        btnPickInstalledApp = findViewById(R.id.btnPickInstalledApp)
        btnAddManualPackage = findViewById(R.id.btnAddManualPackage)
        btnResetDefaultPackages = findViewById(R.id.btnResetDefaultPackages)
        whitelistPackagesContainer = findViewById(R.id.whitelistPackagesContainer)

        // Settings
        settingsStoreName = findViewById(R.id.settingsStoreName)
        settingsEmail = findViewById(R.id.settingsEmail)
        settingsKeyStatusBadge = findViewById(R.id.settingsKeyStatusBadge)
        settingsLicenseKeyText = findViewById(R.id.settingsLicenseKeyText)
        btnToggleRevealLicenseKey = findViewById(R.id.btnToggleRevealLicenseKey)
        btnCopyLicenseKey = findViewById(R.id.btnCopyLicenseKey)
        btnChangeApiKey = findViewById(R.id.btnChangeApiKey)
        settingsUrlInput = findViewById(R.id.settingsUrlInput)
        btnSaveServerUrl = findViewById(R.id.btnSaveServerUrl)
        settingsAppVersionText = findViewById(R.id.settingsAppVersionText)
        btnCheckAppUpdate = findViewById(R.id.btnCheckAppUpdate)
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
                R.id.nav_devices -> {
                    showTab(2)
                    loadDevicesTab()
                    true
                }
                R.id.nav_notifications -> {
                    showTab(3)
                    loadNotificationsTab()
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
        swipeRefreshHome.visibility = if (index == 0) View.VISIBLE else View.GONE
        tabActivityContainer.visibility = if (index == 1) View.VISIBLE else View.GONE
        tabDevicesContainer.visibility = if (index == 2) View.VISIBLE else View.GONE
        tabNotificationsContainer.visibility = if (index == 3) View.VISIBLE else View.GONE
        tabSettingsContainer.visibility = if (index == 4) View.VISIBLE else View.GONE
    }

    // ──────────────── TAB 1: HOME CONTROLLER ────────────────

    private fun setupHomeTab() {
        swipeRefreshHome.setOnRefreshListener {
            refreshAllData()
            swipeRefreshHome.isRefreshing = false
        }

        btnQuickFlush.setOnClickListener {
            val count = OfflineQueue.count(this)
            if (count == 0) {
                toast("Antrean offline bersih, tidak ada transaksi tertunda.")
                return@setOnClickListener
            }
            btnQuickFlush.isEnabled = false
            toast("Mengirim $count transaksi tertunda ke server...")
            thread {
                OfflineQueue.requeueAllFailed(applicationContext)
                val summary = NotificationDeliveryManager.flushPendingQueue(applicationContext, limit = 30)
                runOnUiThread {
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

        btnClearLog.setOnClickListener {
            Prefs.clearLog(this)
            renderLog()
            toast("Log konsol dibersihkan.")
        }
    }

    @SuppressLint("SetTextI18n")
    private fun refreshAllData() {
        val store = Prefs.getStoreName(this).ifBlank { "Toko Saya" }
        homeGreetingText.text = "Halo, $store"

        val snap = NotificationDiagnostics.getSnapshot(this)
        when {
            !snap.sessionValid && snap.apiKeyConfigured -> {
                homeAlertBanner.visibility = View.VISIBLE
                homeAlertTitle.text = "API Key Ditolak Server (401)"
                homeAlertDesc.text = "Ketuk di sini untuk mengganti API Key di Pengaturan tanpa kehilangan antrean offline."
                homeAlertBanner.setOnClickListener {
                    bottomNavigation.selectedItemId = R.id.nav_settings
                }
            }
            !snap.permissionEnabled -> {
                homeAlertBanner.visibility = View.VISIBLE
                homeAlertTitle.text = "Izin Notification Listener Mati"
                homeAlertDesc.text = "Aplikasi tidak dapat membaca mutasi QRIS. Ketuk untuk membuka Pengaturan & Diagnostik."
                homeAlertBanner.setOnClickListener {
                    startActivity(Intent(this, DiagnosticActivity::class.java))
                }
            }
            !snap.listenerConnected -> {
                homeAlertBanner.visibility = View.VISIBLE
                homeAlertTitle.text = "Notification Listener Belum Terhubung ke OS"
                homeAlertDesc.text = "Izin aktif namun service terputus. Ketuk untuk membuka Notification Diagnostic Center."
                homeAlertBanner.setOnClickListener {
                    startActivity(Intent(this, DiagnosticActivity::class.java))
                }
            }
            else -> {
                homeAlertBanner.visibility = View.GONE
            }
        }

        val syncs = OfflineQueue.getSyncHistory(this, limit = 1)
        if (syncs.isNotEmpty()) {
            val fmt = SimpleDateFormat("HH:mm:ss", Locale.getDefault())
            homeLastSyncText.text = "Sinkronisasi: ${fmt.format(Date(syncs[0].timestamp))}"
        } else {
            val statusTxt = if (snap.listenerConnected) "Listener Terhubung" else "Listener Terputus"
            homeLastSyncText.text = "$statusTxt · ${snap.whitelistedCount} App Dipantau"
        }

        val metrics = OfflineQueue.getTodayMetricsBreakdown(this)
        metricTotalToday.text = metrics.totalToday.toString()
        metricSuccessToday.text = metrics.successToday.toString()
        metricPendingCount.text = metrics.pendingCount.toString()
        metricPendingStatus.text = if (metrics.pendingCount == 0) "Antrean bersih" else "${metrics.pendingCount} transaksi tertunda"

        val (battery, charging) = DeviceManager.getBatteryInfo(this)
        metricBatteryText.text = if (battery >= 0) "$battery%" else "100%"
        metricDeviceSubtext.text = if (charging) "Mengisi daya" else "Daya baterai"

        renderLog()
        loadRecentActivity()
    }

    private fun loadRecentActivity() {
        val history = OfflineQueue.getNotificationHistory(this, limit = 4)
        homeRecentList.removeAllViews()

        if (history.isEmpty()) {
            homeEmptyActivityText.visibility = View.VISIBLE
            homeRecentList.addView(homeEmptyActivityText)
        } else {
            homeEmptyActivityText.visibility = View.GONE
            val inflater = LayoutInflater.from(this)
            val timeFmt = SimpleDateFormat("HH:mm", Locale.getDefault())

            for (item in history) {
                val itemView = inflater.inflate(R.layout.item_notification_history, homeRecentList, false)
                val sourceBadge: TextView = itemView.findViewById(R.id.itemSourceBadge)
                val timeText: TextView = itemView.findViewById(R.id.itemTimeText)
                val statusBadge: TextView = itemView.findViewById(R.id.itemStatusBadge)
                val amountText: TextView = itemView.findViewById(R.id.itemAmountText)
                val snippetText: TextView = itemView.findViewById(R.id.itemSnippetText)

                sourceBadge.text = item.sourceName.ifBlank { item.pkg.substringAfterLast('.') }
                timeText.text = timeFmt.format(Date(item.timestamp))

                if (item.amount > 0) {
                    amountText.text = "Rp %,d".format(item.amount).replace(',', '.')
                } else {
                    amountText.text = "Notifikasi Transaksi"
                }

                when {
                    item.status.contains("MATCHED", ignoreCase = true) || item.status.contains("LUNAS", ignoreCase = true) -> {
                        statusBadge.text = "LUNAS"
                        statusBadge.setBackgroundResource(R.drawable.bg_pill_connected)
                        statusBadge.setTextColor(getColor(R.color.color_emerald_text))
                    }
                    item.status.contains("VERIFICATION", ignoreCase = true) || item.status.contains("REVIEW", ignoreCase = true) -> {
                        statusBadge.text = "VERIFIKASI"
                        statusBadge.setBackgroundResource(R.drawable.bg_pill_pending)
                        statusBadge.setTextColor(getColor(R.color.color_amber_text))
                    }
                    item.status.contains("UNMATCHED", ignoreCase = true) -> {
                        statusBadge.text = "TIDAK COCOK"
                        statusBadge.setBackgroundResource(R.drawable.bg_button_outline)
                        statusBadge.setTextColor(getColor(R.color.color_text_muted))
                    }
                    item.status.contains("EVENT_RECEIVED", ignoreCase = true) || item.status.contains("SUCCESS", ignoreCase = true) || item.status.contains("DELIVERED", ignoreCase = true) -> {
                        statusBadge.text = "TERSIMPAN"
                        statusBadge.setBackgroundResource(R.drawable.bg_pill_connected)
                        statusBadge.setTextColor(getColor(R.color.color_emerald_text))
                    }
                    item.status.contains("QUEUED", ignoreCase = true) || item.status.contains("PENDING", ignoreCase = true) || item.status.contains("SENDING", ignoreCase = true) -> {
                        statusBadge.text = "ANTREAN"
                        statusBadge.setBackgroundResource(R.drawable.bg_pill_pending)
                        statusBadge.setTextColor(getColor(R.color.color_amber_text))
                    }
                    item.status.contains("ERROR", ignoreCase = true) || item.status.contains("FAIL", ignoreCase = true) -> {
                        statusBadge.text = "GAGAL KIRIM"
                        statusBadge.setBackgroundResource(R.drawable.bg_pill_disconnected)
                        statusBadge.setTextColor(getColor(R.color.color_rose_text))
                    }
                    else -> {
                        statusBadge.text = item.status.take(12)
                        statusBadge.setBackgroundResource(R.drawable.bg_button_outline)
                        statusBadge.setTextColor(getColor(R.color.color_text_muted))
                    }
                }

                snippetText.text = item.snippet
                itemView.setOnClickListener { NotificationHistoryAdapter.showDetailDialog(this, item) }
                homeRecentList.addView(itemView)
            }
        }
    }

    private fun renderLog() {
        val log = Prefs.getLog(this)
        homeLogView.text = if (log.isBlank()) "Belum ada aktivitas mutasi tercatat." else log
        homeLogScrollView.post { homeLogScrollView.fullScroll(ScrollView.FOCUS_UP) }
    }

    // ──────────────── TAB 2: ACTIVITY CONTROLLER ────────────────

    private fun setupActivityTab() {
        historyAdapter = NotificationHistoryAdapter { item ->
            NotificationHistoryAdapter.showDetailDialog(this, item)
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
                loadActivityHistory()
            }
            override fun afterTextChanged(s: Editable?) {}
        })

        chipFilterAll.setOnClickListener { setStatusFilter("ALL") }
        chipFilterSuccess.setOnClickListener { setStatusFilter("SUCCESS") }
        chipFilterPending.setOnClickListener { setStatusFilter("PENDING") }
        chipFilterIgnored.setOnClickListener { setStatusFilter("IGNORED") }
    }

    private fun setStatusFilter(filter: String) {
        currentStatusFilter = filter

        chipFilterAll.setBackgroundResource(if (filter == "ALL") R.drawable.bg_button_primary else R.drawable.bg_button_outline)
        chipFilterAll.setTextColor(if (filter == "ALL") 0xFFFFFFFF.toInt() else getColor(R.color.color_text_secondary))

        chipFilterSuccess.setBackgroundResource(if (filter == "SUCCESS") R.drawable.bg_button_primary else R.drawable.bg_button_outline)
        chipFilterSuccess.setTextColor(if (filter == "SUCCESS") 0xFFFFFFFF.toInt() else getColor(R.color.color_text_secondary))

        chipFilterPending.setBackgroundResource(if (filter == "PENDING") R.drawable.bg_button_primary else R.drawable.bg_button_outline)
        chipFilterPending.setTextColor(if (filter == "PENDING") 0xFFFFFFFF.toInt() else getColor(R.color.color_text_secondary))

        chipFilterIgnored.setBackgroundResource(if (filter == "IGNORED") R.drawable.bg_button_primary else R.drawable.bg_button_outline)
        chipFilterIgnored.setTextColor(if (filter == "IGNORED") 0xFFFFFFFF.toInt() else getColor(R.color.color_text_secondary))

        loadActivityHistory()
    }

    private fun loadActivityHistory() {
        val results = OfflineQueue.searchAndFilterHistory(
            context = this,
            query = currentSearchQuery,
            statusFilter = currentStatusFilter,
            dateFilter = "ALL",
            limit = 100
        )

        historyAdapter.submitList(results)
        if (results.isEmpty()) {
            activityEmptyState.visibility = View.VISIBLE
            activityRecyclerView.visibility = View.GONE
        } else {
            activityEmptyState.visibility = View.GONE
            activityRecyclerView.visibility = View.VISIBLE
        }
    }

    // ──────────────── TAB 3: DEVICES CONTROLLER ────────────────

    private fun setupDevicesTab() {
        btnCopyDeviceId.setOnClickListener {
            val id = DeviceManager.getDeviceId(this)
            copyToClipboard("Device ID", id)
            toast("Device ID disalin ke clipboard.")
        }

        btnRebindService.setOnClickListener {
            if (!ListenerLifecycleHelper.isPermissionGranted(this)) {
                toast("Izin Akses Notifikasi belum aktif. Membuka pengaturan...")
                startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
                return@setOnClickListener
            }
            val requested = ListenerLifecycleHelper.ensureBoundIfPermitted(this, forceManualRebind = true)
            loadDevicesTab()
            toast(
                if (requested) "Permintaan sambung ulang listener (requestRebind) dikirim ke sistem Android."
                else "Gagal meminta requestRebind."
            )
        }

        btnRevokeDevice.setOnClickListener { showRevokeDeviceConfirmation() }
    }

    private fun loadDevicesTab() {
        val deviceName = DeviceManager.getDeviceName()
        val deviceId = DeviceManager.getDeviceId(this)
        deviceModelText.text = deviceName
        deviceOsText.text = DeviceManager.getOsVersion()

        if (Prefs.isDeviceRegistered(this)) {
            deviceRegBadge.text = "TERDAFTAR"
            deviceRegBadge.setBackgroundResource(R.drawable.bg_pill_connected)
            deviceRegBadge.setTextColor(getColor(R.color.color_emerald_text))
        } else {
            deviceRegBadge.text = "BELUM SINKRON"
            deviceRegBadge.setBackgroundResource(R.drawable.bg_pill_pending)
            deviceRegBadge.setTextColor(getColor(R.color.color_amber_text))
        }

        deviceIdText.text = if (deviceId.length > 12) {
            deviceId.take(8) + "••••••••" + deviceId.takeLast(4)
        } else {
            deviceId
        }

        val (battery, charging) = DeviceManager.getBatteryInfo(this)
        deviceBatteryDetail.text = if (battery >= 0) "$battery% (${if (charging) "Sedang Cas" else "Baterai"})" else "100%"
        deviceNetworkDetail.text = DeviceManager.getNetworkType(this)
    }

    // ──────────────── TAB 4: NOTIFICATIONS, DIAGNOSTICS & WHITELIST ────────────────

    private fun setupNotificationsTab() {
        btnOpenNotifPerm.setOnClickListener {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }

        btnQuickDiagnosticCenter.setOnClickListener {
            startActivity(Intent(this, DiagnosticActivity::class.java))
        }

        btnOpenDiagnosticCenterMain.setOnClickListener {
            startActivity(Intent(this, DiagnosticActivity::class.java))
        }

        btnOpenBatteryPerm.setOnClickListener { requestIgnoreBatteryOptimizations() }

        btnOemGuide.setOnClickListener { showOemBackgroundTransparencyDialog() }

        switchKeepScreenOn.setOnCheckedChangeListener { _, isChecked ->
            Prefs.setKeepScreenOn(this, isChecked)
            applyKeepScreenOn(isChecked)
            toast(if (isChecked) "Layar kasir akan tetap menyala" else "Mode layar normal aktif")
        }

        switchWhitelistEnabled.setOnCheckedChangeListener { _, isChecked ->
            if (suppressWhitelistToggleCallback) return@setOnCheckedChangeListener
            Prefs.setWhitelistEnabled(this, isChecked)
            updateWhitelistModeText(isChecked)
            toast(
                if (isChecked) "Filter whitelist diaktifkan (${Prefs.getPackages(this).size} aplikasi)."
                else "Filter whitelist dimatikan: seluruh notifikasi non-sistem diperiksa parser lokal."
            )
        }

        btnPickInstalledApp.setOnClickListener { showInstalledAppsPickerDialog() }

        btnAddManualPackage.setOnClickListener { showAddManualPackageDialog() }

        btnResetDefaultPackages.setOnClickListener {
            AlertDialog.Builder(this)
                .setTitle("Kembalikan Daftar Bank & E-Wallet Default?")
                .setMessage("Daftar whitelist saat ini akan diganti dengan daftar default bank & e-wallet Indonesia.")
                .setPositiveButton("Reset Default") { _, _ ->
                    Prefs.resetPackagesToDefault(this)
                    renderWhitelistPackages()
                    toast("Whitelist dikembalikan ke daftar default.")
                }
                .setNegativeButton("Batal", null)
                .show()
        }
    }

    @SuppressLint("SetTextI18n")
    private fun loadNotificationsTab() {
        val snap = NotificationDiagnostics.getSnapshot(this)

        if (snap.permissionEnabled) {
            notifPermSubtext.text = "Izin sistem aktif"
            notifPermSubtext.setTextColor(getColor(R.color.color_emerald_text))
            btnOpenNotifPerm.text = "Aktif"
        } else {
            notifPermSubtext.text = "Izin baca notifikasi belum diberikan!"
            notifPermSubtext.setTextColor(getColor(R.color.color_rose_text))
            btnOpenNotifPerm.text = "Buka Izin"
        }

        // Tampilkan status koneksi NYATA, jangan pernah tampilkan aktif jika service tidak terikat OS
        when {
            snap.listenerConnected -> {
                notifListenerConnSubtext.text = "Terhubung ke sistem Android · Siap menangkap notifikasi"
                notifListenerConnSubtext.setTextColor(getColor(R.color.color_emerald_text))
            }
            snap.permissionEnabled -> {
                notifListenerConnSubtext.text = "Izin aktif tetapi service BELUM TERIKAT OS. Buka Diagnostik."
                notifListenerConnSubtext.setTextColor(getColor(R.color.color_amber_text))
            }
            else -> {
                notifListenerConnSubtext.text = "Terputus · Izin Notification Listener mati"
                notifListenerConnSubtext.setTextColor(getColor(R.color.color_rose_text))
            }
        }

        if (snap.batteryOptimizedIgnored) {
            notifBatterySubtext.text = "Tidak Dibatasi (Unrestricted) · Meminimalkan pemutusan oleh Android"
            notifBatterySubtext.setTextColor(getColor(R.color.color_emerald_text))
            btnOpenBatteryPerm.text = "Optimal"
        } else {
            notifBatterySubtext.text = "Dibatasi penghemat daya OS (dapat ditidurkan OEM saat layar mati)"
            notifBatterySubtext.setTextColor(getColor(R.color.color_amber_text))
            btnOpenBatteryPerm.text = "Atur Baterai"
        }

        switchKeepScreenOn.isChecked = Prefs.isKeepScreenOn(this)

        suppressWhitelistToggleCallback = true
        switchWhitelistEnabled.isChecked = snap.whitelistEnabled
        suppressWhitelistToggleCallback = false
        updateWhitelistModeText(snap.whitelistEnabled)

        renderWhitelistPackages()
    }

    @SuppressLint("SetTextI18n")
    private fun updateWhitelistModeText(enabled: Boolean) {
        if (enabled) {
            whitelistModeSubtext.text =
                "Aktif (${Prefs.getPackages(this).size} package diizinkan). Notifikasi di luar daftar akan dicatat sebagai PACKAGE_NOT_ALLOWED."
            whitelistModeSubtext.setTextColor(getColor(R.color.color_text_secondary))
        } else {
            whitelistModeSubtext.text =
                "Whitelist MATI: semua aplikasi non-sistem diperiksa parser pembayaran lokal (filter keamanan OTP/PIN tetap aktif)."
            whitelistModeSubtext.setTextColor(getColor(R.color.color_amber_text))
        }
    }

    @SuppressLint("SetTextI18n")
    private fun renderWhitelistPackages() {
        val entries = WhitelistManager.getWhitelistedEntries(this)
        whitelistPackagesContainer.removeAllViews()

        if (entries.isEmpty()) {
            val emptyTv = TextView(this).apply {
                text = "Daftar whitelist kosong. Tekan '+ Pilih Aplikasi' untuk memilih aplikasi bank/e-wallet terpasang, atau matikan sakelar whitelist di atas."
                textSize = 12f
                setTextColor(getColor(R.color.color_amber_text))
                setPadding(8, 12, 8, 12)
            }
            whitelistPackagesContainer.addView(emptyTv)
            return
        }

        for (entry in entries) {
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
                setPadding(4, 10, 4, 10)
            }

            val textCol = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            }

            val statusSuffix = if (entry.isInstalled) {
                "Terpasang"
            } else {
                "Package tidak dikenal / belum terpasang"
            }
            val nameTv = TextView(this).apply {
                text = "${entry.appName} ($statusSuffix)"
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

            val btnRemove = Button(this).apply {
                text = "Hapus"
                textSize = 11f
                isAllCaps = false
                setTextColor(getColor(R.color.color_rose_text))
                setBackgroundResource(R.drawable.bg_button_outline)
                val lp = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    (32 * resources.displayMetrics.density).toInt()
                )
                lp.marginStart = 12
                layoutParams = lp
                setPadding(24, 0, 24, 0)
                setOnClickListener {
                    // Hapus hanya package ini tanpa menghapus package lain yang tersimpan!
                    Prefs.removePackage(this@MainActivity, entry.packageName)
                    renderWhitelistPackages()
                    updateWhitelistModeText(Prefs.isWhitelistEnabled(this@MainActivity))
                    toast("${entry.appName} (${entry.packageName}) dihapus dari whitelist.")
                }
            }

            row.addView(textCol)
            row.addView(btnRemove)

            whitelistPackagesContainer.addView(row)

            val divider = View(this).apply {
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 1)
                setBackgroundColor(getColor(R.color.color_stroke))
            }
            whitelistPackagesContainer.addView(divider)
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
                    !item.isInstalled -> " [Belum terpasang]"
                    item.isLikelyFinancial -> " [Bank/E-Wallet]"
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
        val blocked = OfflineQueue.getRecentBlockedPackages(this, limit = 5)
        val input = EditText(this).apply {
            hint = "Contoh: com.bca.mybca.omni.android"
            setPadding(40, 24, 40, 24)
        }

        val hintMsg = if (blocked.isNotEmpty()) {
            "Masukkan nama package aplikasi Android secara persis.\n\nPackage terblokir terbaru yang terdeteksi:\n• " +
                blocked.joinToString("\n• ")
        } else {
            "Masukkan nama package aplikasi Android secara persis (dapat dilihat pada Detail Aplikasi / Diagnostic Center)."
        }

        AlertDialog.Builder(this)
            .setTitle("Tambah Package Manual ke Whitelist")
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
                toast(if (added) "Package '$pkg' ditambahkan tanpa mengubah daftar lain." else "'$pkg' sudah ada di whitelist.")
            }
            .setNegativeButton("Batal", null)
            .show()
    }

    private fun showOemBackgroundTransparencyDialog() {
        AlertDialog.Builder(this)
            .setTitle("Batasan Latar Belakang Android & Panduan OEM")
            .setMessage(
                "Android membatasi proses latar belakang demi menghemat baterai. Tidak ada aplikasi pihak ketiga yang dapat menjamin hidup 100% tanpa izin sistem OS.\n\n" +
                    "Agar NotificationListenerService tidak diputus sistem saat layar kasir mati:\n" +
                    "1. Pengaturan > Aplikasi > Factqris Forwarder > Baterai > Pilih 'Tidak Dibatasi (Unrestricted)'.\n" +
                    "2. Xiaomi / POCO / Redmi (MIUI/HyperOS): Aktifkan 'Mulai Otomatis (Autostart)' & kunci aplikasi di Recent Apps.\n" +
                    "3. Oppo / Realme / Vivo: Izinkan 'Auto-launch' & 'Jalan di Latar Belakang'.\n" +
                    "4. Samsung (One UI): Keluarkan aplikasi dari daftar 'Sleeping / Deep Sleeping Apps'."
            )
            .setPositiveButton("Tutup", null)
            .setNeutralButton("Buka Pengaturan Baterai") { _, _ ->
                requestIgnoreBatteryOptimizations()
            }
            .show()
    }

    // ──────────────── TAB 5: SETTINGS & SAFE API KEY REPLACEMENT ────────────────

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
            toast("API Key disalin ke clipboard secara aman.")
        }

        btnChangeApiKey.setOnClickListener {
            showChangeApiKeyDialog()
        }

        btnSaveServerUrl.setOnClickListener {
            val rawUrl = settingsUrlInput.text.toString()
            val url = NotificationDeliveryManager.normalizeBaseUrl(rawUrl)
            if (url.isBlank()) {
                toast("URL Server tidak valid atau wajib menggunakan protokol HTTPS.")
                return@setOnClickListener
            }
            Prefs.setBaseUrl(this, url)
            settingsUrlInput.setText(Prefs.getBaseUrl(this))
            toast("URL Server HTTPS berhasil diperbarui.")
            ConnectionMonitor.pingServer(this)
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

        btnLogout.setOnClickListener { showLogoutConfirmation() }
    }

    @SuppressLint("SetTextI18n")
    private fun loadSettingsTab() {
        val store = Prefs.getStoreName(this).ifBlank { "Toko Saya" }
        val email = Prefs.getEmail(this).ifBlank { "merchant@qrisjoy.com" }
        val license = Prefs.getLicense(this)
        val valid = Prefs.isSessionValid(this)

        settingsStoreName.text = store
        settingsEmail.text = email

        if (valid) {
            settingsKeyStatusBadge.text = "TERVERIFIKASI"
            settingsKeyStatusBadge.setBackgroundResource(R.drawable.bg_pill_connected)
            settingsKeyStatusBadge.setTextColor(getColor(R.color.color_emerald_text))
        } else {
            settingsKeyStatusBadge.text = "PERLU GANTI KEY (401)"
            settingsKeyStatusBadge.setBackgroundResource(R.drawable.bg_pill_disconnected)
            settingsKeyStatusBadge.setTextColor(getColor(R.color.color_rose_text))
        }

        settingsLicenseKeyText.text = if (isLicenseRevealed) license else Prefs.maskLicenseKey(license)
        btnToggleRevealLicenseKey.text = if (isLicenseRevealed) "Sembunyikan" else "Lihat"
        settingsUrlInput.setText(Prefs.getBaseUrl(this))
        settingsAppVersionText.text = "Factqris Joy ${DeviceManager.getAppVersion(this)} Enterprise"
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

            // Parse opsional JSON config {"url":"...","key":"..."}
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
                    // Gagalkan TANPA menyentuh key lama, Keystore, maupun offline queue!
                    errorBanner.visibility = View.VISIBLE
                    errorText.text = result.errorMessage + "\n\nAPI Key lama tetap dipertahankan."
                    return@verifyApiKeyAsync
                }

                // Cek kesesuaian merchant jika sebelumnya merchant_id sudah tersimpan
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
                        .setNegativeButton("Batal") { _, _ ->
                            // Pertahankan key lama!
                        }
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
        // Simpan key baru via Android Keystore (master key TIDAK dihapus, OfflineQueue TIDAK dihapus!)
        Prefs.setLicense(this, newKey)
        Prefs.setMerchantId(this, verification.merchantId)
        val existingEmail = Prefs.getEmail(this).ifBlank { "Kunci Gateway" }
        Prefs.setAccount(this, existingEmail, verification.storeName)
        Prefs.setSessionValid(this, true)

        val effectiveBase = Prefs.getBaseUrl(this)
        DeviceManager.registerDeviceAsync(this, newKey, effectiveBase) { _, _ -> }

        val time = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
        Prefs.appendLog(this, "[$time] API KEY DIGANTI: Terverifikasi untuk ${verification.storeName} (${Prefs.maskLicenseKey(newKey)})")

        // Kuras ulang antrean offline menggunakan key baru bila sebelumnya ada item tertahan
        val pendingCount = OfflineQueue.count(this)
        if (pendingCount > 0) {
            OfflineQueue.requeueAllFailed(this)
            thread { NotificationDeliveryManager.flushPendingQueue(applicationContext) }
            QueueSyncWorker.enqueue(this)
        }

        isLicenseRevealed = false
        dialog.dismiss()
        loadSettingsTab()
        loadDevicesTab()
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
                appName = "DANA (Test QRIS)",
                sanitizedPayload = dummyText,
                extractedAmount = 2500L,
                correlationId = correlationId,
                idempotencyKey = idempotency
            )

            val msg = "TEST HTTP ${res.httpCode} [${res.status}] | ${res.message}"
            val time = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
            Prefs.appendLog(applicationContext, "[$time] $msg")

            runOnUiThread {
                btnQuickTest.isEnabled = true
                refreshAllData()
                toast(msg.take(90))
            }
        }
    }

    // ──────────────── CONNECTION MONITOR CALLBACK ────────────────

    override fun onNetworkChanged(isConnected: Boolean, networkType: String) {
        runOnUiThread {
            if (isConnected) {
                homeOnlineBadge.text = "ONLINE"
                homeOnlineBadge.setBackgroundResource(R.drawable.bg_pill_connected)
                homeOnlineBadge.setTextColor(getColor(R.color.color_emerald_text))

                homeServerStatusTitle.text = "Tersambung ($networkType)"
                homeServerStatusDesc.text = "Koneksi gateway aktif · Siaga memproses mutasi"
            } else {
                homeOnlineBadge.text = "OFFLINE"
                homeOnlineBadge.setBackgroundResource(R.drawable.bg_pill_disconnected)
                homeOnlineBadge.setTextColor(getColor(R.color.color_rose_text))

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
                homeServerStatusDesc.text = "Latensi respons: ${latencyMs}ms · Gateway beroperasi normal"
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
            .setTitle("Cabut Hak Akses Perangkat?")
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
            .setMessage("Jika Anda hanya ingin mengganti API Key tanpa keluar akun, gunakan tombol 'Ganti API Key'. Keluar akun akan memutuskan sambungan forwarder dari akun merchant.")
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
