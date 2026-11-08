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
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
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
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread

/**
 * Service pemantau notifikasi mutasi pembayaran QRIS otomatis 24/7.
 * Dilengkapi proteksi anti-Doze, dynamic ScreenReceiver, filter privasi PCI-DSS,
 * antrean offline lokal SQLite (zero-drop), network reconnect callback,
 * dan resusitasi AlarmManager saat aplikasi di-swipe.
 */
class PaymentNotificationListener : NotificationListenerService() {

    // Deduplication cache: key -> timestamp ms
    private val recentSent = ConcurrentHashMap<String, Long>()
    private val DEDUP_WINDOW_MS = 4_000L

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
        HeartbeatWorker.schedulePeriodic(this)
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
            val pi = PendingIntent.getBroadcast(applicationContext, 101, intent, flags)
            val am = getSystemService(Context.ALARM_SERVICE) as? AlarmManager
            am?.setExactAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP,
                System.currentTimeMillis() + 1000L,
                pi
            )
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
            val callback = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    log("NETWORK: Terhubung kembali ke internet. Memeriksa antrean offline...")
                    flushOfflineQueue()
                    QueueSyncWorker.enqueue(applicationContext)
                }
            }
            cm.registerDefaultNetworkCallback(callback)
            networkCallback = callback
        } catch (_: Exception) {}
    }

    private fun unregisterNetworkCallback() {
        try {
            networkCallback?.let {
                val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                cm?.unregisterNetworkCallback(it)
            }
            networkCallback = null
        } catch (_: Exception) {}
    }

    private fun registerScreenAndIdleReceiver() {
        if (screenReceiver != null) return
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_USER_PRESENT)
            addAction(PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED)
        }
        screenReceiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context?, intent: Intent?) {
                when (intent?.action) {
                    PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED -> {
                        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
                        if (pm?.isDeviceIdleMode == false) {
                            flushOfflineQueue()
                        }
                    }
                    Intent.ACTION_USER_PRESENT -> {
                        flushOfflineQueue()
                    }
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
        val rawPayload = extractAllText(notif)
        if (rawPayload.length < 3) return

        // Filter Privasi: sensor PIN, OTP, nomor kartu sensitif
        if (NotificationPrivacyFilter.isSecurityAlert(rawPayload)) {
            return
        }
        val payload = NotificationPrivacyFilter.sanitize(rawPayload)

        val license = Prefs.getLicense(this)
        if (license.isBlank()) {
            log("SKIP: Kunci Gateway / API Key belum diisi")
            return
        }

        // Deduplikasi: cegah duplikasi dalam 4.0 detik
        val dedupKey = "$pkg|${payload.take(180)}"
        val now = System.currentTimeMillis()
        val lastSent = recentSent[dedupKey] ?: 0L
        if (now - lastSent < DEDUP_WINDOW_MS) {
            return
        }
        recentSent[dedupKey] = now
        recentSent.entries.removeAll { now - it.value > 30_000L }

        // Kunci WakeLock secara SINKRONUS sebelum spawn background thread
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
            base = "https://$base"
        }

        val idempotencyKey = UUID.randomUUID().toString()
        val deviceId = DeviceManager.getDeviceId(this)
        val extractedAmount = parseAmountRoughly(payload)

        val url = base + "/api/public/ingest/notification" +
                "?key=" + enc(license) +
                "&source=" + enc(pkg) +
                "&text=" + enc(payload) +
                "&device_id=" + enc(deviceId) +
                "&idempotency=" + enc(idempotencyKey)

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
                            .header("X-Device-Id", deviceId)
                            .header("X-Idempotency-Key", idempotencyKey)
                            .header("Bypassed-Tunnel-Reminder", "true")
                            .build()

                        ApiClient.client.newCall(request).execute().use { response ->
                            lastCode = response.code
                            lastBody = response.body?.string() ?: ""
                        }

                        if (lastCode in 200..299) {
                            success = true
                            Prefs.incrementProcessedCount(applicationContext)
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
                    // Masukkan ke antrean offline lokal SQLite
                    val rowId = OfflineQueue.enqueue(
                        applicationContext,
                        license,
                        pkg,
                        payload,
                        idempotencyKey,
                        "HTTP $lastCode"
                    )
                    OfflineQueue.recordNotification(
                        applicationContext,
                        pkg = pkg,
                        amount = extractedAmount,
                        status = "QUEUED",
                        snippet = payload,
                        sourceName = resolveAppName(pkg)
                    )
                    log("OFFLINE: Disimpan ke database antrean lokal (ID: $rowId). Otomatis dikirim saat internet pulih.")
                    QueueSyncWorker.enqueue(applicationContext)
                } else {
                    OfflineQueue.recordNotification(
                        applicationContext,
                        pkg = pkg,
                        amount = extractedAmount,
                        status = "SUCCESS",
                        snippet = payload,
                        sourceName = resolveAppName(pkg)
                    )
                    flushOfflineQueue()
                }
            } catch (e: Exception) {
                log("ERROR $pkg | ${e.message}")
                OfflineQueue.enqueue(applicationContext, license, pkg, payload, idempotencyKey, e.message ?: "Error")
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
                var successCount = 0
                for (item in pendingList) {
                    var base = Prefs.getBaseUrl(applicationContext).trim().trimEnd('/')
                    if (base.isBlank()) break
                    if (!base.startsWith("http://") && !base.startsWith("https://")) base = "https://$base"

                    val url = "$base/api/public/ingest/notification" +
                            "?key=${enc(item.license)}" +
                            "&source=${enc(item.pkg)}" +
                            "&text=${enc(item.payload)}" +
                            "&idempotency=${enc(item.idempotencyKey)}"

                    try {
                        val request = Request.Builder()
                            .url(url)
                            .header("Connection", "Keep-Alive")
                            .header("X-Device-Id", DeviceManager.getDeviceId(applicationContext))
                            .header("X-Idempotency-Key", item.idempotencyKey)
                            .build()

                        var code = -1
                        var body = ""
                        ApiClient.client.newCall(request).execute().use { res ->
                            code = res.code
                            body = res.body?.string() ?: ""
                        }

                        if (code in 200..299) {
                            OfflineQueue.remove(applicationContext, item.id)
                            successCount++
                            Prefs.incrementProcessedCount(applicationContext)
                            log("OFFLINE OK: ID ${item.id} (${item.pkg}) terkirim (${body.take(80)})")
                        } else {
                            OfflineQueue.incrementRetry(applicationContext, item.id, item.retryCount, "HTTP $code")
                            log("OFFLINE RETRY ID ${item.id} gagal ($code)")
                            break
                        }
                    } catch (e: Exception) {
                        OfflineQueue.incrementRetry(applicationContext, item.id, item.retryCount, e.message ?: "Error")
                        log("OFFLINE RETRY ERROR: ${e.message}")
                        break
                    }
                }

                if (successCount > 0) {
                    OfflineQueue.recordSync(
                        applicationContext,
                        batchCount = pendingList.size,
                        successCount = successCount,
                        statusCode = 200,
                        message = "$successCount dari ${pendingList.size} antrean berhasil terkirim"
                    )
                }
            } finally {
                isFlushingQueue.set(false)
            }
        }
    }

    private fun sendHeartbeat() {
        val license = Prefs.getLicense(this)
        var base = Prefs.getBaseUrl(this).trim().trimEnd('/')
        if (license.isBlank() || base.isBlank()) return
        if (!base.startsWith("http://") && !base.startsWith("https://")) base = "https://$base"

        thread {
            try {
                val (batteryPct, isCharging) = DeviceManager.getBatteryInfo(this)
                val deviceId = DeviceManager.getDeviceId(this)
                val url = "$base/api/public/ingest/notification" +
                        "?key=" + enc(license) +
                        "&source=HEARTBEAT" +
                        "&text=PING" +
                        "&battery=$batteryPct" +
                        "&charging=$isCharging" +
                        "&device_id=" + enc(deviceId)

                val req = Request.Builder()
                    .url(url)
                    .header("Connection", "Keep-Alive")
                    .header("X-Device-Id", deviceId)
                    .build()
                ApiClient.client.newCall(req).execute().close()
            } catch (_: Exception) {}
        }
    }

    private fun parseAmountRoughly(text: String): Long {
        return try {
            val match = Regex("""(?:rp\.?|idr)\s*([\d.,]+)""", RegexOption.IGNORE_CASE).find(text)
            if (match != null) {
                val clean = match.groupValues[1].replace(".", "").replace(",", "")
                clean.toLongOrNull() ?: 0L
            } else 0L
        } catch (_: Exception) {
            0L
        }
    }

    private fun resolveAppName(pkg: String): String {
        return when (pkg) {
            "id.dana", "com.dana.id" -> "DANA"
            "com.gojek.app", "com.gojek.gopaymerchant" -> "GoPay"
            "ovo.id" -> "OVO"
            "com.shopee.id", "com.shopeepay.merchant.id" -> "ShopeePay"
            "com.bca", "com.bca.msb" -> "BCA Mobile"
            "id.co.bankmandiri.livin", "com.bankmandiri.mandiriglobal" -> "Livin Mandiri"
            "id.co.bri.brimo" -> "BRImo"
            "com.jago.digitalBanking" -> "Bank Jago"
            else -> pkg
        }
    }

    private fun enc(v: String) = URLEncoder.encode(v, "UTF-8")

    private fun log(line: String) {
        val time = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
        Prefs.appendLog(this, "[$time] $line")
    }
}
