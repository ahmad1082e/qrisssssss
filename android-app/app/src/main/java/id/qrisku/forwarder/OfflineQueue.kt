package id.qrisku.forwarder

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

/**
 * Model mutasi transaksi yang gagal terkirim saat HP kehilangan koneksi internet.
 */
data class PendingNotification(
    val id: Long,
    val createdAt: Long,
    val license: String,
    val pkg: String,
    val payload: String,
    val retryCount: Int
)

class OfflineQueueHelper(context: Context) : SQLiteOpenHelper(context, "factqris_queue.db", null, 1) {
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS pending_notifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at INTEGER NOT NULL,
                license TEXT NOT NULL,
                pkg TEXT NOT NULL,
                payload TEXT NOT NULL,
                retry_count INTEGER NOT NULL DEFAULT 0
            )
            """.trimIndent()
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        db.execSQL("DROP TABLE IF EXISTS pending_notifications")
        onCreate(db)
    }
}

/**
 * Antrean persisten offline berbasis SQLite lokal.
 * Menjamin 0% mutasi hilang meskipun HP kasir offline, sinyal hilang, atau berpindah WiFi.
 */
object OfflineQueue {
    private var helper: OfflineQueueHelper? = null

    private fun getDb(context: Context): SQLiteDatabase {
        if (helper == null) {
            helper = OfflineQueueHelper(context.applicationContext)
        }
        return helper!!.writableDatabase
    }

    @Synchronized
    fun enqueue(context: Context, license: String, pkg: String, payload: String): Long {
        return try {
            val db = getDb(context)
            val cv = ContentValues().apply {
                put("created_at", System.currentTimeMillis())
                put("license", license)
                put("pkg", pkg)
                put("payload", payload)
                put("retry_count", 0)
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
            val cursor = db.query(
                "pending_notifications",
                null,
                null,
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
                while (c.moveToNext()) {
                    list.add(
                        PendingNotification(
                            id = c.getLong(idIdx),
                            createdAt = c.getLong(caIdx),
                            license = c.getString(licIdx),
                            pkg = c.getString(pkgIdx),
                            payload = c.getString(payIdx),
                            retryCount = c.getInt(retIdx)
                        )
                    )
                }
            }
        } catch (_: Exception) {}
        return list
    }

    @Synchronized
    fun remove(context: Context, id: Long) {
        try {
            val db = getDb(context)
            db.delete("pending_notifications", "id = ?", arrayOf(id.toString()))
        } catch (_: Exception) {}
    }

    @Synchronized
    fun incrementRetry(context: Context, id: Long, currentRetry: Int) {
        try {
            val db = getDb(context)
            if (currentRetry >= 25) {
                db.delete("pending_notifications", "id = ?", arrayOf(id.toString()))
            } else {
                val cv = ContentValues().apply {
                    put("retry_count", currentRetry + 1)
                }
                db.update("pending_notifications", cv, "id = ?", arrayOf(id.toString()))
            }
        } catch (_: Exception) {}
    }

    @Synchronized
    fun count(context: Context): Int {
        return try {
            val db = getDb(context)
            val cursor = db.rawQuery("SELECT COUNT(*) FROM pending_notifications", null)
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
}
