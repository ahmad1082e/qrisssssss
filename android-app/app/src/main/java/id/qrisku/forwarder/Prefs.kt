package id.qrisku.forwarder

import android.annotation.SuppressLint
import android.content.Context
import android.util.Log
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Pengelola preferensi aplikasi yang diperkuat dengan enkripsi Android Keystore (AES-256 GCM).
 * Mengelola kredensial API Key, identitas merchant, konfigurasi whitelist persisten,
 * serta status sesi secara aman.
 */
object Prefs {
    private const val FILE = "qrisku_prefs"
    private const val KEY_LICENSE = "license_key"
    private const val KEY_BASE_URL = "base_url"
    private const val KEY_PACKAGES = "packages"
    private const val KEY_WHITELIST_ENABLED = "whitelist_enabled"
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

    const val DEFAULT_BASE_URL = "https://falyzxgateway.foxcloud.my.id"
    const val DEFAULT_PACKAGES =
        "id.dana,com.dana.id,id.dana.bisnis," +
            "com.gojek.app,com.gojek.gopaymerchant,com.gojek.partner,com.gopay.app," +
            "ovo.id,com.ovo.merchant,id.co.visionet.ovo," +
            "com.shopee.id,com.shopeepay.merchant.id,com.shopeepay.id," +
            "com.bca,com.bca.msb,com.bca.mybca.omni.android,id.co.bca.bcabusiness," +
            "id.co.bankmandiri.livin,com.bankmandiri.mandiriglobal,id.co.bankmandiri.livinmerchant," +
            "id.co.bri.brimo,id.co.bri.merchant," +
            "com.jago.digitalBanking," +
            "src.com.bni,id.co.bni.wondr,id.co.bni.merchant," +
            "id.co.bankbkeb.seabank,com.bsm.activity2,com.telkom.tracencare," +
            "com.auralyst.app,com.auralys.app"

    private fun sp(c: Context) = c.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    // ──────────────── KREDENSIAL & SESI ────────────────

    fun getLicense(c: Context): String {
        val raw = sp(c).getString(KEY_LICENSE, "") ?: ""
        return KeystoreManager.decrypt(raw).trim()
    }

    @SuppressLint("ApplySharedPref")
    fun setLicense(c: Context, v: String) {
        val clean = v.trim()
        val encrypted = try {
            KeystoreManager.encrypt(clean)
        } catch (e: Exception) {
            Log.e("Prefs", "Gagal mengenkripsi license key: ${e.javaClass.simpleName}")
            return
        }
        // Persist synchronously agar pergantian key tidak hilang saat app segera ditutup
        sp(c).edit()
            .putString(KEY_LICENSE, encrypted)
            .putBoolean(KEY_SESSION_VALID, clean.isNotEmpty())
            .commit()
    }

    fun maskLicenseKey(key: String): String {
        val clean = key.trim()
        if (clean.isEmpty()) return "(Belum diatur)"
        if (clean.length <= 10) return "••••••••"
        return "${clean.take(9)}••••••••${clean.takeLast(4)}"
    }

    fun getMerchantId(c: Context): String {
        val raw = sp(c).getString(KEY_MERCHANT_ID, "") ?: ""
        return KeystoreManager.decrypt(raw).trim()
    }

    @SuppressLint("ApplySharedPref")
    fun setMerchantId(c: Context, merchantId: String) {
        val encrypted = try {
            KeystoreManager.encrypt(merchantId.trim())
        } catch (e: Exception) {
            Log.e("Prefs", "Gagal mengenkripsi merchant ID: ${e.javaClass.simpleName}")
            return
        }
        sp(c).edit().putString(KEY_MERCHANT_ID, encrypted).commit()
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

    // ──────────────── SERVER URL ────────────────

    fun getBaseUrl(c: Context): String {
        val stored = sp(c).getString(KEY_BASE_URL, DEFAULT_BASE_URL) ?: DEFAULT_BASE_URL
        val clean = stored.trim().trimEnd('/')
        return if (clean.startsWith("https://", ignoreCase = true)) clean else DEFAULT_BASE_URL
    }

    @SuppressLint("ApplySharedPref")
    fun setBaseUrl(c: Context, v: String) {
        var clean = v.trim().trimEnd('/')
        if (clean.isNotEmpty() && !clean.contains("://")) {
            clean = "https://$clean"
        }
        if (!DeliveryResponseParser.isAllowedGatewayUrl(clean)) {
            return
        }
        sp(c).edit().putString(KEY_BASE_URL, clean).commit()
    }

    // ──────────────── APPLICATION WHITELIST (PERSISTEN) ────────────────

    fun isWhitelistEnabled(c: Context): Boolean = sp(c).getBoolean(KEY_WHITELIST_ENABLED, true)

    @SuppressLint("ApplySharedPref")
    fun setWhitelistEnabled(c: Context, enabled: Boolean) {
        sp(c).edit().putBoolean(KEY_WHITELIST_ENABLED, enabled).commit()
    }

    fun getPackages(c: Context): List<String> {
        val prefs = sp(c)
        val defaultList = DEFAULT_PACKAGES.split(",")
            .map { it.trim() }
            .filter { it.isNotEmpty() }

        val raw = if (!prefs.contains(KEY_PACKAGES)) {
            DEFAULT_PACKAGES
        } else {
            prefs.getString(KEY_PACKAGES, "") ?: ""
        }
        val storedList = raw.split(",")
            .map { it.trim() }
            .filter { it.isNotEmpty() }

        // Migrasi & auto-merge otomatis: jika ada package default resmi (Auralys dsb.) yang belum tersimpan
        // pada instalasi sebelumnya, otomatis gabungkan agar pengguna tidak mengalami PACKAGE_NOT_ALLOWED
        val merged = (storedList + defaultList).distinct()
        if (merged.size > storedList.size) {
            sp(c).edit().putString(KEY_PACKAGES, merged.joinToString(",")).apply()
        }
        return merged
    }

    @SuppressLint("ApplySharedPref")
    fun setPackages(c: Context, v: String) {
        val normalized = v.split(",")
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .distinct()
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

    fun resetPackagesToDefault(c: Context) {
        setPackages(c, DEFAULT_PACKAGES)
    }

    // ──────────────── IDENTITAS AKUN & PERANGKAT ────────────────

    fun getEmail(c: Context): String {
        val raw = sp(c).getString(KEY_EMAIL, "") ?: ""
        return KeystoreManager.decrypt(raw)
    }

    fun getStoreName(c: Context): String {
        val raw = sp(c).getString(KEY_STORE, "") ?: ""
        return KeystoreManager.decrypt(raw)
    }

    @SuppressLint("ApplySharedPref")
    fun setAccount(c: Context, email: String, store: String) {
        try {
            val encEmail = KeystoreManager.encrypt(email.trim())
            val encStore = KeystoreManager.encrypt(store.trim())
            sp(c).edit()
                .putString(KEY_EMAIL, encEmail)
                .putString(KEY_STORE, encStore)
                .commit()
        } catch (e: Exception) {
            Log.e("Prefs", "Gagal mengenkripsi data akun: ${e.javaClass.simpleName}")
        }
    }

    fun getDeviceId(c: Context): String = sp(c).getString(KEY_DEVICE_ID, "") ?: ""
    fun setDeviceId(c: Context, id: String) = sp(c).edit().putString(KEY_DEVICE_ID, id.trim()).apply()

    fun isDeviceRegistered(c: Context): Boolean = sp(c).getBoolean(KEY_DEVICE_REG, false)
    fun setDeviceRegistered(c: Context, v: Boolean) = sp(c).edit().putBoolean(KEY_DEVICE_REG, v).apply()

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
            .remove(KEY_SESSION_VALID)
            .remove(KEY_LAST_SESSION_ERROR)
            .commit()
    }
}
