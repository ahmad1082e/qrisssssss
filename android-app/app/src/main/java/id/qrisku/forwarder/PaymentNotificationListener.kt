package id.qrisku.forwarder

import android.app.Notification
import android.content.BroadcastReceiver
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
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlin.concurrent.thread

/**
 * Layanan pemantau notifikasi mutasi QRIS menggunakan lifecycle resmi Android NotificationListenerService.
 * Dilengkapi diagnostik terstruktur, ekstraktor modular per-bank (BigText/Inbox/Messaging/RemoteViews),
 * filter privasi PCI-DSS, serta pengurasan antrean offline berbasis correlation ID.
 */
class PaymentNotificationListener : NotificationListenerService() {

    private val recentSent = ConcurrentHashMap<String, Long>()
    private val DEDUP_WINDOW_MS = 5_000L

    private var screenReceiver: BroadcastReceiver? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    private val mainHandler = Handler(Looper.getMainLooper())
    private val HEARTBEAT_INTERVAL_MS = 10 * 60 * 1000L

    private val heartbeatRunnable = object : Runnable {
        override fun run() {
            NotificationDeliveryManager.sendHeartbeat(applicationContext)
            thread { NotificationDeliveryManager.flushPendingQueue(applicationContext) }
            mainHandler.postDelayed(this, HEARTBEAT_INTERVAL_MS)
        }
    }

    override fun onCreate() {
        super.onCreate()
        registerScreenAndIdleReceiver()
        registerNetworkCallback()
        HeartbeatWorker.schedulePeriodic(this)
        mainHandler.postDelayed(heartbeatRunnable, HEARTBEAT_INTERVAL_MS)
        if (NotificationDiagnostics.isNotificationPermissionEnabled(this)) {
            thread { NotificationDeliveryManager.flushPendingQueue(applicationContext) }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Mengikuti mekanisme binding resmi sistem; hindari startForeground agar tidak bentrok dengan Android 12-14+
        return START_STICKY
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        NotificationDiagnostics.setListenerConnected(applicationContext, true)
        registerScreenAndIdleReceiver()
        registerNetworkCallback()
        log("SYSTEM: NotificationListenerService terhubung ke sistem Android")
        NotificationDeliveryManager.sendHeartbeat(applicationContext)
        thread { NotificationDeliveryManager.flushPendingQueue(applicationContext) }
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        NotificationDiagnostics.setListenerConnected(
            applicationContext,
            connected = false,
            reason = "Listener terputus oleh sistem Android"
        )
        log("SYSTEM: Listener terputus oleh sistem Android. Meminta requestRebind bila izin aktif...")
        ListenerLifecycleHelper.ensureBoundIfPermitted(applicationContext, forceManualRebind = false)
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        super.onTaskRemoved(rootIntent)
        log("SYSTEM: Aplikasi ditutup dari Recent Apps — NotificationListener tetap dikelola oleh OS jika baterai tidak dibatasi.")
        HeartbeatWorker.schedulePeriodic(applicationContext)
        if (OfflineQueue.count(applicationContext) > 0) {
            QueueSyncWorker.enqueue(applicationContext)
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        NotificationDiagnostics.setListenerConnected(
            applicationContext,
            connected = false,
            reason = "Service dihentikan oleh sistem (onDestroy)"
        )
        mainHandler.removeCallbacks(heartbeatRunnable)
        unregisterScreenAndIdleReceiver()
        unregisterNetworkCallback()
    }

    private fun registerNetworkCallback() {
        if (networkCallback != null) return
        try {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
            val callback = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    log("NETWORK: Internet kembali tersambung. Memeriksa antrean offline...")
                    thread { NotificationDeliveryManager.flushPendingQueue(applicationContext) }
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
            addAction(Intent.ACTION_USER_PRESENT)
            addAction(PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED)
        }
        screenReceiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context?, intent: Intent?) {
                when (intent?.action) {
                    PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED -> {
                        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
                        if (pm?.isDeviceIdleMode == false) {
                            thread { NotificationDeliveryManager.flushPendingQueue(applicationContext) }
                        }
                    }
                    Intent.ACTION_USER_PRESENT -> {
                        thread { NotificationDeliveryManager.flushPendingQueue(applicationContext) }
                    }
                }
            }
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(screenReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                registerReceiver(screenReceiver, filter)
            }
        } catch (_: Exception) {}
    }

    private fun unregisterScreenAndIdleReceiver() {
        try {
            screenReceiver?.let { unregisterReceiver(it) }
            screenReceiver = null
        } catch (_: Exception) {}
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val pkg = sbn.packageName ?: return

        // Jika menerima event ini berarti listener aktif terhubung
        if (!NotificationDiagnostics.isListenerTrulyConnected(this)) {
            NotificationDiagnostics.setListenerConnected(applicationContext, true)
        }

        // Tangani sinyal Self-Test dari Diagnostic Center terlebih dahulu sebelum whitelist/filter
        if (pkg.equals(packageName, ignoreCase = true)) {
            val testParsed = NotificationExtractor.extract(this, sbn)
            if (testParsed.rawCombinedText.contains("[FACTQRIS_LISTENER_TEST]") ||
                testParsed.rawCombinedText.contains("[FALYZX_LISTENER_TEST]")
            ) {
                NotificationDiagnostics.notifySelfTestArrived(
                    applicationContext,
                    testParsed.metadataSummary
                )
            }
            return
        }

        // Abaikan notifikasi ongoing sistem OS murni agar tidak menjadi noise
        val notif = sbn.notification
        if (notif != null && (notif.flags and Notification.FLAG_ONGOING_EVENT) != 0 &&
            (pkg == "android" || pkg == "com.android.systemui")
        ) {
            return
        }

        val appName = WhitelistManager.resolveAppName(this, pkg)

        // 1. Pastikan izin listener aktif secara resmi
        if (!NotificationDiagnostics.isNotificationPermissionEnabled(this)) {
            NotificationDiagnostics.recordFiltered(
                applicationContext, pkg, appName,
                NotificationDiagnostics.FilterReason.LISTENER_DISABLED,
                "Izin akses notifikasi tidak aktif."
            )
            return
        }

        // 2. Periksa Whitelist aplikasi dengan alasan diagnostik yang transparan
        if (!WhitelistManager.isPackageAllowed(this, pkg)) {
            NotificationDiagnostics.recordFiltered(
                applicationContext, pkg, appName,
                NotificationDiagnostics.FilterReason.PACKAGE_NOT_ALLOWED,
                "Package '$pkg' ($appName) ditolak oleh filter whitelist."
            )
            return
        }

        // Catat metrik notifikasi diterima dari aplikasi sumber yang diizinkan
        NotificationDiagnostics.recordReceived(applicationContext, pkg, appName)

        // 3. Ekstrak metadata & klasifikasi kategori notifikasi (Sukses / Gagal / OTP / Biasa)
        val parsed = NotificationExtractor.extract(this, sbn)
        when (parsed.category) {
            NotificationCategory.EMPTY -> {
                NotificationDiagnostics.recordFiltered(
                    applicationContext, pkg, appName,
                    NotificationDiagnostics.FilterReason.EMPTY_NOTIFICATION,
                    "Tidak ada teks yang terbaca (${parsed.metadataSummary})."
                )
                log("FILTER [EMPTY_NOTIFICATION] $pkg (${parsed.metadataSummary})")
                return
            }
            NotificationCategory.OTP_OR_SECURITY -> {
                NotificationDiagnostics.recordFiltered(
                    applicationContext, pkg, appName,
                    NotificationDiagnostics.FilterReason.SECURITY_NOTIFICATION,
                    "OTP/PIN/keamanan diblokir di perangkat & tidak dikirim ke server (${parsed.parserName})."
                )
                log("FILTER [SECURITY_NOTIFICATION] $appName disaring demi privasi")
                return
            }
            NotificationCategory.TRANSACTION_FAILED -> {
                NotificationDiagnostics.recordFiltered(
                    applicationContext, pkg, appName,
                    NotificationDiagnostics.FilterReason.FAILED_OR_OUTGOING,
                    "Transaksi gagal/dibatalkan/uang keluar diabaikan (${parsed.metadataSummary})."
                )
                log("FILTER [FAILED_OR_OUTGOING] $appName bukan pembayaran masuk sukses")
                return
            }
            NotificationCategory.REGULAR_NOTIFICATION -> {
                NotificationDiagnostics.recordFiltered(
                    applicationContext, pkg, appName,
                    NotificationDiagnostics.FilterReason.NON_PAYMENT_NOTIFICATION,
                    "Notifikasi biasa/promosi tanpa nominal pembayaran masuk (${parsed.metadataSummary})."
                )
                return
            }
            NotificationCategory.PAYMENT_SUCCESS -> {
                // Lanjut ke dedup & pengiriman otomatis ke backend
            }
        }

        // 4. Deduplikasi event identik dalam jendela waktu 5 detik (in-memory cache + SQLite persisten)
        val dedupKey = "$pkg|${parsed.parsedAmount}|${parsed.transactionRef}|${parsed.sanitizedText}"
        val now = System.currentTimeMillis()
        val lastSent = recentSent[dedupKey] ?: 0L
        val isDuplicate = (now - lastSent < DEDUP_WINDOW_MS) || OfflineQueue.checkAndRecordDedup(
            applicationContext,
            dedupKey,
            windowMs = DEDUP_WINDOW_MS
        )
        if (isDuplicate) {
            NotificationDiagnostics.recordFiltered(
                applicationContext, pkg, appName,
                NotificationDiagnostics.FilterReason.DUPLICATE_NOTIFICATION,
                "Duplikasi notifikasi pembayaran dalam 5 detik (${parsed.metadataSummary})."
            )
            return
        }
        recentSent[dedupKey] = now
        recentSent.entries.removeAll { now - it.value > 30_000L }

        // 5. Periksa ketersediaan API Key (tetap tahan ke OfflineQueue karena sudah terkonfirmasi pembayaran masuk)
        val correlationId = "corr_" + UUID.randomUUID().toString()
        val idempotencyKey = "idemp_" + UUID.randomUUID().toString()
        val license = Prefs.getLicense(this)
        if (license.isBlank()) {
            NotificationDiagnostics.recordFiltered(
                applicationContext, pkg, appName,
                NotificationDiagnostics.FilterReason.API_KEY_MISSING,
                "API Key kosong; transaksi ditahan sementara di antrean offline."
            )
            OfflineQueue.enqueue(
                context = applicationContext,
                license = "",
                pkg = pkg,
                payload = parsed.sanitizedText,
                idempotencyKey = idempotencyKey,
                correlationId = correlationId,
                lastError = NotificationDiagnostics.FilterReason.API_KEY_MISSING,
                status = "QUEUED"
            )
            log("FILTER [API_KEY_MISSING] $pkg | ${parsed.metadataSummary}")
            return
        }

        // 6. Kunci WakeLock sementara dan kirim otomatis dengan data terstruktur
        var wakeLock: PowerManager.WakeLock? = null
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
            wakeLock = pm?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Factqris::NotificationWakeLock")
            wakeLock?.acquire(30_000L)
        } catch (_: Exception) {}

        thread {
            try {
                val res = NotificationDeliveryManager.deliverNotificationWithRetries(
                    context = applicationContext,
                    pkg = pkg,
                    appName = appName,
                    sanitizedPayload = parsed.sanitizedText,
                    extractedAmount = parsed.parsedAmount,
                    transactionRef = parsed.transactionRef,
                    correlationId = correlationId,
                    idempotencyKey = idempotencyKey,
                    timestampMs = now
                )
                log("${res.httpCode} [${res.status}] $appName | corr:$correlationId | ${res.message.take(80)}")

                if (res.saved) {
                    NotificationDeliveryManager.flushPendingQueue(applicationContext)
                }
            } catch (e: Exception) {
                OfflineQueue.enqueue(
                    context = applicationContext,
                    license = license,
                    pkg = pkg,
                    payload = parsed.sanitizedText,
                    idempotencyKey = idempotencyKey,
                    correlationId = correlationId,
                    lastError = e.message ?: "Error",
                    status = "QUEUED"
                )
                NotificationDiagnostics.recordFailed(
                    applicationContext, pkg, appName,
                    NotificationDiagnostics.FilterReason.DELIVERY_FAILED,
                    correlationId,
                    e.message ?: "Delivery thread exception"
                )
                log("ERROR $pkg | corr:$correlationId | ${e.message}")
            } finally {
                try {
                    if (wakeLock?.isHeld == true) wakeLock.release()
                } catch (_: Exception) {}
            }
        }
    }

    private fun log(line: String) {
        val time = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
        Prefs.appendLog(this, "[$time] $line")
    }
}
