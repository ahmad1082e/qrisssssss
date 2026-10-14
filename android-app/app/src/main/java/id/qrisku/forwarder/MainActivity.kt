package id.qrisku.forwarder

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import okhttp3.Request
import org.json.JSONObject
import java.net.URLEncoder
import kotlin.concurrent.thread

/**
 * Layar utama pengoperasian Factqris Forwarder.
 * Memantau kesehatan izin sistem Android, status baterai anti-sleep,
 * dan log transmisi mutasi secara langsung.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var urlInput: EditText
    private lateinit var licenseInput: EditText
    private lateinit var pkgInput: EditText
    private lateinit var logView: TextView
    private lateinit var logScrollView: android.widget.ScrollView
    private lateinit var versionView: TextView
    private lateinit var accountView: TextView
    private lateinit var accountSubView: TextView
    private lateinit var permStatusText: TextView
    private lateinit var batteryStatusText: TextView
    private lateinit var permButton: Button
    private lateinit var batteryButton: Button

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (Prefs.getLicense(this).isBlank()) {
            goToLogin()
            return
        }

        setContentView(R.layout.activity_main)

        urlInput = findViewById(R.id.urlInput)
        licenseInput = findViewById(R.id.licenseInput)
        pkgInput = findViewById(R.id.pkgInput)
        logView = findViewById(R.id.logView)
        logScrollView = findViewById(R.id.logScrollView)
        versionView = findViewById(R.id.versionView)
        accountView = findViewById(R.id.accountView)
        accountSubView = findViewById(R.id.accountSubView)
        permStatusText = findViewById(R.id.permStatusText)
        batteryStatusText = findViewById(R.id.batteryStatusText)
        permButton = findViewById(R.id.permButton)
        batteryButton = findViewById(R.id.batteryButton)

        urlInput.setText(Prefs.getBaseUrl(this))
        licenseInput.setText(Prefs.getLicense(this))
        pkgInput.setText(Prefs.getPackages(this).joinToString(","))

        findViewById<Button>(R.id.logoutButton).setOnClickListener {
            Prefs.clearAccount(this)
            toast("Telah memutuskan hubungan dari akun.")
            goToLogin()
        }

        findViewById<Button>(R.id.saveButton).setOnClickListener {
            val url = urlInput.text.toString().trim()
            val license = licenseInput.text.toString().trim()
            if (license.isBlank()) {
                toast("License Key / Kunci Gateway tidak boleh kosong.")
                return@setOnClickListener
            }
            Prefs.setBaseUrl(this, url)
            Prefs.setLicense(this, license)
            Prefs.setPackages(this, pkgInput.text.toString())
            toast("Pengaturan berhasil disimpan.")
            ensureServiceRunning()
            pingServerStatus()
        }

        permButton.setOnClickListener {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }

        batteryButton.setOnClickListener {
            requestIgnoreBatteryOptimizations()
        }

        findViewById<Button>(R.id.testButton).setOnClickListener { sendTest() }
        findViewById<Button>(R.id.refreshButton).setOnClickListener { renderLog() }
        findViewById<Button>(R.id.clearLogButton).setOnClickListener {
            Prefs.clearLog(this)
            renderLog()
            toast("Log aktivitas dibersihkan.")
        }

        val keepScreenSwitch = findViewById<androidx.appcompat.widget.SwitchCompat>(R.id.keepScreenSwitch)
        val isKeepOn = Prefs.isKeepScreenOn(this)
        keepScreenSwitch.isChecked = isKeepOn
        applyKeepScreen(isKeepOn)
        keepScreenSwitch.setOnCheckedChangeListener { _, checked ->
            Prefs.setKeepScreenOn(this, checked)
            applyKeepScreen(checked)
            if (checked) {
                toast("Mode Siaga Kasir Aktif: Layar akan tetap menyala.")
            } else {
                toast("Mode Siaga Kasir Nonaktif.")
            }
        }

        ensureServiceRunning()
        pingServerStatus()
        renderAccount()
        renderSystemHealth()
        renderLog()
        checkVersion()
        checkBatteryOptimizationDialog()
    }

    override fun onResume() {
        super.onResume()
        if (Prefs.getLicense(this).isBlank()) {
            goToLogin()
            return
        }
        applyKeepScreen(Prefs.isKeepScreenOn(this))
        ensureServiceRunning()
        pingServerStatus()
        renderSystemHealth()
        renderLog()
    }

    private fun pingServerStatus() {
        val license = Prefs.getLicense(this)
        if (license.isBlank()) return
        var base = baseUrl()
        if (base.isBlank()) return

        thread {
            try {
                val url = "$base/api/public/ingest/notification?key=${enc(license)}&source=HEARTBEAT&text=PING&v=${enc(appVersion())}"
                val request = Request.Builder()
                    .url(url)
                    .header("Connection", "Keep-Alive")
                    .header("Bypassed-Tunnel-Reminder", "true")
                    .header("bypass-tunnel-reminder", "true")
                    .build()
                ApiClient.client.newCall(request).execute().close()
            } catch (_: Exception) {}
        }
    }

    private fun applyKeepScreen(on: Boolean) {
        if (on) {
            window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    private fun isNotificationListenerEnabled(): Boolean {
        val flat = Settings.Secure.getString(contentResolver, "enabled_notification_listeners")
        return flat != null && flat.contains(packageName)
    }

    private fun isBatteryOptimizationIgnored(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
            return pm?.isIgnoringBatteryOptimizations(packageName) ?: true
        }
        return true
    }

    private fun renderSystemHealth() {
        val permOk = isNotificationListenerEnabled()
        if (permOk) {
            permStatusText.text = "Aktif & Memantau Notifikasi"
            permStatusText.setTextColor(getColor(R.color.accent_emerald))
            permButton.text = "Izin Aktif"
        } else {
            permStatusText.text = "Belum Aktif (Wajib Diizinkan)"
            permStatusText.setTextColor(0xFFEF4444.toInt())
            permButton.text = "Buka Izin"
        }

        val batteryOk = isBatteryOptimizationIgnored()
        if (batteryOk) {
            batteryStatusText.text = "Tidak Dibatasi (Optimal 24/7)"
            batteryStatusText.setTextColor(getColor(R.color.accent_emerald))
            batteryButton.text = "Optimal"
        } else {
            batteryStatusText.text = "Dibatasi (Notifikasi tertunda saat tidur)"
            batteryStatusText.setTextColor(0xFFF59E0B.toInt())
            batteryButton.text = "Atur Baterai"
        }
    }

    private fun requestIgnoreBatteryOptimizations() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                    data = Uri.parse("package:$packageName")
                }
                startActivity(intent)
                return
            } catch (_: Exception) {}
        }
        openManufacturerAutostartSettings()
    }

    private fun openManufacturerAutostartSettings() {
        val autostartIntents = listOf(
            Intent().setComponent(ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")),
            Intent().setComponent(ComponentName("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity")),
            Intent().setComponent(ComponentName("com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity")),
            Intent().setComponent(ComponentName("com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity")),
            Intent().setComponent(ComponentName("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity")),
            Intent().setComponent(ComponentName("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity")),
            Intent().setComponent(ComponentName("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity")),
            Intent().setComponent(ComponentName("com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity"))
        )
        for (intent in autostartIntents) {
            try {
                startActivity(intent)
                toast("Aktifkan izin Mulai Otomatis (Autostart) untuk Factqris")
                return
            } catch (_: Exception) {}
        }
        try {
            startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        } catch (_: Exception) {
            toast("Buka Pengaturan HP > Aplikasi > Factqris > Baterai > Pilih Tidak Dibatasi")
        }
    }

    private fun checkBatteryOptimizationDialog() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
            if (pm != null && !pm.isIgnoringBatteryOptimizations(packageName)) {
                com.google.android.material.dialog.MaterialAlertDialogBuilder(this)
                    .setTitle("Konfigurasi Anti Delay (Standar Casaku)")
                    .setMessage("Agar Factqris Gateway dapat memantau pembayaran QRIS 24/7 secara instan tanpa delay saat layar HP mati, mohon nonaktifkan Optimasi Baterai untuk aplikasi ini (pilih 'Tidak Dibatasi / Unrestricted').")
                    .setPositiveButton("Buka Pengaturan") { _, _ ->
                        requestIgnoreBatteryOptimizations()
                    }
                    .setNegativeButton("Nanti", null)
                    .show()
            }
        }
    }

    private fun ensureServiceRunning() {
        ForegroundService.start(this)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                NotificationListenerService.requestRebind(
                    ComponentName(this, PaymentNotificationListener::class.java)
                )
            } catch (_: Exception) {}
        }
        try {
            val intent = Intent(this, PaymentNotificationListener::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent)
            } else {
                startService(intent)
            }
        } catch (_: Exception) {}
        schedulePeriodicWorker()
    }

    private fun schedulePeriodicWorker() {
        try {
            val request = androidx.work.PeriodicWorkRequestBuilder<HeartbeatWorker>(15, java.util.concurrent.TimeUnit.MINUTES)
                .setConstraints(
                    androidx.work.Constraints.Builder()
                        .setRequiredNetworkType(androidx.work.NetworkType.CONNECTED)
                        .build()
                )
                .build()
            androidx.work.WorkManager.getInstance(applicationContext).enqueueUniquePeriodicWork(
                "factqris_heartbeat_worker",
                androidx.work.ExistingPeriodicWorkPolicy.KEEP,
                request
            )
        } catch (_: Exception) {}
    }

    private fun goToLogin() {
        startActivity(Intent(this, LoginActivity::class.java))
        finish()
    }

    private fun baseUrl(): String {
        var raw = urlInput.text.toString().trim().trimEnd('/')
        if (raw.isBlank()) return ""
        if (!raw.startsWith("http://") && !raw.startsWith("https://")) {
            raw = "http://$raw"
        }
        return raw
    }

    private fun appVersion(): String =
        try { packageManager.getPackageInfo(packageName, 0).versionName ?: "?" } catch (_: Exception) { "?" }

    private fun renderAccount() {
        val email = Prefs.getEmail(this)
        val store = Prefs.getStoreName(this)
        accountView.text = if (store.isNotBlank())
            "Status: Siaga 24/7 | $store"
        else if (email.isNotBlank())
            "Status: Siaga 24/7 | $email"
        else
            "Status: Siaga 24/7 Aktif"

        accountSubView.text = "Layanan aktif menyinkronkan transaksi pembayaran QRIS secara real-time"
    }

    private fun renderLog() {
        val pendingCount = OfflineQueue.count(this)
        val pendingHeader = if (pendingCount > 0) {
            "⚠️ PERHATIAN: Ada $pendingCount transaksi di antrean lokal offline.\n(Otomatis disinkronkan ke server saat HP terhubung ke internet)\n----------------------------------------\n"
        } else ""
        val log = Prefs.getLog(this)
        logView.text = if (log.isBlank() && pendingCount == 0) "=== [LOG AKTIVITAS KOSONG] ===" else (pendingHeader + log)
        logScrollView.post { logScrollView.fullScroll(android.widget.ScrollView.FOCUS_UP) }
    }

    private fun checkVersion() {
        val local = appVersion()
        versionView.text = "Versi APK v$local"
        val base = Prefs.getBaseUrl(this).trimEnd('/')
        if (base.isBlank()) return
        thread {
            val text = try {
                val req = Request.Builder()
                    .url("$base/api/public/app-version")
                    .header("Bypassed-Tunnel-Reminder", "true")
                    .header("bypass-tunnel-reminder", "true")
                    .build()
                val body = ApiClient.client.newCall(req).execute().use { it.body?.string() ?: "" }
                val server = JSONObject(body).optString("version", "?")
                if (server == local) "Versi APK v$local (Sinkron Server)"
                else "Versi APK v$local (Server v$server)"
            } catch (_: Exception) {
                "Versi APK v$local"
            }
            runOnUiThread { versionView.text = text }
        }
    }

    private fun sendTest() {
        val license = Prefs.getLicense(this)
        if (license.isBlank()) {
            toast("License Key / Kunci Gateway kosong. Masukkan kunci terlebih dahulu.")
            return
        }
        val base = baseUrl()
        if (base.isBlank()) {
            toast("Server Backend URL belum diisi.")
            return
        }
        Prefs.setBaseUrl(this, base)

        val text = "TES Factqris Forwarder pembayaran masuk Rp1"
        val url =
            "$base/api/public/ingest/notification?key=${enc(license)}&source=TEST&text=${enc(text)}&v=${enc(appVersion())}"

        thread {
            val result = try {
                val req = Request.Builder()
                    .url(url)
                    .header("Connection", "Keep-Alive")
                    .header("Bypassed-Tunnel-Reminder", "true")
                    .header("bypass-tunnel-reminder", "true")
                    .build()
                var code = -1
                var body = ""
                ApiClient.client.newCall(req).execute().use { res ->
                    code = res.code
                    body = res.body?.string() ?: ""
                }
                "TEST $code | ${body.take(200)}"
            } catch (e: Exception) {
                "TEST ERROR | ${e.message}"
            }
            Prefs.appendLog(applicationContext, result)
            runOnUiThread {
                renderLog()
                toast(result.take(120))
            }
        }
    }

    private fun enc(v: String) = URLEncoder.encode(v, "UTF-8")

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
}
