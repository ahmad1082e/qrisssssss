package id.qrisku.forwarder

import android.content.Context
import android.os.Handler
import android.os.Looper
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread

data class ServerIngestResponse(
    val httpCode: Int,
    val ok: Boolean,
    val saved: Boolean,
    val status: String, // EVENT_RECEIVED, MATCHED, NEEDS_VERIFICATION, UNMATCHED, DELIVERY_FAILED
    val matched: Boolean,
    val invoiceRef: String,
    val amount: Long,
    val eventId: String,
    val correlationId: String,
    val message: String,
    val merchantId: String = "",
    val storeName: String = "",
    val retryAfterMs: Long = 0L
) {
    val isAuthFailure: Boolean get() = httpCode == 401 || httpCode == 403
    /** Ditolak permanen: masuk dead-letter terlihat, tidak dicoba otomatis lagi. */
    val isPermanentBadRequest: Boolean
        get() = httpCode in setOf(400, 404, 405, 410, 413, 422)
    val isRateLimited: Boolean get() = httpCode == 429
}

data class KeyVerificationResult(
    val isValid: Boolean,
    val isNetworkError: Boolean,
    val httpCode: Int,
    val merchantId: String,
    val storeName: String,
    val errorMessage: String
)

data class FlushSummary(
    val attempted: Int,
    val savedCount: Int,
    val pausedByAuthError: Boolean,
    val pausedByNetworkError: Boolean,
    val lastHttpCode: Int,
    val lastMessage: String,
    /** Item milik key lain / pemilik tidak diketahui, tidak dikirim. */
    val otherKeyCount: Int = 0,
    val deadLetterCount: Int = 0
)

/**
 * Parser pure-Kotlin terpisah agar dapat diuji oleh unit test JVM tanpa Android framework.
 */
object DeliveryResponseParser {

    private fun JSONObject.safeStr(key: String): String {
        if (!has(key) || isNull(key)) return ""
        val v = optString(key)
        return if (v == "null") "" else v
    }

    /**
     * Mengekstrak pesan error yang ramah dibaca manusia dan mencegah HTML mentah
     * (misalnya <!doctype html> halaman error SSR/Vercel/Cloudflare) muncul di UI.
     */
    fun extractReadableHttpError(
        httpCode: Int,
        responseBody: String,
        fallback: String = "Terjadi kesalahan server."
    ): String {
        val json = try {
            if (responseBody.isBlank()) null else JSONObject(responseBody)
        } catch (_: Exception) {
            null
        }
        val jsonMsg = json?.safeStr("error")?.ifBlank { json.safeStr("message") }
        if (!jsonMsg.isNullOrBlank()) return jsonMsg

        val trimmed = responseBody.trim()
        val isHtml = trimmed.startsWith("<") ||
            trimmed.contains("<!doctype", ignoreCase = true) ||
            trimmed.contains("<html", ignoreCase = true)

        if (isHtml) {
            return when {
                httpCode == 404 -> "Endpoint server tidak ditemukan (HTTP 404). Periksa URL Server Gateway."
                httpCode in 500..599 -> "Server sedang bermasalah (HTTP $httpCode). Pembayaran tetap tersimpan di HP ini dan akan dikirim lagi otomatis. Coba lagi nanti, atau hubungi pengelola server bila terus terjadi."
                else -> "Server mengembalikan respons HTML tidak terduga (HTTP $httpCode)."
            }
        }

        if (trimmed.isNotBlank()) return trimmed.take(160)
        return fallback
    }

    fun isAllowedGatewayUrl(rawUrl: String): Boolean {
        val clean = rawUrl.trim()
        if (clean.isBlank() || clean.any { it.isWhitespace() }) return false
        if (!clean.startsWith("https://", ignoreCase = true)) return false
        val afterScheme = clean.substring(8)
        val authority = afterScheme.substringBefore('/').substringBefore('?').substringBefore('#')
        if (authority.isBlank() || authority.contains('@')) return false
        val host = authority.substringBefore(':').lowercase()
        return host.isNotBlank() && !host.endsWith(".local")
    }

    fun normalizeGatewayUrl(rawUrl: String): String {
        val clean = rawUrl.trim().trimEnd('/')
        if (clean.isBlank()) return ""
        return if (!clean.contains("://")) "https://$clean" else clean
    }

    fun parseIngestResponse(
        httpCode: Int,
        responseBody: String,
        fallbackCorrelationId: String
    ): ServerIngestResponse {
        val json = try {
            if (responseBody.isBlank()) null else JSONObject(responseBody)
        } catch (_: Exception) {
            null
        }

        if (httpCode !in 200..299 || json == null) {
            val errMsg = if (httpCode <= 0) {
                "Koneksi ke server gagal / timeout"
            } else {
                extractReadableHttpError(httpCode, responseBody, "HTTP $httpCode")
            }
            return ServerIngestResponse(
                httpCode = httpCode,
                ok = false,
                saved = false,
                status = "DELIVERY_FAILED",
                matched = false,
                invoiceRef = "",
                amount = 0L,
                eventId = "",
                correlationId = json?.safeStr("correlation_id")?.ifBlank { fallbackCorrelationId } ?: fallbackCorrelationId,
                message = errMsg
            )
        }

        val ok = json.optBoolean("ok", false)
        val matched = json.optBoolean("matched", false)
        val eventId = json.safeStr("event_id")
        val invoiceRef = json.safeStr("invoice_ref")
        val rawStatus = json.safeStr("status").uppercase()
        val rawMessage = json.safeStr("message").ifBlank { json.safeStr("error") }
        val merchantId = json.safeStr("merchant_id")
        val storeName = json.safeStr("store_name")
        val respCorrId = json.safeStr("correlation_id").ifBlank { fallbackCorrelationId }
        val amount = json.optLong("amount", 0L)

        // Kritis: HTTP 200 TIDAK berarti MATCHED, dan event_id saja
        // tidak berarti tersimpan. Antrean hanya dihapus bila server
        // menyatakan ok dan saved; status tak dikenal tanpa saved
        // dianggap belum tersimpan agar item tetap di antrean.
        val isSaved = ok && json.optBoolean("saved", false)
        val resolvedStatus = when {
            !isSaved -> "DELIVERY_FAILED"
            matched || rawStatus == "MATCHED" -> "MATCHED"
            rawStatus == "NEEDS_VERIFICATION" || rawStatus == "NEEDS_REVIEW" -> "NEEDS_VERIFICATION"
            rawStatus == "UNMATCHED" -> "UNMATCHED"
            else -> "EVENT_RECEIVED"
        }

        return ServerIngestResponse(
            httpCode = httpCode,
            ok = ok,
            saved = isSaved,
            status = resolvedStatus,
            matched = matched && resolvedStatus == "MATCHED",
            invoiceRef = invoiceRef,
            amount = amount,
            eventId = eventId,
            correlationId = respCorrId,
            message = rawMessage.ifBlank { "Status: $resolvedStatus" },
            merchantId = merchantId,
            storeName = storeName
        )
    }

    fun parseKeyVerification(httpCode: Int, responseBody: String): KeyVerificationResult {
        if (httpCode <= 0) {
            return KeyVerificationResult(
                isValid = false,
                isNetworkError = true,
                httpCode = httpCode,
                merchantId = "",
                storeName = "",
                errorMessage = responseBody.ifBlank { "Tidak dapat menghubungi server." }
            )
        }

        val json = try {
            if (responseBody.isBlank()) null else JSONObject(responseBody)
        } catch (_: Exception) {
            null
        }

        if (httpCode == 401 || httpCode == 403) {
            val err = json?.safeStr("error")?.ifBlank { "API Key tidak valid atau merchant dinonaktifkan." }
                ?: "API Key ditolak server (HTTP $httpCode)."
            return KeyVerificationResult(false, false, httpCode, "", "", err)
        }

        if (httpCode !in 200..299 || json == null) {
            val err = extractReadableHttpError(
                httpCode,
                responseBody,
                "Respons server tidak valid (HTTP $httpCode)."
            )
            return KeyVerificationResult(false, httpCode >= 500, httpCode, "", "", err)
        }

        val ok = json.optBoolean("ok", false)
        val merchantId = json.safeStr("merchant_id")
        val storeName = json.safeStr("store_name")

        if (!ok || merchantId.isBlank()) {
            return KeyVerificationResult(
                isValid = false,
                isNetworkError = false,
                httpCode = httpCode,
                merchantId = merchantId,
                storeName = storeName,
                errorMessage = "Server merespons OK namun tidak mengembalikan identitas merchant yang valid."
            )
        }

        return KeyVerificationResult(
            isValid = true,
            isNetworkError = false,
            httpCode = httpCode,
            merchantId = merchantId,
            storeName = storeName.ifBlank { "Toko Merchant" },
            errorMessage = ""
        )
    }
}

/**
 * Pengelola pengiriman HTTP POST JSON tunggal yang digunakan bersama oleh:
 * - PaymentNotificationListener (pengiriman langsung)
 * - QueueSyncWorker (pengurasan antrean WorkManager)
 * - MainActivity / LoginActivity (verifikasi API Key, test notif, kuras manual)
 * Menghilangkan duplikasi kode dan mencegah race condition pengiriman ganda.
 */
object NotificationDeliveryManager {

    private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
    private val RETRY_DELAYS_MS = longArrayOf(1_000L, 3_000L)
    private val isFlushingQueue = AtomicBoolean(false)
    private val mainHandler = Handler(Looper.getMainLooper())

    fun normalizeBaseUrl(rawUrl: String): String {
        val normalized = DeliveryResponseParser.normalizeGatewayUrl(rawUrl)
        return if (DeliveryResponseParser.isAllowedGatewayUrl(normalized)) normalized else ""
    }

    /**
     * Memverifikasi API Key baru secara langsung ke server sebelum disimpan.
     * Tidak memodifikasi Prefs, Keystore, ataupun OfflineQueue.
     */
    fun verifyApiKeySync(
        context: Context,
        baseUrl: String,
        candidateKey: String
    ): KeyVerificationResult {
        val candidateRaw = DeliveryResponseParser.normalizeGatewayUrl(baseUrl)
        if (candidateRaw.isBlank()) {
            return KeyVerificationResult(false, true, 0, "", "", "URL server belum diatur.")
        }
        if (!DeliveryResponseParser.isAllowedGatewayUrl(candidateRaw)) {
            return KeyVerificationResult(false, false, 400, "", "", "URL Server wajib menggunakan protokol HTTPS yang aman.")
        }
        val base = candidateRaw
        val cleanKey = candidateKey.trim()
        if (cleanKey.length < 8) {
            return KeyVerificationResult(false, false, 400, "", "", "Format API Key terlalu pendek (minimal 8 karakter).")
        }

        val deviceId = DeviceManager.getDeviceId(context)
        val corrId = "verify_" + UUID.randomUUID().toString()
        val payload = JSONObject().apply {
            put("source", "HEARTBEAT")
            put("text", "VERIFY_KEY")
            put("device_id", deviceId)
            put("correlation_id", corrId)
        }

        return try {
            val req = Request.Builder()
                .url("$base/api/public/ingest/notification")
                .post(payload.toString().toRequestBody(JSON_MEDIA_TYPE))
                .header("Authorization", "Bearer $cleanKey")
                .header("X-License-Key", cleanKey)
                .header("X-Device-Id", deviceId)
                .header("X-Correlation-Id", corrId)
                .header("Content-Type", "application/json")
                .build()

            ApiClient.client.newCall(req).execute().use { res ->
                val body = res.body?.string() ?: ""
                DeliveryResponseParser.parseKeyVerification(res.code, body)
            }
        } catch (e: Exception) {
            KeyVerificationResult(
                isValid = false,
                isNetworkError = true,
                httpCode = -1,
                merchantId = "",
                storeName = "",
                errorMessage = "Gagal terhubung ke server: ${e.message ?: "Timeout"}"
            )
        }
    }

    fun verifyApiKeyAsync(
        context: Context,
        baseUrl: String,
        candidateKey: String,
        callback: (KeyVerificationResult) -> Unit
    ) {
        thread {
            val res = verifyApiKeySync(context, baseUrl, candidateKey)
            mainHandler.post { callback(res) }
        }
    }

    /**
     * Mengirim notifikasi pembayaran ke backend (outbox pattern):
     * event diantrekan dulu terikat hash key aktif, lalu dicoba
     * kirim. Item hanya dihapus setelah server menyatakan tersimpan;
     * kegagalan apa pun (URL kosong, key kosong, jaringan, 4xx
     * permanen) meninggalkan item terlihat di antrean/dead-letter,
     * tidak hilang diam-diam.
     */
    fun deliverNotificationWithRetries(
        context: Context,
        pkg: String,
        appName: String,
        sanitizedPayload: String,
        extractedAmount: Long,
        transactionRef: String = "",
        correlationId: String,
        idempotencyKey: String,
        timestampMs: Long = System.currentTimeMillis()
    ): ServerIngestResponse {
        val base = normalizeBaseUrl(Prefs.getBaseUrl(context))
        val license = Prefs.getLicense(context)
        val keyHash = QueueIdentity.keyHash(license)
        val merchantId = Prefs.getMerchantId(context)

        val queueId = OfflineQueue.enqueue(
            context = context,
            license = "",
            pkg = pkg,
            payload = sanitizedPayload,
            idempotencyKey = idempotencyKey,
            correlationId = correlationId,
            lastError = "",
            status = "QUEUED",
            keyHash = keyHash,
            merchantId = merchantId,
            amount = extractedAmount,
            reference = transactionRef,
            notificationTime = timestampMs
        )
        val enqueueFailed = queueId < 0L
        if (enqueueFailed) {
            NotificationDiagnostics.recordFailed(
                context, pkg, appName,
                NotificationDiagnostics.FilterReason.DELIVERY_FAILED,
                correlationId,
                "Gagal menyimpan antrean offline di HP; pengiriman langsung tetap dicoba."
            )
        }

        fun finishQueued(message: String, httpCode: Int): ServerIngestResponse {
            OfflineQueue.recordNotification(
                context = context,
                pkg = pkg,
                amount = extractedAmount,
                status = if (enqueueFailed) "DELIVERY_FAILED" else "QUEUED",
                snippet = sanitizedPayload,
                sourceName = appName,
                reference = transactionRef,
                eventKey = idempotencyKey,
                timestampMs = timestampMs
            )
            return ServerIngestResponse(
                httpCode, false, false,
                if (enqueueFailed) "DELIVERY_FAILED" else "QUEUED",
                false, "", extractedAmount, "", correlationId, message
            )
        }

        if (base.isBlank()) {
            val msg = "URL Server Gateway belum dikonfigurasi; transaksi tersimpan di antrean."
            NotificationDiagnostics.recordFailed(
                context, pkg, appName,
                NotificationDiagnostics.FilterReason.DELIVERY_FAILED, correlationId, msg
            )
            return finishQueued(msg, 0)
        }

        if (license.isBlank()) {
            val msg = "API Key kosong; transaksi tersimpan di antrean tanpa pemilik key."
            NotificationDiagnostics.recordFiltered(
                context, pkg, appName, NotificationDiagnostics.FilterReason.API_KEY_MISSING, msg
            )
            return finishQueued(msg, 401)
        }

        val deviceId = DeviceManager.getDeviceId(context)
        var lastResponse = ServerIngestResponse(
            -1, false, false, "DELIVERY_FAILED", false, "", 0L, "", correlationId, "Belum terkirim"
        )

        val attempts = 1 + RETRY_DELAYS_MS.size
        for (attempt in 1..attempts) {
            // Key diganti di tengah jalan: berhenti, item tetap
            // milik key lama dan tidak terkirim memakai key baru.
            if (QueueIdentity.keyHash(Prefs.getLicense(context)) != keyHash) {
                return finishQueued(
                    "API key diganti; transaksi tetap di antrean milik key sebelumnya.",
                    lastResponse.httpCode
                )
            }
            lastResponse = executeSinglePost(
                context = context,
                baseUrl = base,
                apiKey = license,
                deviceId = deviceId,
                pkg = pkg,
                appName = appName,
                amount = extractedAmount,
                transactionRef = transactionRef,
                payload = sanitizedPayload,
                correlationId = correlationId,
                idempotencyKey = idempotencyKey,
                timestampMs = timestampMs
            )

            if (lastResponse.saved || lastResponse.isAuthFailure ||
                lastResponse.isPermanentBadRequest || lastResponse.isRateLimited
            ) {
                break
            }

            if (attempt <= RETRY_DELAYS_MS.size) {
                try {
                    Thread.sleep(RETRY_DELAYS_MS[attempt - 1])
                } catch (_: InterruptedException) {
                    break
                }
            }
        }

        val parsedRef = lastResponse.invoiceRef.ifBlank { transactionRef }
            .ifBlank { ModularPaymentParser.extractTransactionReference(sanitizedPayload) }

        if (lastResponse.saved) {
            if (!enqueueFailed) OfflineQueue.remove(context, queueId)
            Prefs.setSessionValid(context, true)
            if (lastResponse.status == "MATCHED") Prefs.incrementProcessedCount(context)
            OfflineQueue.recordNotification(
                context = context,
                pkg = pkg,
                amount = extractedAmount,
                status = lastResponse.status,
                snippet = sanitizedPayload,
                sourceName = appName,
                reference = parsedRef,
                eventKey = idempotencyKey,
                timestampMs = timestampMs
            )
            NotificationDiagnostics.recordSent(
                context = context,
                pkg = pkg,
                appName = appName,
                serverStatus = lastResponse.status,
                correlationId = correlationId,
                detail = "HTTP ${lastResponse.httpCode} | ${lastResponse.status}" +
                    if (lastResponse.invoiceRef.isNotBlank()) " | inv:${lastResponse.invoiceRef}" else ""
            )
        } else {
            if (lastResponse.isAuthFailure) {
                Prefs.setSessionValid(
                    context,
                    false,
                    "API Key ditolak server (HTTP ${lastResponse.httpCode}). Ganti API Key di Pengaturan."
                )
            }
            if (!enqueueFailed) {
                when {
                    lastResponse.isPermanentBadRequest -> OfflineQueue.updateStatus(
                        context, queueId, "FAILED_PERMANENT",
                        "HTTP ${lastResponse.httpCode}: ${lastResponse.message}"
                    )
                    lastResponse.isRateLimited -> OfflineQueue.incrementRetry(
                        context, queueId, 0,
                        "HTTP 429: ${lastResponse.message}",
                        nextRetryAt = System.currentTimeMillis() +
                            lastResponse.retryAfterMs.coerceAtLeast(60_000L),
                        status = "QUEUED"
                    )
                    lastResponse.isAuthFailure -> OfflineQueue.incrementRetry(
                        context, queueId, 0,
                        "HTTP ${lastResponse.httpCode}: ${lastResponse.message}",
                        nextRetryAt = System.currentTimeMillis() + 5L * 60_000L,
                        status = "QUEUED"
                    )
                    else -> OfflineQueue.incrementRetry(
                        context, queueId, 0,
                        "HTTP ${lastResponse.httpCode}: ${lastResponse.message}",
                        nextRetryAt = System.currentTimeMillis() +
                            QueueIdentity.backoffMs(0, queueId),
                        status = "FAILED"
                    )
                }
                QueueSyncWorker.enqueue(context)
            }
            OfflineQueue.recordNotification(
                context = context,
                pkg = pkg,
                amount = extractedAmount,
                status = when {
                    enqueueFailed -> "DELIVERY_FAILED"
                    lastResponse.isPermanentBadRequest -> "DELIVERY_FAILED"
                    else -> "QUEUED"
                },
                snippet = sanitizedPayload,
                sourceName = appName,
                reference = parsedRef,
                eventKey = idempotencyKey,
                timestampMs = timestampMs
            )
            NotificationDiagnostics.recordFailed(
                context = context,
                pkg = pkg,
                appName = appName,
                reasonCode = NotificationDiagnostics.FilterReason.DELIVERY_FAILED,
                correlationId = correlationId,
                errorDetail = "HTTP ${lastResponse.httpCode}: ${lastResponse.message}"
            )
        }

        return lastResponse
    }

    /**
     * Menguras antrean offline secara eksklusif. Hanya item milik
     * key aktif yang dikirim; item key lain / pemilik tidak diketahui
     * tetap tersimpan dan dilaporkan jumlahnya. Item gagal diberi
     * backoff per item dan dilewati, jadi satu item rusak tidak
     * menghalangi pembayaran sesudahnya. [force] untuk kirim manual
     * mengabaikan jadwal backoff (tetap hanya milik key aktif).
     */
    fun flushPendingQueue(
        context: Context,
        limit: Int = 25,
        force: Boolean = false
    ): FlushSummary {
        if (!isFlushingQueue.compareAndSet(false, true)) {
            return FlushSummary(0, 0, false, false, 0, "Sinkronisasi antrean sedang berjalan")
        }

        try {
            val base = normalizeBaseUrl(Prefs.getBaseUrl(context))
            val activeKey = Prefs.getLicense(context)
            val activeHash = QueueIdentity.keyHash(activeKey)
            val otherKeyCount = OfflineQueue.countOtherKey(context, activeHash)
            val deadLetterCount = OfflineQueue.countDeadLetter(context)

            if (base.isBlank() || activeKey.isBlank()) {
                val msg = if (base.isBlank()) "URL Server belum diatur" else "API Key belum diisi"
                return FlushSummary(
                    0, 0, activeKey.isBlank(), base.isBlank(),
                    if (base.isBlank()) -1 else 401, msg,
                    otherKeyCount, deadLetterCount
                )
            }

            val deviceId = DeviceManager.getDeviceId(context)
            var attempted = 0
            var savedCount = 0
            var pausedAuth = false
            var pausedNet = false
            var lastCode = 200
            var lastMsg = "Antrean kosong"
            var consecutiveNetFailures = 0
            val maxTotal = maxOf(limit, 200)

            batchLoop@ while (attempted < maxTotal) {
                val pendingList = OfflineQueue.getPending(
                    context, limit = limit, keyHash = activeHash, force = force
                )
                if (pendingList.isEmpty()) break

                for (item in pendingList) {
                    if (attempted >= maxTotal) break@batchLoop
                    // Key berubah di tengah flush: berhenti total.
                    if (QueueIdentity.keyHash(Prefs.getLicense(context)) != activeHash) {
                        lastMsg = "API key diganti saat sinkronisasi; antrean key lama ditahan."
                        break@batchLoop
                    }
                    attempted++

                    if (item.decryptFailed || item.payload.isBlank()) {
                        OfflineQueue.updateStatus(
                            context, item.id, "DECRYPT_FAILED",
                            "Payload antrean gagal didekripsi; tidak dikirim kosong ke server."
                        )
                        NotificationDiagnostics.recordFailed(
                            context, item.pkg, item.pkg,
                            NotificationDiagnostics.FilterReason.DELIVERY_FAILED,
                            item.correlationId,
                            "Payload antrean gagal didekripsi (item ${item.id})."
                        )
                        continue
                    }

                    OfflineQueue.claimForSending(context, item.id)
                    val corrId = item.correlationId.ifBlank { "sync_" + UUID.randomUUID().toString() }
                    val idempKey = item.idempotencyKey.ifBlank { "sync_${item.id}_${item.createdAt}" }
                    val appName = WhitelistManager.resolveAppName(context, item.pkg)
                    val amount = if (item.amount > 0L) item.amount
                        else ModularPaymentParser.extractAmountDefault(item.payload)
                    val parsedRef = item.reference.ifBlank {
                        ModularPaymentParser.extractTransactionReference(item.payload)
                    }
                    val eventTime = if (item.notificationTime > 0L) item.notificationTime
                        else item.createdAt

                    val resp = executeSinglePost(
                        context = context,
                        baseUrl = base,
                        apiKey = activeKey,
                        deviceId = deviceId,
                        pkg = item.pkg,
                        appName = appName,
                        amount = amount,
                        transactionRef = parsedRef,
                        payload = item.payload,
                        correlationId = corrId,
                        idempotencyKey = idempKey,
                        timestampMs = eventTime
                    )

                    lastCode = resp.httpCode
                    lastMsg = resp.message

                    when {
                        resp.saved -> {
                            OfflineQueue.remove(context, item.id)
                            savedCount++
                            consecutiveNetFailures = 0
                            Prefs.setSessionValid(context, true)
                            if (resp.status == "MATCHED") {
                                Prefs.incrementProcessedCount(context)
                            }
                            OfflineQueue.recordNotification(
                                context = context,
                                pkg = item.pkg,
                                amount = amount,
                                status = resp.status,
                                snippet = item.payload,
                                sourceName = appName,
                                reference = resp.invoiceRef.ifBlank { parsedRef },
                                eventKey = idempKey,
                                timestampMs = eventTime
                            )
                            NotificationDiagnostics.recordSent(
                                context = context,
                                pkg = item.pkg,
                                appName = appName,
                                serverStatus = resp.status,
                                correlationId = corrId,
                                detail = "Offline sync OK (${resp.httpCode}, ${resp.status})"
                            )
                        }
                        resp.isPermanentBadRequest -> {
                            // Dead-letter terlihat; lanjut ke item berikutnya.
                            OfflineQueue.updateStatus(
                                context, item.id, "FAILED_PERMANENT",
                                "HTTP ${resp.httpCode}: ${resp.message}"
                            )
                            OfflineQueue.recordNotification(
                                context = context,
                                pkg = item.pkg,
                                amount = amount,
                                status = "DELIVERY_FAILED",
                                snippet = item.payload,
                                sourceName = appName,
                                reference = parsedRef,
                                eventKey = idempKey,
                                timestampMs = eventTime
                            )
                            NotificationDiagnostics.recordFailed(
                                context, item.pkg, appName,
                                NotificationDiagnostics.FilterReason.DELIVERY_FAILED, corrId,
                                "Permanent ${resp.httpCode}: ${resp.message}"
                            )
                        }
                        resp.isAuthFailure -> {
                            pausedAuth = true
                            Prefs.setSessionValid(
                                context,
                                false,
                                "API Key ditolak saat sinkronisasi antrean (HTTP ${resp.httpCode}). Ganti API Key di Pengaturan."
                            )
                            OfflineQueue.incrementRetry(
                                context, item.id, item.retryCount,
                                "HTTP ${resp.httpCode}: ${resp.message}",
                                nextRetryAt = System.currentTimeMillis() + 5L * 60_000L,
                                status = "QUEUED"
                            )
                            NotificationDiagnostics.recordFailed(
                                context, item.pkg, appName,
                                NotificationDiagnostics.FilterReason.DELIVERY_FAILED, corrId,
                                "HTTP ${resp.httpCode} Auth gagal (key ${Prefs.maskLicenseKey(activeKey)})"
                            )
                            break@batchLoop
                        }
                        resp.isRateLimited -> {
                            pausedNet = true
                            OfflineQueue.incrementRetry(
                                context, item.id, item.retryCount,
                                "HTTP 429: ${resp.message}",
                                nextRetryAt = System.currentTimeMillis() +
                                    resp.retryAfterMs.coerceAtLeast(60_000L),
                                status = "QUEUED"
                            )
                            break@batchLoop
                        }
                        else -> {
                            // Backoff per item lalu lanjut; berhenti
                            // setelah 3 kegagalan jaringan beruntun
                            // agar server down tidak membakar baterai.
                            OfflineQueue.incrementRetry(
                                context, item.id, item.retryCount,
                                "HTTP ${resp.httpCode}: ${resp.message}",
                                nextRetryAt = System.currentTimeMillis() +
                                    QueueIdentity.backoffMs(item.retryCount, item.id),
                                status = "FAILED"
                            )
                            NotificationDiagnostics.recordFailed(
                                context, item.pkg, appName,
                                NotificationDiagnostics.FilterReason.DELIVERY_FAILED, corrId,
                                "Antrean ditahan (HTTP ${resp.httpCode}): ${resp.message}"
                            )
                            consecutiveNetFailures++
                            if (consecutiveNetFailures >= 3) {
                                pausedNet = true
                                break@batchLoop
                            }
                        }
                    }
                }
                // Satu batch force bisa mengulang item yang sama bila
                // semua gagal jaringan; backoff sudah dicatat, berhenti.
                if (force) break
            }

            if (attempted > 0) {
                val summaryMsg = when {
                    savedCount == attempted -> "Semua antrean tersimpan ($savedCount)"
                    pausedAuth -> "$savedCount/$attempted terkirim · Terhenti: API Key ditolak (401)"
                    else -> "$savedCount/$attempted tersimpan: $lastMsg"
                }
                OfflineQueue.recordSync(
                    context = context,
                    batchCount = attempted,
                    successCount = savedCount,
                    statusCode = lastCode,
                    message = summaryMsg
                )
            }

            return FlushSummary(
                attempted, savedCount, pausedAuth, pausedNet, lastCode, lastMsg,
                OfflineQueue.countOtherKey(context, activeHash),
                OfflineQueue.countDeadLetter(context)
            )
        } finally {
            isFlushingQueue.set(false)
        }
    }

    private fun executeSinglePost(
        context: Context,
        baseUrl: String,
        apiKey: String,
        deviceId: String,
        pkg: String,
        appName: String,
        amount: Long,
        transactionRef: String,
        payload: String,
        correlationId: String,
        idempotencyKey: String,
        timestampMs: Long
    ): ServerIngestResponse {
        val jsonBody = JSONObject().apply {
            put("text", payload)
            put("source", pkg)
            if (appName.isNotBlank()) put("app_name", appName)
            if (amount > 0L) put("amount", amount)
            if (transactionRef.isNotBlank()) put("reference", transactionRef)
            put("device_id", deviceId)
            put("correlation_id", correlationId)
            put("idempotency_key", idempotencyKey)
            put("timestamp", timestampMs)
        }

        return try {
            val req = Request.Builder()
                .url("$baseUrl/api/public/ingest/notification")
                .post(jsonBody.toString().toRequestBody(JSON_MEDIA_TYPE))
                .header("Authorization", "Bearer $apiKey")
                .header("X-License-Key", apiKey)
                .header("X-Correlation-Id", correlationId)
                .header("X-Device-Id", deviceId)
                .header("X-Idempotency-Key", idempotencyKey)
                .header("Content-Type", "application/json")
                .header("Connection", "Keep-Alive")
                .build()

            ApiClient.client.newCall(req).execute().use { response ->
                NotificationDiagnostics.setServerReachable(context, response.code < 500)
                val body = readBodyBounded(response)
                val parsed = DeliveryResponseParser.parseIngestResponse(
                    response.code, body, correlationId
                )
                val retryAfterSec = response.header("Retry-After")?.toLongOrNull() ?: 0L
                if (retryAfterSec > 0L) {
                    parsed.copy(retryAfterMs = retryAfterSec.coerceAtMost(3600L) * 1000L)
                } else {
                    parsed
                }
            }
        } catch (e: Exception) {
            NotificationDiagnostics.setServerReachable(context, false, e.message ?: "Network error")
            DeliveryResponseParser.parseIngestResponse(
                httpCode = -1,
                responseBody = e.message ?: "Network error",
                fallbackCorrelationId = correlationId
            )
        }
    }

    /** Baca body respons maksimum 64 KB agar respons raksasa tidak memenuhi memori. */
    private fun readBodyBounded(response: okhttp3.Response): String {
        val body = response.body ?: return ""
        return try {
            val source = body.source()
            source.request(64L * 1024L)
            val buffer = source.buffer
            val size = minOf(buffer.size, 64L * 1024L)
            buffer.readUtf8(size)
        } catch (_: Exception) {
            ""
        }
    }

    /**
     * Heartbeat perangkat ke server (API key yang sama dengan ingest):
     * nama/model, versi APK, izin notifikasi, jumlah aplikasi
     * dipantau, dan antrean menunggu terkirim. Dipanggil berkala
     * oleh HeartbeatWorker, saat app dibuka, dan saat status berubah.
     * Panggilan non-paksa dibatasi paling sering semenit sekali
     * supaya membuka app berulang tidak membanjiri server.
     */
    fun sendHeartbeat(context: Context, force: Boolean = false) {
        val license = Prefs.getLicense(context)
        val base = normalizeBaseUrl(Prefs.getBaseUrl(context))
        if (license.isBlank() || base.isBlank()) return
        if (!force) {
            val lastMs = Prefs.getLastHeartbeatMs(context)
            if (lastMs > 0 && System.currentTimeMillis() - lastMs < 60_000) return
        }

        thread {
            try {
                val (batteryPct, isCharging) = DeviceManager.getBatteryInfo(context)
                val deviceId = DeviceManager.getDeviceId(context)
                val networkType = DeviceManager.getNetworkType(context)
                val appVersion = DeviceManager.getAppVersion(context)
                val corrId = "hb_" + UUID.randomUUID().toString()

                val json = JSONObject().apply {
                    put("source", "HEARTBEAT")
                    put("text", "PING")
                    put("battery", batteryPct)
                    put("charging", isCharging)
                    put("network", networkType)
                    put("device_id", deviceId)
                    put("correlation_id", corrId)
                    DeviceManager.putDeviceTelemetry(context, this)
                }

                val req = Request.Builder()
                    .url("$base/api/public/ingest/notification")
                    .post(json.toString().toRequestBody(JSON_MEDIA_TYPE))
                    .header("Authorization", "Bearer $license")
                    .header("X-License-Key", license)
                    .header("X-Correlation-Id", corrId)
                    .header("X-Device-Id", deviceId)
                    .header("Content-Type", "application/json")
                    .header("User-Agent", "Falyzx-Forwarder/$appVersion")
                    .header("Connection", "Keep-Alive")
                    .build()

                ApiClient.client.newCall(req).execute().use { res ->
                    val body = res.body?.string() ?: ""
                    // Status perangkat dari server (tercatat / belum
                    // tercatat / diputuskan dari dashboard) disimpan
                    // untuk tampilan sinkronisasi. Perangkat yang
                    // diputuskan tidak menghapus antrean atau
                    // kredensial lokal; sesi ditandai tidak valid
                    // dengan pesan jelas dari server.
                    val deviceStatus = DeviceManager.applyDeviceStatus(context, res.code, body)
                    if (deviceStatus == "revoked") {
                        // Pesan sesi sudah diisi applyDeviceStatus.
                    } else if (res.code == 401 || res.code == 403) {
                        Prefs.setSessionValid(context, false, "API Key tidak valid saat heartbeat (HTTP ${res.code}).")
                    } else if (res.isSuccessful) {
                        Prefs.setSessionValid(context, true)
                        if (deviceStatus.isBlank()) {
                            // Server lama: heartbeat diterima, status
                            // pencatatan perangkat tidak diketahui.
                            Prefs.setLastHeartbeat(
                                context,
                                System.currentTimeMillis(),
                                "not_recorded"
                            )
                        }
                    }
                }
            } catch (_: Exception) {}
        }
    }
}
