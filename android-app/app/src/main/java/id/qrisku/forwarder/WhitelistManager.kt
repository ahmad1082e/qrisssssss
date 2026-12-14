package id.qrisku.forwarder

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build

/**
 * Pure-Kotlin matcher agar logika whitelist dapat diuji di unit test JVM maupun di Android runtime.
 */
object WhitelistMatcher {

    /**
     * Hanya package yang dipilih manual oleh pengguna yang boleh diproses.
     * Daftar kosong berarti tidak ada aplikasi yang dipantau; tidak ada
     * pengecualian/default untuk aplikasi apa pun.
     */
    fun isPackageAllowed(
        packageName: String,
        selfPackageName: String,
        allowedPackages: List<String>
    ): Boolean {
        val pkg = packageName.trim()
        if (pkg.isEmpty()) return false
        if (pkg.equals(selfPackageName, ignoreCase = true)) return false
        return allowedPackages.any { it.equals(pkg, ignoreCase = true) }
    }

    fun addPackagePreservingExisting(current: List<String>, packageToAdd: String): List<String> {
        val clean = packageToAdd.trim()
        if (clean.isEmpty()) return current
        if (current.any { it.equals(clean, ignoreCase = true) }) return current
        return current + clean
    }

    fun removePackagePreservingOthers(current: List<String>, packageToRemove: String): List<String> {
        val clean = packageToRemove.trim()
        return current.filterNot { it.equals(clean, ignoreCase = true) }
    }

    /**
     * Toggle satu package pada draf pilihan di pemilih aplikasi.
     * Draf belum tersimpan sampai pengguna menekan "Simpan pilihan";
     * membatalkan dialog tidak mengubah pilihan yang tersimpan.
     */
    fun togglePackage(current: List<String>, packageName: String): List<String> {
        val clean = packageName.trim()
        if (clean.isEmpty()) return current
        return if (current.any { it.equals(clean, ignoreCase = true) }) {
            removePackagePreservingOthers(current, clean)
        } else {
            addPackagePreservingExisting(current, clean)
        }
    }

    /**
     * Normalisasi pilihan sebelum disimpan permanen: trim, buang
     * kosong, dedupe tidak peka huruf besar/kecil. Daftar kosong
     * tetap kosong — normalisasi tidak pernah menambah aplikasi
     * apa pun, termasuk aplikasi pembayaran yang dikenal.
     */
    fun normalizeSelection(packages: Collection<String>): List<String> {
        return packages
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .distinctBy { it.lowercase() }
    }
}

/**
 * Nama aplikasi pembayaran yang dikenal/didukung pembaca notifikasi
 * FALYZX, untuk ditampilkan sebagai informasi di layar Pilih Aplikasi.
 *
 * Daftar ini HANYA informasi. Keberadaan nama di sini tidak pernah
 * mengaktifkan pemantauan: aplikasi hanya dipantau bila pengguna
 * memilihnya sendiri dari daftar aplikasi terpasang dan menekan
 * "Simpan pilihan". Sengaja hanya nama tampilan, tanpa package name,
 * agar tidak ada jalur pintas untuk memilih otomatis.
 */
object SupportedPaymentApps {
    val displayNames: List<String> = listOf(
        "DANA / DANA Bisnis",
        "GoPay / GoBiz (GoPay Merchant)",
        "OVO / OVO Merchant",
        "ShopeePay / Mitra Shopee",
        "myBCA / BCA Mobile / BCA Merchant",
        "Livin' by Mandiri / Livin' Merchant",
        "BRImo / BRI Merchant",
        "wondr by BNI / BNI Mobile",
        "Bank Jago",
        "SeaBank",
        "BYOND / BSI Mobile",
        "LinkAja",
        "CIMB Niaga / OCTO Mobile",
        "PermataMobile X",
        "Maybank / M2U ID",
        "Danamon / D-Bank PRO"
    )
}

data class InstalledAppEntry(
    val packageName: String,
    val appName: String,
    val isInstalled: Boolean,
    val isWhitelisted: Boolean,
    val isLikelyFinancial: Boolean
)

/**
 * Pengelola daftar aplikasi dipantau berbasis pilihan manual pengguna.
 * Picker hanya menampilkan aplikasi yang benar-benar terpasang; tidak ada
 * aplikasi yang terpilih otomatis.
 */
object WhitelistManager {

    private val FINANCIAL_KEYWORDS = listOf(
        "dana", "gojek", "gopay", "gobiz", "ovo", "shopee", "shopeepay",
        "bca", "mybca", "mandiri", "livin", "brimo", "bri", "bni", "wondr",
        "jago", "seabank", "bsm", "bsi", "cimb", "octo", "permata", "maybank",
        "danamon", "linkaja", "qris", "edc", "merchant", "kasir", "pos",
        "bank", "pay", "wallet", "finpay", "orderkuota", "ottopay", "tracencare",
        "auralys", "auralyst"
    )

    fun isLikelyFinancialPackage(packageName: String, appName: String = ""): Boolean {
        val combined = "$packageName $appName".lowercase()
        return FINANCIAL_KEYWORDS.any { combined.contains(it) }
    }

    fun isPackageAllowed(context: Context, packageName: String): Boolean {
        return WhitelistMatcher.isPackageAllowed(
            packageName = packageName,
            selfPackageName = context.packageName,
            allowedPackages = Prefs.getPackages(context)
        )
    }

    fun resolveAppName(context: Context, packageName: String): String {
        return try {
            val pm = context.packageManager
            val info = getAppInfoCompat(pm, packageName)
            pm.getApplicationLabel(info).toString().trim().ifEmpty { packageName }
        } catch (_: Exception) {
            fallbackAppName(packageName)
        }
    }

    fun isPackageInstalled(context: Context, packageName: String): Boolean {
        return try {
            getAppInfoCompat(context.packageManager, packageName)
            true
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Mengembalikan daftar gabungan aplikasi terpasang dari PackageManager
     * beserta package yang tersimpan di whitelist.
     */
    fun getInstalledAppsForPicker(context: Context): List<InstalledAppEntry> {
        val pm = context.packageManager
        val savedPackages = Prefs.getPackages(context)
        val discovered = linkedMapOf<String, Pair<String, Boolean>>() // pkg -> (appName, isInstalled)

        // 1. Kueri seluruh launcher apps via <queries> (aman di Android 11-14+)
        try {
            val launchIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            val resolveInfos = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.queryIntentActivities(
                    launchIntent,
                    PackageManager.ResolveInfoFlags.of(PackageManager.MATCH_ALL.toLong())
                )
            } else {
                @Suppress("DEPRECATION")
                pm.queryIntentActivities(launchIntent, PackageManager.MATCH_ALL)
            }

            for (ri in resolveInfos) {
                val pkg = ri.activityInfo?.packageName ?: continue
                if (pkg == context.packageName) continue
                val label = ri.loadLabel(pm)?.toString()?.trim().orEmpty().ifEmpty { pkg }
                discovered[pkg] = label to true
            }
        } catch (_: Exception) {}

        // 2. Fallback tambahan via getInstalledApplications untuk app non-launcher yang tetap punya notifikasi
        try {
            val apps = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getInstalledApplications(PackageManager.ApplicationInfoFlags.of(0L))
            } else {
                @Suppress("DEPRECATION")
                pm.getInstalledApplications(0)
            }
            for (app in apps) {
                val pkg = app.packageName ?: continue
                if (pkg == context.packageName) continue
                val isUserApp = (app.flags and ApplicationInfo.FLAG_SYSTEM) == 0 ||
                    (app.flags and ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) != 0
                if (!discovered.containsKey(pkg) && (isUserApp || isLikelyFinancialPackage(pkg))) {
                    val label = pm.getApplicationLabel(app).toString().trim().ifEmpty { pkg }
                    discovered[pkg] = label to true
                }
            }
        } catch (_: Exception) {}

        return discovered.map { (pkg, pair) ->
            val (appName, installed) = pair
            val whitelisted = savedPackages.any { it.equals(pkg, ignoreCase = true) }
            val financial = isLikelyFinancialPackage(pkg, appName)
            InstalledAppEntry(
                packageName = pkg,
                appName = appName,
                isInstalled = installed,
                isWhitelisted = whitelisted,
                isLikelyFinancial = financial
            )
        }.sortedWith(
            compareByDescending<InstalledAppEntry> { it.isWhitelisted }
                .thenByDescending { it.isLikelyFinancial && it.isInstalled }
                .thenByDescending { it.isInstalled }
                .thenBy { it.appName.lowercase() }
        )
    }

    /**
     * Daftar ringkas hanya package yang dipilih manual pengguna (dengan nama aplikasi hasil PackageManager).
     */
    fun getWhitelistedEntries(context: Context): List<InstalledAppEntry> {
        val savedPackages = Prefs.getPackages(context)
        return savedPackages.map { pkg ->
            val installed = isPackageInstalled(context, pkg)
            val appName = if (installed) resolveAppName(context, pkg) else fallbackAppName(pkg)
            InstalledAppEntry(
                packageName = pkg,
                appName = appName,
                isInstalled = installed,
                isWhitelisted = true,
                isLikelyFinancial = isLikelyFinancialPackage(pkg, appName)
            )
        }.sortedWith(
            compareByDescending<InstalledAppEntry> { it.isInstalled }
                .thenBy { it.appName.lowercase() }
        )
    }

    @Suppress("DEPRECATION")
    private fun getAppInfoCompat(pm: PackageManager, packageName: String): ApplicationInfo {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            pm.getApplicationInfo(packageName, PackageManager.ApplicationInfoFlags.of(0L))
        } else {
            pm.getApplicationInfo(packageName, 0)
        }
    }

    private fun fallbackAppName(pkg: String): String {
        return when {
            pkg.contains("dana", true) -> "DANA / DANA Bisnis"
            pkg.contains("gopaymerchant", true) || pkg.contains("gojek.partner", true) -> "GoPay Merchant / GoBiz"
            pkg.contains("gojek", true) || pkg.contains("gopay", true) -> "GoPay / Gojek"
            pkg.contains("ovo", true) -> "OVO / OVO Merchant"
            pkg.contains("shopeepay", true) || pkg.contains("shopee", true) -> "ShopeePay / Mitra Shopee"
            pkg.contains("mybca", true) -> "myBCA"
            pkg.contains("bca", true) -> "BCA Mobile / BCA Merchant"
            pkg.contains("livinmerchant", true) -> "Livin' Merchant"
            pkg.contains("mandiri", true) || pkg.contains("livin", true) -> "Livin' by Mandiri"
            pkg.contains("brimo", true) -> "BRImo"
            pkg.contains("bri.merchant", true) -> "BRI Merchant"
            pkg.contains("wondr", true) -> "wondr by BNI"
            pkg.contains("bni", true) -> "BNI Mobile"
            pkg.contains("jago", true) -> "Bank Jago"
            pkg.contains("seabank", true) -> "SeaBank"
            pkg.contains("bsm", true) -> "BYOND / BSI Mobile"
            pkg.contains("auralys", true) -> "Auralys"
            else -> pkg.substringAfterLast('.').replaceFirstChar { it.uppercase() }
        }
    }
}
