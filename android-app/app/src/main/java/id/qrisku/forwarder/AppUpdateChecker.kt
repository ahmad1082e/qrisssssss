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
                    onResult(UpdateInfo(false, context.getString(R.string.version_plain, localVer), context.getString(R.string.update_no_server), ""))
                    return@thread
                }

                val request = Request.Builder()
                    .url("$base/api/public/app-version")
                    .header("User-Agent", "Falyzx-Forwarder")
                    .build()

                try {
                    ApiClient.client.newCall(request).execute().use { response ->
                        if (response.isSuccessful) {
                            val body = response.body?.string() ?: ""
                            val json = JSONObject(body)
                            val latestVersion = json.optString("version", localVer)
                            val changelog = json.optString("changelog", context.getString(R.string.update_changelog_default))
                            val rawDownload = json.optString("download_url", "$base/android")
                            val download = if (DeliveryResponseParser.isAllowedGatewayUrl(rawDownload)) rawDownload else "$base/android"

                            val hasUpdate = isVersionNewer(latestVersion, localVer)
                            onResult(UpdateInfo(hasUpdate, context.getString(R.string.version_plain, latestVersion), changelog, download))
                            return@thread
                        }
                    }
                } catch (_: Exception) {}

                onResult(
                    UpdateInfo(
                        hasUpdate = false,
                        latestVersionName = context.getString(R.string.update_latest_suffix, localVer),
                        changelog = context.getString(R.string.update_up_to_date_changelog),
                        downloadUrl = "$base/android"
                    )
                )
            } catch (e: Exception) {
                onResult(
                    UpdateInfo(
                        hasUpdate = false,
                        latestVersionName = context.getString(R.string.version_plain, localVer),
                        changelog = context.getString(R.string.update_check_failed, e.message ?: ""),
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
