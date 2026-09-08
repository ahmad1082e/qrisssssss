package id.qrisku.forwarder

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.io.BufferedReader
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.concurrent.thread

class PaymentNotificationListener : NotificationListenerService() {

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val pkg = sbn.packageName ?: return
        val allowed = Prefs.getPackages(this)
        if (allowed.isNotEmpty() && !allowed.contains(pkg)) return

        val extras = sbn.notification?.extras ?: return
        val title = extras.getCharSequence("android.title")?.toString() ?: ""
        val text = extras.getCharSequence("android.text")?.toString()
            ?: extras.getCharSequence("android.bigText")?.toString()
            ?: ""
        val payload = listOf(title, text).filter { it.isNotBlank() }.joinToString(" ")
        if (payload.length < 3) return

        val license = Prefs.getLicense(this)
        if (license.isBlank()) {
            log("SKIP: license key belum diisi")
            return
        }

        send(license, pkg, payload)
    }

    private fun send(license: String, pkg: String, payload: String) {
        var base = Prefs.getBaseUrl(this).trim().trimEnd('/')
        if (base.isBlank()) {
            log("SKIP: Server Backend URL belum diisi di aplikasi")
            return
        }
        if (!base.startsWith("http://") && !base.startsWith("https://")) {
            base = "http://$base"
        }
        val url = base + "/api/public/ingest/notification" +
            "?key=" + enc(license) +
            "&source=" + enc(pkg) +
            "&text=" + enc(payload)

        thread {
            try {
                val conn = (URL(url).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 15000
                    readTimeout = 15000
                    setRequestProperty("Bypassed-Tunnel-Reminder", "true")
                    setRequestProperty("bypass-tunnel-reminder", "true")
                }
                val code = conn.responseCode
                val body = try {
                    val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                    stream?.bufferedReader()?.use(BufferedReader::readText) ?: ""
                } catch (_: Exception) {
                    ""
                }
                conn.disconnect()
                log("$code $pkg | ${payload.take(80)} | ${body.take(160)}")
            } catch (e: Exception) {
                log("ERROR $pkg | ${e.message}")
            }
        }
    }

    private fun enc(v: String) = URLEncoder.encode(v, "UTF-8")

    private fun log(line: String) {
        val ts = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
        Prefs.appendLog(applicationContext, "[$ts] $line")
    }
}
