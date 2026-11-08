package id.qrisku.forwarder

import android.annotation.SuppressLint
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.view.WindowManager
import android.widget.Button
import android.widget.EditText
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.SwitchCompat
import okhttp3.Request
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import kotlin.concurrent.thread

/**
 * Modern Android Dashboard untuk Factqris Forwarder.
 * Memantau metrik finansial lokal, antrean offline SQLite, identitas perangkat terdaftar,
 * latensi jaringan, kesehatan izin sistem, dan audit log real-time.
 */
class MainActivity : AppCompatActivity(), ConnectionMonitor.ConnectionListener {

    private lateinit var versionView: TextView
    private lateinit var onlineBadge: TextView

    private lateinit var metricTodayCount: TextView
    private lateinit var metricQueueCount: TextView
    private lateinit var metricQueueStatus: TextView
    private lateinit var metricBatteryText: TextView
    private lateinit var metricChargingText: TextView
    private lateinit var metricPingText: TextView
    private lateinit var metricNetworkType: TextView

    private lateinit var deviceModelText: TextView
    private lateinit var deviceIdText: TextView
    private lateinit var keystoreStatusText: TextView
    private lateinit var btnRevokeDevice: Button

    private lateinit var btnFlushQueue: Button
    private lateinit var btnViewHistory: Button

    private lateinit var permStatusText: TextView
    private lateinit var batteryStatusText: TextView
    private lateinit var permButton: Button
    private lateinit var batteryButton: Button
    private lateinit var keepScreenSwitch: SwitchCompat

    private lateinit var urlInput: EditText
    private lateinit var licenseInput: EditText
    private lateinit var pkgInput: EditText
    private lateinit var saveButton: Button
    private lateinit var btnPingServer: Button

    private lateinit var logView: TextView
    private lateinit var logScrollView: ScrollView
    private lateinit var refreshButton: Button
    private lateinit var clearLogButton: Button
    private lateinit var testButton: Button
    private lateinit var btnCheckUpdate: Button
    private lateinit var logoutButton: Button

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Verifikasi sesi login
        if (Prefs.getLicense(this).isBlank()) {
            goToLogin()
            return
        }

        setContentView(R.layout.activity_main)
        bindViews()
        setupListeners()
        loadInitialData()

        ConnectionMonitor.register(applicationContext)
        ConnectionMonitor.addListener(this)

        ensureServiceRunning()
        HeartbeatWorker.schedulePeriodic(this)
    }

    override fun onResume() {
        super.onResume()
        refreshDashboardMetrics()
        checkPermissions()
        renderLog()
        applyKeepScreenOn(Prefs.isKeepScreenOn(this))
    }

    override fun onDestroy() {
        super.onDestroy()
        ConnectionMonitor.removeListener(this)
    }

    private fun bindViews() {
        versionView = findViewById(R.id.versionView)
        onlineBadge = findViewById(R.id.onlineBadge)

        metricTodayCount = findViewById(R.id.metricTodayCount)
        metricQueueCount = findViewById(R.id.metricQueueCount)
        metricQueueStatus = findViewById(R.id.metricQueueStatus)
        metricBatteryText = findViewById(R.id.metricBatteryText)
        metricChargingText = findViewById(R.id.metricChargingText)
        metricPingText = findViewById(R.id.metricPingText)
        metricNetworkType = findViewById(R.id.metricNetworkType)

        deviceModelText = findViewById(R.id.deviceModelText)
        deviceIdText = findViewById(R.id.deviceIdText)
        keystoreStatusText = findViewById(R.id.keystoreStatusText)
        btnRevokeDevice = findViewById(R.id.btnRevokeDevice)

        btnFlushQueue = findViewById(R.id.btnFlushQueue)
        btnViewHistory = findViewById(R.id.btnViewHistory)

        permStatusText = findViewById(R.id.permStatusText)
        batteryStatusText = findViewById(R.id.batteryStatusText)
        permButton = findViewById(R.id.permButton)
        batteryButton = findViewById(R.id.batteryButton)
        keepScreenSwitch = findViewById(R.id.keepScreenSwitch)

        urlInput = findViewById(R.id.urlInput)
        licenseInput = findViewById(R.id.licenseInput)
        pkgInput = findViewById(R.id.pkgInput)
        saveButton = findViewById(R.id.saveButton)
        btnPingServer = findViewById(R.id.btnPingServer)

        logView = findViewById(R.id.logView)
        logScrollView = findViewById(R.id.logScrollView)
        refreshButton = findViewById(R.id.refreshButton)
        clearLogButton = findViewById(R.id.clearLogButton)
        testButton = findViewById(R.id.testButton)
        btnCheckUpdate = findViewById(R.id.btnCheckUpdate)
        logoutButton = findViewById(R.id.logoutButton)
    }

    private fun setupListeners() {
        permButton.setOnClickListener {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }

        batteryButton.setOnClickListener {
            requestIgnoreBatteryOptimizations()
        }

        keepScreenSwitch.setOnCheckedChangeListener { _, isChecked ->
            Prefs.setKeepScreenOn(this, isChecked)
            applyKeepScreenOn(isChecked)
            toast(if (isChecked) "Layar akan tetap menyala" else "Mode layar normal aktif")
        }

        saveButton.setOnClickListener {
            val url = urlInput.text.toString().trim()
            val license = licenseInput.text.toString().trim()
            if (license.isBlank()) {
                toast("License Key tidak boleh kosong.")
                return@setOnClickListener
            }
            Prefs.setBaseUrl(this, url)
            Prefs.setLicense(this, license)
            Prefs.setPackages(this, pkgInput.text.toString())
            toast("Pengaturan berhasil disimpan (Terenkripsi Keystore).")
            ensureServiceRunning()
            ConnectionMonitor.pingServer(this)
        }

        btnPingServer.setOnClickListener {
            btnPingServer.isEnabled = false
            metricPingText.text = "Ping..."
            ConnectionMonitor.pingServer(this) { ms, ok ->
                btnPingServer.isEnabled = true
                if (ok) {
                    toast("Koneksi server aktif! Latensi: ${ms}ms")
                } else {
                    toast("Gagal menghubungi server. Periksa URL atau koneksi internet.")
                }
            }
        }

        btnFlushQueue.setOnClickListener {
            val count = OfflineQueue.count(this)
            if (count == 0) {
                toast("Antrean offline kosong, tidak ada transaksi tertunda.")
                return@setOnClickListener
            }
            btnFlushQueue.isEnabled = false
            toast("Memulai pengiriman $count transaksi dari antrean lokal...")
            QueueSyncWorker.enqueue(this)
            btnFlushQueue.postDelayed({
                btnFlushQueue.isEnabled = true
                refreshDashboardMetrics()
            }, 2500L)
        }

        btnViewHistory.setOnClickListener {
            showHistoryDialog()
        }

        btnRevokeDevice.setOnClickListener {
            showRevokeDeviceConfirmation()
        }

        btnCheckUpdate.setOnClickListener {
            btnCheckUpdate.isEnabled = false
            AppUpdateChecker.checkForUpdate(this) { update ->
                runOnUiThread {
                    btnCheckUpdate.isEnabled = true
                    showUpdateDialog(update)
                }
            }
        }

        refreshButton.setOnClickListener {
            renderLog()
            refreshDashboardMetrics()
            toast("Data & log diperbarui.")
        }

        clearLogButton.setOnClickListener {
            Prefs.clearLog(this)
            renderLog()
            toast("Log lokal dibersihkan.")
        }

        testButton.setOnClickListener {
            sendTestNotification()
        }

        logoutButton.setOnClickListener {
            showLogoutConfirmation()
        }
    }

    private fun loadInitialData() {
        versionView.text = "${DeviceManager.getAppVersion()} Enterprise"
        urlInput.setText(Prefs.getBaseUrl(this))
        licenseInput.setText(Prefs.getLicense(this))
        pkgInput.setText(Prefs.getPackages(this).joinToString(","))
        keepScreenSwitch.isChecked = Prefs.isKeepScreenOn(this)

        val deviceName = DeviceManager.getDeviceName()
        val deviceId = DeviceManager.getDeviceId(this)
        deviceModelText.text = "$deviceName · ${DeviceManager.getOsVersion()}"
        deviceIdText.text = "Device ID: $deviceId"
    }

    @SuppressLint("SetTextI18n")
    private fun refreshDashboardMetrics() {
        val todayCount = Prefs.getProcessedCountToday(this)
        metricTodayCount.text = todayCount.toString()

        val queueCount = OfflineQueue.count(this)
        metricQueueCount.text = queueCount.toString()
        metricQueueStatus.text = if (queueCount == 0) "Antrean bersih" else "$queueCount transaksi pending"
        metricQueueStatus.setTextColor(if (queueCount == 0) 0xFF9CA3AF.toInt() else 0xFFEAB308.toInt())

        val (battery, charging) = DeviceManager.getBatteryInfo(this)
        metricBatteryText.text = if (battery >= 0) "$battery%" else "N/A"
        metricChargingText.text = if (charging) "Sedang mengisi daya" else "Menggunakan baterai"

        val lastPing = Prefs.getLastPingMs(this)
        if (lastPing >= 0) {
            metricPingText.text = "${lastPing}ms"
        }

        metricNetworkType.text = DeviceManager.getNetworkType(this)
    }

    private fun checkPermissions() {
        val hasNotifAccess = isNotificationServiceEnabled()
        if (hasNotifAccess) {
            permStatusText.text = "Izin aktif · Forwarder memantau notifikasi"
            permStatusText.setTextColor(0xFF10B981.toInt())
            permButton.text = "Izin Aktif"
            permButton.isEnabled = false
        } else {
            permStatusText.text = "Perhatian: Izin baca notifikasi belum diberikan!"
            permStatusText.setTextColor(0xFFEF4444.toInt())
            permButton.text = "Buka Izin"
            permButton.isEnabled = true
        }

        val isBatteryExempt = isBatteryOptimizationsIgnored()
        if (isBatteryExempt) {
            batteryStatusText.text = "Siaga 24/7 · Anti-Doze aktif"
            batteryStatusText.setTextColor(0xFF10B981.toInt())
            batteryButton.text = "Optimal"
            batteryButton.isEnabled = false
        } else {
            batteryStatusText.text = "Dibatasi sistem Android (Bisa sleep saat layar mati)"
            batteryStatusText.setTextColor(0xFFEAB308.toInt())
            batteryButton.text = "Atur Baterai"
            batteryButton.isEnabled = true
        }
    }

    private fun applyKeepScreenOn(keepOn: Boolean) {
        if (keepOn) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    private fun renderLog() {
        val log = Prefs.getLog(this)
        logView.text = if (log.isBlank()) "Belum ada aktivitas mutasi tercatat." else log
        logScrollView.post { logScrollView.fullScroll(ScrollView.FOCUS_UP) }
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

    // ──────────────── DIALOGS & ACTIONS ────────────────

    private fun showHistoryDialog() {
        val history = OfflineQueue.getNotificationHistory(this, limit = 40)
        val syncs = OfflineQueue.getSyncHistory(this, limit = 15)

        val items = mutableListOf<String>()
        val timeFmt = SimpleDateFormat("dd/MM HH:mm", Locale.US)

        if (history.isEmpty()) {
            items.add("Belum ada riwayat mutasi notifikasi lokal.")
        } else {
            for (h in history) {
                val time = timeFmt.format(Date(h.timestamp))
                val amtStr = if (h.amount > 0) "Rp %,d".format(h.amount).replace(",", ".") else ""
                items.add("[$time] ${h.status} | ${h.sourceName} $amtStr\n${h.snippet.take(75)}...")
            }
        }

        if (syncs.isNotEmpty()) {
            items.add("── RIWAYAT SINKRONISASI OFFLINE ──")
            for (s in syncs) {
                val time = timeFmt.format(Date(s.timestamp))
                items.add("[$time] Sync (${s.statusCode}): ${s.message}")
            }
        }

        AlertDialog.Builder(this)
            .setTitle("Riwayat Notifikasi & Sinkronisasi")
            .setItems(items.toTypedArray(), null)
            .setPositiveButton("Tutup", null)
            .setNeutralButton("Kuras Antrean") { _, _ ->
                QueueSyncWorker.enqueue(this)
                toast("Sinkronisasi antrean dipicu.")
            }
            .show()
    }

    private fun showRevokeDeviceConfirmation() {
        AlertDialog.Builder(this)
            .setTitle("Cabut Akses Perangkat?")
            .setMessage("Tindakan ini akan menghapus master key Keystore di perangkat ini, mencabut registrasi dari server gateway, dan menghapus seluruh riwayat antrean lokal.")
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
            .setMessage("Anda akan memutuskan sambungan forwarder dari akun website. Notifikasi tidak akan diteruskan hingga Anda login kembali.")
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

    private fun sendTestNotification() {
        val license = Prefs.getLicense(this)
        var base = Prefs.getBaseUrl(this).trim().trimEnd('/')
        if (license.isBlank() || base.isBlank()) {
            toast("Kunci gateway atau URL server belum diisi.")
            return
        }
        if (!base.startsWith("http://") && !base.startsWith("https://")) base = "https://$base"

        testButton.isEnabled = false
        val deviceId = DeviceManager.getDeviceId(this)
        val dummyText = "Pembayaran QRIS sebesar Rp 1.500 berhasil diterima dari TEST DUMMY ANDROID"
        val idempotency = UUID.randomUUID().toString()

        thread {
            var msg: String
            try {
                val url = "$base/api/public/ingest/notification" +
                        "?key=" + URLEncoder.encode(license, "UTF-8") +
                        "&source=id.dana.test" +
                        "&text=" + URLEncoder.encode(dummyText, "UTF-8") +
                        "&device_id=" + URLEncoder.encode(deviceId, "UTF-8") +
                        "&idempotency=" + URLEncoder.encode(idempotency, "UTF-8")

                val req = Request.Builder()
                    .url(url)
                    .header("X-Device-Id", deviceId)
                    .header("X-Idempotency-Key", idempotency)
                    .build()

                ApiClient.client.newCall(req).execute().use { res ->
                    val body = res.body?.string() ?: ""
                    msg = "TEST HTTP ${res.code} | ${body.take(100)}"
                    if (res.isSuccessful) {
                        Prefs.incrementProcessedCount(applicationContext)
                        OfflineQueue.recordNotification(
                            applicationContext,
                            pkg = "id.dana.test",
                            amount = 1500L,
                            status = "TEST_SUCCESS",
                            snippet = dummyText,
                            sourceName = "DANA (Test)"
                        )
                    }
                }
            } catch (e: Exception) {
                msg = "TEST ERROR: ${e.message}"
            }

            val time = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
            Prefs.appendLog(applicationContext, "[$time] $msg")

            runOnUiThread {
                testButton.isEnabled = true
                renderLog()
                refreshDashboardMetrics()
                toast(msg.take(80))
            }
        }
    }

    // ──────────────── SYSTEM PERMISSION HELPERS ────────────────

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

    // ──────────────── CONNECTION LISTENER ────────────────

    override fun onNetworkChanged(isConnected: Boolean, networkType: String) {
        runOnUiThread {
            metricNetworkType.text = networkType
            if (isConnected) {
                onlineBadge.text = "ONLINE"
                onlineBadge.setTextColor(0xFF10B981.toInt())
            } else {
                onlineBadge.text = "OFFLINE"
                onlineBadge.setTextColor(0xFFEF4444.toInt())
                metricPingText.text = "-- ms"
            }
        }
    }

    override fun onPingCompleted(latencyMs: Long, isSuccess: Boolean) {
        runOnUiThread {
            if (isSuccess && latencyMs >= 0) {
                metricPingText.text = "${latencyMs}ms"
                onlineBadge.text = "ONLINE (${latencyMs}ms)"
                onlineBadge.setTextColor(0xFF10B981.toInt())
            } else {
                metricPingText.text = "Gagal"
                onlineBadge.text = "TIMEOUT"
                onlineBadge.setTextColor(0xFFEAB308.toInt())
            }
        }
    }

    private fun goToLogin() {
        startActivity(Intent(this, LoginActivity::class.java))
        finish()
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
}
