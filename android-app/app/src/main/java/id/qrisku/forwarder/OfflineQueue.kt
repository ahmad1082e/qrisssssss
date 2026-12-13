package id.qrisku.forwarder

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.util.Log
import java.nio.charset.StandardCharsets
import java.security.MessageDigest

/**
 * Model mutasi transaksi yang tertunda saat HP kasir offline atau server gagal menyimpan.
 * Status antrean: QUEUED, SENDING, FAILED, FAILED_PERMANENT
 * (Item yang belum berhasil disimpan secara permanen di server TIDAK pernah dihapus otomatis).
 */
data class PendingNotification(
    val id: Long,
    val createdAt: Long,
    val license: String,
    val pkg: String,
    val payload: String,
    val retryCount: Int,
    val idempotencyKey: String = "",
    val correlationId: String = "",
    val lastError: String = "",
    val status: String = "QUEUED",
    /** Awalan hash key pemilik item; kosong = pemilik tidak diketahui (data lama). */
    val keyHash: String = "",
    val merchantId: String = "",
    val amount: Long = 0L,
    val reference: String = "",
    val notificationTime: Long = 0L,
    val nextRetryAt: Long = 0L,
    /** Payload tersimpan ada tetapi gagal didekripsi; jangan kirim kosong. */
    val decryptFailed: Boolean = false
)

/**
 * Model riwayat mutasi notifikasi yang diterima oleh Forwarder.
 * Status: MATCHED, NEEDS_VERIFICATION, UNMATCHED, EVENT_RECEIVED, DELIVERY_FAILED, QUEUED, IGNORED
 */
data class NotificationHistoryItem(
    val id: Long,
    val timestamp: Long,
    val pkg: String,
    val amount: Long,
    val status: String,
    val snippet: String,
    val sourceName: String,
    val reference: String = ""
)

/**
 * Model riwayat sinkronisasi antrean offline ke server.
 */
data class SyncHistoryItem(
    val id: Long,
    val timestamp: Long,
    val batchCount: Int,
    val successCount: Int,
    val statusCode: Int,
    val message: String
)

/**
 * Model riwayat event diagnostik non-sensitif (tanpa isi OTP/PIN/pesan rahasia mentah).
 */
data class DiagnosticEventItem(
    val id: Long,
    val timestamp: Long,
    val packageName: String,
    val appName: String,
    val outcome: String,
    val reasonCode: String,
    val detail: String,
    val correlationId: String
)

/**
 * Model ringkasan performa finansial dan sinkronisasi hari ini.
 */
data class TodayMetricsBreakdown(
    /** Jumlah transaksi MATCHED (lunas) hari ini. */
    val totalToday: Int,
    val successToday: Int,
    val pendingCount: Int,
    val failedToday: Int,
    /** Total nominal MATCHED hari ini; status lain tidak dihitung. */
    val matchedAmountToday: Long = 0L
)

class OfflineQueueHelper(context: Context) :
    SQLiteOpenHelper(context, "factqris_forwarder.db", null, 8) {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS pending_notifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at INTEGER NOT NULL,
                license TEXT NOT NULL,
                pkg TEXT NOT NULL,
                payload TEXT NOT NULL,
                retry_count INTEGER NOT NULL DEFAULT 0,
                idempotency_key TEXT,
                correlation_id TEXT,
                last_error TEXT,
                status TEXT NOT NULL DEFAULT 'QUEUED',
                key_hash TEXT NOT NULL DEFAULT '',
                merchant_id TEXT NOT NULL DEFAULT '',
                amount INTEGER NOT NULL DEFAULT 0,
                reference TEXT NOT NULL DEFAULT '',
                notification_time INTEGER NOT NULL DEFAULT 0,
                next_retry_at INTEGER NOT NULL DEFAULT 0
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS notification_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp INTEGER NOT NULL,
                pkg TEXT NOT NULL,
                amount INTEGER NOT NULL DEFAULT 0,
                status TEXT NOT NULL,
                snippet TEXT NOT NULL,
                source_name TEXT NOT NULL,
                reference TEXT NOT NULL DEFAULT '',
                event_key TEXT NOT NULL DEFAULT ''
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS sync_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp INTEGER NOT NULL,
                batch_count INTEGER NOT NULL,
                success_count INTEGER NOT NULL,
                status_code INTEGER NOT NULL,
                message TEXT NOT NULL
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS diagnostic_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp INTEGER NOT NULL,
                package_name TEXT NOT NULL,
                app_name TEXT NOT NULL,
                outcome TEXT NOT NULL,
                reason_code TEXT NOT NULL,
                detail TEXT NOT NULL,
                correlation_id TEXT NOT NULL DEFAULT ''
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS notification_dedup (
                dedup_hash TEXT PRIMARY KEY,
                created_at INTEGER NOT NULL
            )
            """.trimIndent()
        )

        db.execSQL("CREATE INDEX IF NOT EXISTS idx_pending_created ON pending_notifications(created_at ASC)")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_history_time ON notification_history(timestamp DESC)")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_sync_time ON sync_history(timestamp DESC)")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_diag_time ON diagnostic_events(timestamp DESC)")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_dedup_created ON notification_dedup(created_at ASC)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 2) {
            db.execSQL(
                """
                CREATE TABLE IF NOT EXISTS notification_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp INTEGER NOT NULL,
                    pkg TEXT NOT NULL,
                    amount INTEGER NOT NULL DEFAULT 0,
                    status TEXT NOT NULL,
                    snippet TEXT NOT NULL,
                    source_name TEXT NOT NULL,
                    reference TEXT NOT NULL DEFAULT ''
                )
                """.trimIndent()
            )
            db.execSQL(
                """
                CREATE TABLE IF NOT EXISTS sync_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp INTEGER NOT NULL,
                    batch_count INTEGER NOT NULL,
                    success_count INTEGER NOT NULL,
                    status_code INTEGER NOT NULL,
                    message TEXT NOT NULL
                )
                """.trimIndent()
            )
            try {
                db.execSQL("ALTER TABLE pending_notifications ADD COLUMN idempotency_key TEXT")
                db.execSQL("ALTER TABLE pending_notifications ADD COLUMN last_error TEXT")
            } catch (_: Exception) {}
        }
        if (oldVersion < 3) {
            try {
                db.execSQL("ALTER TABLE pending_notifications ADD COLUMN correlation_id TEXT")
            } catch (_: Exception) {}
            try {
                db.execSQL("ALTER TABLE pending_notifications ADD COLUMN status TEXT NOT NULL DEFAULT 'QUEUED'")
            } catch (_: Exception) {}
        }
        if (oldVersion < 4) {
            db.execSQL(
                """
                CREATE TABLE IF NOT EXISTS diagnostic_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp INTEGER NOT NULL,
                    package_name TEXT NOT NULL,
                    app_name TEXT NOT NULL,
                    outcome TEXT NOT NULL,
                    reason_code TEXT NOT NULL,
                    detail TEXT NOT NULL,
                    correlation_id TEXT NOT NULL DEFAULT ''
                )
                """.trimIndent()
            )
            db.execSQL("CREATE INDEX IF NOT EXISTS idx_diag_time ON diagnostic_events(timestamp DESC)")
        }
        if (oldVersion < 5) {
            // Hapus plaintext API key yang mungkin tersisa di antrean versi lama tanpa menghapus mutasi
            try {
                db.execSQL("UPDATE pending_notifications SET license = '' WHERE license != ''")
            } catch (_: Exception) {}
        }
        if (oldVersion < 6) {
            try {
                db.execSQL("ALTER TABLE notification_history ADD COLUMN reference TEXT NOT NULL DEFAULT ''")
            } catch (_: Exception) {}
        }
        if (oldVersion < 7) {
            db.execSQL(
                """
                CREATE TABLE IF NOT EXISTS notification_dedup (
                    dedup_hash TEXT PRIMARY KEY,
                    created_at INTEGER NOT NULL
                )
                """.trimIndent()
            )
            db.execSQL("CREATE INDEX IF NOT EXISTS idx_dedup_created ON notification_dedup(created_at ASC)")
        }
        if (oldVersion < 8) {
            // v8: ikat antrean ke key/merchant pemiliknya, simpan
            // nominal/referensi/waktu notifikasi, jadwal retry per
            // item, dan kunci event riwayat agar satu pembayaran
            // hanya punya satu baris riwayat. Item lama key_hash-nya
            // kosong (pemilik tidak diketahui) dan tidak akan
            // terkirim otomatis memakai key siapa pun; item itu
            // tampil di daftar antrean untuk diputuskan manual.
            val alters = listOf(
                "ALTER TABLE pending_notifications ADD COLUMN key_hash TEXT NOT NULL DEFAULT ''",
                "ALTER TABLE pending_notifications ADD COLUMN merchant_id TEXT NOT NULL DEFAULT ''",
                "ALTER TABLE pending_notifications ADD COLUMN amount INTEGER NOT NULL DEFAULT 0",
                "ALTER TABLE pending_notifications ADD COLUMN reference TEXT NOT NULL DEFAULT ''",
                "ALTER TABLE pending_notifications ADD COLUMN notification_time INTEGER NOT NULL DEFAULT 0",
                "ALTER TABLE pending_notifications ADD COLUMN next_retry_at INTEGER NOT NULL DEFAULT 0",
                "ALTER TABLE notification_history ADD COLUMN event_key TEXT NOT NULL DEFAULT ''"
            )
            for (sql in alters) {
                try { db.execSQL(sql) } catch (_: Exception) {}
            }
            try {
                db.execSQL("CREATE INDEX IF NOT EXISTS idx_pending_key_due ON pending_notifications(key_hash, status, next_retry_at)")
                db.execSQL("CREATE INDEX IF NOT EXISTS idx_history_event_key ON notification_history(event_key)")
            } catch (_: Exception) {}
        }
    }

    override fun onDowngrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        // Kolom tambahan tidak mengganggu versi lama yang membaca
        // kolom berdasarkan nama; jangan crash dan jangan hapus data.
    }
}

/**
 * Antrean persisten offline dan riwayat transaksi berbasis SQLite lokal.
 * Item belum terkirim tidak dihapus otomatis: item gagal permanen dan
 * item milik key lain tetap tersimpan dan terlihat sampai pengguna
 * memutuskan mencoba lagi atau menghapusnya.
 */
object OfflineQueue {
    private var helper: OfflineQueueHelper? = null

    @Synchronized
    private fun getDb(context: Context): SQLiteDatabase {
        if (helper == null) {
            helper = OfflineQueueHelper(context.applicationContext)
        }
        return helper!!.writableDatabase
    }

    // ──────────────── ANTREAN PENDING OFFLINE ────────────────

    @Synchronized
    fun enqueue(
        context: Context,
        @Suppress("UNUSED_PARAMETER") license: String,
        pkg: String,
        payload: String,
        idempotencyKey: String = "",
        correlationId: String = "",
        lastError: String = "",
        status: String = "QUEUED",
        keyHash: String = "",
        merchantId: String = "",
        amount: Long = 0L,
        reference: String = "",
        notificationTime: Long = 0L
    ): Long {
        return try {
            val db = getDb(context)
            // Cegah duplikasi item identik dengan idempotency_key yang sama di antrean
            if (idempotencyKey.isNotBlank()) {
                val existingCursor = db.query(
                    "pending_notifications",
                    arrayOf("id"),
                    "idempotency_key = ?",
                    arrayOf(idempotencyKey),
                    null,
                    null,
                    null,
                    "1"
                )
                existingCursor.use { c ->
                    if (c.moveToFirst()) {
                        return c.getLong(0)
                    }
                }
            }

            val encryptedPayload = KeystoreManager.encrypt(payload)
            val cv = ContentValues().apply {
                put("created_at", System.currentTimeMillis())
                // Key mentah tidak disimpan di SQLite; hanya awalan
                // hash-nya untuk memastikan item hanya terkirim
                // memakai key pemiliknya.
                put("license", "")
                put("pkg", pkg)
                put("payload", encryptedPayload)
                put("retry_count", 0)
                put("idempotency_key", idempotencyKey)
                put("correlation_id", correlationId)
                put("last_error", lastError.take(200))
                put("status", status)
                put("key_hash", keyHash)
                put("merchant_id", merchantId)
                put("amount", amount)
                put("reference", reference.take(80))
                put("notification_time", notificationTime)
                put("next_retry_at", 0L)
            }
            db.insert("pending_notifications", null, cv)
        } catch (e: Exception) {
            Log.e("OfflineQueue", "Gagal enqueue notifikasi: ${e.javaClass.simpleName}")
            -1L
        }
    }

    private fun readPendingCursor(c: Cursor): List<PendingNotification> {
        val list = mutableListOf<PendingNotification>()
        fun idx(name: String) = c.getColumnIndex(name)
        val idIdx = c.getColumnIndexOrThrow("id")
        val caIdx = c.getColumnIndexOrThrow("created_at")
        val pkgIdx = c.getColumnIndexOrThrow("pkg")
        val payIdx = c.getColumnIndexOrThrow("payload")
        val retIdx = c.getColumnIndexOrThrow("retry_count")
        val idmIdx = idx("idempotency_key")
        val cidIdx = idx("correlation_id")
        val errIdx = idx("last_error")
        val stIdx = idx("status")
        val khIdx = idx("key_hash")
        val midIdx = idx("merchant_id")
        val amtIdx = idx("amount")
        val refIdx = idx("reference")
        val ntIdx = idx("notification_time")
        val nrIdx = idx("next_retry_at")

        while (c.moveToNext()) {
            val rawPayload = c.getString(payIdx) ?: ""
            val decryptedPayload = KeystoreManager.decrypt(rawPayload)
            list.add(
                PendingNotification(
                    id = c.getLong(idIdx),
                    createdAt = c.getLong(caIdx),
                    license = "",
                    pkg = c.getString(pkgIdx),
                    payload = decryptedPayload,
                    retryCount = c.getInt(retIdx),
                    idempotencyKey = if (idmIdx >= 0) (c.getString(idmIdx) ?: "") else "",
                    correlationId = if (cidIdx >= 0) (c.getString(cidIdx) ?: "") else "",
                    lastError = if (errIdx >= 0) (c.getString(errIdx) ?: "") else "",
                    status = if (stIdx >= 0) (c.getString(stIdx) ?: "QUEUED") else "QUEUED",
                    keyHash = if (khIdx >= 0) (c.getString(khIdx) ?: "") else "",
                    merchantId = if (midIdx >= 0) (c.getString(midIdx) ?: "") else "",
                    amount = if (amtIdx >= 0) c.getLong(amtIdx) else 0L,
                    reference = if (refIdx >= 0) (c.getString(refIdx) ?: "") else "",
                    notificationTime = if (ntIdx >= 0) c.getLong(ntIdx) else 0L,
                    nextRetryAt = if (nrIdx >= 0) c.getLong(nrIdx) else 0L,
                    decryptFailed = rawPayload.isNotBlank() && decryptedPayload.isBlank()
                )
            )
        }
        return list
    }

    /**
     * Item yang boleh dikirim sekarang: milik [keyHash] aktif dan
     * sudah waktunya dicoba lagi (atau [force] untuk kirim manual).
     * Item milik key lain / pemilik tidak diketahui tidak pernah
     * ikut terkirim memakai key aktif.
     */
    @Synchronized
    fun getPending(
        context: Context,
        limit: Int = 25,
        keyHash: String,
        force: Boolean = false,
        nowMs: Long = System.currentTimeMillis()
    ): List<PendingNotification> {
        return try {
            val db = getDb(context)
            val selection: String
            val args: Array<String>
            if (force) {
                selection = "status IN ('QUEUED', 'FAILED', 'SENDING') AND key_hash = ?"
                args = arrayOf(keyHash)
            } else {
                selection =
                    "status IN ('QUEUED', 'FAILED', 'SENDING') AND key_hash = ? AND next_retry_at <= ?"
                args = arrayOf(keyHash, nowMs.toString())
            }
            val cursor = db.query(
                "pending_notifications", null, selection, args,
                null, null, "next_retry_at ASC, id ASC", limit.toString()
            )
            cursor.use { c -> readPendingCursor(c) }
        } catch (_: Exception) {
            emptyList()
        }
    }

    /** Semua item belum terkirim untuk daftar perhatian pengguna. */
    @Synchronized
    fun getAttentionItems(context: Context, limit: Int = 50): List<PendingNotification> {
        return try {
            val db = getDb(context)
            val cursor = db.query(
                "pending_notifications", null,
                "status IN ('QUEUED', 'FAILED', 'SENDING', 'FAILED_PERMANENT', 'DECRYPT_FAILED')",
                null, null, null,
                "CASE WHEN status IN ('FAILED_PERMANENT', 'DECRYPT_FAILED') THEN 0 ELSE 1 END, id ASC",
                limit.toString()
            )
            cursor.use { c -> readPendingCursor(c) }
        } catch (_: Exception) {
            emptyList()
        }
    }

    @Synchronized
    fun updateStatus(context: Context, id: Long, status: String, lastError: String = "") {
        try {
            val db = getDb(context)
            val cv = ContentValues().apply {
                put("status", status)
                if (lastError.isNotEmpty()) {
                    put("last_error", lastError.take(200))
                }
            }
            db.update("pending_notifications", cv, "id = ?", arrayOf(id.toString()))
        } catch (_: Exception) {}
    }

    /**
     * Coba lagi sekarang item gagal milik key aktif saja, termasuk
     * yang gagal permanen. Item key lain tidak disentuh.
     */
    @Synchronized
    fun requeueAllFailed(context: Context, keyHash: String) {
        if (keyHash.isBlank()) return
        try {
            val db = getDb(context)
            val cv = ContentValues().apply {
                put("status", "QUEUED")
                put("retry_count", 0)
                put("next_retry_at", 0L)
            }
            db.update(
                "pending_notifications", cv,
                "status IN ('FAILED', 'SENDING', 'FAILED_PERMANENT') AND key_hash = ?",
                arrayOf(keyHash)
            )
        } catch (_: Exception) {}
    }

    /** Klaim item sebelum dikirim; lease lewat next_retry_at. */
    @Synchronized
    fun claimForSending(context: Context, id: Long) {
        try {
            val db = getDb(context)
            val cv = ContentValues().apply {
                put("status", "SENDING")
                put("next_retry_at", System.currentTimeMillis() + 120_000L)
            }
            db.update("pending_notifications", cv, "id = ?", arrayOf(id.toString()))
        } catch (_: Exception) {}
    }

    /**
     * Antrekan ulang satu item atas keputusan manual pengguna.
     * [assignKeyHash] hanya untuk item pemilik tidak diketahui yang
     * pengguna nyatakan milik toko aktif; item key lain yang dikenal
     * tidak boleh dialihkan.
     */
    @Synchronized
    fun requeueItem(
        context: Context,
        id: Long,
        assignKeyHash: String = "",
        assignMerchantId: String = ""
    ): Boolean {
        return try {
            val db = getDb(context)
            val cv = ContentValues().apply {
                put("status", "QUEUED")
                put("retry_count", 0)
                put("next_retry_at", 0L)
                put("last_error", "")
                if (assignKeyHash.isNotBlank()) {
                    put("key_hash", assignKeyHash)
                    put("merchant_id", assignMerchantId)
                }
            }
            db.update("pending_notifications", cv, "id = ?", arrayOf(id.toString())) > 0
        } catch (_: Exception) {
            false
        }
    }

    @Synchronized
    fun remove(context: Context, id: Long) {
        try {
            val db = getDb(context)
            db.delete("pending_notifications", "id = ?", arrayOf(id.toString()))
        } catch (_: Exception) {}
    }

    /**
     * Mencatat kegagalan retry tanpa menghapus event yang belum tersimpan di server.
     */
    @Synchronized
    fun incrementRetry(
        context: Context,
        id: Long,
        currentRetry: Int,
        errorMsg: String = "",
        nextRetryAt: Long = 0L,
        status: String = "FAILED"
    ) {
        try {
            val db = getDb(context)
            val cv = ContentValues().apply {
                put("retry_count", currentRetry + 1)
                put("status", status)
                put("next_retry_at", nextRetryAt)
                if (errorMsg.isNotEmpty()) {
                    put("last_error", errorMsg.take(200))
                }
            }
            db.update("pending_notifications", cv, "id = ?", arrayOf(id.toString()))
        } catch (_: Exception) {}
    }

    /** Semua item belum terkirim, termasuk gagal permanen. */
    @Synchronized
    fun count(context: Context): Int {
        return countWhere(
            context,
            "status IN ('QUEUED', 'FAILED', 'SENDING', 'FAILED_PERMANENT', 'DECRYPT_FAILED')",
            null
        )
    }

    @Synchronized
    fun countForKey(context: Context, keyHash: String): Int {
        if (keyHash.isBlank()) return 0
        return countWhere(
            context,
            "status IN ('QUEUED', 'FAILED', 'SENDING', 'FAILED_PERMANENT', 'DECRYPT_FAILED') AND key_hash = ?",
            arrayOf(keyHash)
        )
    }

    /** Item milik key lain atau pemilik tidak diketahui. */
    @Synchronized
    fun countOtherKey(context: Context, keyHash: String): Int {
        return countWhere(
            context,
            "status IN ('QUEUED', 'FAILED', 'SENDING', 'FAILED_PERMANENT', 'DECRYPT_FAILED') AND key_hash != ?",
            arrayOf(keyHash)
        )
    }

    @Synchronized
    fun countDeadLetter(context: Context): Int {
        return countWhere(
            context,
            "status IN ('FAILED_PERMANENT', 'DECRYPT_FAILED')",
            null
        )
    }

    private fun countWhere(context: Context, where: String, args: Array<String>?): Int {
        return try {
            val db = getDb(context)
            val cursor = db.rawQuery(
                "SELECT COUNT(*) FROM pending_notifications WHERE $where",
                args
            )
            cursor.use {
                if (it.moveToFirst()) it.getInt(0) else 0
            }
        } catch (_: Exception) {
            0
        }
    }

    @Synchronized
    fun clear(context: Context) {
        try {
            val db = getDb(context)
            db.delete("pending_notifications", null, null)
        } catch (_: Exception) {}
    }

    // ──────────────── DEDUPLIKASI PERSISTEN ────────────────

    private fun sha256Hex(input: String): String {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(input.toByteArray(StandardCharsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }

    /**
     * Memeriksa apakah kunci dedupe sudah tercatat dalam jendela [windowMs] di SQLite.
     * Jika belum, mencatat hash dedupe baru, memangkas baris kedaluwarsa (> [ttlMs]),
     * dan menjaga jumlah baris maksimal [maxRows].
     * Mengembalikan true bila terdeteksi duplikat.
     */
    /** Cek duplikat tanpa mencatat; pencatatan setelah event aman tersimpan. */
    @Synchronized
    fun isDuplicateDedup(context: Context, dedupKey: String, windowMs: Long): Boolean {
        return try {
            val db = getDb(context)
            val now = System.currentTimeMillis()
            val hash = sha256Hex(dedupKey)
            db.delete(
                "notification_dedup", "created_at < ?",
                arrayOf((now - 60L * 60_000L).toString())
            )
            val cursor = db.query(
                "notification_dedup", arrayOf("created_at"),
                "dedup_hash = ?", arrayOf(hash), null, null, null, "1"
            )
            cursor.use { c ->
                c.moveToFirst() && now - c.getLong(0) < windowMs
            }
        } catch (e: Exception) {
            Log.e("OfflineQueue", "Gagal memeriksa dedup: ${e.javaClass.simpleName}")
            false
        }
    }

    /** Catat dedupe hanya setelah event terantre/terkirim/dead-letter. */
    @Synchronized
    fun recordDedup(context: Context, dedupKey: String, maxRows: Int = 1000) {
        try {
            val db = getDb(context)
            val cv = ContentValues().apply {
                put("dedup_hash", sha256Hex(dedupKey))
                put("created_at", System.currentTimeMillis())
            }
            db.insertWithOnConflict(
                "notification_dedup", null, cv, SQLiteDatabase.CONFLICT_REPLACE
            )
            db.execSQL(
                "DELETE FROM notification_dedup WHERE dedup_hash NOT IN (SELECT dedup_hash FROM notification_dedup ORDER BY created_at DESC LIMIT $maxRows)"
            )
        } catch (e: Exception) {
            Log.e("OfflineQueue", "Gagal mencatat dedup: ${e.javaClass.simpleName}")
        }
    }

    // ──────────────── RIWAYAT NOTIFIKASI ────────────────

    /**
     * Satu baris riwayat per event: bila [eventKey] sama, status
     * baris lama diperbarui (mis. QUEUED lalu MATCHED setelah
     * sinkron), bukan menambah baris kedua yang terhitung dobel.
     */
    @Synchronized
    fun recordNotification(
        context: Context,
        pkg: String,
        amount: Long,
        status: String,
        snippet: String,
        sourceName: String,
        reference: String = "",
        eventKey: String = "",
        timestampMs: Long = System.currentTimeMillis()
    ) {
        try {
            val db = getDb(context)
            val rawSnippet = snippet.take(180)
            val safeSnippet = if (rawSnippet.isEmpty()) {
                ""
            } else {
                try {
                    KeystoreManager.encrypt(rawSnippet)
                } catch (e: Exception) {
                    Log.e("OfflineQueue", "Gagal mengenkripsi snippet: ${e.javaClass.simpleName}")
                    "[REDACTED]"
                }
            }
            if (eventKey.isNotBlank()) {
                val update = ContentValues().apply {
                    put("status", status)
                    if (amount > 0L) put("amount", amount)
                    if (reference.isNotBlank()) put("reference", reference.take(80))
                    if (safeSnippet.isNotEmpty()) put("snippet", safeSnippet)
                    put("source_name", sourceName.take(60))
                }
                val updated = try {
                    db.update(
                        "notification_history", update,
                        "event_key = ?", arrayOf(eventKey)
                    )
                } catch (_: Exception) {
                    0
                }
                if (updated > 0) return
            }
            val cv = ContentValues().apply {
                put("timestamp", timestampMs)
                put("pkg", pkg)
                put("amount", amount)
                put("status", status)
                put("snippet", safeSnippet)
                put("source_name", sourceName.take(60))
                put("reference", reference.take(80))
                put("event_key", eventKey)
            }
            db.insert("notification_history", null, cv)
            db.execSQL("DELETE FROM notification_history WHERE id NOT IN (SELECT id FROM notification_history ORDER BY id DESC LIMIT 200)")
        } catch (_: Exception) {}
    }

    private fun readHistoryCursor(c: Cursor): List<NotificationHistoryItem> {
        val list = mutableListOf<NotificationHistoryItem>()
        val idIdx = c.getColumnIndexOrThrow("id")
        val tsIdx = c.getColumnIndexOrThrow("timestamp")
        val pkgIdx = c.getColumnIndexOrThrow("pkg")
        val amtIdx = c.getColumnIndexOrThrow("amount")
        val stIdx = c.getColumnIndexOrThrow("status")
        val snpIdx = c.getColumnIndexOrThrow("snippet")
        val srcIdx = c.getColumnIndexOrThrow("source_name")
        val refIdx = c.getColumnIndex("reference")

        while (c.moveToNext()) {
            val rawSnippet = c.getString(snpIdx) ?: ""
            val decryptedSnippet = KeystoreManager.decrypt(rawSnippet)
            list.add(
                NotificationHistoryItem(
                    id = c.getLong(idIdx),
                    timestamp = c.getLong(tsIdx),
                    pkg = c.getString(pkgIdx),
                    amount = c.getLong(amtIdx),
                    status = c.getString(stIdx),
                    snippet = decryptedSnippet,
                    sourceName = c.getString(srcIdx),
                    reference = if (refIdx >= 0) (c.getString(refIdx) ?: "") else ""
                )
            )
        }
        return list
    }

    @Synchronized
    fun getNotificationHistory(context: Context, limit: Int = 50): List<NotificationHistoryItem> {
        try {
            val db = getDb(context)
            val cursor = db.query(
                "notification_history",
                null,
                null,
                null,
                null,
                null,
                "timestamp DESC",
                limit.toString()
            )
            cursor.use { c ->
                return readHistoryCursor(c)
            }
        } catch (_: Exception) {}
        return emptyList()
    }

    // ──────────────── RIWAYAT DIAGNOSTIK (NON-SENSITIF) ────────────────

    @Synchronized
    fun recordDiagnosticEvent(
        context: Context,
        packageName: String,
        appName: String,
        outcome: String,
        reasonCode: String,
        detail: String,
        correlationId: String = ""
    ) {
        try {
            val db = getDb(context)
            val cv = ContentValues().apply {
                put("timestamp", System.currentTimeMillis())
                put("package_name", packageName.take(120))
                put("app_name", appName.take(80))
                put("outcome", outcome.take(30))
                put("reason_code", reasonCode.take(50))
                put("detail", detail.take(220))
                put("correlation_id", correlationId.take(80))
            }
            db.insert("diagnostic_events", null, cv)
            db.execSQL("DELETE FROM diagnostic_events WHERE id NOT IN (SELECT id FROM diagnostic_events ORDER BY id DESC LIMIT 300)")
        } catch (_: Exception) {}
    }

    @Synchronized
    fun getDiagnosticEvents(context: Context, limit: Int = 100): List<DiagnosticEventItem> {
        val list = mutableListOf<DiagnosticEventItem>()
        try {
            val db = getDb(context)
            val cursor = db.query(
                "diagnostic_events",
                null,
                null,
                null,
                null,
                null,
                "timestamp DESC, id DESC",
                limit.toString()
            )
            cursor.use { c ->
                val idIdx = c.getColumnIndexOrThrow("id")
                val tsIdx = c.getColumnIndexOrThrow("timestamp")
                val pkgIdx = c.getColumnIndexOrThrow("package_name")
                val appIdx = c.getColumnIndexOrThrow("app_name")
                val outIdx = c.getColumnIndexOrThrow("outcome")
                val rsnIdx = c.getColumnIndexOrThrow("reason_code")
                val dtlIdx = c.getColumnIndexOrThrow("detail")
                val cidIdx = c.getColumnIndexOrThrow("correlation_id")

                while (c.moveToNext()) {
                    list.add(
                        DiagnosticEventItem(
                            id = c.getLong(idIdx),
                            timestamp = c.getLong(tsIdx),
                            packageName = c.getString(pkgIdx),
                            appName = c.getString(appIdx),
                            outcome = c.getString(outIdx),
                            reasonCode = c.getString(rsnIdx),
                            detail = c.getString(dtlIdx),
                            correlationId = c.getString(cidIdx)
                        )
                    )
                }
            }
        } catch (_: Exception) {}
        return list
    }

    @Synchronized
    fun getRecentBlockedPackages(context: Context, limit: Int = 10): List<String> {
        val list = mutableListOf<String>()
        try {
            val db = getDb(context)
            val cursor = db.rawQuery(
                "SELECT DISTINCT package_name FROM diagnostic_events WHERE reason_code = 'PACKAGE_NOT_ALLOWED' ORDER BY timestamp DESC LIMIT ?",
                arrayOf(limit.toString())
            )
            cursor.use { c ->
                while (c.moveToNext()) {
                    val pkg = c.getString(0)
                    if (pkg.isNotBlank()) list.add(pkg)
                }
            }
        } catch (_: Exception) {}
        return list
    }

    @Synchronized
    fun clearDiagnosticEvents(context: Context) {
        try {
            val db = getDb(context)
            db.delete("diagnostic_events", null, null)
        } catch (_: Exception) {}
    }

    // ──────────────── RIWAYAT SINKRONISASI ────────────────

    @Synchronized
    fun recordSync(
        context: Context,
        batchCount: Int,
        successCount: Int,
        statusCode: Int,
        message: String
    ) {
        try {
            val db = getDb(context)
            val cv = ContentValues().apply {
                put("timestamp", System.currentTimeMillis())
                put("batch_count", batchCount)
                put("success_count", successCount)
                put("status_code", statusCode)
                put("message", message.take(150))
            }
            db.insert("sync_history", null, cv)
            db.execSQL("DELETE FROM sync_history WHERE id NOT IN (SELECT id FROM sync_history ORDER BY id DESC LIMIT 100)")
        } catch (_: Exception) {}
    }

    @Synchronized
    fun getSyncHistory(context: Context, limit: Int = 20): List<SyncHistoryItem> {
        val list = mutableListOf<SyncHistoryItem>()
        try {
            val db = getDb(context)
            val cursor = db.query(
                "sync_history",
                null,
                null,
                null,
                null,
                null,
                "timestamp DESC",
                limit.toString()
            )
            cursor.use { c ->
                val idIdx = c.getColumnIndexOrThrow("id")
                val tsIdx = c.getColumnIndexOrThrow("timestamp")
                val bcIdx = c.getColumnIndexOrThrow("batch_count")
                val scIdx = c.getColumnIndexOrThrow("success_count")
                val stIdx = c.getColumnIndexOrThrow("status_code")
                val msgIdx = c.getColumnIndexOrThrow("message")

                while (c.moveToNext()) {
                    list.add(
                        SyncHistoryItem(
                            id = c.getLong(idIdx),
                            timestamp = c.getLong(tsIdx),
                            batchCount = c.getInt(bcIdx),
                            successCount = c.getInt(scIdx),
                            statusCode = c.getInt(stIdx),
                            message = c.getString(msgIdx)
                        )
                    )
                }
            }
        } catch (_: Exception) {}
        return list
    }

    // ──────────────── METRIK & FILTER AKTIVITAS ────────────────

    @Synchronized
    fun getTodayMetricsBreakdown(context: Context): TodayMetricsBreakdown {
        val pending = count(context)
        val cal = java.util.Calendar.getInstance().apply {
            set(java.util.Calendar.HOUR_OF_DAY, 0)
            set(java.util.Calendar.MINUTE, 0)
            set(java.util.Calendar.SECOND, 0)
            set(java.util.Calendar.MILLISECOND, 0)
        }
        val startOfToday = cal.timeInMillis

        var totalToday = 0
        var successToday = 0
        var failedToday = 0
        var matchedAmountToday = 0L

        try {
            val db = getDb(context)
            // Status dicocokkan eksak: LIKE '%MATCHED%' ikut menghitung
            // UNMATCHED sebagai sukses. Total hari ini hanya MATCHED.
            val cursor = db.rawQuery(
                """
                SELECT
                    SUM(CASE WHEN status IN ('MATCHED', 'LUNAS') THEN 1 ELSE 0 END),
                    SUM(CASE WHEN status IN ('MATCHED', 'LUNAS') THEN amount ELSE 0 END),
                    SUM(CASE WHEN status IN ('UNMATCHED', 'DELIVERY_FAILED', 'FAILED_PERMANENT', 'DECRYPT_FAILED', 'ERROR', 'IGNORED') THEN 1 ELSE 0 END)
                FROM notification_history
                WHERE timestamp >= ?
                """.trimIndent(),
                arrayOf(startOfToday.toString())
            )
            cursor.use { c ->
                if (c.moveToFirst()) {
                    totalToday = c.getInt(0)
                    successToday = totalToday
                    matchedAmountToday = c.getLong(1)
                    failedToday = c.getInt(2)
                }
            }
        } catch (_: Exception) {}

        return TodayMetricsBreakdown(
            totalToday = totalToday,
            successToday = successToday,
            pendingCount = pending,
            failedToday = failedToday,
            matchedAmountToday = matchedAmountToday
        )
    }

    @Synchronized
    fun searchAndFilterHistory(
        context: Context,
        query: String = "",
        statusFilter: String = "ALL",
        dateFilter: String = "ALL",
        limit: Int = 100
    ): List<NotificationHistoryItem> {
        try {
            val db = getDb(context)
            val whereClauses = mutableListOf<String>()
            val args = mutableListOf<String>()
            val trimmedQuery = query.trim()

            when (statusFilter.uppercase()) {
                // Eksak, bukan LIKE: '%MATCHED%' ikut memuat UNMATCHED.
                "SUCCESS", "MATCHED" -> {
                    whereClauses.add("status IN ('MATCHED', 'LUNAS', 'SUCCESS', 'EVENT_RECEIVED', 'DELIVERED')")
                }
                "QUEUED", "PENDING" -> {
                    whereClauses.add("status IN ('QUEUED', 'PENDING', 'SENDING', 'NEEDS_VERIFICATION', 'NEEDS_REVIEW')")
                }
                "ERROR", "FAILED", "IGNORED" -> {
                    whereClauses.add("status IN ('ERROR', 'FAILED', 'DELIVERY_FAILED', 'FAILED_PERMANENT', 'DECRYPT_FAILED', 'UNMATCHED', 'IGNORED')")
                }
                "UNMATCHED" -> {
                    whereClauses.add("status = 'UNMATCHED'")
                }
                "NEEDS_VERIFICATION", "REVIEW" -> {
                    whereClauses.add("status IN ('NEEDS_VERIFICATION', 'NEEDS_REVIEW')")
                }
            }

            val cal = java.util.Calendar.getInstance()
            cal.set(java.util.Calendar.HOUR_OF_DAY, 0)
            cal.set(java.util.Calendar.MINUTE, 0)
            cal.set(java.util.Calendar.SECOND, 0)
            cal.set(java.util.Calendar.MILLISECOND, 0)
            val startOfToday = cal.timeInMillis

            when (dateFilter.uppercase()) {
                "TODAY" -> {
                    whereClauses.add("timestamp >= ?")
                    args.add(startOfToday.toString())
                }
                "YESTERDAY" -> {
                    val startOfYesterday = startOfToday - 86400000L
                    whereClauses.add("timestamp >= ? AND timestamp < ?")
                    args.add(startOfYesterday.toString())
                    args.add(startOfToday.toString())
                }
                "WEEK" -> {
                    val startOfWeek = startOfToday - 6 * 86400000L
                    whereClauses.add("timestamp >= ?")
                    args.add(startOfWeek.toString())
                }
            }

            val whereSql = if (whereClauses.isEmpty()) null else whereClauses.joinToString(" AND ")
            val argsArray = if (args.isEmpty()) null else args.toTypedArray()
            val sqlLimit = if (trimmedQuery.isNotEmpty()) maxOf(limit, 200) else limit

            val cursor = db.query(
                "notification_history",
                null,
                whereSql,
                argsArray,
                null,
                null,
                "timestamp DESC",
                sqlLimit.toString()
            )

            cursor.use { c ->
                val items = readHistoryCursor(c)
                if (trimmedQuery.isEmpty()) return items
                val qLower = trimmedQuery.lowercase()
                return items.filter { item ->
                    item.snippet.lowercase().contains(qLower) ||
                        item.sourceName.lowercase().contains(qLower) ||
                        item.pkg.lowercase().contains(qLower) ||
                        item.reference.lowercase().contains(qLower) ||
                        item.amount.toString().contains(qLower)
                }.take(limit)
            }
        } catch (_: Exception) {}
        return emptyList()
    }
}
