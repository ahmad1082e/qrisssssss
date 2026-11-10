package id.qrisku.forwarder

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.UUID

/**
 * WorkManager Worker untuk menguras antrean offline transaksi secara background
 * dengan batasan (Constraints) koneksi internet aktif.
 */
class QueueSyncWorker(
    private val context: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(context, workerParams) {

    companion object {
        fun enqueue(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()

            val request = OneTimeWorkRequestBuilder<QueueSyncWorker>()
                .setConstraints(constraints)
                .build()

            WorkManager.getInstance(context).enqueue(request)
        }
    }

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val pendingList = OfflineQueue.getPending(context, limit = 30)
        if (pendingList.isEmpty()) return@withContext Result.success()

        var base = Prefs.getBaseUrl(context).trim().trimEnd('/')
        if (base.isBlank()) return@withContext Result.failure()
        if (!base.startsWith("http://") && !base.startsWith("https://")) base = "https://$base"

        var successCount = 0
        var lastCode = -1
        var lastMessage = ""
        val jsonMediaType = "application/json; charset=utf-8".toMediaType()

        for (item in pendingList) {
            try {
                val url = "$base/api/public/ingest/notification"
                val correlationId = item.correlationId.ifEmpty { "sync_" + UUID.randomUUID().toString() }
                val idempotencyKey = item.idempotencyKey.ifEmpty { "sync_${item.id}" }

                val jsonPayload = JSONObject().apply {
                    put("text", item.payload)
                    put("source", item.pkg)
                    put("device_id", DeviceManager.getDeviceId(context))
                    put("correlation_id", correlationId)
                    put("idempotency_key", idempotencyKey)
                    put("timestamp", item.createdAt)
                }

                val requestBody = jsonPayload.toString().toRequestBody(jsonMediaType)
                val request = Request.Builder()
                    .url(url)
                    .post(requestBody)
                    .header("Authorization", "Bearer ${item.license}")
                    .header("X-License-Key", item.license)
                    .header("X-Correlation-Id", correlationId)
                    .header("X-Device-Id", DeviceManager.getDeviceId(context))
                    .header("X-Idempotency-Key", idempotencyKey)
                    .header("Content-Type", "application/json")
                    .header("Connection", "Keep-Alive")
                    .build()

                var body = ""
                ApiClient.client.newCall(request).execute().use { response ->
                    lastCode = response.code
                    body = response.body?.string() ?: ""
                }

                val resJson = try { JSONObject(body) } catch (_: Exception) { null }
                val serverSaved = resJson?.optBoolean("saved", false) ?: false
                val serverStatus = resJson?.optString("status", "") ?: ""
                val serverMatched = resJson?.optBoolean("matched", false) ?: false
                val serverInvoiceRef = resJson?.optString("invoice_ref", "") ?: ""
                val serverMsg = resJson?.optString("message", "") ?: ""
                lastMessage = serverMsg.ifEmpty { body.take(80) }

                if (serverSaved || (lastCode in 200..299 && serverStatus.isNotEmpty())) {
                    OfflineQueue.remove(context, item.id)
                    successCount++
                    Prefs.incrementProcessedCount(context)

                    val finalStatus = when {
                        serverMatched || serverStatus == "MATCHED" -> "MATCHED"
                        serverStatus == "NEEDS_VERIFICATION" || serverStatus == "NEEDS_REVIEW" -> "NEEDS_VERIFICATION"
                        serverStatus == "UNMATCHED" -> "UNMATCHED"
                        else -> "EVENT_RECEIVED"
                    }
                    OfflineQueue.recordNotification(
                        context,
                        pkg = item.pkg,
                        amount = parseAmountRoughly(item.payload),
                        status = finalStatus,
                        snippet = item.payload,
                        sourceName = resolveAppName(item.pkg)
                    )
                } else if (lastCode in 400..499 && lastCode != 429) {
                    OfflineQueue.updateStatus(context, item.id, "FAILED", "HTTP $lastCode: $lastMessage")
                } else {
                    OfflineQueue.incrementRetry(context, item.id, item.retryCount, "HTTP $lastCode: $lastMessage")
                }
            } catch (e: Exception) {
                lastMessage = e.message ?: "Network error"
                OfflineQueue.incrementRetry(context, item.id, item.retryCount, lastMessage)
                break
            }
        }

        OfflineQueue.recordSync(
            context,
            batchCount = pendingList.size,
            successCount = successCount,
            statusCode = lastCode,
            message = if (successCount == pendingList.size) "Semua antrean terkirim ($successCount)" else "$successCount/${pendingList.size} terkirim: $lastMessage"
        )

        if (successCount == pendingList.size) Result.success() else Result.retry()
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
}
