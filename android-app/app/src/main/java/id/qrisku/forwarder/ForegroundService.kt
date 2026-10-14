package id.qrisku.forwarder

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.service.notification.NotificationListenerService
import androidx.core.app.NotificationCompat
import okhttp3.Request
import java.net.URLEncoder
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread

/**
 * Dedicated Foreground Service setara dengan id.maelyn.casaku.service.ForegroundService.
 * Berjalan permanen 24/7 di latar belakang dengan prioritas FOREGROUND_SERVICE tertinggi
 * agar proses aplikasi tidak pernah dihentikan oleh OS Android (Anti-Kill).
 * Dilengkapi Queue Consumer instan (fast retry loop 3s) dan pemantau kesehatan listener.
 */
class ForegroundService : Service() {

    private val isDrainingQueue = AtomicBoolean(false)
    private val mainHandler = Handler(Looper.getMainLooper())
    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    private val monitorRunnable = object : Runnable {
        override fun run() {
            checkAndRebindListener()
            drainQueueAsync()
            mainHandler.postDelayed(this, 5 * 60 * 1000L) // Cek berkala tiap 5 menit
        }
    }

    companion object {
        const val CHANNEL_ID = "factqris_foreground_service"
        const val NOTIF_ID = 2001
        private const val FAST_RETRY_INTERVAL_MS = 3_000L

        @Volatile
        var instance: ForegroundService? = null
            private set

        fun start(context: Context) {
            val intent = Intent(context, ForegroundService::class.java)
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(intent)
                } else {
                    context.startService(intent)
                }
            } catch (_: Exception) {}
        }

        fun triggerFastQueueDrain(context: Context) {
            val service = instance
            if (service != null) {
                service.drainQueueAsync()
            } else {
                start(context)
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        instance = this
        promoteToForeground()
        registerNetworkCallback()
        drainQueueAsync()
        mainHandler.postDelayed(monitorRunnable, 60_000L)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        instance = this
        promoteToForeground()
        drainQueueAsync()
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        super.onDestroy()
        instance = null
        mainHandler.removeCallbacks(monitorRunnable)
        unregisterNetworkCallback()
        scheduleImmediateRestart()
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        super.onTaskRemoved(rootIntent)
        scheduleImmediateRestart()
    }

    private fun promoteToForeground() {
        try {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    "Factqris Gateway Service",
                    NotificationManager.IMPORTANCE_LOW
                ).apply {
                    description = "Channel layanan utama sinkronisasi mutasi QRIS real-time 24/7"
                    setShowBadge(false)
                }
                nm.createNotificationChannel(channel)
            }

            val launchIntent = Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val pendingIntentFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            } else {
                PendingIntent.FLAG_UPDATE_CURRENT
            }
            val pi = PendingIntent.getActivity(this, 0, launchIntent, pendingIntentFlags)

            val notif = NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher_round)
                .setContentTitle("Factqris Gateway Aktif 24/7")
                .setContentText("Layanan aktif menyinkronkan transaksi pembayaran QRIS secara real-time")
                .setContentIntent(pi)
                .setOngoing(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .build()

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
                } else {
                    startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
                }
            } else {
                startForeground(NOTIF_ID, notif)
            }
        } catch (_: Exception) {}
    }

    /**
     * Queue Consumer instan (setara startQueueConsumer di Casaku).
     * Saat ada transaksi yang tertunda karena koneksi drop atau cold start,
     * fungsi ini aktif menguras antrean dengan interval cepat (3s) dan WakeLock.
     */
    fun drainQueueAsync() {
        if (isDrainingQueue.get()) return
        thread {
            if (!isDrainingQueue.compareAndSet(false, true)) return@thread
            var wakeLock: PowerManager.WakeLock? = null
            try {
                val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
                wakeLock = pm?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Factqris::CskWakeLock")
                wakeLock?.acquire(45_000L)

                var pending = OfflineQueue.getPending(applicationContext, limit = 20)
                while (pending.isNotEmpty()) {
                    var allSucceededThisPass = true
                    for (item in pending) {
                        val success = sendItem(item)
                        if (success) {
                            OfflineQueue.remove(applicationContext, item.id)
                            Prefs.appendLog(applicationContext, "SYNC OK: ID ${item.id} (${item.pkg}) sukses terkirim ke server.")
                            playPaymentChime()
                        } else {
                            OfflineQueue.incrementRetry(applicationContext, item.id, item.retryCount)
                            allSucceededThisPass = false
                        }
                    }

                    if (!allSucceededThisPass) {
                        Thread.sleep(FAST_RETRY_INTERVAL_MS)
                    }

                    pending = OfflineQueue.getPending(applicationContext, limit = 20)
                    if (!allSucceededThisPass && pending.isNotEmpty() && pending.all { it.retryCount > 4 }) {
                        // Jika sudah 5 kali berturut-turut gagal (misal server down), jeda loop aktif
                        break
                    }
                }
            } catch (_: Exception) {
            } finally {
                try {
                    if (wakeLock?.isHeld == true) wakeLock.release()
                } catch (_: Exception) {}
                isDrainingQueue.set(false)
            }
        }
    }

    private fun sendItem(item: PendingNotification): Boolean {
        var base = Prefs.getBaseUrl(applicationContext).trim().trimEnd('/')
        if (base.isBlank()) return false
        if (!base.startsWith("http://") && !base.startsWith("https://")) {
            base = "http://$base"
        }
        val url = "$base/api/public/ingest/notification?key=${enc(item.license)}&source=${enc(item.pkg)}&text=${enc(item.payload)}"

        return try {
            val request = Request.Builder()
                .url(url)
                .header("Connection", "Keep-Alive")
                .header("Bypassed-Tunnel-Reminder", "true")
                .header("bypass-tunnel-reminder", "true")
                .build()

            var code = -1
            ApiClient.client.newCall(request).execute().use { res ->
                code = res.code
            }
            code in 200..299
        } catch (_: Exception) {
            false
        }
    }

    private fun registerNetworkCallback() {
        if (networkCallback != null) return
        try {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
            networkCallback = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    checkAndRebindListener()
                    drainQueueAsync()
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

    private fun checkAndRebindListener() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                NotificationListenerService.requestRebind(
                    ComponentName(applicationContext, PaymentNotificationListener::class.java)
                )
            } catch (_: Exception) {}
        }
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
            val pi = PendingIntent.getBroadcast(applicationContext, 1003, intent, flags)
            val am = getSystemService(Context.ALARM_SERVICE) as? android.app.AlarmManager
            val triggerAt = System.currentTimeMillis() + 1500L
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am?.setExactAndAllowWhileIdle(android.app.AlarmManager.RTC_WAKEUP, triggerAt, pi)
            } else {
                am?.set(android.app.AlarmManager.RTC_WAKEUP, triggerAt, pi)
            }
        } catch (_: Exception) {}
    }

    private fun playPaymentChime() {
        try {
            val soundUri = android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_NOTIFICATION)
            val ringtone = android.media.RingtoneManager.getRingtone(applicationContext, soundUri)
            ringtone?.play()
        } catch (_: Exception) {}
    }

    private fun enc(v: String): String =
        try { URLEncoder.encode(v, "UTF-8") } catch (_: Exception) { v }
}

