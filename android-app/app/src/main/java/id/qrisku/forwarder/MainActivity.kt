package id.qrisku.forwarder

import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONObject
import java.io.BufferedReader
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import kotlin.concurrent.thread

/** Layar pengaturan. Hanya bisa dibuka setelah login (license key tersimpan). */
class MainActivity : AppCompatActivity() {

    private lateinit var urlInput: EditText
    private lateinit var keyInput: EditText
    private lateinit var pkgInput: EditText
    private lateinit var logView: TextView
    private lateinit var versionView: TextView
    private lateinit var accountView: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (Prefs.getLicense(this).isBlank()) {
            goToLogin()
            return
        }

        setContentView(R.layout.activity_main)

        urlInput = findViewById(R.id.urlInput)
        keyInput = findViewById(R.id.keyInput)
        pkgInput = findViewById(R.id.pkgInput)
        logView = findViewById(R.id.logView)
        versionView = findViewById(R.id.versionView)
        accountView = findViewById(R.id.accountView)

        urlInput.setText(Prefs.getBaseUrl(this))
        keyInput.setText(Prefs.getLicense(this))
        pkgInput.setText(Prefs.getPackages(this).joinToString(","))

        findViewById<Button>(R.id.saveKeyButton).setOnClickListener {
            val key = keyInput.text.toString().trim()
            if (key.length < 8) {
                toast("License key terlalu pendek")
            } else {
                Prefs.setLicense(this, key)
                toast("License key disimpan")
                renderAccount()
            }
        }

        findViewById<Button>(R.id.logoutButton).setOnClickListener {
            Prefs.clearAccount(this)
            toast("Sudah logout")
            goToLogin()
        }

        findViewById<Button>(R.id.saveButton).setOnClickListener {
            Prefs.setBaseUrl(this, urlInput.text.toString().ifBlank { Prefs.DEFAULT_BASE_URL })
            Prefs.setPackages(this, pkgInput.text.toString())
            toast("Pengaturan disimpan")
        }

        findViewById<Button>(R.id.permButton).setOnClickListener {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }

        findViewById<Button>(R.id.testButton).setOnClickListener { sendTest() }
        findViewById<Button>(R.id.refreshButton).setOnClickListener { renderLog() }

        renderAccount()
        renderLog()
        checkVersion()
    }

    override fun onResume() {
        super.onResume()
        if (Prefs.getLicense(this).isBlank()) {
            goToLogin()
            return
        }
        renderLog()
    }

    private fun goToLogin() {
        startActivity(Intent(this, LoginActivity::class.java))
        finish()
    }

    private fun baseUrl(): String =
        urlInput.text.toString().trim().trimEnd('/').ifBlank { Prefs.DEFAULT_BASE_URL }

    private fun appVersion(): String =
        try { packageManager.getPackageInfo(packageName, 0).versionName ?: "?" } catch (_: Exception) { "?" }

    private fun renderAccount() {
        val email = Prefs.getEmail(this)
        accountView.text = if (email.isNotBlank())
            "Status: aktif sebagai $email\nToko: ${Prefs.getStoreName(this)}"
        else
            "Status: aktif pakai license key manual"
    }

    private fun renderLog() {
        val log = Prefs.getLog(this)
        logView.text = if (log.isBlank()) "Belum ada aktivitas." else log
    }

    private fun checkVersion() {
        val local = appVersion()
        versionView.text = "Versi APK: $local (memeriksa versi server...)"
        val base = Prefs.getBaseUrl(this).trimEnd('/').ifBlank { Prefs.DEFAULT_BASE_URL }
        thread {
            val text = try {
                val conn = (URL("$base/api/public/app-version").openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 12000
                    readTimeout = 12000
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

    private fun sendTest() {
        val license = keyInput.text.toString().trim().ifBlank { Prefs.getLicense(this) }
        if (license.isBlank()) {
            toast("License key kosong, login ulang dulu")
            return
        }
        Prefs.setLicense(this, license)
        val base = baseUrl()
        Prefs.setBaseUrl(this, base)

        val text = "TES Factqris Forwarder pembayaran masuk Rp1"
        val url =
            "$base/api/public/ingest/notification?key=${enc(license)}&source=TEST&text=${enc(text)}&v=${enc(appVersion())}"

        thread {
            val result = try {
                val conn = (URL(url).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 15000
                    readTimeout = 15000
                }
                val code = conn.responseCode
                val body = try {
                    val s = if (code in 200..299) conn.inputStream else conn.errorStream
                    s?.bufferedReader()?.use(BufferedReader::readText) ?: ""
                } catch (_: Exception) { "" }
                conn.disconnect()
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
