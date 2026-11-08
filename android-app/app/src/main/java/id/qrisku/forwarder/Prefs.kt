package id.qrisku.forwarder

import android.content.Context
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Pengelola preferensi aplikasi yang diperkuat dengan enkripsi Android Keystore.
 * Kunci lisensi gateway (API key) dan metadata identitas merchant disimpan dalam
 * bentuk terenkripsi AES-256 GCM untuk mencegah ekstraksi kredensial dari backup perangkat.
 */
object Prefs {
    private const val FILE = "qrisku_prefs"
    private const val KEY_LICENSE = "license_key"
    private const val KEY_BASE_URL = "base_url"
    private const val KEY_PACKAGES = "packages"
    private const val KEY_LOG = "last_log"
    private const val KEY_EMAIL = "account_email"
    private const val KEY_STORE = "store_name"
    private const val KEY_DEVICE_ID = "device_id"
    private const val KEY_DEVICE_REG = "device_registered"
    private const val KEY_TODAY_DATE = "processed_date"
    private const val KEY_TODAY_COUNT = "processed_count_today"
    private const val KEY_LAST_PING_MS = "last_ping_ms"
    private const val KEY_KEEP_SCREEN_ON = "keep_screen_on"

    const val DEFAULT_BASE_URL = "https://qristest.foxcloud.my.id"
    const val DEFAULT_PACKAGES =
        "id.dana,com.gojek.app,ovo.id,com.dana.id,com.bca,id.co.bri.brimo,com.jago.digitalBanking,com.shopee.id,com.telkom.tracencare,com.bca.msb,com.gojek.gopaymerchant,com.shopeepay.merchant.id,id.co.bankmandiri.livin,com.bankmandiri.mandiriglobal"

    private fun sp(c: Context) = c.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    // Enkripsi Kunci Lisensi / Gateway Key
    fun getLicense(c: Context): String {
        val raw = sp(c).getString(KEY_LICENSE, "") ?: ""
        return KeystoreManager.decrypt(raw).trim()
    }

    fun setLicense(c: Context, v: String) {
        val encrypted = KeystoreManager.encrypt(v.trim())
        sp(c).edit().putString(KEY_LICENSE, encrypted).apply()
    }

    // Server Base URL (HTTPS diutamakan)
    fun getBaseUrl(c: Context): String {
        val stored = sp(c).getString(KEY_BASE_URL, DEFAULT_BASE_URL) ?: DEFAULT_BASE_URL
        return stored.trim().trimEnd('/')
    }

    fun setBaseUrl(c: Context, v: String) {
        var clean = v.trim().trimEnd('/')
        if (clean.isNotEmpty() && !clean.startsWith("http://") && !clean.startsWith("https://")) {
            clean = "https://$clean"
        }
        sp(c).edit().putString(KEY_BASE_URL, clean).apply()
    }

    fun getPackages(c: Context): List<String> =
        (sp(c).getString(KEY_PACKAGES, DEFAULT_PACKAGES) ?: DEFAULT_PACKAGES)
            .split(",").map { it.trim() }.filter { it.isNotEmpty() }

    fun setPackages(c: Context, v: String) =
        sp(c).edit().putString(KEY_PACKAGES, v.trim()).apply()

    // Email Akun & Nama Toko Terenkripsi
    fun getEmail(c: Context): String {
        val raw = sp(c).getString(KEY_EMAIL, "") ?: ""
        return KeystoreManager.decrypt(raw)
    }

    fun getStoreName(c: Context): String {
        val raw = sp(c).getString(KEY_STORE, "") ?: ""
        return KeystoreManager.decrypt(raw)
    }

    fun setAccount(c: Context, email: String, store: String) {
        sp(c).edit()
            .putString(KEY_EMAIL, KeystoreManager.encrypt(email.trim()))
            .putString(KEY_STORE, KeystoreManager.encrypt(store.trim()))
            .apply()
    }

    // Identitas Perangkat Terdaftar
    fun getDeviceId(c: Context): String = sp(c).getString(KEY_DEVICE_ID, "") ?: ""
    fun setDeviceId(c: Context, id: String) = sp(c).edit().putString(KEY_DEVICE_ID, id.trim()).apply()

    fun isDeviceRegistered(c: Context): Boolean = sp(c).getBoolean(KEY_DEVICE_REG, false)
    fun setDeviceRegistered(c: Context, v: Boolean) = sp(c).edit().putBoolean(KEY_DEVICE_REG, v).apply()

    // Metrik Transaksi Hari Ini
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

    // Metrik Latensi Ping Terakhir
    fun getLastPingMs(c: Context): Long = sp(c).getLong(KEY_LAST_PING_MS, -1L)
    fun setLastPingMs(c: Context, ms: Long) = sp(c).edit().putLong(KEY_LAST_PING_MS, ms).apply()

    // Opsi Layar Tetap Menyala
    fun isKeepScreenOn(c: Context): Boolean = sp(c).getBoolean(KEY_KEEP_SCREEN_ON, true)
    fun setKeepScreenOn(c: Context, v: Boolean) = sp(c).edit().putBoolean(KEY_KEEP_SCREEN_ON, v).apply()

    // Log Konsol
    fun getLog(c: Context): String = sp(c).getString(KEY_LOG, "") ?: ""
    fun appendLog(c: Context, line: String) {
        val prev = getLog(c)
        val next = (line + "\n" + prev).take(10000)
        sp(c).edit().putString(KEY_LOG, next).apply()
    }
    fun clearLog(c: Context) = sp(c).edit().remove(KEY_LOG).apply()

    // Logout & Bersihkan Kredensial
    fun clearAccount(c: Context) {
        sp(c).edit()
            .remove(KEY_EMAIL)
            .remove(KEY_STORE)
            .remove(KEY_LICENSE)
            .remove(KEY_DEVICE_REG)
            .apply()
    }
}
