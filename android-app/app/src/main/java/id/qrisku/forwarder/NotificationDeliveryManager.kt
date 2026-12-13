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
    val storeName: String = ""
) {
    val isAuthFailure: Boolean get() = httpCode == 401 || httpCode == 403
    val isPermanentBadRequest: Boolean get() = httpCode == 400 || httpCode == 422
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
    val lastMessage: String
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
                httpCode in 500..599 -> "Server mengalami gangguan internal (HTTP $httpCode). Periksa konfigurasi SUPABASE_SERVICE_ROLE_KEY & deployment server."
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

        // Kritis: HTTP 200 TIDAK berarti MATCHED. Validasi field saved dan status sebenarnya.
        val isSaved = json.optBoolean("saved", false) || eventId.isNotEmpty()
        val resolvedStatus = when {
            rawStatus == "DELIVERY_FAILED" -> "DELIVERY_FAILED"
            !isSaved && rawStatus.isEmpty() -> "DELIVERY_FAILED"
            matched || rawStatus == "MATCHED" -> "MATCHED"
            rawStatus == "NEEDS_VERIFICATION" || rawStatus == "NEEDS_REVIEW" -> "NEEDS_VERIFICATION"
            rawStatus == "UNMATCHED" -> "UNMATCHED"
            rawStatus == "EVENT_RECEIVED" -> "EVENT_RECEIVED"
            else -> "EVENT_RECEIVED"
        }

        return ServerIngestResponse(
            httpCode = httpCode,
            ok = ok,
            saved = isSaved && resolvedStatus != "DELIVERY_FAILED",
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
     * Mengirim notifikasi pembayaran ke backend menggunakan API Key terbaru dari Prefs.
     * Menjamin antrean offline menyimpan event bila gagal, dan menghapusnya hanya setelah tersimpan permanen.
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

        if (base.isBlank()) {
            val msg = "URL Server Gateway belum dikonfigurasi."
            NotificationDiagnostics.recordFailed(
                context, pkg, appName, NotificationDiagnostics.FilterReason.DELIVERY_FAILED, correlationId, msg
            )
            return ServerIngestResponse(0, false, false, "DELIVERY_FAILED", false, "", 0L, "", correlationId, msg)
        }

        if (license.isBlank()) {
            val msg = "API Key kosong atau gagal didekripsi."
            OfflineQueue.enqueue(context, "", pkg, sanitizedPayload, idempotencyKey, correlationId, msg, "QUEUED")
            NotificationDiagnostics.recordFiltered(
                context, pkg, appName, NotificationDiagnostics.FilterReason.API_KEY_MISSING, msg
            )
            return ServerIngestResponse(401, false, false, "DELIVERY_FAILED", false, "", 0L, "", correlationId, msg)
        }

        val deviceId = DeviceManager.getDeviceId(context)
        var lastResponse = ServerIngestResponse(
            -1, false, false, "DELIVERY_FAILED", false, "", 0L, "", correlationId, "Belum terkirim"
        )

        val attempts = 1 + RETRY_DELAYS_MS.size
        for (attempt in 1..attempts) {
            val currentLicense = Prefs.getLicense(context).ifBlank { license }
            lastResponse = executeSinglePost(
                context = context,
                baseUrl = base,
                apiKey = currentLicense,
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

            if (lastResponse.saved || lastResponse.isAuthFailure || lastResponse.isPermanentBadRequest) {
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

        val parsedRef = lastResponse.invoiceRef.ifBlank {
            ModularPaymentParser.extractTransactionReference(sanitizedPayload)
        }

        if (lastResponse.saved) {
            Prefs.setSessionValid(context, true)
            Prefs.incrementProcessedCount(context)
            OfflineQueue.recordNotification(
                context = context,
                pkg = pkg,
                amount = extractedAmount,
                status = lastResponse.status,
                snippet = sanitizedPayload,
                sourceName = appName,
                reference = parsedRef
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

            if (!lastResponse.isPermanentBadRequest) {
                OfflineQueue.enqueue(
                    context = context,
                    license = Prefs.getLicense(context),
                    pkg = pkg,
                    payload = sanitizedPayload,
                    idempotencyKey = idempotencyKey,
                    correlationId = correlationId,
                    lastError = lastResponse.message,
                    status = "QUEUED"
                )
                QueueSyncWorker.enqueue(context)
            }

            OfflineQueue.recordNotification(
                context = context,
                pkg = pkg,
                amount = extractedAmount,
                status = "DELIVERY_FAILED",
                snippet = sanitizedPayload,
                sourceName = appName,
                reference = parsedRef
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
     * Menguras antrean offline SQLite secara eksklusif (thread-safe, tanpa duplikasi antara Listener & Worker).
     * Selalu menggunakan API Key terbaru dari Prefs.getLicense(context).
     */
    fun flushPendingQueue(context: Context, limit: Int = 25): FlushSummary {
        if (!isFlushingQueue.compareAndSet(false, true)) {
            return FlushSummary(0, 0, false, false, 0, "Sinkronisasi antrean sedang berjalan")
        }

        try {
            val pendingList = OfflineQueue.getPending(context, limit = limit)
            if (pendingList.isEmpty()) {
                return FlushSummary(0, 0, false, false, 200, "Antrean kosong")
            }

            val base = normalizeBaseUrl(Prefs.getBaseUrl(context))
            val latestApiKey = Prefs.getLicense(context)

            if (base.isBlank()) {
                return FlushSummary(pendingList.size, 0, false, true, -1, "URL Server belum diatur")
            }
            if (latestApiKey.isBlank()) {
                return FlushSummary(pendingList.size, 0, true, false, 401, "API Key belum diisi")
            }

            val deviceId = DeviceManager.getDeviceId(context)
            var savedCount = 0
            var pausedAuth = false
            var pausedNet = false
            var lastCode = 200
            var lastMsg = ""

            for (item in pendingList) {
                // Re-read API Key terbaru pada setiap item jika key baru saja diganti di tengah proses
                val activeKey = Prefs.getLicense(context).ifBlank { item.license }
                val corrId = item.correlationId.ifBlank { "sync_" + UUID.randomUUID().toString() }
                val idempKey = item.idempotencyKey.ifBlank { "sync_${item.id}_${item.createdAt}" }
                val appName = WhitelistManager.resolveAppName(context, item.pkg)
                val parsedAmount = ModularPaymentParser.extractAmountDefault(item.payload)
                val parsedRef = ModularPaymentParser.extractTransactionReference(item.payload)

                val resp = executeSinglePost(
                    context = context,
                    baseUrl = base,
                    apiKey = activeKey,
                    deviceId = deviceId,
                    pkg = item.pkg,
                    appName = appName,
                    amount = parsedAmount,
                    transactionRef = parsedRef,
                    payload = item.payload,
                    correlationId = corrId,
                    idempotencyKey = idempKey,
                    timestampMs = item.createdAt
                )

                lastCode = resp.httpCode
                lastMsg = resp.message

                if (resp.saved) {
                    // Hapus lokal HANYA setelah server mengonfirmasi penyimpanan permanen
                    OfflineQueue.remove(context, item.id)
                    savedCount++
                    Prefs.setSessionValid(context, true)
                    Prefs.incrementProcessedCount(context)

                    val amount = ModularPaymentParser.extractAmountDefault(item.payload)
                    val effectiveRef = resp.invoiceRef.ifBlank { parsedRef }
                    OfflineQueue.recordNotification(
                        context = context,
                        pkg = item.pkg,
                        amount = amount,
                        status = resp.status,
                        snippet = item.payload,
                        sourceName = appName,
                        reference = effectiveRef
                    )
                    NotificationDiagnostics.recordSent(
                        context = context,
                        pkg = item.pkg,
                        appName = appName,
                        serverStatus = resp.status,
                        correlationId = corrId,
                        detail = "Offline sync OK (${resp.httpCode}, ${resp.status})"
                    )
                } else if (resp.isPermanentBadRequest) {
                    OfflineQueue.updateStatus(context, item.id, "FAILED_PERMANENT", "HTTP ${resp.httpCode}: ${resp.message}")
                    NotificationDiagnostics.recordFailed(
                        context, item.pkg, appName,
                        NotificationDiagnostics.FilterReason.DELIVERY_FAILED, corrId,
                        "Permanent 4xx (${resp.httpCode}): ${resp.message}"
                    )
                } else if (resp.isAuthFailure) {
                    // JANGAN hapus item antrean! Tandai sesi invalid agar user dapat ganti API key.
                    pausedAuth = true
                    Prefs.setSessionValid(
                        context,
                        false,
                        "API Key ditolak saat sinkronisasi antrean (HTTP ${resp.httpCode}). Ganti API Key di Pengaturan."
                    )
                    OfflineQueue.incrementRetry(context, item.id, item.retryCount, "HTTP ${resp.httpCode}: ${resp.message}")
                    NotificationDiagnostics.recordFailed(
                        context, item.pkg, appName,
                        NotificationDiagnostics.FilterReason.DELIVERY_FAILED, corrId,
                        "HTTP ${resp.httpCode} Auth gagal (key ${Prefs.maskLicenseKey(activeKey)})"
                    )
                    break
                } else {
                    pausedNet = true
                    OfflineQueue.incrementRetry(context, item.id, item.retryCount, "HTTP ${resp.httpCode}: ${resp.message}")
                    NotificationDiagnostics.recordFailed(
                        context, item.pkg, appName,
                        NotificationDiagnostics.FilterReason.DELIVERY_FAILED, corrId,
                        "Antrean ditahan (HTTP ${resp.httpCode}): ${resp.message}"
                    )
                    break
                }
            }

            if (savedCount > 0 || pendingList.isNotEmpty()) {
                val summaryMsg = when {
                    savedCount == pendingList.size -> "Semua antrean tersimpan ($savedCount)"
                    pausedAuth -> "$savedCount/${pendingList.size} terkirim · Terhenti: API Key ditolak (401)"
                    else -> "$savedCount/${pendingList.size} tersimpan: $lastMsg"
                }
                OfflineQueue.recordSync(
                    context = context,
                    batchCount = pendingList.size,
                    successCount = savedCount,
                    statusCode = lastCode,
                    message = summaryMsg
                )
            }

            return FlushSummary(pendingList.size, savedCount, pausedAuth, pausedNet, lastCode, lastMsg)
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
                NotificationDiagnostics.setServerReachable(context, true)
                val body = response.body?.string() ?: ""
                DeliveryResponseParser.parseIngestResponse(response.code, body, correlationId)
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
