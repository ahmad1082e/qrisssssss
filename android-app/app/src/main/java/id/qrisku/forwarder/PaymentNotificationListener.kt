package id.qrisku.forwarder

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.ConnectivityManager
import android.net.Network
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
import okhttp3.Request
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread

/**
 * Service pemantau notifikasi mutasi pembayaran QRIS otomatis 24/7.
 * Dilengkapi proteksi anti-Doze, dynamic ScreenReceiver, multi-level text parser,
 * antrean offline lokal SQLite (zero-drop), network reconnect callback,
 * dan resusitasi AlarmManager saat aplikasi di-swipe.
 */
class PaymentNotificationListener : NotificationListenerService() {

    // Deduplication cache: key -> timestamp ms
    private val recentSent = ConcurrentHashMap<String, Long>()
    private val DEDUP_WINDOW_MS = 2_500L

    // Fast retry config (1s, 3s, 6s)
    private val RETRY_DELAYS_MS = longArrayOf(1_000, 3_000, 6_000)

    private var screenReceiver: BroadcastReceiver? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null
    private val isFlushingQueue = AtomicBoolean(false)

    private val mainHandler = Handler(Looper.getMainLooper())
    private val HEARTBEAT_INTERVAL_MS = 10 * 60 * 1000L // 10 menit

    private val heartbeatRunnable = object : Runnable {
        override fun run() {
            sendHeartbeat()
            flushOfflineQueue()
            mainHandler.postDelayed(this, HEARTBEAT_INTERVAL_MS)
        }
    }

    override fun onCreate() {
        super.onCreate()
        registerScreenAndIdleReceiver()
        registerNetworkCallback()
        sendHeartbeat()
        flushOfflineQueue()
        mainHandler.postDelayed(heartbeatRunnable, HEARTBEAT_INTERVAL_MS)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        showOngoingNotification()
        sendHeartbeat()
        flushOfflineQueue()
        return START_STICKY
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        showOngoingNotification()
        registerScreenAndIdleReceiver()
        registerNetworkCallback()
        log("SYSTEM: Forwarder Siaga 24/7 Terhubung & Aktif")
        sendHeartbeat()
        flushOfflineQueue()
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        log("SYSTEM: Listener terputus oleh sistem Android. Menyambung kembali...")
        checkAndRebind()
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        super.onTaskRemoved(rootIntent)
        log("SYSTEM: Aplikasi di-swipe dari Recent Apps — menjadwalkan bangun otomatis")
        scheduleImmediateRestart()
    }

    override fun onDestroy() {
        super.onDestroy()
        scheduleImmediateRestart()
        mainHandler.removeCallbacks(heartbeatRunnable)
        unregisterScreenAndIdleReceiver()
        unregisterNetworkCallback()
    }

    private fun scheduleImmediateRestart() {
        try {
            val intent = Intent(applicationContext, RestartReceiver::class.java).apply {
                action = "id.qrisku.forwarder.ACTION_RESTART"
            }
            val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            } else {
                PendingIntent.FLAG_UPDATE_CURRENT
            }
            val pi = PendingIntent.getBroadcast(applicationContext, 1002, intent, flags)
            val am = getSystemService(Context.ALARM_SERVICE) as? AlarmManager
            val triggerAt = System.currentTimeMillis() + 2000L
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am?.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
            } else {
                am?.set(AlarmManager.RTC_WAKEUP, triggerAt, pi)
            }
        } catch (_: Exception) {}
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

    private fun registerNetworkCallback() {
        if (networkCallback != null) return
        try {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
            networkCallback = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    log("NET: Internet aktif — memperbarui status & menguras antrean offline")
                    sendHeartbeat()
                    flushOfflineQueue()
                }

                override fun onLost(network: Network) {
                    log("NET: Sinyal / internet terputus (antrean offline siaga)")
                }
            }
            cm.registerDefaultNetworkCallback(networkCallback!!)
        } catch (_: Exception) {}
    }

    private fun unregisterNetworkCallback() {
        try {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            networkCallback?.let { cm?.unregisterNetworkCallback(it) }
            networkCallback = null
        } catch (_: Exception) {}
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
                    flushOfflineQueue()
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

        // Kunci WakeLock secara SINKRONUS sebelum spawn background thread (standar Casaku)
        var wakeLock: PowerManager.WakeLock? = null
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
            wakeLock = pm?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Factqris::ListenerWakeLock")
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
                        val request = Request.Builder()
                            .url(url)
                            .header("Connection", "Keep-Alive")
                            .header("Bypassed-Tunnel-Reminder", "true")
                            .header("bypass-tunnel-reminder", "true")
                            .build()

                        ApiClient.client.newCall(request).execute().use { response ->
                            lastCode = response.code
                            lastBody = response.body?.string() ?: ""
                        }

                        if (lastCode in 200..299) {
                            success = true
                            if (attempt > 1) log("RETRY OK (ke-$attempt) $pkg | ${lastBody.take(120)}")
                            else log("$lastCode $pkg | ${payload.take(80)} | ${lastBody.take(160)}")
                            if (lastBody.contains("\"matched\":true") || lastBody.contains("\"ok\":true")) {
                                playPaymentChime()
                            }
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
                    // Masukkan ke antrean offline lokal SQLite agar 100% tidak pernah hilang
                    val rowId = OfflineQueue.enqueue(applicationContext, license, pkg, payload)
                    log("OFFLINE: Disimpan ke database antrean lokal (ID: $rowId). Memulai sinkronisasi cepat...")
                    ForegroundService.triggerFastQueueDrain(applicationContext)
                } else {
                    // Jika sukses terkirim, sekaligus cek apakah ada antrean tertunda lama
                    flushOfflineQueue()
                }
            } catch (e: Exception) {
                log("ERROR $pkg | ${e.message}")
                OfflineQueue.enqueue(applicationContext, license, pkg, payload)
                ForegroundService.triggerFastQueueDrain(applicationContext)
            } finally {
                try {
                    if (wakeLock?.isHeld == true) wakeLock.release()
                } catch (_: Exception) {}
            }
        }
    }

    /** Menguras antrean mutasi yang tertunda saat HP offline */
    private fun flushOfflineQueue() {
        if (isFlushingQueue.get()) return
        thread {
            if (!isFlushingQueue.compareAndSet(false, true)) return@thread
            try {
                val pendingList = OfflineQueue.getPending(applicationContext, limit = 20)
                if (pendingList.isEmpty()) return@thread

                log("OFFLINE: Mengirim ${pendingList.size} transaksi dari antrean lokal...")
                for (item in pendingList) {
                    var base = Prefs.getBaseUrl(applicationContext).trim().trimEnd('/')
                    if (base.isBlank()) break
                    if (!base.startsWith("http://") && !base.startsWith("https://")) base = "http://$base"
                    val url = "$base/api/public/ingest/notification?key=${enc(item.license)}&source=${enc(item.pkg)}&text=${enc(item.payload)}"

                    try {
                        val request = Request.Builder()
                            .url(url)
                            .header("Connection", "Keep-Alive")
                            .header("Bypassed-Tunnel-Reminder", "true")
                            .header("bypass-tunnel-reminder", "true")
                            .build()

                        var code = -1
                        var body = ""
                        ApiClient.client.newCall(request).execute().use { res ->
                            code = res.code
                            body = res.body?.string() ?: ""
                        }

                        if (code in 200..299) {
                            OfflineQueue.remove(applicationContext, item.id)
                            log("OFFLINE OK: ID ${item.id} (${item.pkg}) terkirim (${body.take(80)})")
                        } else {
                            OfflineQueue.incrementRetry(applicationContext, item.id, item.retryCount)
                            log("OFFLINE RETRY ID ${item.id} gagal ($code) — berhenti sementara")
                            break
                        }
                    } catch (e: Exception) {
                        OfflineQueue.incrementRetry(applicationContext, item.id, item.retryCount)
                        log("OFFLINE RETRY ERROR: ${e.message}")
                        break
                    }
                }
            } finally {
                isFlushingQueue.set(false)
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
                val request = Request.Builder()
                    .url(url)
                    .header("Connection", "Keep-Alive")
                    .header("Bypassed-Tunnel-Reminder", "true")
                    .header("bypass-tunnel-reminder", "true")
                    .build()

                ApiClient.client.newCall(request).execute().use { res ->
                    if (res.isSuccessful) {
                        flushOfflineQueue()
                    }
                }
            } catch (_: Exception) {}
        }
    }

    private fun enc(v: String) = URLEncoder.encode(v, "UTF-8")

    private fun playPaymentChime() {
        try {
            val soundUri = android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_NOTIFICATION)
            val ringtone = android.media.RingtoneManager.getRingtone(applicationContext, soundUri)
            ringtone?.play()
        } catch (_: Exception) {}
    }

    private fun log(line: String) {
        val ts = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
        Prefs.appendLog(applicationContext, "[$ts] $line")
    }
}

