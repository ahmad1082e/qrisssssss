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
        val base = Prefs.getBaseUrl(context).trim().trimEnd('/')
        thread {
            try {
                if (base.isBlank()) {
                    onResult(UpdateInfo(false, "v2.1.0", "URL server belum diatur", ""))
                    return@thread
                }

                var urlStr = base
                if (!urlStr.startsWith("http://") && !urlStr.startsWith("https://")) {
                    urlStr = "https://$urlStr"
                }
                urlStr += "/api/public/version"

                val request = Request.Builder()
                    .url(urlStr)
                    .header("User-Agent", "Factqris-Update-Checker")
                    .build()

                try {
                    ApiClient.client.newCall(request).execute().use { response ->
                        if (response.isSuccessful) {
                            val body = response.body?.string() ?: ""
                            val json = JSONObject(body)
                            val latestVersion = json.optString("latest_version", "2.1.0")
                            val changelog = json.optString("changelog", "Peningkatan performa dan stabilitas")
                            val download = json.optString("download_url", "$base/android")

                            // Bandingkan versi sederhana
                            val hasUpdate = isVersionNewer(latestVersion, "2.1.0")
                            onResult(UpdateInfo(hasUpdate, latestVersion, changelog, download))
                            return@thread
                        }
                    }
                } catch (_: Exception) {}

                // Jika endpoint khusus belum diimplementasikan di server, fallback ke halaman rilis APK web
                onResult(
                    UpdateInfo(
                        hasUpdate = false,
                        latestVersionName = "v2.1.0 (Terbaru)",
                        changelog = "Anda menggunakan versi rilis terbaru dengan enkripsi Keystore dan SQLite offline queue.",
                        downloadUrl = "$base/android"
                    )
                )
            } catch (e: Exception) {
                onResult(
                    UpdateInfo(
                        hasUpdate = false,
                        latestVersionName = "v2.1.0",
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
