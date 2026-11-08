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
import okhttp3.Request
import org.json.JSONObject
import java.net.URLEncoder
import java.security.MessageDigest
import java.util.Locale
import java.util.UUID
import kotlin.concurrent.thread

/**
 * Pengelola identitas perangkat Android Forwarder.
 * Menangani pendaftaran perangkat (device registration), audit status kesehatan perangkat,
 * dan pencabutan hak akses perangkat (device revocation).
 */
object DeviceManager {

    /**
     * Menghasilkan ID unik perangkat yang stabil dan terenkripsi menggunakan SHA-256.
     */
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

    fun getAppVersion(): String {
        return "v2.2.0"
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
     * Mendaftarkan identitas perangkat ke server saat proses pairing/login berhasil.
     */
    fun registerDeviceAsync(
        context: Context,
        license: String,
        baseUrl: String,
        onComplete: (Boolean, String) -> Unit
    ) {
        thread {
            try {
                var base = baseUrl.trim().trimEnd('/')
                if (!base.startsWith("http://") && !base.startsWith("https://")) {
                    base = "https://$base"
                }

                val deviceId = getDeviceId(context)
                val deviceName = getDeviceName()
                val osVersion = getOsVersion()
                val appVersion = getAppVersion()
                val (battery, charging) = getBatteryInfo(context)

                val payload = JSONObject().apply {
                    put("event", "device.registered")
                    put("device_id", deviceId)
                    put("device_name", deviceName)
                    put("os_version", osVersion)
                    put("app_version", appVersion)
                    put("battery", battery)
                    put("charging", charging)
                    put("timestamp", System.currentTimeMillis())
                }.toString()

                val url = "$base/api/public/ingest/notification" +
                        "?key=" + URLEncoder.encode(license, "UTF-8") +
                        "&source=DEVICE_REGISTER" +
                        "&text=" + URLEncoder.encode(payload, "UTF-8") +
                        "&device_id=" + URLEncoder.encode(deviceId, "UTF-8")

                val request = Request.Builder()
                    .url(url)
                    .header("User-Agent", "Factqris-Forwarder-Android/$appVersion")
                    .header("X-Device-Id", deviceId)
                    .build()

                ApiClient.client.newCall(request).execute().use { response ->
                    val body = response.body?.string() ?: ""
                    if (response.isSuccessful) {
                        Prefs.setDeviceRegistered(context, true)
                        onComplete(true, "Perangkat berhasil terdaftar di server Gateway.")
                    } else {
                        onComplete(false, "Server merespons kode: ${response.code} ($body)")
                    }
                }
            } catch (e: Exception) {
                onComplete(false, e.message ?: "Koneksi ke server gagal")
            }
        }
    }

    /**
     * Mencabut hak akses perangkat dari server gateway dan membersihkan kredensial lokal.
     */
    fun revokeDeviceAsync(
        context: Context,
        onComplete: (Boolean) -> Unit
    ) {
        val license = Prefs.getLicense(context)
        val baseUrl = Prefs.getBaseUrl(context)
        val deviceId = getDeviceId(context)

        thread {
            try {
                if (license.isNotBlank() && baseUrl.isNotBlank()) {
                    var base = baseUrl.trim().trimEnd('/')
                    if (!base.startsWith("http://") && !base.startsWith("https://")) {
                        base = "https://$base"
                    }
                    val url = "$base/api/public/ingest/notification" +
                            "?key=" + URLEncoder.encode(license, "UTF-8") +
                            "&source=DEVICE_REVOKE" +
                            "&text=" + URLEncoder.encode("DEVICE_REVOKED: $deviceId", "UTF-8") +
                            "&device_id=" + URLEncoder.encode(deviceId, "UTF-8")

                    val request = Request.Builder()
                        .url(url)
                        .header("X-Device-Id", deviceId)
                        .build()
                    ApiClient.client.newCall(request).execute().close()
                }
            } catch (_: Exception) {
            } finally {
                // Bersihkan kredensial dan master key lokal
                Prefs.clearAccount(context)
                KeystoreManager.revokeMasterKey()
                OfflineQueue.clear(context)
                onComplete(true)
            }
        }
    }
}
