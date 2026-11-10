package id.qrisku.forwarder

import android.content.Context
import okhttp3.Request
import org.json.JSONObject
import kotlin.concurrent.thread

/**
 * Pengecek versi pembaruan aplikasi Factqris Forwarder APK.
 */
data class UpdateInfo(
    val hasUpdate: Boolean,
    val latestVersionName: String,
    val changelog: String,
    val downloadUrl: String
)

object AppUpdateChecker {

    fun checkForUpdate(
        context: Context,
        onResult: (UpdateInfo) -> Unit
    ) {
        val base = NotificationDeliveryManager.normalizeBaseUrl(Prefs.getBaseUrl(context))
        val localVer = DeviceManager.getAppVersion(context).removePrefix("v")

        thread {
            try {
                if (base.isBlank()) {
                    onResult(UpdateInfo(false, "v$localVer", "URL server belum diatur", ""))
                    return@thread
                }

                val request = Request.Builder()
                    .url("$base/api/public/app-version")
                    .header("User-Agent", "Factqris-Update-Checker")
                    .header("Bypassed-Tunnel-Reminder", "true")
                    .build()

                try {
                    ApiClient.client.newCall(request).execute().use { response ->
                        if (response.isSuccessful) {
                            val body = response.body?.string() ?: ""
                            val json = JSONObject(body)
                            val latestVersion = json.optString("version", localVer)
                            val changelog = json.optString("changelog", "Peningkatan stabilitas sinkronisasi QRIS & Diagnostik.")
                            val rawDownload = json.optString("download_url", "$base/android")
                            val download = if (DeliveryResponseParser.isAllowedGatewayUrl(rawDownload)) rawDownload else "$base/android"

                            val hasUpdate = isVersionNewer(latestVersion, localVer)
                            onResult(UpdateInfo(hasUpdate, "v$latestVersion", changelog, download))
                            return@thread
                        }
                    }
                } catch (_: Exception) {}

                onResult(
                    UpdateInfo(
                        hasUpdate = false,
                        latestVersionName = "v$localVer (Terbaru)",
                        changelog = "Anda menggunakan rilis dengan enkripsi Keystore, Ganti API Key tanpa logout, dan Diagnostic Center.",
                        downloadUrl = "$base/android"
                    )
                )
            } catch (e: Exception) {
                onResult(
                    UpdateInfo(
                        hasUpdate = false,
                        latestVersionName = "v$localVer",
                        changelog = "Tidak dapat memeriksa pembaruan: ${e.message}",
                        downloadUrl = ""
                    )
                )
            }
        }
    }

    private fun isVersionNewer(remote: String, local: String): Boolean {
        try {
            val rParts = remote.replace("v", "").split(".").map { it.toIntOrNull() ?: 0 }
            val lParts = local.replace("v", "").split(".").map { it.toIntOrNull() ?: 0 }
            for (i in 0 until maxOf(rParts.size, lParts.size)) {
                val r = rParts.getOrElse(i) { 0 }
                val l = lParts.getOrElse(i) { 0 }
                if (r > l) return true
                if (r < l) return false
            }
        } catch (_: Exception) {}
        return false
    }
}
