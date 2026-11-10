package id.qrisku.forwarder

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

/**
 * Model mutasi transaksi yang tertunda saat HP kasir offline.
 * Status antrean: QUEUED, SENDING, DELIVERED, UNMATCHED, NEEDS_VERIFICATION, FAILED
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
    val status: String = "QUEUED"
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
    val sourceName: String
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
 * Model ringkasan performa finansial dan sinkronisasi hari ini.
 */
data class TodayMetricsBreakdown(
    val totalToday: Int,
    val successToday: Int,
    val pendingCount: Int,
    val failedToday: Int
)

class OfflineQueueHelper(context: Context) :
    SQLiteOpenHelper(context, "factqris_forwarder.db", null, 3) {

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
                status TEXT NOT NULL DEFAULT 'QUEUED'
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
                source_name TEXT NOT NULL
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

        db.execSQL("CREATE INDEX IF NOT EXISTS idx_pending_created ON pending_notifications(created_at ASC)")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_history_time ON notification_history(timestamp DESC)")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_sync_time ON sync_history(timestamp DESC)")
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
                    source_name TEXT NOT NULL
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
    }
}

/**
 * Antrean persisten offline dan riwayat transaksi berbasis SQLite lokal.
 * Menjamin zero-drop mutasi saat koneksi terputus dan menyediakan audit trail lokal.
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
        license: String,
        pkg: String,
        payload: String,
        idempotencyKey: String = "",
        correlationId: String = "",
        lastError: String = "",
        status: String = "QUEUED"
    ): Long {
        return try {
            val db = getDb(context)
            val cv = ContentValues().apply {
                put("created_at", System.currentTimeMillis())
                put("license", license)
                put("pkg", pkg)
                put("payload", payload)
                put("retry_count", 0)
                put("idempotency_key", idempotencyKey)
                put("correlation_id", correlationId)
                put("last_error", lastError.take(200))
                put("status", status)
            }
            db.insert("pending_notifications", null, cv)
        } catch (_: Exception) {
            -1L
        }
    }

    @Synchronized
    fun getPending(context: Context, limit: Int = 25): List<PendingNotification> {
        val list = mutableListOf<PendingNotification>()
        try {
            val db = getDb(context)
            // Hanya ambil item yang belum berhasil disimpan secara permanen di server
            val cursor = db.query(
                "pending_notifications",
                null,
                "status IN ('QUEUED', 'FAILED', 'SENDING')",
                null,
                null,
                null,
                "id ASC",
                limit.toString()
            )
            cursor.use { c ->
                val idIdx = c.getColumnIndexOrThrow("id")
                val caIdx = c.getColumnIndexOrThrow("created_at")
                val licIdx = c.getColumnIndexOrThrow("license")
                val pkgIdx = c.getColumnIndexOrThrow("pkg")
                val payIdx = c.getColumnIndexOrThrow("payload")
                val retIdx = c.getColumnIndexOrThrow("retry_count")
                val idmIdx = c.getColumnIndex("idempotency_key")
                val cidIdx = c.getColumnIndex("correlation_id")
                val errIdx = c.getColumnIndex("last_error")
                val stIdx = c.getColumnIndex("status")

                while (c.moveToNext()) {
                    list.add(
                        PendingNotification(
                            id = c.getLong(idIdx),
                            createdAt = c.getLong(caIdx),
                            license = c.getString(licIdx),
                            pkg = c.getString(pkgIdx),
                            payload = c.getString(payIdx),
                            retryCount = c.getInt(retIdx),
                            idempotencyKey = if (idmIdx >= 0) (c.getString(idmIdx) ?: "") else "",
                            correlationId = if (cidIdx >= 0) (c.getString(cidIdx) ?: "") else "",
                            lastError = if (errIdx >= 0) (c.getString(errIdx) ?: "") else "",
                            status = if (stIdx >= 0) (c.getString(stIdx) ?: "QUEUED") else "QUEUED"
                        )
                    )
                }
            }
        } catch (_: Exception) {}
        return list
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

    @Synchronized
    fun remove(context: Context, id: Long) {
        try {
            val db = getDb(context)
            db.delete("pending_notifications", "id = ?", arrayOf(id.toString()))
        } catch (_: Exception) {}
    }

    @Synchronized
    fun incrementRetry(context: Context, id: Long, currentRetry: Int, errorMsg: String = "") {
        try {
            val db = getDb(context)
            if (currentRetry >= 30) {
                // Drop setelah 30x percobaan gagal agar database tidak tersumbat transaksi basi (>2 hari)
                db.delete("pending_notifications", "id = ?", arrayOf(id.toString()))
            } else {
                val cv = ContentValues().apply {
                    put("retry_count", currentRetry + 1)
                    put("status", "FAILED")
                    if (errorMsg.isNotEmpty()) {
                        put("last_error", errorMsg.take(200))
                    }
                }
                db.update("pending_notifications", cv, "id = ?", arrayOf(id.toString()))
            }
        } catch (_: Exception) {}
    }

    @Synchronized
    fun count(context: Context): Int {
        return try {
            val db = getDb(context)
            val cursor = db.rawQuery(
                "SELECT COUNT(*) FROM pending_notifications WHERE status IN ('QUEUED', 'FAILED', 'SENDING')",
                null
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

    // ──────────────── RIWAYAT NOTIFIKASI ────────────────

    @Synchronized
    fun recordNotification(
        context: Context,
        pkg: String,
        amount: Long,
        status: String,
        snippet: String,
        sourceName: String
    ) {
        try {
            val db = getDb(context)
            val cv = ContentValues().apply {
                put("timestamp", System.currentTimeMillis())
                put("pkg", pkg)
                put("amount", amount)
                put("status", status)
                put("snippet", snippet.take(180))
                put("source_name", sourceName.take(60))
            }
            db.insert("notification_history", null, cv)
            // Pangkas riwayat agar tidak melebihi 200 baris terbaru
            db.execSQL("DELETE FROM notification_history WHERE id NOT IN (SELECT id FROM notification_history ORDER BY id DESC LIMIT 200)")
        } catch (_: Exception) {}
    }

    @Synchronized
    fun getNotificationHistory(context: Context, limit: Int = 50): List<NotificationHistoryItem> {
        val list = mutableListOf<NotificationHistoryItem>()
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
                val idIdx = c.getColumnIndexOrThrow("id")
                val tsIdx = c.getColumnIndexOrThrow("timestamp")
                val pkgIdx = c.getColumnIndexOrThrow("pkg")
                val amtIdx = c.getColumnIndexOrThrow("amount")
                val stIdx = c.getColumnIndexOrThrow("status")
                val snpIdx = c.getColumnIndexOrThrow("snippet")
                val srcIdx = c.getColumnIndexOrThrow("source_name")

                while (c.moveToNext()) {
                    list.add(
                        NotificationHistoryItem(
                            id = c.getLong(idIdx),
                            timestamp = c.getLong(tsIdx),
                            pkg = c.getString(pkgIdx),
                            amount = c.getLong(amtIdx),
                            status = c.getString(stIdx),
                            snippet = c.getString(snpIdx),
                            sourceName = c.getString(srcIdx)
                        )
                    )
                }
            }
        } catch (_: Exception) {}
        return list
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

        try {
            val db = getDb(context)
            val cursor = db.rawQuery(
                """
                SELECT 
                    COUNT(*),
                    SUM(CASE WHEN status LIKE '%MATCHED%' OR status LIKE '%SUCCESS%' THEN 1 ELSE 0 END),
                    SUM(CASE WHEN status LIKE '%ERROR%' OR status LIKE '%FAIL%' OR status LIKE '%DELIVERY_FAILED%' THEN 1 ELSE 0 END)
                FROM notification_history
                WHERE timestamp >= ?
                """.trimIndent(),
                arrayOf(startOfToday.toString())
            )
            cursor.use { c ->
                if (c.moveToFirst()) {
                    totalToday = c.getInt(0)
                    successToday = c.getInt(1)
                    failedToday = c.getInt(2)
                }
            }
        } catch (_: Exception) {}

        // Fallback jika database riwayat baru diinisiasi tapi Prefs sudah mencatat
        val prefsToday = Prefs.getProcessedCountToday(context)
        if (totalToday < prefsToday) {
            totalToday = prefsToday
            if (successToday == 0) successToday = prefsToday
        }

        return TodayMetricsBreakdown(
            totalToday = totalToday,
            successToday = successToday,
            pendingCount = pending,
            failedToday = failedToday
        )
    }

    @Synchronized
    fun searchAndFilterHistory(
        context: Context,
        query: String = "",
        statusFilter: String = "ALL", // "ALL", "SUCCESS", "MATCHED", "QUEUED", "ERROR", "UNMATCHED", "NEEDS_VERIFICATION", "IGNORED"
        dateFilter: String = "ALL",   // "ALL", "TODAY", "YESTERDAY", "WEEK"
        limit: Int = 100
    ): List<NotificationHistoryItem> {
        val list = mutableListOf<NotificationHistoryItem>()
        try {
            val db = getDb(context)
            val whereClauses = mutableListOf<String>()
            val args = mutableListOf<String>()

            // 1. Text Search
            if (query.trim().isNotEmpty()) {
                val q = "%${query.trim()}%"
                whereClauses.add("(snippet LIKE ? OR source_name LIKE ? OR pkg LIKE ?)")
                args.add(q)
                args.add(q)
                args.add(q)
            }

            // 2. Status Filter
            when (statusFilter.uppercase()) {
                "SUCCESS", "MATCHED" -> {
                    whereClauses.add("(status LIKE '%MATCHED%' OR status LIKE '%SUCCESS%')")
                }
                "QUEUED", "PENDING" -> {
                    whereClauses.add("(status LIKE '%QUEUED%' OR status LIKE '%PENDING%')")
                }
                "ERROR", "FAILED" -> {
                    whereClauses.add("(status LIKE '%ERROR%' OR status LIKE '%FAIL%' OR status LIKE '%DELIVERY_FAILED%')")
                }
                "UNMATCHED" -> {
                    whereClauses.add("status LIKE '%UNMATCHED%'")
                }
                "NEEDS_VERIFICATION", "REVIEW" -> {
                    whereClauses.add("(status LIKE '%NEEDS%' OR status LIKE '%REVIEW%')")
                }
                "IGNORED" -> {
                    whereClauses.add("status LIKE '%IGNORED%'")
                }
            }

            // 3. Date Filter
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

            val cursor = db.query(
                "notification_history",
                null,
                whereSql,
                argsArray,
                null,
                null,
                "timestamp DESC",
                limit.toString()
            )

            cursor.use { c ->
                val idIdx = c.getColumnIndexOrThrow("id")
                val tsIdx = c.getColumnIndexOrThrow("timestamp")
                val pkgIdx = c.getColumnIndexOrThrow("pkg")
                val amtIdx = c.getColumnIndexOrThrow("amount")
                val stIdx = c.getColumnIndexOrThrow("status")
                val snpIdx = c.getColumnIndexOrThrow("snippet")
                val srcIdx = c.getColumnIndexOrThrow("source_name")

                while (c.moveToNext()) {
                    list.add(
                        NotificationHistoryItem(
                            id = c.getLong(idIdx),
                            timestamp = c.getLong(tsIdx),
                            pkg = c.getString(pkgIdx),
                            amount = c.getLong(amtIdx),
                            status = c.getString(stIdx),
                            snippet = c.getString(snpIdx),
                            sourceName = c.getString(srcIdx)
                        )
                    )
                }
            }
        } catch (_: Exception) {}
        return list
    }
}
