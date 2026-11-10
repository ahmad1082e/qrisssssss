package id.qrisku.forwarder

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.text.Editable
import android.text.TextWatcher
import android.view.LayoutInflater
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.SwitchCompat
import androidx.core.widget.NestedScrollView
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import com.google.android.material.bottomnavigation.BottomNavigationView
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import kotlin.concurrent.thread

/**
 * Modern Android Dashboard Factqris Joy Forwarder.
 * Dirancang dengan arsitektur fintech berkelas internasional (Revolut & Stripe style),
 * navigasi 5 tab instan, pemantauan real-time konektivitas gateway, antrean offline lokal,
 * whitelist aplikasi bank/e-wallet, serta audit log mutasi QRIS.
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

    // Tab 4: Notifications & Whitelist Views
    private lateinit var notifPermSubtext: TextView
    private lateinit var notifBatterySubtext: TextView
    private lateinit var btnOpenNotifPerm: Button
    private lateinit var btnOpenBatteryPerm: Button
    private lateinit var switchKeepScreenOn: SwitchCompat
    private lateinit var switchAppDana: SwitchCompat
    private lateinit var switchAppGopay: SwitchCompat
    private lateinit var switchAppOvo: SwitchCompat
    private lateinit var switchAppShopee: SwitchCompat
    private lateinit var switchAppBca: SwitchCompat
    private lateinit var switchAppMandiri: SwitchCompat
    private lateinit var switchAppBri: SwitchCompat

    // Tab 5: Settings Views
    private lateinit var settingsStoreName: TextView
    private lateinit var settingsEmail: TextView
    private lateinit var settingsLicenseKeyText: TextView
    private lateinit var btnCopyLicenseKey: Button
    private lateinit var settingsUrlInput: EditText
    private lateinit var btnSaveServerUrl: Button
    private lateinit var settingsAppVersionText: TextView
    private lateinit var btnCheckAppUpdate: Button
    private lateinit var btnLogout: Button

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Verifikasi sesi login (Android Keystore)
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

        ensureServiceRunning()
        HeartbeatWorker.schedulePeriodic(this)
    }

    override fun onResume() {
        super.onResume()
        refreshAllData()
        applyKeepScreenOn(Prefs.isKeepScreenOn(this))
    }

    override fun onDestroy() {
        super.onDestroy()
        ConnectionMonitor.removeListener(this)
    }

    // ──────────────── INISIALISASI VIEWS ────────────────

    private fun bindViews() {
        bottomNavigation = findViewById(R.id.bottomNavigation)

        swipeRefreshHome = findViewById(R.id.swipeRefreshHome)
        tabActivityContainer = findViewById(R.id.tabActivityContainer)
        tabDevicesContainer = findViewById(R.id.tabDevicesContainer)
        tabNotificationsContainer = findViewById(R.id.tabNotificationsContainer)
        tabSettingsContainer = findViewById(R.id.tabSettingsContainer)

        // Home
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

        // Notifications
        notifPermSubtext = findViewById(R.id.notifPermSubtext)
        notifBatterySubtext = findViewById(R.id.notifBatterySubtext)
        btnOpenNotifPerm = findViewById(R.id.btnOpenNotifPerm)
        btnOpenBatteryPerm = findViewById(R.id.btnOpenBatteryPerm)
        switchKeepScreenOn = findViewById(R.id.switchKeepScreenOn)
        switchAppDana = findViewById(R.id.switchAppDana)
        switchAppGopay = findViewById(R.id.switchAppGopay)
        switchAppOvo = findViewById(R.id.switchAppOvo)
        switchAppShopee = findViewById(R.id.switchAppShopee)
        switchAppBca = findViewById(R.id.switchAppBca)
        switchAppMandiri = findViewById(R.id.switchAppMandiri)
        switchAppBri = findViewById(R.id.switchAppBri)

        // Settings
        settingsStoreName = findViewById(R.id.settingsStoreName)
        settingsEmail = findViewById(R.id.settingsEmail)
        settingsLicenseKeyText = findViewById(R.id.settingsLicenseKeyText)
        btnCopyLicenseKey = findViewById(R.id.btnCopyLicenseKey)
        settingsUrlInput = findViewById(R.id.settingsUrlInput)
        btnSaveServerUrl = findViewById(R.id.btnSaveServerUrl)
        settingsAppVersionText = findViewById(R.id.settingsAppVersionText)
        btnCheckAppUpdate = findViewById(R.id.btnCheckAppUpdate)
        btnLogout = findViewById(R.id.btnLogout)
    }

    // ──────────────── BOTTOM NAVIGATION CONTROLLER ────────────────

    private fun setupBottomNavigation() {
        bottomNavigation.setOnItemSelectedListener { item ->
            when (item.itemId) {
                R.id.nav_home -> {
                    showTab(0)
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
            toast("Mengirim $count transaksi ke server...")
            QueueSyncWorker.enqueue(this)
            btnQuickFlush.postDelayed({
                btnQuickFlush.isEnabled = true
                refreshAllData()
            }, 2000L)
        }

        btnQuickTest.setOnClickListener {
            sendTestNotification()
        }

        btnQuickPing.setOnClickListener {
            homePingBadge.text = "Ping..."
            ConnectionMonitor.pingServer(this) { ms, ok ->
                runOnUiThread {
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

        val syncs = OfflineQueue.getSyncHistory(this, limit = 1)
        if (syncs.isNotEmpty()) {
            val fmt = SimpleDateFormat("HH:mm:ss", Locale.getDefault())
            homeLastSyncText.text = "Sinkronisasi: ${fmt.format(Date(syncs[0].timestamp))}"
        } else {
            homeLastSyncText.text = "Siaga 24/7 · Memantau Notifikasi"
        }

        // Metrik aktual dari SQLite lokal
        val metrics = OfflineQueue.getTodayMetricsBreakdown(this)
        metricTotalToday.text = metrics.totalToday.toString()
        metricSuccessToday.text = metrics.successToday.toString()
        metricPendingCount.text = metrics.pendingCount.toString()
        metricPendingStatus.text = if (metrics.pendingCount == 0) "Antrean bersih" else "${metrics.pendingCount} transaksi tertunda"

        // Baterai & Daya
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
                itemView.setOnClickListener {
                    NotificationHistoryAdapter.showDetailDialog(this, item)
                }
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
            ensureServiceRunning()
            toast("Layanan notification listener disambungkan ulang.")
        }

        btnRevokeDevice.setOnClickListener {
            showRevokeDeviceConfirmation()
        }
    }

    private fun loadDevicesTab() {
        val deviceName = DeviceManager.getDeviceName()
        val deviceId = DeviceManager.getDeviceId(this)
        deviceModelText.text = deviceName
        deviceOsText.text = DeviceManager.getOsVersion()

        // Masked Device ID (misal: dev_a89f••••••••)
        deviceIdText.text = if (deviceId.length > 12) {
            deviceId.take(8) + "••••••••" + deviceId.takeLast(4)
        } else {
            deviceId
        }

        val (battery, charging) = DeviceManager.getBatteryInfo(this)
        deviceBatteryDetail.text = if (battery >= 0) "$battery% (${if (charging) "Sedang Cas" else "Baterai"})" else "100%"
        deviceNetworkDetail.text = DeviceManager.getNetworkType(this)
    }

    // ──────────────── TAB 4: NOTIFICATIONS CONTROLLER ────────────────

    private fun setupNotificationsTab() {
        btnOpenNotifPerm.setOnClickListener {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }

        btnOpenBatteryPerm.setOnClickListener {
            requestIgnoreBatteryOptimizations()
        }

        switchKeepScreenOn.setOnCheckedChangeListener { _, isChecked ->
            Prefs.setKeepScreenOn(this, isChecked)
            applyKeepScreenOn(isChecked)
            toast(if (isChecked) "Layar kasir akan tetap menyala" else "Mode layar normal aktif")
        }

        val saveWhitelist = {
            val list = mutableListOf<String>()
            if (switchAppDana.isChecked) list.addAll(listOf("id.dana", "com.dana.id"))
            if (switchAppGopay.isChecked) list.addAll(listOf("com.gojek.app", "com.gojek.gopaymerchant"))
            if (switchAppOvo.isChecked) list.add("ovo.id")
            if (switchAppShopee.isChecked) list.addAll(listOf("com.shopee.id", "com.shopeepay.merchant.id"))
            if (switchAppBca.isChecked) list.addAll(listOf("com.bca", "com.bca.msb"))
            if (switchAppMandiri.isChecked) list.addAll(listOf("id.co.bankmandiri.livin", "com.bankmandiri.mandiriglobal"))
            if (switchAppBri.isChecked) list.add("id.co.bri.brimo")

            Prefs.setPackages(this, list.joinToString(","))
            toast("Pengaturan aplikasi tersimpan.")
        }

        switchAppDana.setOnCheckedChangeListener { _, _ -> saveWhitelist() }
        switchAppGopay.setOnCheckedChangeListener { _, _ -> saveWhitelist() }
        switchAppOvo.setOnCheckedChangeListener { _, _ -> saveWhitelist() }
        switchAppShopee.setOnCheckedChangeListener { _, _ -> saveWhitelist() }
        switchAppBca.setOnCheckedChangeListener { _, _ -> saveWhitelist() }
        switchAppMandiri.setOnCheckedChangeListener { _, _ -> saveWhitelist() }
        switchAppBri.setOnCheckedChangeListener { _, _ -> saveWhitelist() }
    }

    private fun loadNotificationsTab() {
        val hasNotif = isNotificationServiceEnabled()
        if (hasNotif) {
            notifPermSubtext.text = "Izin aktif · Forwarder memantau notifikasi"
            notifPermSubtext.setTextColor(getColor(R.color.color_emerald_text))
            btnOpenNotifPerm.text = "Aktif"
            btnOpenNotifPerm.isEnabled = false
        } else {
            notifPermSubtext.text = "Perhatian: Izin baca notifikasi belum diberikan!"
            notifPermSubtext.setTextColor(getColor(R.color.color_rose_text))
            btnOpenNotifPerm.text = "Buka Izin"
            btnOpenNotifPerm.isEnabled = true
        }

        val hasBattery = isBatteryOptimizationsIgnored()
        if (hasBattery) {
            notifBatterySubtext.text = "Optimal · Layanan anti-Doze siaga 24/7"
            notifBatterySubtext.setTextColor(getColor(R.color.color_emerald_text))
            btnOpenBatteryPerm.text = "Optimal"
            btnOpenBatteryPerm.isEnabled = false
        } else {
            notifBatterySubtext.text = "Dibatasi sistem (Dapat sleep saat layar mati)"
            notifBatterySubtext.setTextColor(getColor(R.color.color_amber_text))
            btnOpenBatteryPerm.text = "Atur Baterai"
            btnOpenBatteryPerm.isEnabled = true
        }

        switchKeepScreenOn.isChecked = Prefs.isKeepScreenOn(this)

        val pkgs = Prefs.getPackages(this)
        switchAppDana.isChecked = pkgs.any { it.contains("dana", ignoreCase = true) }
        switchAppGopay.isChecked = pkgs.any { it.contains("gojek", ignoreCase = true) || it.contains("gopay", ignoreCase = true) }
        switchAppOvo.isChecked = pkgs.any { it.contains("ovo", ignoreCase = true) }
        switchAppShopee.isChecked = pkgs.any { it.contains("shopee", ignoreCase = true) }
        switchAppBca.isChecked = pkgs.any { it.contains("bca", ignoreCase = true) }
        switchAppMandiri.isChecked = pkgs.any { it.contains("mandiri", ignoreCase = true) }
        switchAppBri.isChecked = pkgs.any { it.contains("brimo", ignoreCase = true) || it.contains("bri", ignoreCase = true) }
    }

    // ──────────────── TAB 5: SETTINGS CONTROLLER ────────────────

    private fun setupSettingsTab() {
        btnCopyLicenseKey.setOnClickListener {
            val key = Prefs.getLicense(this)
            copyToClipboard("License Key", key)
            toast("License Key disalin.")
        }

        btnSaveServerUrl.setOnClickListener {
            val url = settingsUrlInput.text.toString().trim()
            if (url.isBlank()) {
                toast("URL Server tidak boleh kosong.")
                return@setOnClickListener
            }
            Prefs.setBaseUrl(this, url)
            toast("URL Server berhasil diperbarui.")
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

        btnLogout.setOnClickListener {
            showLogoutConfirmation()
        }
    }

    private fun loadSettingsTab() {
        val store = Prefs.getStoreName(this).ifBlank { "Toko Saya" }
        val email = Prefs.getEmail(this).ifBlank { "merchant@qrisjoy.com" }
        val license = Prefs.getLicense(this)

        settingsStoreName.text = store
        settingsEmail.text = email
        settingsLicenseKeyText.text = if (license.length > 10) license.take(8) + "••••••••" else license
        settingsUrlInput.setText(Prefs.getBaseUrl(this))
        settingsAppVersionText.text = "Factqris Joy ${DeviceManager.getAppVersion()} Enterprise"
    }

    // ──────────────── TEST NOTIFIKASI AKTUAL ────────────────

    private fun sendTestNotification() {
        val license = Prefs.getLicense(this)
        var base = Prefs.getBaseUrl(this).trim().trimEnd('/')
        if (license.isBlank() || base.isBlank()) {
            toast("Kunci gateway atau URL server belum diisi.")
            return
        }
        if (!base.startsWith("http://") && !base.startsWith("https://")) base = "https://$base"

        btnQuickTest.isEnabled = false
        val deviceId = DeviceManager.getDeviceId(this)
        val dummyText = "Pembayaran QRIS sebesar Rp 2.500 berhasil diterima dari TEST MERCHANT JOY"
        val idempotency = UUID.randomUUID().toString()
        val correlationId = "test_" + UUID.randomUUID().toString()

        thread {
            var msg: String
            try {
                val jsonPayload = JSONObject().apply {
                    put("text", dummyText)
                    put("source", "id.dana.test")
                    put("device_id", deviceId)
                    put("correlation_id", correlationId)
                    put("idempotency_key", idempotency)
                    put("timestamp", System.currentTimeMillis())
                }

                val jsonMediaType = "application/json; charset=utf-8".toMediaType()
                val requestBody = jsonPayload.toString().toRequestBody(jsonMediaType)

                val req = Request.Builder()
                    .url("$base/api/public/ingest/notification")
                    .post(requestBody)
                    .header("Authorization", "Bearer $license")
                    .header("X-License-Key", license)
                    .header("X-Correlation-Id", correlationId)
                    .header("X-Device-Id", deviceId)
                    .header("X-Idempotency-Key", idempotency)
                    .header("Content-Type", "application/json")
                    .build()

                ApiClient.client.newCall(req).execute().use { res ->
                    val body = res.body?.string() ?: ""
                    val resJson = try { JSONObject(body) } catch (_: Exception) { null }
                    val serverSaved = resJson?.optBoolean("saved", false) ?: false
                    val serverStatus = resJson?.optString("status", "") ?: ""
                    val serverMatched = resJson?.optBoolean("matched", false) ?: false
                    val serverInvoiceRef = resJson?.optString("invoice_ref", "") ?: ""
                    val serverMessage = resJson?.optString("message", "") ?: ""

                    msg = "TEST HTTP ${res.code} [$serverStatus] | $serverMessage"
                    if (serverSaved || (res.isSuccessful && serverStatus.isNotEmpty())) {
                        Prefs.incrementProcessedCount(applicationContext)
                        val finalStatus = when {
                            serverMatched || serverStatus == "MATCHED" -> "MATCHED"
                            serverStatus == "NEEDS_VERIFICATION" || serverStatus == "NEEDS_REVIEW" -> "NEEDS_VERIFICATION"
                            serverStatus == "UNMATCHED" -> "UNMATCHED"
                            else -> "EVENT_RECEIVED"
                        }
                        OfflineQueue.recordNotification(
                            applicationContext,
                            pkg = "id.dana.test",
                            amount = 2500L,
                            status = finalStatus,
                            snippet = dummyText,
                            sourceName = "DANA (Test QRIS)"
                        )
                    } else {
                        OfflineQueue.recordNotification(
                            applicationContext,
                            pkg = "id.dana.test",
                            amount = 2500L,
                            status = "DELIVERY_FAILED",
                            snippet = dummyText,
                            sourceName = "DANA (Test QRIS)"
                        )
                    }
                }
            } catch (e: Exception) {
                msg = "TEST ERROR: ${e.message}"
            }

            val time = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
            Prefs.appendLog(applicationContext, "[$time] $msg")

            runOnUiThread {
                btnQuickTest.isEnabled = true
                refreshAllData()
                toast(msg.take(80))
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
                homeServerStatusDesc.text = "Koneksi gateway aktif · Siaga menerima mutasi"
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
            .setMessage("Anda akan memutuskan sambungan forwarder dari akun merchant. Notifikasi pembayaran tidak akan diteruskan hingga Anda login kembali.")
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

    private fun ensureServiceRunning() {
        try {
            val intent = Intent(this, PaymentNotificationListener::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent)
            } else {
                startService(intent)
            }
        } catch (_: Exception) {}

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                NotificationListenerService.requestRebind(
                    ComponentName(this, PaymentNotificationListener::class.java)
                )
            } catch (_: Exception) {}
        }
    }

    private fun isNotificationServiceEnabled(): Boolean {
        val cn = ComponentName(this, PaymentNotificationListener::class.java)
        val flat = Settings.Secure.getString(contentResolver, "enabled_notification_listeners")
        return flat != null && flat.contains(cn.flattenToString())
    }

    private fun isBatteryOptimizationsIgnored(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
            pm?.isIgnoringBatteryOptimizations(packageName) ?: false
        } else {
            true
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

    private fun copyToClipboard(label: String, text: String) {
        val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val clip = ClipData.newPlainText(label, text)
        clipboard.setPrimaryClip(clip)
    }

    private fun goToLogin() {
        startActivity(Intent(this, LoginActivity::class.java))
        finish()
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
}
