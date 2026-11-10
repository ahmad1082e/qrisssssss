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
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.concurrent.thread

/**
 * Layar otentikasi Factqris Joy Forwarder.
 * Mendukung pairing Kunci Gateway (POST + Bearer Auth) maupun Login Email Merchant,
 * serta tetap mengizinkan input kunci baru jika sesi sebelumnya tidak valid (401).
 */
class LoginActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_FORCE_LOGIN = "extra_force_login"
    }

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

        val forceLogin = intent.getBooleanExtra(EXTRA_FORCE_LOGIN, false)
        val hasLicense = Prefs.getLicense(this).isNotBlank()
        val sessionValid = Prefs.isSessionValid(this)

        // Hanya lewati LoginActivity jika license tersedia, sesi masih valid, dan tidak dipaksa re-login
        if (!forceLogin && hasLicense && sessionValid) {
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

        if (hasLicense && !sessionValid) {
            val err = Prefs.getLastSessionError(this).ifBlank {
                "Sesi API Key sebelumnya tidak valid atau dicabut server. Masukkan API Key baru untuk melanjutkan (data antrean offline tetap aman)."
            }
            showError(err)
        }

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

    private fun baseUrl(): String = NotificationDeliveryManager.normalizeBaseUrl(urlInput.text.toString())

    private fun appVersion(): String = DeviceManager.getAppVersion(this).removePrefix("v")

    private fun deviceName(): String = "${Build.MANUFACTURER} ${Build.MODEL}".trim()

    private fun showError(msg: String) {
        errorBanner.visibility = View.VISIBLE
        statusView.text = msg
    }

    private fun hideError() {
        errorBanner.visibility = View.GONE
    }

    /** Mode 1: Menghubungkan cepat menggunakan API Key via POST JSON + Bearer Auth */
    private fun doConnectWithKey() {
        hideError()
        tryParsePastedConfig()
        val key = keyInput.text.toString().trim()
        if (key.length < 8) {
            showError("Masukkan API License Key valid dari menu Developer & API pada Dashboard Web.")
            return
        }
        val base = baseUrl()
        if (base.isBlank()) {
            showError("Silakan isi URL Server Gateway terlebih dahulu.")
            return
        }

        connectKeyButton.isEnabled = false
        loadingLayout.visibility = View.VISIBLE
        loadingText.text = "Memverifikasi API Key ke server..."

        thread {
            val verification = NotificationDeliveryManager.verifyApiKeySync(applicationContext, base, key)
            val message = if (verification.isValid) {
                Prefs.setBaseUrl(applicationContext, base)
                Prefs.setLicense(applicationContext, key)
                Prefs.setMerchantId(applicationContext, verification.merchantId)
                val existingEmail = Prefs.getEmail(applicationContext).ifBlank { "Kunci Gateway" }
                Prefs.setAccount(applicationContext, existingEmail, verification.storeName)
                Prefs.setSessionValid(applicationContext, true)
                DeviceManager.registerDeviceAsync(applicationContext, key, base) { _, _ -> }
                if (OfflineQueue.count(applicationContext) > 0) {
                    QueueSyncWorker.enqueue(applicationContext)
                }
                "Koneksi Berhasil | ${verification.storeName}"
            } else {
                verification.errorMessage
            }

            val ts = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
            Prefs.appendLog(applicationContext, "[$ts] $message")

            runOnUiThread {
                connectKeyButton.isEnabled = true
                loadingLayout.visibility = View.GONE
                if (verification.isValid) {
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
                    Prefs.setBaseUrl(applicationContext, base)
                    Prefs.setLicense(applicationContext, lic)
                    Prefs.setAccount(
                        applicationContext,
                        json.optString("email", email),
                        json.optString("store_name", "Toko Saya")
                    )
                    Prefs.setSessionValid(applicationContext, true)
                    // Ambil merchant_id via verifikasi silent agar merchant identity selalu akurat
                    val verify = NotificationDeliveryManager.verifyApiKeySync(applicationContext, base, lic)
                    if (verify.isValid) {
                        Prefs.setMerchantId(applicationContext, verify.merchantId)
                    }
                    DeviceManager.registerDeviceAsync(applicationContext, lic, base) { _, _ -> }
                    if (OfflineQueue.count(applicationContext) > 0) {
                        QueueSyncWorker.enqueue(applicationContext)
                    }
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
