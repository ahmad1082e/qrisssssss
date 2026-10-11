package id.qrisku.forwarder

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PowerManager
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import java.io.BufferedReader
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import kotlin.concurrent.thread

/** Listener notifikasi 24/7 otomatis yang tetap aktif berjalan di latar belakang (background) meskipun aplikasi ditutup. */
class PaymentNotificationListener : NotificationListenerService() {

    // Deduplication: simpan key notif + waktu kirim terakhir (ms)
    private val recentSent = ConcurrentHashMap<String, Long>()
    private val DEDUP_WINDOW_MS = 2_000L

    // Fast retry config (1s, 3s, 6s) untuk anti-delay
    private val RETRY_DELAYS_MS = longArrayOf(1_000, 3_000, 6_000)

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        showOngoingNotification()
        return START_STICKY
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        showOngoingNotification()
        log("SYSTEM: Forwarder Service 24/7 Standby & Connected")
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        log("SYSTEM: Terputus oleh sistem Android. Menyambung kembali...")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                requestRebind(ComponentName(this, PaymentNotificationListener::class.java))
            } catch (e: Exception) {
                log("REBIND ERROR: ${e.message}")
            }
        }
    }

    private fun showOngoingNotification() {
        try {
            val channelId = "factqris_ongoing_channel"
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val channel = NotificationChannel(
                    channelId,
                    "Factqris Standby Service",
                    NotificationManager.IMPORTANCE_LOW
                ).apply {
                    description = "Layanan pemantau notifikasi QRIS otomatis 24 jam"
                }
                nm.createNotificationChannel(channel)
            }

            val notif = NotificationCompat.Builder(this, channelId)
                .setSmallIcon(R.mipmap.ic_launcher_round)
                .setContentTitle("Factqris Forwarder 24/7 Aktif")
                .setContentText("Standby meneruskan pembayaran QRIS ke server...")
                .setOngoing(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .build()

            // Jalankan sebagai Foreground Service agar tidak dimatikan Android
            startForeground(1001, notif)
            nm.notify(1001, notif)
        } catch (e: Exception) {
            log("NOTIF ERROR: ${e.message}")
        }
    }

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
            log("SKIP: License Key / API Key belum diisi")
            return
        }

        // Dedup: abaikan notif sama yang sudah dikirim dalam DEDUP_WINDOW_MS
        val dedupKey = "$pkg|${payload.take(200)}"
        val now = System.currentTimeMillis()
        val lastSent = recentSent[dedupKey] ?: 0L
        if (now - lastSent < DEDUP_WINDOW_MS) {
            log("DEDUP SKIP: $pkg | ${payload.take(60)}")
            return
        }
        recentSent[dedupKey] = now
        // Bersihkan cache lama (>30 detik) agar tidak tumbuh terus
        recentSent.entries.removeAll { now - it.value > 30_000L }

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
            var wakeLock: PowerManager.WakeLock? = null
            try {
                val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
                // Wake lock lebih lama untuk cover retry
                wakeLock = pm?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Factqris:ListenerWakeLock")
                wakeLock?.acquire(60_000)

                var lastCode = -1
                var lastBody = ""
                var success = false

                // Coba kirim, retry sampai 3x jika gagal
                val attempts = 1 + RETRY_DELAYS_MS.size
                for (attempt in 1..attempts) {
                    try {
                        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
                            requestMethod = "GET"
                            connectTimeout = 7000
                            readTimeout = 7000
                            setRequestProperty("Connection", "Keep-Alive")
                            setRequestProperty("Bypassed-Tunnel-Reminder", "true")
                            setRequestProperty("bypass-tunnel-reminder", "true")
                        }
                        lastCode = conn.responseCode
                        lastBody = try {
                            val stream = if (lastCode in 200..299) conn.inputStream else conn.errorStream
                            stream?.bufferedReader()?.use(BufferedReader::readText) ?: ""
                        } catch (_: Exception) { "" }
                        conn.disconnect()

                        if (lastCode in 200..299) {
                            success = true
                            if (attempt > 1) log("RETRY OK (attempt $attempt) $pkg | ${lastBody.take(120)}")
                            else log("$lastCode $pkg | ${payload.take(80)} | ${lastBody.take(160)}")
                            break
                        } else {
                            log("ATTEMPT $attempt GAGAL ($lastCode) $pkg | ${lastBody.take(100)}")
                        }
                    } catch (e: Exception) {
                        log("ATTEMPT $attempt ERROR $pkg | ${e.message}")
                    }

                    // Tunggu sebelum retry (kecuali percobaan terakhir)
                    if (attempt <= RETRY_DELAYS_MS.size) {
                        val delay = RETRY_DELAYS_MS[attempt - 1]
                        log("RETRY dalam ${delay / 1000}s... ($pkg)")
                        Thread.sleep(delay)
                    }
                }

                if (!success) {
                    log("GAGAL TOTAL setelah $attempts percobaan | $pkg | $lastCode")
                }
            } catch (e: Exception) {
                log("ERROR $pkg | ${e.message}")
            } finally {
                try {
                    if (wakeLock?.isHeld == true) wakeLock.release()
                } catch (_: Exception) {}
            }
        }
    }

    private fun enc(v: String) = URLEncoder.encode(v, "UTF-8")

    private fun log(line: String) {
        val ts = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
        Prefs.appendLog(applicationContext, "[$ts] $line")
    }
}
