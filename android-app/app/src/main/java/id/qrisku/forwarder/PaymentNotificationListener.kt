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
import java.util.concurrent.Executors
import kotlin.concurrent.thread

/**
 * Layanan pemantau notifikasi mutasi QRIS menggunakan lifecycle resmi
 * Android NotificationListenerService. Hanya aplikasi pilihan manual
 * yang diproses; metadata aplikasi lain tidak dicatat. Pemrosesan
 * berjalan di executor latar, bukan thread callback listener.
 */
class PaymentNotificationListener : NotificationListenerService() {

    private val processExecutor = Executors.newSingleThreadExecutor()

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
        // Pulihkan pembayaran yang notifikasinya masih tampil saat
        // listener baru tersambung lagi (rebind/restart). Hanya
        // aplikasi terpilih dan hanya 6 jam terakhir; dedupe
        // deterministik mencegah pengiriman ganda.
        try {
            val cutoff = System.currentTimeMillis() - 6L * 60L * 60_000L
            val active = activeNotifications ?: emptyArray()
            for (sbn in active) {
                if (sbn.postTime in cutoff..System.currentTimeMillis()) {
                    onNotificationPosted(sbn)
                }
            }
        } catch (_: Exception) {}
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
        processExecutor.shutdown()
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

        // Tangani sinyal Self-Test dari Diagnostic Center terlebih dahulu sebelum filter aplikasi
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

        // Ringkasan grup adalah agregat notifikasi anak yang juga
        // diposting sendiri; memprosesnya berisiko dobel.
        val notif = sbn.notification
        if (notif != null &&
            (notif.flags and Notification.FLAG_GROUP_SUMMARY) != 0
        ) {
            return
        }
        if (notif != null && (notif.flags and Notification.FLAG_ONGOING_EVENT) != 0 &&
            (pkg == "android" || pkg == "com.android.systemui")
        ) {
            return
        }

        // 1. Whitelist manual dicek PERTAMA, sebelum lookup
        // PackageManager dan sebelum diagnostik apa pun. Aplikasi
        // tidak terpilih tidak meninggalkan metadata tersimpan;
        // hanya penghitung agregat di memori.
        if (!WhitelistManager.isPackageAllowed(this, pkg)) {
            NotificationDiagnostics.recordUnselectedInMemory(pkg)
            return
        }

        // 2. Logout/revoke menghentikan penangkapan. Tanpa API key
        // tidak ada pemilik antrean yang jelas, jadi tidak ditangkap.
        if (!Prefs.isCaptureEnabled(this) || Prefs.getLicense(this).isBlank()) {
            return
        }

        // 3. Kerja berat (ekstraksi, SQLite, jaringan) di executor
        // latar berurutan, bukan main thread callback.
        var wakeLock: PowerManager.WakeLock? = null
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
            wakeLock = pm?.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK, "Falyzx::NotificationWakeLock"
            )
            wakeLock?.acquire(60_000L)
        } catch (_: Exception) {}

        try {
            processExecutor.execute {
                try {
                    processNotification(sbn, pkg)
                } catch (e: Exception) {
                    log("ERROR $pkg | ${e.javaClass.simpleName}: ${e.message}")
                } finally {
                    try {
                        if (wakeLock?.isHeld == true) wakeLock.release()
                    } catch (_: Exception) {}
                }
            }
        } catch (_: Exception) {
            try {
                if (wakeLock?.isHeld == true) wakeLock.release()
            } catch (_: Exception) {}
        }
    }

    private fun processNotification(sbn: StatusBarNotification, pkg: String) {
        // Nama aplikasi hanya dicari untuk package terpilih.
        val appName = WhitelistManager.resolveAppName(this, pkg)
        NotificationDiagnostics.recordReceived(applicationContext, pkg, appName)

        val parsed = NotificationExtractor.extract(this, sbn)
        when (parsed.category) {
            NotificationCategory.EMPTY -> {
                NotificationDiagnostics.recordFiltered(
                    applicationContext, pkg, appName,
                    NotificationDiagnostics.FilterReason.EMPTY_NOTIFICATION,
                    "Tidak ada teks yang terbaca (${parsed.metadataSummary})."
                )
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
                // Lanjut ke dedup & pengiriman
            }
        }

        // Waktu pembayaran adalah waktu posting notifikasi, bukan
        // waktu proses (penting saat listener tersambung lagi).
        val postTime = if (sbn.postTime > 0L) sbn.postTime else System.currentTimeMillis()
        val notificationKey = try {
            sbn.key ?: ""
        } catch (_: Exception) {
            ""
        }

        // Dedupe + idempotency deterministik dari isi event.
        // Dengan referensi jendela 30 menit; tanpa referensi hanya
        // notifikasi yang sama persis yang dianggap duplikat,
        // sehingga pembayaran kembar sah tidak dibuang.
        val dedupKey = EventIdentity.dedupKey(
            pkg = pkg,
            amount = parsed.parsedAmount,
            reference = parsed.transactionRef,
            sanitizedText = parsed.sanitizedText,
            postTimeMs = postTime,
            notificationKey = notificationKey
        )
        if (OfflineQueue.isDuplicateDedup(
                applicationContext, dedupKey,
                EventIdentity.dedupWindowMs(parsed.transactionRef)
            )
        ) {
            NotificationDiagnostics.recordFiltered(
                applicationContext, pkg, appName,
                NotificationDiagnostics.FilterReason.DUPLICATE_NOTIFICATION,
                "Notifikasi pembayaran yang sama sudah diproses (${parsed.metadataSummary})."
            )
            return
        }

        val license = Prefs.getLicense(this)
        val ownerIdentity = Prefs.getMerchantId(this)
            .ifBlank { QueueIdentity.keyHash(license) }
        val idempotencyKey = EventIdentity.idempotencyKey(
            ownerIdentity = ownerIdentity,
            pkg = pkg,
            amount = parsed.parsedAmount,
            reference = parsed.transactionRef,
            sanitizedText = parsed.sanitizedText,
            postTimeMs = postTime,
            notificationKey = notificationKey
        )
        val correlationId = "corr_" +
            QueueIdentity.sha256Hex(idempotencyKey).take(16)

        val res = NotificationDeliveryManager.deliverNotificationWithRetries(
            context = applicationContext,
            pkg = pkg,
            appName = appName,
            sanitizedPayload = parsed.sanitizedText,
            extractedAmount = parsed.parsedAmount,
            transactionRef = parsed.transactionRef,
            correlationId = correlationId,
            idempotencyKey = idempotencyKey,
            timestampMs = postTime
        )
        log("${res.httpCode} [${res.status}] $appName | corr:$correlationId | ${res.message.take(80)}")

        // Dedupe dicatat hanya setelah event aman: tersimpan di
        // server, terantre, atau masuk dead-letter. Bila antrean
        // gagal disimpan, posting ulang masih bisa diproses.
        if (res.saved || res.status == "QUEUED" || res.isPermanentBadRequest) {
            OfflineQueue.recordDedup(applicationContext, dedupKey)
        }

        if (res.saved) {
            NotificationDeliveryManager.flushPendingQueue(applicationContext)
        }
    }

    private fun log(line: String) {
        val time = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
        Prefs.appendLog(this, "[$time] $line")
    }
}
