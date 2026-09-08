package id.qrisku.forwarder

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONObject
import java.io.BufferedReader
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/** Layar login. Tanpa license key aktif, user tidak bisa masuk ke pengaturan. */
class LoginActivity : AppCompatActivity() {

    private lateinit var urlInput: EditText
    private lateinit var emailInput: EditText
    private lateinit var passwordInput: EditText
    private lateinit var keyInput: EditText
    private lateinit var statusView: TextView
    private lateinit var versionView: TextView
    private lateinit var loginButton: Button

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (Prefs.getLicense(this).isNotBlank()) {
            goToMain()
            return
        }

        setContentView(R.layout.activity_login)

        urlInput = findViewById(R.id.urlInput)
        emailInput = findViewById(R.id.emailInput)
        passwordInput = findViewById(R.id.passwordInput)
        keyInput = findViewById(R.id.keyInput)
        statusView = findViewById(R.id.statusView)
        versionView = findViewById(R.id.versionView)
        loginButton = findViewById(R.id.loginButton)

        urlInput.setText(Prefs.getBaseUrl(this))
        emailInput.setText(Prefs.getEmail(this))

        loginButton.setOnClickListener { doLogin() }

        findViewById<Button>(R.id.keyLoginButton).setOnClickListener {
            val key = keyInput.text.toString().trim()
            if (key.length < 8) {
                toast("License key terlalu pendek")
            } else {
                Prefs.setBaseUrl(this, baseUrl())
                Prefs.setLicense(this, key)
                goToMain()
            }
        }

        checkVersion()
    }

    private fun goToMain() {
        startActivity(Intent(this, MainActivity::class.java))
        finish()
    }

    private fun baseUrl(): String =
        urlInput.text.toString().trim().trimEnd('/').ifBlank { Prefs.DEFAULT_BASE_URL }

    private fun appVersion(): String =
        try { packageManager.getPackageInfo(packageName, 0).versionName ?: "?" } catch (_: Exception) { "?" }

    private fun deviceName(): String = "${Build.MANUFACTURER} ${Build.MODEL}".trim()

    private fun doLogin() {
        val email = emailInput.text.toString().trim()
        val password = passwordInput.text.toString()
        if (email.isBlank() || password.length < 6) {
            toast("Isi email dan password (min. 6 karakter)")
            return
        }
        val base = baseUrl()
        Prefs.setBaseUrl(this, base)
        loginButton.isEnabled = false
        statusView.text = "Sedang login..."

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
                    Prefs.setLicense(applicationContext, json.optString("license_key"))
                    Prefs.setAccount(
                        applicationContext,
                        json.optString("email", email),
                        json.optString("store_name", "Toko Saya"),
                    )
                    ok = true
                    message = "LOGIN OK | ${json.optString("email", email)}"
                } else {
                    message = "LOGIN GAGAL ($code) | ${json.optString("error", body.take(160))}"
                }
            } catch (e: Exception) {
                message = "LOGIN ERROR | ${e.message}"
            }
            Prefs.appendLog(applicationContext, message)
            runOnUiThread {
                loginButton.isEnabled = true
                statusView.text = message.take(160)
                if (ok) {
                    passwordInput.setText("")
                    goToMain()
                } else {
                    toast(message.take(120))
                }
            }
        }
    }

    private fun checkVersion() {
        val local = appVersion()
        versionView.text = "Versi APK: $local"
        val base = Prefs.getBaseUrl(this).trimEnd('/').ifBlank { Prefs.DEFAULT_BASE_URL }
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
                if (server == local) "Versi APK: $local — cocok dengan website ✅"
                else "Versi APK: $local — website pakai $server. Update APK kamu ⚠"
            } catch (_: Exception) {
                "Versi APK: $local (server tidak terjangkau)"
            }
            runOnUiThread { versionView.text = text }
        }
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
}
