package id.qrisku.forwarder

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.os.Build
import android.provider.Settings
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.security.MessageDigest
import java.util.Locale
import java.util.UUID
import kotlin.concurrent.thread

/**
 * Pengelola identitas perangkat Android Forwarder.
 * Menangani pendaftaran perangkat (device registration) saat pairing atau ganti API key,
 * audit kesehatan perangkat, serta pencabutan hak akses perangkat (revoke).
 */
object DeviceManager {

    private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()

    @SuppressLint("HardwareIds")
    fun getDeviceId(context: Context): String {
        var cached = Prefs.getDeviceId(context)
        if (cached.isNotBlank()) return cached

        val rawId = try {
            Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)
                ?: UUID.randomUUID().toString()
        } catch (_: Exception) {
            UUID.randomUUID().toString()
        }

        val hash = try {
            val md = MessageDigest.getInstance("SHA-256")
            val digest = md.digest((rawId + Build.BRAND + Build.MODEL).toByteArray())
            digest.joinToString("") { "%02x".format(it) }.take(24)
        } catch (_: Exception) {
            rawId.take(24)
        }

        cached = "dev_" + hash
        Prefs.setDeviceId(context, cached)
        return cached
    }

    fun getDeviceName(): String {
        val manufacturer = Build.MANUFACTURER.replaceFirstChar {
            if (it.isLowerCase()) it.titlecase(Locale.ROOT) else it.toString()
        }
        return "$manufacturer ${Build.MODEL}"
    }

    fun getOsVersion(): String {
        return "Android ${Build.VERSION.RELEASE} (SDK ${Build.VERSION.SDK_INT})"
    }

    fun getAppVersion(context: Context): String {
        return try {
            val ver = context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "2.3.8"
            if (ver.startsWith("v")) ver else "v$ver"
        } catch (_: Exception) {
            "v2.3.8"
        }
    }

    /**
     * Telemetri perangkat untuk heartbeat/registrasi: nama/model,
     * versi APK, izin notifikasi, jumlah aplikasi yang dipantau
     * (pilihan manual kamu), dan antrean yang menunggu terkirim.
     * Tanpa IMEI/identifier sensitif. Panggil dari thread latar
     * karena membaca antrean offline.
     */
    fun putDeviceTelemetry(context: Context, json: JSONObject) {
        json.put("device_name", getDeviceName())
        json.put("apk_version", getAppVersion(context).removePrefix("v"))
        json.put(
            "notification_permission",
            ListenerLifecycleHelper.isPermissionGranted(context)
        )
        json.put("monitored_app_count", Prefs.getPackages(context).size)
        json.put("pending_queue_count", OfflineQueue.count(context))
    }

    /**
     * Terapkan status perangkat dari respons server ke Prefs supaya
     * tampilan sinkronisasi di app jujur: tercatat, belum tercatat
     * karena tabel perangkat belum aktif, atau diputuskan dari
     * dashboard. Mengembalikan device_status dari server ("" bila
     * server lama tidak mengirimnya).
     */
    fun applyDeviceStatus(context: Context, httpCode: Int, responseBody: String): String {
        val json = try {
            if (responseBody.isBlank()) null else JSONObject(responseBody)
        } catch (_: Exception) {
            null
        }
        val deviceStatus = json?.optString("device_status") ?: ""
        val serverStatus = json?.optString("status") ?: ""
        when {
            httpCode == 403 && (deviceStatus == "revoked" || serverStatus == "DEVICE_REVOKED") -> {
                Prefs.setLastHeartbeat(context, System.currentTimeMillis(), "revoked")
                Prefs.setDeviceRegistered(context, false)
                val message = json?.optString("error")?.takeIf { it.isNotBlank() }
                    ?: "Perangkat ini sudah diputuskan dari dashboard web."
                Prefs.setSessionValid(context, false, message)
            }
            httpCode in 200..299 && deviceStatus.isNotBlank() -> {
                Prefs.setLastHeartbeat(context, System.currentTimeMillis(), deviceStatus)
                Prefs.setDeviceRegistered(context, deviceStatus == "recorded")
            }
        }
        return deviceStatus
    }

    fun getBatteryInfo(context: Context): Pair<Int, Boolean> {
        return try {
            val filter = IntentFilter(Intent.ACTION_BATTERY_CHANGED)
            val intent = context.registerReceiver(null, filter)
            val level = intent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
            val scale = intent?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
            val pct = if (level >= 0 && scale > 0) (level * 100 / scale) else -1
            val status = intent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
            val isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
                status == BatteryManager.BATTERY_STATUS_FULL
            Pair(pct, isCharging)
        } catch (_: Exception) {
            Pair(-1, false)
        }
    }

    fun getNetworkType(context: Context): String {
        return try {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                ?: return "Tidak Diketahui"
            val network = cm.activeNetwork ?: return "Offline"
            val caps = cm.getNetworkCapabilities(network) ?: return "Offline"
            when {
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "WiFi"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "Seluler / Data"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "Ethernet"
                else -> "Tersambung"
            }
        } catch (_: Exception) {
            "Tidak Diketahui"
        }
    }

    /**
     * Mendaftarkan / memperbarui identitas perangkat ke server melalui POST JSON + Bearer Auth.
     */
    fun registerDeviceAsync(
        context: Context,
        license: String,
        baseUrl: String,
        onComplete: (Boolean, String) -> Unit
    ) {
        thread {
            try {
                val base = NotificationDeliveryManager.normalizeBaseUrl(baseUrl)
                if (base.isBlank() || license.isBlank()) {
                    onComplete(false, "URL atau API Key tidak lengkap.")
                    return@thread
                }

                val deviceId = getDeviceId(context)
                val deviceName = getDeviceName()
                val osVersion = getOsVersion()
                val appVersion = getAppVersion(context)
                val (battery, charging) = getBatteryInfo(context)
                val corrId = "reg_" + UUID.randomUUID().toString()

                val textMetadata = JSONObject().apply {
                    put("event", "device.registered")
                    put("device_id", deviceId)
                    put("device_name", deviceName)
                    put("os_version", osVersion)
                    put("app_version", appVersion)
                    put("battery", battery)
                    put("charging", charging)
                    put("timestamp", System.currentTimeMillis())
                }.toString()

                val bodyJson = JSONObject().apply {
                    put("source", "DEVICE_REGISTER")
                    put("text", textMetadata)
                    put("device_id", deviceId)
                    put("correlation_id", corrId)
                    put("battery", battery)
                    put("charging", charging)
                    put("network", getNetworkType(context))
                    putDeviceTelemetry(context, this)
                }

                val request = Request.Builder()
                    .url("$base/api/public/ingest/notification")
                    .post(bodyJson.toString().toRequestBody(JSON_MEDIA_TYPE))
                    .header("Authorization", "Bearer $license")
                    .header("X-License-Key", license)
                    .header("X-Correlation-Id", corrId)
                    .header("User-Agent", "Falyzx-Forwarder/$appVersion")
                    .header("X-Device-Id", deviceId)
                    .header("Content-Type", "application/json")
                    .build()

                ApiClient.client.newCall(request).execute().use { response ->
                    val body = response.body?.string() ?: ""
                    val deviceStatus = applyDeviceStatus(context, response.code, body)
                    if (response.isSuccessful) {
                        // Server lama tanpa device_status: anggap terdaftar
                        // seperti perilaku sebelumnya.
                        if (deviceStatus.isBlank()) Prefs.setDeviceRegistered(context, true)
                        onComplete(
                            true,
                            when (deviceStatus) {
                                "not_recorded_migration_pending" ->
                                    "Server menerima, tapi tabel perangkat belum aktif. Perangkat belum tercatat."
                                "not_recorded" ->
                                    "Server menerima, tapi perangkat belum tercatat."
                                else -> "Perangkat berhasil terdaftar di server Gateway."
                            }
                        )
                    } else if (deviceStatus == "revoked") {
                        onComplete(false, "Perangkat ini sudah diputuskan dari dashboard web.")
                    } else {
                        onComplete(false, "Server merespons kode: ${response.code} (${body.take(100)})")
                    }
                }
            } catch (e: Exception) {
                onComplete(false, e.message ?: "Koneksi ke server gagal")
            }
        }
    }

    /**
     * Mencabut hak akses perangkat di server dan melaporkan hasil
     * apa adanya. Antrean hanya dihapus bila [deleteQueue] dipilih
     * eksplisit pengguna; master key Keystore tidak dihapus agar
     * antrean/riwayat yang dipertahankan tetap terbaca. Kredensial
     * lokal hanya dibersihkan bila server menerima revoke, atau
     * bila [forceLocalLogout] dipilih pengguna setelah kegagalan.
     */
    fun revokeDeviceAsync(
        context: Context,
        deleteQueue: Boolean,
        forceLocalLogout: Boolean = false,
        onComplete: (Boolean, String) -> Unit
    ) {
        val license = Prefs.getLicense(context)
        val baseUrl = Prefs.getBaseUrl(context)
        val deviceId = getDeviceId(context)

        thread {
            var serverOk = false
            var message = ""
            try {
                val base = NotificationDeliveryManager.normalizeBaseUrl(baseUrl)
                if (license.isBlank() || base.isBlank()) {
                    message = "API key atau alamat server kosong; revoke tidak terkirim ke server."
                } else {
                    val corrId = "rev_" + UUID.randomUUID().toString()
                    val bodyJson = JSONObject().apply {
                        put("source", "DEVICE_REVOKE")
                        put("text", "DEVICE_REVOKED: $deviceId")
                        put("device_id", deviceId)
                        put("correlation_id", corrId)
                    }
                    val request = Request.Builder()
                        .url("$base/api/public/ingest/notification")
                        .post(bodyJson.toString().toRequestBody(JSON_MEDIA_TYPE))
                        .header("Authorization", "Bearer $license")
                        .header("X-License-Key", license)
                        .header("X-Correlation-Id", corrId)
                        .header("X-Device-Id", deviceId)
                        .header("Content-Type", "application/json")
                        .build()
                    ApiClient.client.newCall(request).execute().use { response ->
                        val body = response.body?.string() ?: ""
                        serverOk = response.isSuccessful
                        message = if (serverOk) {
                            "Perangkat berhasil dicabut dari server."
                        } else {
                            DeliveryResponseParser.extractReadableHttpError(
                                response.code, body,
                                "Server menolak revoke (HTTP ${response.code})."
                            )
                        }
                    }
                }
            } catch (e: Exception) {
                message = "Revoke tidak sampai ke server: ${e.message ?: "koneksi gagal"}"
            }

            if (serverOk || forceLocalLogout) {
                Prefs.setCaptureEnabled(context, false)
                QueueSyncWorker.cancel(context)
                HeartbeatWorker.cancel(context)
                if (deleteQueue) {
                    OfflineQueue.clear(context)
                }
                Prefs.clearAccount(context)
                NotificationDiagnostics.clearAll(context)
                if (!serverOk && forceLocalLogout) {
                    message += " Kamu keluar lokal saja; perangkat mungkin masih tercatat di server."
                }
            }
            onComplete(serverOk, message)
        }
    }
}
