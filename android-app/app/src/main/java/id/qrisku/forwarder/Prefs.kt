package id.qrisku.forwarder

import android.content.Context

object Prefs {
    private const val FILE = "qrisku_prefs"
    private const val KEY_LICENSE = "license_key"
    private const val KEY_BASE_URL = "base_url"
    private const val KEY_PACKAGES = "packages"
    private const val KEY_LOG = "last_log"
    private const val KEY_EMAIL = "account_email"
    private const val KEY_STORE = "store_name"

    const val DEFAULT_BASE_URL = ""
    const val DEFAULT_PACKAGES = "id.dana,com.gojek.app,ovo.id,com.dana.id,com.bca,id.co.bri.brimo,com.jago.digitalBanking,com.shopee.id,com.telkom.tracencare,com.bca.msb,com.gojek.gopaymerchant,com.shopeepay.merchant.id,id.co.bankmandiri.livin,com.bankmandiri.mandiriglobal,com.seabank.mobile,com.bca.mybca,id.co.bsi.mobile,com.permata.mobile,com.cimbniaga.octomobile,id.co.linkaja"

    private fun sp(c: Context) = c.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    fun getLicense(c: Context): String = sp(c).getString(KEY_LICENSE, "") ?: ""
    fun setLicense(c: Context, v: String) = sp(c).edit().putString(KEY_LICENSE, v.trim()).apply()

    fun getBaseUrl(c: Context): String =
        (sp(c).getString(KEY_BASE_URL, DEFAULT_BASE_URL) ?: DEFAULT_BASE_URL).trimEnd('/')

    fun setBaseUrl(c: Context, v: String) =
        sp(c).edit().putString(KEY_BASE_URL, v.trim().trimEnd('/')).apply()

    fun getPackages(c: Context): List<String> =
        (sp(c).getString(KEY_PACKAGES, DEFAULT_PACKAGES) ?: DEFAULT_PACKAGES)
            .split(",").map { it.trim() }.filter { it.isNotEmpty() }

    fun setPackages(c: Context, v: String) = sp(c).edit().putString(KEY_PACKAGES, v.trim()).apply()

    fun getEmail(c: Context): String = sp(c).getString(KEY_EMAIL, "") ?: ""
    fun getStoreName(c: Context): String = sp(c).getString(KEY_STORE, "") ?: ""
    fun setAccount(c: Context, email: String, store: String) =
        sp(c).edit().putString(KEY_EMAIL, email.trim()).putString(KEY_STORE, store.trim()).apply()

    fun clearAccount(c: Context) =
        sp(c).edit().remove(KEY_EMAIL).remove(KEY_STORE).remove(KEY_LICENSE).apply()

    fun getLog(c: Context): String = sp(c).getString(KEY_LOG, "") ?: ""
    fun appendLog(c: Context, line: String) {
        val prev = getLog(c)
        val next = (line + "\n" + prev).take(6000)
        sp(c).edit().putString(KEY_LOG, next).apply()
    }
    fun clearLog(c: Context) = sp(c).edit().remove(KEY_LOG).apply()

    private const val KEY_KEEP_SCREEN_ON = "keep_screen_on"
    fun isKeepScreenOn(c: Context): Boolean = sp(c).getBoolean(KEY_KEEP_SCREEN_ON, true)
    fun setKeepScreenOn(c: Context, v: Boolean) = sp(c).edit().putBoolean(KEY_KEEP_SCREEN_ON, v).apply()
}
