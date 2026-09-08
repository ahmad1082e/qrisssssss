package id.qrisku.forwarder

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONObject
import java.io.BufferedReader
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.concurrent.thread

/** Layar login merchant dengan opsi Email & Password ATAU langsung dengan License Key / API Key. */
class LoginActivity : AppCompatActivity() {

    private lateinit var urlInput: EditText
    private lateinit var emailInput: EditText
    private lateinit var passwordInput: EditText
    private lateinit var keyInput: EditText
    private lateinit var statusView: TextView
    private lateinit var versionView: TextView
    private lateinit var loginButton: Button
    private lateinit var loginKeyButton: Button
    private lateinit var progressBar: ProgressBar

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
        loginKeyButton = findViewById(R.id.loginKeyButton)
        progressBar = findViewById(R.id.progressBar)

        urlInput.setText(Prefs.getBaseUrl(this))
        emailInput.setText(Prefs.getEmail(this))

        loginButton.setOnClickListener { doLoginEmail() }
        loginKeyButton.setOnClickListener { doLoginApiKey() }

        checkVersion()
    }

    private fun goToMain() {
        startActivity(Intent(this, MainActivity::class.java))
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

    private fun deviceName(): String = "${Build.MANUFACTURER} ${Build.MODEL}".trim()

    private fun doLoginApiKey() {
        val key = keyInput.text.toString().trim()
        if (key.isBlank()) {
            toast("Masukkan License Key / API Key Anda.")
            return
        }
        val base = baseUrl()
        if (base.isNotBlank()) {
            Prefs.setBaseUrl(this, base)
        }
        Prefs.setLicense(this, key)
        Prefs.setAccount(this, "Merchant (API Key)", "Toko Saya")

        val ts = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
        Prefs.appendLog(applicationContext, "[$ts] LOGIN AKUN via API Key: ${key.take(8)}...")

        toast("Berhasil masuk menggunakan API Key!")
        goToMain()
    }

    private fun doLoginEmail() {
        val email = emailInput.text.toString().trim()
        val password = passwordInput.text.toString()
        if (email.isBlank() || password.length < 6) {
            toast("Isi Email dan Password (minimal 6 karakter)")
            return
        }
        val base = baseUrl()
        if (base.isBlank()) {
            toast("Silakan isi Server Backend URL terlebih dahulu.")
            return
        }
        Prefs.setBaseUrl(this, base)

        loginButton.isEnabled = false
        loginKeyButton.isEnabled = false
        progressBar.visibility = View.VISIBLE
        statusView.text = "Memverifikasi akun..."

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
                    message = "LOGIN SUKSES | Akun: ${json.optString("email", email)}"
                } else {
                    message = "LOGIN GAGAL ($code) | ${json.optString("error", body.take(160))}"
                }
            } catch (e: Exception) {
                message = "KONEKSI GAGAL | ${e.message}"
            }

            val ts = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
            Prefs.appendLog(applicationContext, "[$ts] $message")

            runOnUiThread {
                loginButton.isEnabled = true
                loginKeyButton.isEnabled = true
                progressBar.visibility = View.GONE
                statusView.text = message.take(160)
                if (ok) {
                    passwordInput.setText("")
                    toast("Login Berhasil! Selamat Datang.")
                    goToMain()
                } else {
                    toast(message.take(120))
                }
            }
        }
    }

    private fun checkVersion() {
        val local = appVersion()
        versionView.text = "Versi APK v$local"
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
                if (server == local) "Versi APK v$local (Sinkron Server ✅)"
                else "Versi APK v$local (Server v$server ⚠)"
            } catch (_: Exception) {
                "Versi APK v$local"
            }
            runOnUiThread { versionView.text = text }
        }
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
}
