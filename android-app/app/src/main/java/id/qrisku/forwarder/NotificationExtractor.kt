package id.qrisku.forwarder

import android.app.Notification
import android.app.Person
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.os.Parcelable
import android.service.notification.StatusBarNotification
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.RemoteViews
import android.widget.TextView
import androidx.annotation.RequiresApi

/**
 * Representasi terstruktur metadata teks notifikasi Android.
 */
data class RawNotificationFields(
    val title: String = "",
    val titleBig: String = "",
    val text: String = "",
    val bigText: String = "",
    val subText: String = "",
    val summaryText: String = "",
    val infoText: String = "",
    val inboxLines: List<String> = emptyList(),
    val messagingMessages: List<String> = emptyList(),
    val tickerText: String = "",
    val remoteViewTexts: List<String> = emptyList()
)

enum class NotificationCategory {
    PAYMENT_SUCCESS,
    TRANSACTION_FAILED,
    OTP_OR_SECURITY,
    REGULAR_NOTIFICATION,
    EMPTY
}

data class ParsedPaymentPayload(
    val packageName: String,
    val category: NotificationCategory,
    val rawCombinedText: String,
    val sanitizedText: String,
    val parsedAmount: Long,
    val transactionRef: String,
    val parserName: String,
    val isSecurityAlert: Boolean,
    val isEmpty: Boolean,
    val metadataSummary: String
) {
    val isPaymentCandidate: Boolean get() = category == NotificationCategory.PAYMENT_SUCCESS && parsedAmount > 0L
}

interface BankNotificationParser {
    val name: String
    fun supports(packageName: String): Boolean
    fun extractAmount(text: String): Long
}

/**
 * Mesin klasifikasi dan parsing notifikasi pembayaran modular berbasis Kotlin murni.
 * Memisahkan secara tegas notifikasi pembayaran masuk berhasil, transaksi gagal/keluar,
 * OTP/keamanan, dan notifikasi biasa/promosi.
 */
object ModularPaymentParser {

    private val CONTEXTUAL_AMOUNT_PATTERN = Regex(
        """(?i)(?:\b(?:sebesar|sejumlah|nominal|senilai|terima|diterima|menerima|masuk|berhasil|dibayar|pembayaran(?:\s+qris)?)(?:\s+[a-z0-9/&'().-]+){0,4}\s*(?:rp\.?|idr)\s*[:=]?\s*([0-9][0-9.,]*)|\b(?:sebesar|sejumlah|nominal|senilai)\s*[:=]?\s*([1-9][0-9]{2,}(?:[.,][0-9]{3})*(?:[.,][0-9]{2})?)\b)"""
    )

    private val BALANCE_CONTEXT_PATTERN = Regex(
        """(?i)(?:^|\b)(?:sisa\s+|total\s+|info\s+|cek\s+)?saldo(?:\s+(?:anda|saat\s+ini|akhir|awal|rekening|tabungan|tersedia|sekarang|terbaru)){0,3}\s*[:=]?\s*(?:rp\.?|idr)?\s*$"""
    )

    private val CURRENCY_PATTERN = Regex(
        """(?i)(?:rp\.?|idr)\s*([0-9][0-9.,]*)"""
    )

    private val GROUPED_THOUSANDS_PATTERN = Regex(
        """\b([1-9][0-9]{0,2}(?:[.,][0-9]{3})+)\b"""
    )

    private val INV_REF_PATTERN = Regex("""\b(INV[A-Z0-9-]{4,32})\b""", RegexOption.IGNORE_CASE)
    private val GENERIC_REF_PATTERN = Regex(
        """(?i)\b(?:ref|reff|rrn|id\s*transaksi|order\s*id|no\.?\s*ref)\s*[:#-]?\s*([A-Z0-9_-]{5,32})"""
    )

    private val FAILED_OR_OUTGOING_PATTERNS = listOf(
        Regex("""(?i)(?:transaksi|pembayaran|transfer|qris)\s+(?:\w+\s+){0,2}gagal"""),
        Regex("""(?i)gagal\s+(?:transaksi|pembayaran|transfer|qris|memproses)"""),
        Regex("""(?i)(?:transaction|payment|transfer)\s+failed"""),
        Regex("""(?i)dibatalkan|\bcancelled\b|\bditolak\b|\brejected\b"""),
        Regex("""(?i)kadaluarsa|kedaluwarsa|\bexpired\b"""),
        Regex("""(?i)saldo\s+(?:tidak\s+cukup|kurang|habis)"""),
        Regex("""(?i)menunggu\s+pembayaran|belum\s+(?:dibayar|terbayar)|pending\s+payment"""),
        Regex("""(?i)\brefund\b|pengembalian\s+dana"""),
        Regex("""(?i)berhasil\s+transfer\s+ke|transfer\s+ke\s+rekening|pembayaran\s+ke\b"""),
        Regex("""(?i)kamu\s+telah\s+membayar|anda\s+telah\s+(?:membayar|mengirim|transfer|mentransfer)"""),
        Regex("""(?i)transfer\s+keluar|pengeluaran|\bdebit\b|\bdebet\b|kirim\s+uang\s+ke|telah\s+terkirim\s+ke""")
    )

    private val PROMO_PATTERNS = listOf(
        Regex("""(?i)\bcashback\b|\bdiskon\b|\bpromo\b|\bvoucher\b|\bkupon\b|\bklaim\b|\bhadiah\b|\bpenawaran\b""")
    )

    private val INCOMING_CONFIRMATION_PATTERNS = listOf(
        Regex("""(?i)\bmasuk\b|\bditerima\b|\bmenerima\b|berhasil\s+terima|terima\s+(?:dana|pembayaran|transfer|uang|qris)"""),
        Regex("""(?i)pembayaran\s+qris|qris\s+(?:masuk|berhasil)|transaksi\s+qris\s+berhasil"""),
        Regex("""(?i)pembayaran\s+berhasil|transaksi\s+berhasil|transaksi\s+sukses|pembayaran\s+sukses|payment\s+(?:success|successful|received)|\bterbayar\b"""),
        Regex("""(?i)transfer\s+masuk|dana\s+masuk|uang\s+masuk|pembayaran\s+masuk|trx\s+masuk|m-transfer|deposit\s+(?:berhasil|masuk|diterima)"""),
        Regex("""(?i)(?:kredit|mutasi\s+kredit)\s+masuk|\bsettlement\b|penerimaan\s+(?:dana|pembayaran|transfer)""")
    )

    /** Konfirmasi masuk kuat; promo dengan kata "masuk" saja bukan pembayaran. */
    private val STRONG_INCOMING_PATTERNS = listOf(
        Regex("""(?i)pembayaran\s+qris|qris\s+(?:masuk|berhasil)|transfer\s+masuk|dana\s+masuk|uang\s+masuk|pembayaran\s+masuk"""),
        Regex("""(?i)(?:menerima|diterima|terima)\s+(?:dana|pembayaran|transfer|uang|qris)|pembayaran\s+(?:berhasil|diterima)""")
    )

    private val UNIT_AMOUNT_PATTERN = Regex(
        """(?i)(?:rp\.?|idr)\s*(\d+(?:[.,]\d+)?)\s*(ribu|rb|juta|jt)\b|\b(?:sebesar|sejumlah|nominal|senilai)\s*(?:rp\.?|idr)?\s*(\d+(?:[.,]\d+)?)\s*(ribu|rb|juta|jt)\b"""
    )

    private class KeywordBankParser(
        override val name: String,
        private val packageKeywords: List<String>,
        private val customPatterns: List<Regex> = emptyList()
    ) : BankNotificationParser {
        override fun supports(packageName: String): Boolean {
            val lower = packageName.lowercase()
            return packageKeywords.any { lower.contains(it) }
        }

        override fun extractAmount(text: String): Long {
            for (regex in customPatterns) {
                for (m in regex.findAll(text)) {
                    val amountStart = m.groups[1]?.range?.first ?: m.range.first
                    if (isBalancePreceded(text, amountStart)) continue
                    val v = normalizeAmount(m.groupValues[1])
                    if (v > 0L) return v
                }
            }
            return extractAmountDefault(text)
        }
    }

    private val parsers: List<BankNotificationParser> = listOf(
        KeywordBankParser(
            name = "DanaParser",
            packageKeywords = listOf("dana"),
            customPatterns = listOf(
                Regex("""(?i)(?:terima|saldo\s+masuk|pembayaran\s+qris)[^0-9]{0,20}(?:rp\.?|idr)?\s*([0-9][0-9.,]+)""")
            )
        ),
        KeywordBankParser(
            name = "GopayGobizParser",
            packageKeywords = listOf("gojek", "gopay", "gobiz"),
            customPatterns = listOf(
                Regex("""(?i)(?:gopay|gobiz|qris)[^0-9]{0,25}(?:rp\.?|idr)\s*([0-9][0-9.,]+)""")
            )
        ),
        KeywordBankParser(name = "OvoParser", packageKeywords = listOf("ovo")),
        KeywordBankParser(name = "ShopeePayParser", packageKeywords = listOf("shopee")),
        KeywordBankParser(
            name = "BcaMyBcaParser",
            packageKeywords = listOf("bca")
        ),
        KeywordBankParser(name = "MandiriLivinParser", packageKeywords = listOf("mandiri", "livin")),
        KeywordBankParser(name = "BriBrimoParser", packageKeywords = listOf("bri", "brimo")),
        KeywordBankParser(
            name = "BniJagoBankLainParser",
            packageKeywords = listOf("bni", "wondr", "jago", "seabank", "bsm", "bsi", "cimb", "permata")
        ),
        KeywordBankParser(name = "AuralysParser", packageKeywords = listOf("auralys", "auralyst"))
    )

    fun composeCombinedText(fields: RawNotificationFields): String {
        val parts = mutableListOf<String>()

        fun addUnique(value: String) {
            val clean = value.replace('\u00a0', ' ').trim()
            if (clean.isBlank()) return
            if (parts.none { it.equals(clean, ignoreCase = true) || it.contains(clean) }) {
                parts.add(clean)
            }
        }

        addUnique(fields.titleBig.ifBlank { fields.title })

        if (fields.bigText.isNotBlank()) {
            addUnique(fields.bigText)
        }
        if (fields.text.isNotBlank() && !fields.bigText.contains(fields.text.trim())) {
            addUnique(fields.text)
        }

        for (line in fields.inboxLines) addUnique(line)
        for (msg in fields.messagingMessages) addUnique(msg)
        for (rvText in fields.remoteViewTexts) addUnique(rvText)

        addUnique(fields.summaryText)
        addUnique(fields.infoText)
        addUnique(fields.tickerText)
        addUnique(fields.subText)

        return parts.joinToString(" ").replace(Regex("""\s+"""), " ").trim()
    }

    /**
     * Menghasilkan ringkasan pembayaran ringkas (< 240 karakter) agar tidak mengirim
     * teks UI berlebih yang tidak relevan ke backend.
     */
    fun buildCompactPaymentSummary(sanitizedText: String): String {
        val clean = sanitizedText.replace(Regex("""\s+"""), " ").trim()
        return if (clean.length <= 240) clean else clean.take(240)
    }

    fun extractTransactionReference(text: String): String {
        val inv = INV_REF_PATTERN.find(text)
        if (inv != null) return inv.groupValues[1].uppercase()
        val ref = GENERIC_REF_PATTERN.find(text)
        if (ref != null) return ref.groupValues[1]
        return ""
    }

    fun process(packageName: String, fields: RawNotificationFields): ParsedPaymentPayload {
        val combined = composeCombinedText(fields)
        val parser = parsers.firstOrNull { it.supports(packageName) }
        val parserName = parser?.name ?: "GenericBankParser"

        val metadataSummary = buildString {
            append("parser=").append(parserName)
            if (fields.bigText.isNotBlank()) append(", BigText")
            if (fields.inboxLines.isNotEmpty()) append(", Inbox(${fields.inboxLines.size})")
            if (fields.messagingMessages.isNotEmpty()) append(", Messaging(${fields.messagingMessages.size})")
            if (fields.remoteViewTexts.isNotEmpty()) append(", RemoteViews(${fields.remoteViewTexts.size})")
            append(", len=").append(combined.length)
        }

        if (combined.length < 3) {
            return ParsedPaymentPayload(
                packageName = packageName,
                category = NotificationCategory.EMPTY,
                rawCombinedText = "",
                sanitizedText = "",
                parsedAmount = 0L,
                transactionRef = "",
                parserName = parserName,
                isSecurityAlert = false,
                isEmpty = true,
                metadataSummary = metadataSummary
            )
        }

        // Keamanan Utama: Tolak seluruh OTP, PIN, CVV, password, atau peringatan keamanan
        if (NotificationPrivacyFilter.isSecurityAlert(combined)) {
            return ParsedPaymentPayload(
                packageName = packageName,
                category = NotificationCategory.OTP_OR_SECURITY,
                rawCombinedText = "",
                sanitizedText = "",
                parsedAmount = 0L,
                transactionRef = "",
                parserName = parserName,
                isSecurityAlert = true,
                isEmpty = false,
                metadataSummary = metadataSummary
            )
        }

        val sanitized = NotificationPrivacyFilter.sanitize(combined)
        // Referensi diambil sebelum sanitasi agar digit panjang pada
        // referensi tidak ikut termask di teks; teks yang disimpan
        // dan dikirim tetap versi tersanitasi.
        val reference = extractTransactionReference(combined)

        // Deteksi transaksi gagal / batal / uang keluar (debit)
        if (FAILED_OR_OUTGOING_PATTERNS.any { it.containsMatchIn(sanitized) }) {
            return ParsedPaymentPayload(
                packageName = packageName,
                category = NotificationCategory.TRANSACTION_FAILED,
                rawCombinedText = combined,
                sanitizedText = buildCompactPaymentSummary(sanitized),
                parsedAmount = 0L,
                transactionRef = reference,
                parserName = parserName,
                isSecurityAlert = false,
                isEmpty = false,
                metadataSummary = metadataSummary
            )
        }

        val amount = parser?.extractAmount(sanitized) ?: extractAmountDefault(sanitized)
        val hasIncomingIntent = INCOMING_CONFIRMATION_PATTERNS.any { it.containsMatchIn(sanitized) }
        val hasPromo = PROMO_PATTERNS.any { it.containsMatchIn(sanitized) }
        val hasStrongIncoming = STRONG_INCOMING_PATTERNS.any { it.containsMatchIn(sanitized) }

        val category = when {
            // "cashback masuk Rp10.000" adalah promo, bukan pembayaran QRIS.
            hasPromo && !hasStrongIncoming -> NotificationCategory.REGULAR_NOTIFICATION
            amount <= 0L || !hasIncomingIntent -> NotificationCategory.REGULAR_NOTIFICATION
            else -> NotificationCategory.PAYMENT_SUCCESS
        }

        return ParsedPaymentPayload(
            packageName = packageName,
            category = category,
            rawCombinedText = combined,
            sanitizedText = buildCompactPaymentSummary(sanitized),
            parsedAmount = amount,
            transactionRef = reference,
            parserName = parserName,
            isSecurityAlert = false,
            isEmpty = false,
            metadataSummary = metadataSummary
        )
    }

    private fun isBalancePreceded(text: String, matchStartIndex: Int): Boolean {
        if (matchStartIndex <= 0) return false
        val lookbackStart = maxOf(0, matchStartIndex - 45)
        val prefix = text.substring(lookbackStart, matchStartIndex)
        return BALANCE_CONTEXT_PATTERN.containsMatchIn(prefix)
    }

    fun extractAmountDefault(text: String): Long {
        // Satuan ribu/juta: "Rp1,5 juta", "sebesar 10 ribu".
        for (m in UNIT_AMOUNT_PATTERN.findAll(text)) {
            if (isBalancePreceded(text, m.range.first)) continue
            val rawNumber = m.groupValues[1].ifBlank { m.groupValues[3] }
            val unit = m.groupValues[2].ifBlank { m.groupValues[4] }.lowercase()
            val base = rawNumber.replace(',', '.').toDoubleOrNull() ?: continue
            val multiplier = if (unit == "juta" || unit == "jt") 1_000_000.0 else 1_000.0
            val value = kotlin.math.round(base * multiplier).toLong()
            if (value > 0L) return value
        }

        val contextualMatches = CONTEXTUAL_AMOUNT_PATTERN.findAll(text).toList()
        for (m in contextualMatches) {
            val raw = m.groupValues[1].ifBlank { m.groupValues[2] }
            val amountStart = (m.groups[1] ?: m.groups[2])?.range?.first ?: m.range.first
            // "Pembayaran berhasil. Saldo Rp500.000": nominal saldo
            // bukan nominal transaksi.
            if (isBalancePreceded(text, amountStart)) continue
            val valNum = normalizeAmount(raw)
            if (valNum > 0L) return valNum
        }

        val currencyMatches = CURRENCY_PATTERN.findAll(text).toList()
        for (m in currencyMatches) {
            if (isBalancePreceded(text, m.range.first)) continue
            val valNum = normalizeAmount(m.groupValues[1])
            if (valNum > 0L) return valNum
        }

        val groupedMatches = GROUPED_THOUSANDS_PATTERN.findAll(text).toList()
        for (m in groupedMatches) {
            val valNum = normalizeAmount(m.groupValues[1])
            if (valNum >= 100L && !isBalancePreceded(text, m.range.first)) {
                return valNum
            }
        }

        // Nominal tidak terbaca (hanya saldo): jangan kirim saldo
        // sebagai nominal pembayaran.
        return 0L
    }

    /**
     * Normalisasi nominal Indonesia/internasional:
     * "1.500.000" -> 1500000, "48.500,00" -> 48500,
     * "125,450.00" -> 125450, "1.500,50" -> 1500 (sen dipotong,
     * bukan dikali 100), "1500.50" -> 1500.
     */
    fun normalizeAmount(raw: String?): Long {
        if (raw.isNullOrBlank()) return 0L
        val clean = raw.trim().replace(" ", "").trimEnd('.', ',')
        if (clean.isEmpty()) return 0L

        // Berkelompok ribuan, mungkin dengan desimal 2 digit di akhir.
        if (Regex("""^\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?$""").matches(clean)) {
            val withoutDecimal = clean.replace(Regex("""[.,]\d{2}$"""), "")
            val digits = withoutDecimal.replace(".", "").replace(",", "")
            // Hati-hati: "1.500" adalah ribuan, bukan desimal; pola di
            // atas hanya memotong desimal bila ada kelompok ribuan
            // lain sebelumnya atau desimalnya memang 2 digit.
            val parsed = if (Regex("""^\d{1,3}[.,]\d{3}$""").matches(clean)) {
                clean.replace(".", "").replace(",", "").toLongOrNull() ?: 0L
            } else {
                digits.toLongOrNull() ?: 0L
            }
            return if (parsed > 0L) parsed else 0L
        }

        // Desimal sen tanpa kelompok ribuan: "1500,50" / "1500.50".
        val decimalMatch = Regex("""^(\d+)[.,]\d{1,2}$""").find(clean)
        if (decimalMatch != null) {
            val parsed = decimalMatch.groupValues[1].toLongOrNull() ?: 0L
            return if (parsed > 0L) parsed else 0L
        }

        val digitsOnly = clean.replace(".", "").replace(",", "")
        val parsed = digitsOnly.toLongOrNull() ?: 0L
        return if (parsed > 0L) parsed else 0L
    }
}

/**
 * Ekstraktor metadata Android Notification (BigText, InboxStyle, MessagingStyle, Ticker, dan RemoteViews).
 */
object NotificationExtractor {

    fun extract(context: Context, sbn: StatusBarNotification): ParsedPaymentPayload {
        val pkg = sbn.packageName ?: ""
        val notification = sbn.notification ?: return ParsedPaymentPayload(
            packageName = pkg,
            category = NotificationCategory.EMPTY,
            rawCombinedText = "",
            sanitizedText = "",
            parsedAmount = 0L,
            transactionRef = "",
            parserName = "None",
            isSecurityAlert = false,
            isEmpty = true,
            metadataSummary = "notification=null"
        )

        val extras = notification.extras
        val title = extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim() ?: ""
        val titleBig = extras?.getCharSequence(Notification.EXTRA_TITLE_BIG)?.toString()?.trim() ?: ""
        val text = extras?.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim() ?: ""
        val bigText = extras?.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim() ?: ""
        val subText = extras?.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()?.trim() ?: ""
        val summaryText = extras?.getCharSequence(Notification.EXTRA_SUMMARY_TEXT)?.toString()?.trim() ?: ""
        val infoText = extras?.getCharSequence(Notification.EXTRA_INFO_TEXT)?.toString()?.trim() ?: ""

        val inboxLines = mutableListOf<String>()
        val rawLines = extras?.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
        if (rawLines != null) {
            for (line in rawLines) {
                val s = line?.toString()?.trim() ?: ""
                if (s.isNotBlank()) inboxLines.add(s)
            }
        }

        val messagingMessages = mutableListOf<String>()
        extractMessagingBundles(extras, Notification.EXTRA_MESSAGES, messagingMessages)
        extractMessagingBundles(extras, "android.messages.historic", messagingMessages)

        val tickerText = notification.tickerText?.toString()?.trim() ?: ""

        // RemoteViews aplikasi lain hanya sebagai fallback terakhir
        // bila teks standar tidak memuat angka sama sekali; inflate
        // view aplikasi lain untuk semua notifikasi tidak perlu.
        val standardText = listOf(
            title, titleBig, text, bigText, subText, summaryText, infoText, tickerText
        ).joinToString(" ") + inboxLines.joinToString(" ") +
            messagingMessages.joinToString(" ")
        val remoteViewTexts = mutableListOf<String>()
        if (standardText.none { it.isDigit() }) {
            @Suppress("DEPRECATION")
            extractRemoteViewSafe(context, pkg, notification.bigContentView, remoteViewTexts)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                @Suppress("DEPRECATION")
                extractRemoteViewSafe(context, pkg, notification.headsUpContentView, remoteViewTexts)
            }
            @Suppress("DEPRECATION")
            extractRemoteViewSafe(context, pkg, notification.contentView, remoteViewTexts)
        }

        val fields = RawNotificationFields(
            title = title,
            titleBig = titleBig,
            text = text,
            bigText = bigText,
            subText = subText,
            summaryText = summaryText,
            infoText = infoText,
            inboxLines = inboxLines,
            messagingMessages = messagingMessages,
            tickerText = tickerText,
            remoteViewTexts = remoteViewTexts
        )

        return ModularPaymentParser.process(pkg, fields)
    }

    @Suppress("DEPRECATION")
    private fun extractMessagingBundles(extras: Bundle?, key: String, target: MutableList<String>) {
        if (extras == null) return
        try {
            val parcelables: Array<Parcelable>? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                extras.getParcelableArray(key, Parcelable::class.java)
            } else {
                extras.getParcelableArray(key)
            }
            if (parcelables != null) {
                for (p in parcelables) {
                    val bundle = p as? Bundle ?: continue
                    // Nama pengirim tidak ikut diambil: tidak
                    // diperlukan untuk pencocokan pembayaran.
                    val msgText = bundle.getCharSequence("text")?.toString()?.trim() ?: ""
                    if (msgText.isNotBlank()) target.add(msgText)
                }
            }
        } catch (_: Exception) {}
    }

    @RequiresApi(Build.VERSION_CODES.P)
    @Suppress("DEPRECATION")
    private fun extractSenderPersonName(bundle: Bundle): String {
        val person: Person? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            bundle.getParcelable("sender_person", Person::class.java)
        } else {
            bundle.getParcelable("sender_person")
        }
        return person?.name?.toString()?.trim() ?: ""
    }

    private fun extractRemoteViewSafe(
        context: Context,
        pkg: String,
        rv: RemoteViews?,
        target: MutableList<String>
    ) {
        if (rv == null) return
        try {
            val targetContext = try {
                if (pkg.isNotBlank()) {
                    context.createPackageContext(pkg, Context.CONTEXT_IGNORE_SECURITY)
                } else {
                    context
                }
            } catch (_: Exception) {
                context
            }
            val parent = FrameLayout(targetContext)
            val view = rv.apply(targetContext, parent)
            collectTextViews(view, target)
        } catch (_: Exception) {
            try {
                val parent = FrameLayout(context)
                val view = rv.apply(context, parent)
                collectTextViews(view, target)
            } catch (_: Exception) {}
        }
    }

    private fun collectTextViews(view: View?, target: MutableList<String>) {
        if (view == null) return
        if (view is TextView) {
            val txt = view.text?.toString()?.trim() ?: ""
            if (txt.isNotBlank() && !target.contains(txt)) {
                target.add(txt)
            }
        } else if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                collectTextViews(view.getChildAt(i), target)
            }
        }
    }
}
