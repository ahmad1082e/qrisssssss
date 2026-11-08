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
import okhttp3.Request
import java.net.URLEncoder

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

        for (item in pendingList) {
            try {
                val url = "$base/api/public/ingest/notification" +
                        "?key=" + URLEncoder.encode(item.license, "UTF-8") +
                        "&source=" + URLEncoder.encode(item.pkg, "UTF-8") +
                        "&text=" + URLEncoder.encode(item.payload, "UTF-8") +
                        if (item.idempotencyKey.isNotEmpty()) "&idempotency=" + URLEncoder.encode(item.idempotencyKey, "UTF-8") else ""

                val request = Request.Builder()
                    .url(url)
                    .header("Connection", "Keep-Alive")
                    .header("X-Device-Id", DeviceManager.getDeviceId(context))
                    .header("X-Idempotency-Key", item.idempotencyKey.ifEmpty { "sync_${item.id}" })
                    .build()

                ApiClient.client.newCall(request).execute().use { response ->
                    lastCode = response.code
                    val body = response.body?.string() ?: ""
                    lastMessage = body.take(80)

                    if (response.isSuccessful) {
                        OfflineQueue.remove(context, item.id)
                        successCount++
                        Prefs.incrementProcessedCount(context)
                    } else {
                        OfflineQueue.incrementRetry(context, item.id, item.retryCount, "HTTP $lastCode")
                    }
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
}
