package id.qrisku.forwarder

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.RemoteViews
import android.widget.TextView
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

/**
 * Service pemantau notifikasi mutasi pembayaran QRIS otomatis 24/7.
 * Dilengkapi proteksi anti-Doze, dynamic ScreenReceiver, multi-level text parser,
 * dan synchronous wake lock untuk deteksi instan saat layar HP mati/terkunci.
 */
class PaymentNotificationListener : NotificationListenerService() {

    // Deduplication cache: key -> timestamp ms
    private val recentSent = ConcurrentHashMap<String, Long>()
    private val DEDUP_WINDOW_MS = 2_500L

    // Fast retry config (1s, 3s, 6s)
    private val RETRY_DELAYS_MS = longArrayOf(1_000, 3_000, 6_000)

    private var screenReceiver: BroadcastReceiver? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private val HEARTBEAT_INTERVAL_MS = 10 * 60 * 1000L // 10 menit

    private val heartbeatRunnable = object : Runnable {
        override fun run() {
            sendHeartbeat()
            mainHandler.postDelayed(this, HEARTBEAT_INTERVAL_MS)
        }
    }

    override fun onCreate() {
        super.onCreate()
        registerScreenAndIdleReceiver()
        sendHeartbeat()
        mainHandler.postDelayed(heartbeatRunnable, HEARTBEAT_INTERVAL_MS)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        showOngoingNotification()
        sendHeartbeat()
        return START_STICKY
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        showOngoingNotification()
        registerScreenAndIdleReceiver()
        log("SYSTEM: Forwarder Siaga 24/7 Terhubung & Aktif")
        sendHeartbeat()
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        log("SYSTEM: Listener terputus oleh sistem Android. Menyambung kembali...")
        checkAndRebind()
    }

    override fun onDestroy() {
        super.onDestroy()
        mainHandler.removeCallbacks(heartbeatRunnable)
        unregisterScreenAndIdleReceiver()
    }

    private fun checkAndRebind() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                requestRebind(ComponentName(this, PaymentNotificationListener::class.java))
            } catch (e: Exception) {
                log("REBIND ERROR: ${e.message}")
            }
        }
    }

    private fun registerScreenAndIdleReceiver() {
        if (screenReceiver != null) return
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_USER_PRESENT)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                addAction(PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED)
            }
        }
        screenReceiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context?, intent: Intent?) {
                val action = intent?.action ?: return
                if (action == Intent.ACTION_SCREEN_ON || action == Intent.ACTION_USER_PRESENT ||
                    (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && action == PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED)
                ) {
                    checkAndRebind()
                }
            }
        }
        try {
            registerReceiver(screenReceiver, filter)
        } catch (_: Exception) {}
    }

    private fun unregisterScreenAndIdleReceiver() {
        try {
            screenReceiver?.let { unregisterReceiver(it) }
            screenReceiver = null
        } catch (_: Exception) {}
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
                    description = "Layanan pemantau notifikasi mutasi QRIS otomatis 24 jam"
                    setShowBadge(false)
                }
                nm.createNotificationChannel(channel)
            }

            val notif = NotificationCompat.Builder(this, channelId)
                .setSmallIcon(R.mipmap.ic_launcher_round)
                .setContentTitle("Factqris Forwarder 24/7 Aktif")
                .setContentText("Siaga meneruskan notifikasi pembayaran QRIS ke server...")
                .setOngoing(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .build()

            startForeground(1001, notif)
        } catch (e: Exception) {
            log("NOTIF ERROR: ${e.message}")
        }
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val pkg = sbn.packageName ?: return
        val allowed = Prefs.getPackages(this)
        if (allowed.isNotEmpty() && !allowed.contains(pkg)) return

        val notif = sbn.notification ?: return
        val payload = extractAllText(notif)
        if (payload.length < 3) return

        val license = Prefs.getLicense(this)
        if (license.isBlank()) {
            log("SKIP: Kunci Gateway / API Key belum diisi")
            return
        }

        // Deduplikasi: cegah duplikasi dalam 2.5 detik
        val dedupKey = "$pkg|${payload.take(180)}"
        val now = System.currentTimeMillis()
        val lastSent = recentSent[dedupKey] ?: 0L
        if (now - lastSent < DEDUP_WINDOW_MS) {
            return
        }
        recentSent[dedupKey] = now
        recentSent.entries.removeAll { now - it.value > 30_000L }

        // PENTING: Kunci WakeLock secara SINKRONUS sebelum spawn background thread!
        // Ini mencegah CPU masuk mode tidur (Doze) sebelum request HTTP terkirim saat layar mati.
        var wakeLock: PowerManager.WakeLock? = null
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
            wakeLock = pm?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Factqris::NotificationWakeLock")
            wakeLock?.acquire(30_000L)
        } catch (_: Exception) {}

        send(license, pkg, payload, wakeLock)
    }

    /** Ekstraksi teks komprehensif dari semua metadata notifikasi Android (termasuk custom RemoteViews) */
    private fun extractAllText(notification: Notification): String {
        val extras = notification.extras
        val parts = mutableListOf<String>()

        if (extras != null) {
            val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim() ?: ""
            if (title.isNotBlank()) parts.add(title)

            val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim() ?: ""
            if (text.isNotBlank()) parts.add(text)

            val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim() ?: ""
            if (bigText.isNotBlank() && bigText != text) parts.add(bigText)

            val subText = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()?.trim() ?: ""
            if (subText.isNotBlank()) parts.add(subText)

            val summaryText = extras.getCharSequence(Notification.EXTRA_SUMMARY_TEXT)?.toString()?.trim() ?: ""
            if (summaryText.isNotBlank()) parts.add(summaryText)

            // InboxStyle / multi lines
            val lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
            if (lines != null) {
                for (line in lines) {
                    val s = line?.toString()?.trim() ?: ""
                    if (s.isNotBlank() && !parts.contains(s)) parts.add(s)
                }
            }
        }

        // Ticker Text fallback
        val ticker = notification.tickerText?.toString()?.trim() ?: ""
        if (ticker.isNotBlank() && !parts.contains(ticker)) parts.add(ticker)

        // RemoteViews extraction jika teks masih kosong
        if (parts.isEmpty()) {
            val rv = notification.bigContentView ?: notification.contentView
            if (rv != null) {
                extractFromRemoteViews(rv, parts)
            }
        }

        return parts.joinToString(" ").trim()
    }

    private fun extractFromRemoteViews(rv: RemoteViews, target: MutableList<String>) {
        try {
            val inflater = getSystemService(Context.LAYOUT_INFLATER_SERVICE) as LayoutInflater
            val v = rv.apply(this, null)
            collectTextViews(v, target)
        } catch (_: Exception) {}
    }

    private fun collectTextViews(view: View, target: MutableList<String>) {
        if (view is TextView) {
            val txt = view.text?.toString()?.trim() ?: ""
            if (txt.isNotBlank() && !target.contains(txt)) target.add(txt)
        } else if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                collectTextViews(view.getChildAt(i), target)
            }
        }
    }

    private fun send(license: String, pkg: String, payload: String, wakeLock: PowerManager.WakeLock?) {
        var base = Prefs.getBaseUrl(this).trim().trimEnd('/')
        if (base.isBlank()) {
            log("SKIP: URL Server Backend belum diisi di aplikasi")
            try { if (wakeLock?.isHeld == true) wakeLock.release() } catch (_: Exception) {}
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
                var lastCode = -1
                var lastBody = ""
                var success = false

                val attempts = 1 + RETRY_DELAYS_MS.size
                for (attempt in 1..attempts) {
                    try {
                        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
                            requestMethod = "GET"
                            connectTimeout = 8000
                            readTimeout = 8000
                            setRequestProperty("Connection", "Keep-Alive")
                            setRequestProperty("Bypassed-Tunnel-Reminder", "true")
                            setRequestProperty("bypass-tunnel-reminder", "true")
                        }
                        lastCode = conn.responseCode
                        val stream = if (lastCode in 200..299) conn.inputStream else conn.errorStream
                        lastBody = stream?.bufferedReader()?.use(BufferedReader::readText) ?: ""
                        conn.disconnect()

                        if (lastCode in 200..299) {
                            success = true
                            if (attempt > 1) log("RETRY OK (ke-$attempt) $pkg | ${lastBody.take(120)}")
                            else log("$lastCode $pkg | ${payload.take(80)} | ${lastBody.take(160)}")
                            break
                        } else {
                            log("ATTEMPT $attempt GAGAL ($lastCode) $pkg | ${lastBody.take(100)}")
                        }
                    } catch (e: Exception) {
                        log("ATTEMPT $attempt ERROR $pkg | ${e.message}")
                    }

                    if (attempt <= RETRY_DELAYS_MS.size) {
                        val delay = RETRY_DELAYS_MS[attempt - 1]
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

    private fun sendHeartbeat() {
        val license = Prefs.getLicense(this)
        if (license.isBlank()) return
        var base = Prefs.getBaseUrl(this).trim().trimEnd('/')
        if (base.isBlank()) return
        if (!base.startsWith("http://") && !base.startsWith("https://")) base = "http://$base"

        thread {
            try {
                val batteryStatus: Intent? = IntentFilter(Intent.ACTION_BATTERY_CHANGED).let { filter ->
                    registerReceiver(null, filter)
                }
                val level = batteryStatus?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
                val scale = batteryStatus?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
                val batteryPct = if (level >= 0 && scale > 0) (level * 100 / scale) else -1
                val status = batteryStatus?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
                val isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
                                 status == BatteryManager.BATTERY_STATUS_FULL

                val url = "$base/api/public/ingest/notification?key=${enc(license)}&source=HEARTBEAT&text=PING&battery=$batteryPct&charging=$isCharging"
                val conn = (URL(url).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 8000
                    readTimeout = 8000
                    setRequestProperty("Bypassed-Tunnel-Reminder", "true")
                    setRequestProperty("bypass-tunnel-reminder", "true")
                }
                conn.responseCode
                conn.disconnect()
            } catch (_: Exception) {}
        }
    }

    private fun enc(v: String) = URLEncoder.encode(v, "UTF-8")

    private fun log(line: String) {
        val ts = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
        Prefs.appendLog(applicationContext, "[$ts] $line")
    }
}
