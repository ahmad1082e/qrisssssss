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
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.concurrent.thread

/**
 * Layar otentikasi FALYZX Gateway Forwarder.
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
                getString(R.string.login_session_invalid)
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
        val activeColor = getColor(R.color.color_button_primary_text)
        val inactiveColor = getColor(R.color.color_text_secondary)
        if (isKeyTab) {
            keyContainer.visibility = View.VISIBLE
            emailContainer.visibility = View.GONE
            tabKeyButton.setBackgroundResource(R.drawable.bg_button_primary)
            tabKeyButton.setTextColor(activeColor)
            tabEmailButton.setBackgroundColor(0)
            tabEmailButton.setTextColor(inactiveColor)
        } else {
            keyContainer.visibility = View.GONE
            emailContainer.visibility = View.VISIBLE
            tabEmailButton.setBackgroundResource(R.drawable.bg_button_primary)
            tabEmailButton.setTextColor(activeColor)
            tabKeyButton.setBackgroundColor(0)
            tabKeyButton.setTextColor(inactiveColor)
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
                toast(getString(R.string.toast_config_pasted))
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
            showError(getString(R.string.login_error_key_short))
            return
        }
        val base = baseUrl()
        if (base.isBlank()) {
            showError(getString(R.string.login_error_url_missing))
            return
        }

        connectKeyButton.isEnabled = false
        loginEmailButton.isEnabled = false
        loadingLayout.visibility = View.VISIBLE
        loadingText.text = getString(R.string.login_loading_key)

        thread {
            val verification = NotificationDeliveryManager.verifyApiKeySync(applicationContext, base, key)
            var savedOk = false
            val message = if (verification.isValid) {
                val existingEmail = Prefs.getEmail(applicationContext)
                    .ifBlank { getString(R.string.account_key_label) }
                savedOk = Prefs.saveCredentialsAtomic(
                    c = applicationContext,
                    baseUrl = base,
                    license = key,
                    merchantId = verification.merchantId,
                    email = existingEmail,
                    storeName = verification.storeName
                )
                if (savedOk) {
                    DeviceManager.registerDeviceAsync(applicationContext, key, base) { _, _ -> }
                    // Hanya antrean milik key ini yang dikuras; item
                    // toko sebelumnya tetap ditahan.
                    val activeHash = QueueIdentity.keyHash(key)
                    if (OfflineQueue.countForKey(applicationContext, activeHash) > 0) {
                        QueueSyncWorker.enqueue(applicationContext)
                    }
                    "Koneksi Berhasil | ${verification.storeName}"
                } else {
                    getString(R.string.credentials_save_failed)
                }
            } else {
                verification.errorMessage
            }

            val ts = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
            Prefs.appendLog(applicationContext, "[$ts] $message")

            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                connectKeyButton.isEnabled = true
                loginEmailButton.isEnabled = true
                loadingLayout.visibility = View.GONE
                if (verification.isValid && savedOk) {
                    toast(getString(R.string.toast_connected))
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
        if (email.isBlank() || password.length < 8) {
            showError(getString(R.string.login_error_email))
            return
        }
        val base = baseUrl()
        if (base.isBlank()) {
            showError(getString(R.string.login_error_url_invalid))
            return
        }

        loginEmailButton.isEnabled = false
        connectKeyButton.isEnabled = false
        loadingLayout.visibility = View.VISIBLE
        loadingText.text = getString(R.string.login_loading_email)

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
                val jsonMedia = "application/json; charset=utf-8".toMediaType()
                val req = Request.Builder()
                    .url("$base/api/public/app/login")
                    .post(payload.toRequestBody(jsonMedia))
                    .header("Content-Type", "application/json")
                    .build()

                val (code, body) = ApiClient.client.newCall(req).execute().use { res ->
                    res.code to (res.body?.string() ?: "")
                }

                val json = try { JSONObject(body) } catch (_: Exception) { JSONObject() }
                if (code in 200..299 && json.optString("license_key").isNotBlank()) {
                    val lic = json.optString("license_key")
                    // Verifikasi dulu untuk merchant_id, lalu simpan
                    // semuanya atomik; kegagalan simpan terlihat dan
                    // tidak masuk Main dengan key kosong.
                    val verify = NotificationDeliveryManager.verifyApiKeySync(
                        applicationContext, base, lic
                    )
                    val savedOk = Prefs.saveCredentialsAtomic(
                        c = applicationContext,
                        baseUrl = base,
                        license = lic,
                        merchantId = if (verify.isValid) verify.merchantId else "",
                        email = json.optString("email", email),
                        storeName = json.optString(
                            "store_name", getString(R.string.login_default_store)
                        )
                    )
                    if (savedOk) {
                        DeviceManager.registerDeviceAsync(applicationContext, lic, base) { _, _ -> }
                        val activeHash = QueueIdentity.keyHash(lic)
                        if (OfflineQueue.countForKey(applicationContext, activeHash) > 0) {
                            QueueSyncWorker.enqueue(applicationContext)
                        }
                        ok = true
                        message = "Login Berhasil | Akun: ${json.optString("email", email)}"
                    } else {
                        message = getString(R.string.credentials_save_failed)
                    }
                } else {
                    val detail = DeliveryResponseParser.extractReadableHttpError(
                        code,
                        body,
                        getString(R.string.login_error_generic)
                    )
                    message = getString(R.string.login_failed, code, detail)
                }
            } catch (e: Exception) {
                message = getString(R.string.login_connection_failed, e.message ?: "")
            }

            val ts = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
            Prefs.appendLog(applicationContext, "[$ts] $message")

            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                loginEmailButton.isEnabled = true
                connectKeyButton.isEnabled = true
                loadingLayout.visibility = View.GONE
                if (ok) {
                    passwordInput.setText("")
                    toast(getString(R.string.toast_welcome))
                    goToMain()
                } else {
                    showError(message)
                }
            }
        }
    }

    private fun showForgotPasswordInfo() {
        AlertDialog.Builder(this)
            .setTitle(R.string.dialog_reset_password_title)
            .setMessage(R.string.dialog_reset_password_message)
            .setPositiveButton(R.string.action_open_reset) { _, _ ->
                val base = baseUrl()
                if (base.isNotBlank()) {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("$base/reset-password")))
                    } catch (_: Exception) {}
                }
            }
            .setNegativeButton(R.string.action_close, null)
            .show()
    }

    private fun checkVersion() {
        val local = appVersion()
        versionView.text = getString(R.string.version_plain, local)
        val base = Prefs.getBaseUrl(this).trimEnd('/')
        if (!DeliveryResponseParser.isAllowedGatewayUrl(base)) return
        thread {
            val text = try {
                val req = Request.Builder()
                    .url("$base/api/public/app-version")
                    .build()
                val body = ApiClient.client.newCall(req).execute().use { res ->
                    if (res.isSuccessful) (res.body?.string() ?: "") else ""
                }
                val server = JSONObject(body).optString("version", "?")
                if (server == local) getString(R.string.version_current, local)
                else getString(R.string.version_available, local, server)
            } catch (_: Exception) {
                getString(R.string.version_plain, local)
            }
            runOnUiThread { versionView.text = text }
        }
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
}
