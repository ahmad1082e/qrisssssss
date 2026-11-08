package id.qrisku.forwarder

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.text.method.HideReturnsTransformationMethod
import android.text.method.PasswordTransformationMethod
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONObject
import java.io.BufferedReader
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.concurrent.thread

/**
 * Layar otentikasi Factqris Joy Forwarder dengan desain fintech modern (Stripe/Revolut).
 * Mendukung pairing instan Kunci Gateway (1-klik) dan Login Email Merchant
 * dengan proteksi perangkat Android Keystore hardware-backed.
 */
class LoginActivity : AppCompatActivity() {

    private lateinit var urlInput: EditText
    private lateinit var keyInput: EditText
    private lateinit var emailInput: EditText
    private lateinit var passwordInput: EditText
    private lateinit var statusView: TextView
    private lateinit var versionView: TextView
    private lateinit var progressBar: ProgressBar
    private lateinit var errorBanner: LinearLayout
    private lateinit var loadingLayout: LinearLayout
    private lateinit var loadingText: TextView
    private lateinit var btnTogglePassword: ImageView
    private lateinit var btnForgotPassword: TextView

    private lateinit var keyContainer: LinearLayout
    private lateinit var emailContainer: LinearLayout
    private lateinit var tabKeyButton: Button
    private lateinit var tabEmailButton: Button
    private lateinit var connectKeyButton: Button
    private lateinit var loginEmailButton: Button

    private var isPasswordVisible = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Jika lisensi tersimpan di Android Keystore, langsung arahkan ke Dashboard
        if (Prefs.getLicense(this).isNotBlank()) {
            goToMain()
            return
        }

        setContentView(R.layout.activity_login)

        urlInput = findViewById(R.id.urlInput)
        keyInput = findViewById(R.id.keyInput)
        emailInput = findViewById(R.id.emailInput)
        passwordInput = findViewById(R.id.passwordInput)
        statusView = findViewById(R.id.statusView)
        versionView = findViewById(R.id.versionView)
        progressBar = findViewById(R.id.progressBar)
        errorBanner = findViewById(R.id.errorBanner)
        loadingLayout = findViewById(R.id.loadingLayout)
        loadingText = findViewById(R.id.loadingText)
        btnTogglePassword = findViewById(R.id.btnTogglePassword)
        btnForgotPassword = findViewById(R.id.btnForgotPassword)

        keyContainer = findViewById(R.id.keyContainer)
        emailContainer = findViewById(R.id.emailContainer)
        tabKeyButton = findViewById(R.id.tabKeyButton)
        tabEmailButton = findViewById(R.id.tabEmailButton)
        connectKeyButton = findViewById(R.id.connectKeyButton)
        loginEmailButton = findViewById(R.id.loginEmailButton)

        urlInput.setText(Prefs.getBaseUrl(this))
        emailInput.setText(Prefs.getEmail(this))

        tabKeyButton.setOnClickListener { switchTab(isKeyTab = true) }
        tabEmailButton.setOnClickListener { switchTab(isKeyTab = false) }

        connectKeyButton.setOnClickListener { doConnectWithKey() }
        loginEmailButton.setOnClickListener { doLoginEmail() }

        btnTogglePassword.setOnClickListener {
            isPasswordVisible = !isPasswordVisible
            if (isPasswordVisible) {
                passwordInput.transformationMethod = HideReturnsTransformationMethod.getInstance()
                btnTogglePassword.setImageResource(R.drawable.ic_visibility_off)
            } else {
                passwordInput.transformationMethod = PasswordTransformationMethod.getInstance()
                btnTogglePassword.setImageResource(R.drawable.ic_visibility)
            }
            passwordInput.setSelection(passwordInput.text.length)
        }

        btnForgotPassword.setOnClickListener {
            showForgotPasswordInfo()
        }

        keyInput.setOnFocusChangeListener { _, hasFocus ->
            if (!hasFocus) tryParsePastedConfig()
        }

        checkVersion()
    }

    private fun switchTab(isKeyTab: Boolean) {
        errorBanner.visibility = View.GONE
        if (isKeyTab) {
            keyContainer.visibility = View.VISIBLE
            emailContainer.visibility = View.GONE
            tabKeyButton.setBackgroundResource(R.drawable.bg_button_primary)
            tabKeyButton.setTextColor(0xFFFFFFFF.toInt())
            tabEmailButton.setBackgroundColor(0)
            tabEmailButton.setTextColor(getColor(R.color.color_text_secondary))
        } else {
            keyContainer.visibility = View.GONE
            emailContainer.visibility = View.VISIBLE
            tabEmailButton.setBackgroundResource(R.drawable.bg_button_primary)
            tabEmailButton.setTextColor(0xFFFFFFFF.toInt())
            tabKeyButton.setBackgroundColor(0)
            tabKeyButton.setTextColor(getColor(R.color.color_text_secondary))
        }
    }

    private fun tryParsePastedConfig() {
        val raw = keyInput.text.toString().trim()
        if (raw.startsWith("{") && raw.endsWith("}")) {
            try {
                val json = JSONObject(raw)
                val url = json.optString("url")
                val key = json.optString("key")
                if (url.isNotBlank()) urlInput.setText(url)
                if (key.isNotBlank()) keyInput.setText(key)
                toast("Konfigurasi URL & Kunci Gateway berhasil disalin!")
            } catch (_: Exception) {}
        }
    }

    private fun goToMain() {
        startActivity(Intent(this, MainActivity::class.java))
        finish()
    }

    private fun baseUrl(): String {
        var raw = urlInput.text.toString().trim().trimEnd('/')
        if (raw.isBlank()) return ""
        if (!raw.startsWith("http://") && !raw.startsWith("https://")) {
            raw = "https://$raw"
        }
        return raw
    }

    private fun appVersion(): String =
        try { packageManager.getPackageInfo(packageName, 0).versionName ?: "2.1.0" } catch (_: Exception) { "2.1.0" }

    private fun deviceName(): String = "${Build.MANUFACTURER} ${Build.MODEL}".trim()

    private fun showError(msg: String) {
        errorBanner.visibility = View.VISIBLE
        statusView.text = msg
    }

    private fun hideError() {
        errorBanner.visibility = View.GONE
    }

    /** Mode 1: Menghubungkan cepat menggunakan Kunci Gateway (tanpa perlu password) */
    private fun doConnectWithKey() {
        hideError()
        tryParsePastedConfig()
        val key = keyInput.text.toString().trim()
        if (key.length < 8) {
            showError("Masukkan License Key valid dari menu Developer & API pada Dashboard Web.")
            return
        }
        val base = baseUrl()
        if (base.isBlank()) {
            showError("Silakan isi URL Server Gateway terlebih dahulu.")
            return
        }
        Prefs.setBaseUrl(this, base)

        connectKeyButton.isEnabled = false
        loadingLayout.visibility = View.VISIBLE
        loadingText.text = "Memverifikasi Kunci Gateway ke server..."

        val url = "$base/api/public/ingest/notification?key=${URLEncoder.encode(key, "UTF-8")}&source=HEARTBEAT&text=VERIFY_LOGIN"

        thread {
            var message: String
            var ok = false
            var storeName = "Toko Saya"

            try {
                val conn = (URL(url).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 15000
                    readTimeout = 15000
                    setRequestProperty("Bypassed-Tunnel-Reminder", "true")
                    setRequestProperty("bypass-tunnel-reminder", "true")
                }
                val code = conn.responseCode
                val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                val body = stream?.bufferedReader()?.use(BufferedReader::readText) ?: ""
                conn.disconnect()

                val json = try { JSONObject(body) } catch (_: Exception) { JSONObject() }
                if (code in 200..299 && (json.optBoolean("ok") || json.has("matched") || json.has("status"))) {
                    storeName = json.optString("store_name", "Toko Merchant")
                    Prefs.setLicense(applicationContext, key)
                    Prefs.setAccount(applicationContext, "Kunci Gateway", storeName)
                    DeviceManager.registerDeviceAsync(applicationContext, key, base) { _, _ -> }
                    ok = true
                    message = "Koneksi Berhasil | $storeName"
                } else {
                    message = "Kunci gateway tidak valid ($code): ${json.optString("error", body.take(120))}"
                }
            } catch (e: Exception) {
                message = "Gagal terhubung ke server: ${e.message}"
            }

            val ts = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
            Prefs.appendLog(applicationContext, "[$ts] $message")

            runOnUiThread {
                connectKeyButton.isEnabled = true
                loadingLayout.visibility = View.GONE
                if (ok) {
                    toast("Perangkat Berhasil Terhubung!")
                    goToMain()
                } else {
                    showError(message)
                }
            }
        }
    }

    /** Mode 2: Login memakai Email & Password akun website */
    private fun doLoginEmail() {
        hideError()
        val email = emailInput.text.toString().trim()
        val password = passwordInput.text.toString()
        if (email.isBlank() || password.length < 6) {
            showError("Isi Email dan Password dengan benar (minimal 6 karakter).")
            return
        }
        val base = baseUrl()
        if (base.isBlank()) {
            showError("Silakan isi URL Server Gateway terlebih dahulu.")
            return
        }
        Prefs.setBaseUrl(this, base)

        loginEmailButton.isEnabled = false
        loadingLayout.visibility = View.VISIBLE
        loadingText.text = "Mengotentikasi akun merchant..."

        val payload = JSONObject()
            .put("email", email)
            .put("password", password)
            .put("device", deviceName())
            .put("version", appVersion())
            .toString()

        thread {
            var message: String
            var ok = false
            try {
                val conn = (URL("$base/api/public/app/login").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    doOutput = true
                    connectTimeout = 20000
                    readTimeout = 20000
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("Bypassed-Tunnel-Reminder", "true")
                    setRequestProperty("bypass-tunnel-reminder", "true")
                }
                conn.outputStream.use { it.write(payload.toByteArray()) }
                val code = conn.responseCode
                val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                val body = stream?.bufferedReader()?.use(BufferedReader::readText) ?: ""
                conn.disconnect()

                val json = try { JSONObject(body) } catch (_: Exception) { JSONObject() }
                if (code in 200..299 && json.optString("license_key").isNotBlank()) {
                    val lic = json.optString("license_key")
                    Prefs.setLicense(applicationContext, lic)
                    Prefs.setAccount(
                        applicationContext,
                        json.optString("email", email),
                        json.optString("store_name", "Toko Saya"),
                    )
                    DeviceManager.registerDeviceAsync(applicationContext, lic, base) { _, _ -> }
                    ok = true
                    message = "Login Berhasil | Akun: ${json.optString("email", email)}"
                } else {
                    message = "Login gagal ($code): ${json.optString("error", body.take(160))}"
                }
            } catch (e: Exception) {
                message = "Koneksi gagal: ${e.message}"
            }

            val ts = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
            Prefs.appendLog(applicationContext, "[$ts] $message")

            runOnUiThread {
                loginEmailButton.isEnabled = true
                loadingLayout.visibility = View.GONE
                if (ok) {
                    passwordInput.setText("")
                    toast("Login Berhasil! Selamat Datang.")
                    goToMain()
                } else {
                    showError(message)
                }
            }
        }
    }

    private fun showForgotPasswordInfo() {
        AlertDialog.Builder(this)
            .setTitle("Reset Password Akun")
            .setMessage("Untuk keamanan akun perbankan Anda, pemulihan password dilakukan melalui Dashboard Web Factqris menggunakan email yang terdaftar.")
            .setPositiveButton("Buka Halaman Reset") { _, _ ->
                val base = baseUrl()
                if (base.isNotBlank()) {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("$base/reset-password")))
                    } catch (_: Exception) {}
                }
            }
            .setNegativeButton("Tutup", null)
            .show()
    }

    private fun checkVersion() {
        val local = appVersion()
        versionView.text = "v$local Enterprise"
        val base = Prefs.getBaseUrl(this).trimEnd('/')
        if (base.isBlank()) return
        thread {
            val text = try {
                val conn = (URL("$base/api/public/app-version").openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 12000
                    readTimeout = 12000
                    setRequestProperty("Bypassed-Tunnel-Reminder", "true")
                    setRequestProperty("bypass-tunnel-reminder", "true")
                }
                val body = conn.inputStream.bufferedReader().use(BufferedReader::readText)
                conn.disconnect()
                val server = JSONObject(body).optString("version", "?")
                if (server == local) "v$local (Terkini)"
                else "v$local (Tersedia v$server)"
            } catch (_: Exception) {
                "v$local Enterprise"
            }
            runOnUiThread { versionView.text = text }
        }
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
}
