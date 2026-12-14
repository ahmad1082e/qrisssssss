package id.qrisku.forwarder

import android.annotation.SuppressLint
import android.content.Context
import android.util.Log
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Pengelola preferensi aplikasi yang diperkuat dengan enkripsi Android Keystore (AES-256 GCM).
 * Mengelola kredensial API Key, identitas merchant, pilihan manual aplikasi yang dipantau,
 * serta status sesi secara aman.
 */
object Prefs {
    private const val FILE = "qrisku_prefs"
    private const val KEY_LICENSE = "license_key"
    private const val KEY_BASE_URL = "base_url"
    private const val KEY_PACKAGES = "packages"
    private const val KEY_LOG = "last_log"
    private const val KEY_EMAIL = "account_email"
    private const val KEY_STORE = "store_name"
    private const val KEY_MERCHANT_ID = "merchant_id"
    private const val KEY_DEVICE_ID = "device_id"
    private const val KEY_DEVICE_REG = "device_registered"
    private const val KEY_SESSION_VALID = "session_valid"
    private const val KEY_LAST_SESSION_ERROR = "last_session_error"
    private const val KEY_TODAY_DATE = "processed_date"
    private const val KEY_TODAY_COUNT = "processed_count_today"
    private const val KEY_LAST_PING_MS = "last_ping_ms"
    private const val KEY_KEEP_SCREEN_ON = "keep_screen_on"
    private const val KEY_LAST_HEARTBEAT_MS = "last_heartbeat_ms"
    private const val KEY_LAST_HEARTBEAT_STATUS = "last_heartbeat_status"
    private const val KEY_CAPTURE_ENABLED = "capture_enabled"

    const val DEFAULT_BASE_URL = "https://falyzxgateway.foxcloud.my.id"

    private fun sp(c: Context) = c.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    // ──────────────── KREDENSIAL & SESI ────────────────

    /**
     * Baca kredensial; nilai lama plaintext/base64 (non-ENC:) yang
     * masih terbaca langsung dienkripsi ulang saat pertama dibaca,
     * bukan diterima selamanya apa adanya.
     */
    private fun decryptAndMigrate(c: Context, prefKey: String, raw: String): String {
        val value = KeystoreManager.decrypt(raw)
        if (raw.isNotBlank() && !raw.startsWith("ENC:") && value.isNotBlank()) {
            try {
                val reEncrypted = KeystoreManager.encrypt(value)
                sp(c).edit().putString(prefKey, reEncrypted).apply()
            } catch (e: Exception) {
                Log.e("Prefs", "Gagal migrasi enkripsi $prefKey: ${e.javaClass.simpleName}")
            }
        }
        return value
    }

    fun getLicense(c: Context): String {
        val raw = sp(c).getString(KEY_LICENSE, "") ?: ""
        return decryptAndMigrate(c, KEY_LICENSE, raw).trim()
    }

    /** @return true bila tersimpan dan terbaca kembali sama. */
    @SuppressLint("ApplySharedPref")
    fun setLicense(c: Context, v: String): Boolean {
        val clean = v.trim()
        val encrypted = try {
            KeystoreManager.encrypt(clean)
        } catch (e: Exception) {
            Log.e("Prefs", "Gagal mengenkripsi license key: ${e.javaClass.simpleName}")
            return false
        }
        val committed = sp(c).edit()
            .putString(KEY_LICENSE, encrypted)
            .putBoolean(KEY_SESSION_VALID, clean.isNotEmpty())
            .commit()
        return committed && getLicense(c) == clean
    }

    fun maskLicenseKey(key: String): String {
        val clean = key.trim()
        if (clean.isEmpty()) return "(Belum diatur)"
        if (clean.length <= 10) return "••••••••"
        return "${clean.take(9)}••••••••${clean.takeLast(4)}"
    }

    fun getMerchantId(c: Context): String {
        val raw = sp(c).getString(KEY_MERCHANT_ID, "") ?: ""
        return decryptAndMigrate(c, KEY_MERCHANT_ID, raw).trim()
    }

    @SuppressLint("ApplySharedPref")
    fun setMerchantId(c: Context, merchantId: String): Boolean {
        val clean = merchantId.trim()
        val encrypted = try {
            KeystoreManager.encrypt(clean)
        } catch (e: Exception) {
            Log.e("Prefs", "Gagal mengenkripsi merchant ID: ${e.javaClass.simpleName}")
            return false
        }
        val committed = sp(c).edit().putString(KEY_MERCHANT_ID, encrypted).commit()
        return committed && getMerchantId(c) == clean
    }

    /**
     * Simpan URL + key + merchant + akun dalam satu commit atomik
     * setelah semuanya terenkripsi, lalu verifikasi baca-balik.
     * Bila gagal, nilai lama dipulihkan agar key lama tidak pernah
     * terkirim ke URL baru (atau sebaliknya).
     */
    @SuppressLint("ApplySharedPref")
    fun saveCredentialsAtomic(
        c: Context,
        baseUrl: String?,
        license: String,
        merchantId: String,
        email: String,
        storeName: String
    ): Boolean {
        val cleanKey = license.trim()
        val cleanUrl = baseUrl?.let { raw ->
            var url = raw.trim().trimEnd('/')
            if (url.isNotEmpty() && !url.contains("://")) url = "https://$url"
            if (!DeliveryResponseParser.isAllowedGatewayUrl(url)) return false
            url
        }
        val encKey: String
        val encMerchant: String
        val encEmail: String
        val encStore: String
        try {
            encKey = KeystoreManager.encrypt(cleanKey)
            encMerchant = KeystoreManager.encrypt(merchantId.trim())
            encEmail = KeystoreManager.encrypt(email.trim())
            encStore = KeystoreManager.encrypt(storeName.trim())
        } catch (e: Exception) {
            Log.e("Prefs", "Gagal mengenkripsi kredensial: ${e.javaClass.simpleName}")
            return false
        }

        val prefs = sp(c)
        val previous = mapOf(
            KEY_LICENSE to prefs.getString(KEY_LICENSE, null),
            KEY_MERCHANT_ID to prefs.getString(KEY_MERCHANT_ID, null),
            KEY_EMAIL to prefs.getString(KEY_EMAIL, null),
            KEY_STORE to prefs.getString(KEY_STORE, null),
            KEY_BASE_URL to prefs.getString(KEY_BASE_URL, null)
        )
        val editor = prefs.edit()
            .putString(KEY_LICENSE, encKey)
            .putString(KEY_MERCHANT_ID, encMerchant)
            .putString(KEY_EMAIL, encEmail)
            .putString(KEY_STORE, encStore)
            .putBoolean(KEY_SESSION_VALID, cleanKey.isNotEmpty())
            .putBoolean(KEY_CAPTURE_ENABLED, cleanKey.isNotEmpty())
            .putString(KEY_LAST_SESSION_ERROR, "")
        if (cleanUrl != null) editor.putString(KEY_BASE_URL, cleanUrl)
        val committed = editor.commit()

        val verified = committed &&
            getLicense(c) == cleanKey &&
            getMerchantId(c) == merchantId.trim() &&
            (cleanUrl == null || getBaseUrl(c) == cleanUrl)
        if (!verified) {
            val restore = prefs.edit()
            for ((key, value) in previous) {
                if (value == null) restore.remove(key) else restore.putString(key, value)
            }
            restore.commit()
            Log.e("Prefs", "Simpan kredensial gagal diverifikasi; nilai lama dipulihkan.")
            return false
        }
        return true
    }

    fun isSessionValid(c: Context): Boolean {
        val lic = getLicense(c)
        if (lic.isBlank()) return false
        return sp(c).getBoolean(KEY_SESSION_VALID, true)
    }

    @SuppressLint("ApplySharedPref")
    fun setSessionValid(c: Context, valid: Boolean, errorMsg: String = "") {
        sp(c).edit()
            .putBoolean(KEY_SESSION_VALID, valid)
            .putString(KEY_LAST_SESSION_ERROR, errorMsg.take(200))
            .commit()
    }

    fun getLastSessionError(c: Context): String = sp(c).getString(KEY_LAST_SESSION_ERROR, "") ?: ""

    /**
     * Penangkapan notifikasi hanya saat sesi aktif. Logout/revoke
     * mematikannya; login/ganti key yang terverifikasi menyalakannya.
     */
    fun isCaptureEnabled(c: Context): Boolean =
        sp(c).getBoolean(KEY_CAPTURE_ENABLED, true)

    @SuppressLint("ApplySharedPref")
    fun setCaptureEnabled(c: Context, enabled: Boolean) {
        sp(c).edit().putBoolean(KEY_CAPTURE_ENABLED, enabled).commit()
    }

    // ──────────────── SERVER URL ────────────────

    fun getBaseUrl(c: Context): String {
        val stored = sp(c).getString(KEY_BASE_URL, DEFAULT_BASE_URL) ?: DEFAULT_BASE_URL
        val clean = stored.trim().trimEnd('/')
        return if (clean.startsWith("https://", ignoreCase = true)) clean else DEFAULT_BASE_URL
    }

    @SuppressLint("ApplySharedPref")
    fun setBaseUrl(c: Context, v: String): Boolean {
        var clean = v.trim().trimEnd('/')
        if (clean.isNotEmpty() && !clean.contains("://")) {
            clean = "https://$clean"
        }
        if (!DeliveryResponseParser.isAllowedGatewayUrl(clean)) {
            return false
        }
        val committed = sp(c).edit().putString(KEY_BASE_URL, clean).commit()
        return committed && getBaseUrl(c) == clean
    }

    // ──────────────── APLIKASI DIPANTAU (PILIHAN MANUAL, PERSISTEN) ────────────────
    // Tidak ada daftar default. Instalasi baru / pengguna yang belum pernah memilih
    // menghasilkan daftar kosong. Pilihan tersimpan pengguna lama dipertahankan apa adanya
    // (migrasi), dan penghapusan tidak pernah ditambah ulang secara otomatis.

    fun getPackages(c: Context): List<String> {
        val prefs = sp(c)
        if (!prefs.contains(KEY_PACKAGES)) return emptyList()
        val raw = prefs.getString(KEY_PACKAGES, "") ?: ""
        return raw.split(",")
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .distinctBy { it.lowercase() }
    }

    @SuppressLint("ApplySharedPref")
    fun setPackages(c: Context, v: String) {
        // commit() sinkron: pilihan harus sudah tertulis sebelum
        // aplikasi ditutup/HP restart. Daftar kosong disimpan apa
        // adanya (kunci tetap ada dengan nilai kosong), tidak pernah
        // diisi ulang dari default/cache/backend mana pun.
        val normalized = WhitelistMatcher.normalizeSelection(v.split(","))
            .joinToString(",")
        sp(c).edit().putString(KEY_PACKAGES, normalized).commit()
    }

    fun setPackagesList(c: Context, packages: Collection<String>) {
        setPackages(c, packages.joinToString(","))
    }

    fun addPackage(c: Context, pkg: String): Boolean {
        val clean = pkg.trim()
        if (clean.isEmpty()) return false
        val current = getPackages(c).toMutableList()
        if (current.any { it.equals(clean, ignoreCase = true) }) return false
        current.add(clean)
        setPackagesList(c, current)
        return true
    }

    fun removePackage(c: Context, pkg: String): Boolean {
        val clean = pkg.trim()
        val current = getPackages(c).toMutableList()
        val removed = current.removeAll { it.equals(clean, ignoreCase = true) }
        if (removed) {
            setPackagesList(c, current)
        }
        return removed
    }

    // ──────────────── IDENTITAS AKUN & PERANGKAT ────────────────

    fun getEmail(c: Context): String {
        val raw = sp(c).getString(KEY_EMAIL, "") ?: ""
        return decryptAndMigrate(c, KEY_EMAIL, raw)
    }

    fun getStoreName(c: Context): String {
        val raw = sp(c).getString(KEY_STORE, "") ?: ""
        return decryptAndMigrate(c, KEY_STORE, raw)
    }

    @SuppressLint("ApplySharedPref")
    fun setAccount(c: Context, email: String, store: String): Boolean {
        return try {
            val encEmail = KeystoreManager.encrypt(email.trim())
            val encStore = KeystoreManager.encrypt(store.trim())
            val committed = sp(c).edit()
                .putString(KEY_EMAIL, encEmail)
                .putString(KEY_STORE, encStore)
                .commit()
            committed && getEmail(c) == email.trim() && getStoreName(c) == store.trim()
        } catch (e: Exception) {
            Log.e("Prefs", "Gagal mengenkripsi data akun: ${e.javaClass.simpleName}")
            false
        }
    }

    fun getDeviceId(c: Context): String = sp(c).getString(KEY_DEVICE_ID, "") ?: ""
    fun setDeviceId(c: Context, id: String) = sp(c).edit().putString(KEY_DEVICE_ID, id.trim()).apply()

    fun isDeviceRegistered(c: Context): Boolean = sp(c).getBoolean(KEY_DEVICE_REG, false)
    fun setDeviceRegistered(c: Context, v: Boolean) = sp(c).edit().putBoolean(KEY_DEVICE_REG, v).apply()

    /**
     * Status sinkronisasi perangkat dari heartbeat terakhir:
     * "recorded" (tercatat di server), "not_recorded_migration_pending"
     * (server menerima, tabel perangkat belum aktif), "not_recorded",
     * "revoked" (diputuskan dari dashboard), atau "" (belum pernah).
     */
    fun getLastHeartbeatMs(c: Context): Long = sp(c).getLong(KEY_LAST_HEARTBEAT_MS, -1L)
    fun getLastHeartbeatStatus(c: Context): String =
        sp(c).getString(KEY_LAST_HEARTBEAT_STATUS, "") ?: ""
    fun setLastHeartbeat(c: Context, ms: Long, status: String) {
        sp(c).edit()
            .putLong(KEY_LAST_HEARTBEAT_MS, ms)
            .putString(KEY_LAST_HEARTBEAT_STATUS, status)
            .apply()
    }

    // ──────────────── METRIK HARIAN & KONSOL ────────────────

    @Synchronized
    fun incrementProcessedCount(c: Context) {
        val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        val savedDate = sp(c).getString(KEY_TODAY_DATE, "") ?: ""
        val currentCount = if (savedDate == today) sp(c).getInt(KEY_TODAY_COUNT, 0) else 0
        sp(c).edit()
            .putString(KEY_TODAY_DATE, today)
            .putInt(KEY_TODAY_COUNT, currentCount + 1)
            .apply()
    }

    fun getProcessedCountToday(c: Context): Int {
        val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        val savedDate = sp(c).getString(KEY_TODAY_DATE, "") ?: ""
        return if (savedDate == today) sp(c).getInt(KEY_TODAY_COUNT, 0) else 0
    }

    fun getLastPingMs(c: Context): Long = sp(c).getLong(KEY_LAST_PING_MS, -1L)
    fun setLastPingMs(c: Context, ms: Long) = sp(c).edit().putLong(KEY_LAST_PING_MS, ms).apply()

    fun isKeepScreenOn(c: Context): Boolean = sp(c).getBoolean(KEY_KEEP_SCREEN_ON, true)
    fun setKeepScreenOn(c: Context, v: Boolean) = sp(c).edit().putBoolean(KEY_KEEP_SCREEN_ON, v).apply()

    fun getLog(c: Context): String = sp(c).getString(KEY_LOG, "") ?: ""
    fun appendLog(c: Context, line: String) {
        val safeLine = line
            .replace(Regex("""(?i)(Bearer\s+)[A-Za-z0-9._-]+"""), "$1[REDACTED]")
            .replace(Regex("""\bcsk_(?:live|test)_[A-Za-z0-9]+\b"""), "csk_***REDACTED***")
        val prev = getLog(c)
        val next = (safeLine + "\n" + prev).take(10000)
        sp(c).edit().putString(KEY_LOG, next).apply()
    }
    fun clearLog(c: Context) = sp(c).edit().remove(KEY_LOG).apply()

    // Logout & Bersihkan Kredensial (Hanya dipanggil saat Logout/Revoke eksplisit, TIDAK pernah saat Ganti API Key)
    @SuppressLint("ApplySharedPref")
    fun clearAccount(c: Context) {
        sp(c).edit()
            .remove(KEY_EMAIL)
            .remove(KEY_STORE)
            .remove(KEY_MERCHANT_ID)
            .remove(KEY_LICENSE)
            .remove(KEY_DEVICE_REG)
            .remove(KEY_LAST_HEARTBEAT_MS)
            .remove(KEY_LAST_HEARTBEAT_STATUS)
            .remove(KEY_SESSION_VALID)
            .remove(KEY_LAST_SESSION_ERROR)
            .putBoolean(KEY_CAPTURE_ENABLED, false)
            .commit()
    }
}
