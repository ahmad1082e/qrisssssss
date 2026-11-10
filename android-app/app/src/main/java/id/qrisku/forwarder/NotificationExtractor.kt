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
 * Representasi struktur seluruh metadata teks yang diekstrak dari sebuah Notification Android.
 * Terpisah agar dapat diuji secara penuh oleh unit test JVM.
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

data class ParsedPaymentPayload(
    val packageName: String,
    val rawCombinedText: String,
    val sanitizedText: String,
    val parsedAmount: Long,
    val parserName: String,
    val isSecurityAlert: Boolean,
    val isEmpty: Boolean,
    val metadataSummary: String
)

interface BankNotificationParser {
    val name: String
    fun supports(packageName: String): Boolean
    fun extractAmount(text: String): Long
}

/**
 * Mesin parsing & normalisasi teks notifikasi modular berbasis Kotlin murni.
 */
object ModularPaymentParser {

    private val CURRENCY_PATTERN = Regex(
        """(?i)(?:rp\.?|idr)\s*([0-9][0-9.,]*)"""
    )

    private val CONTEXTUAL_AMOUNT_PATTERN = Regex(
        """(?i)(?:sebesar|sejumlah|nominal|senilai|jumlah|transfer\s+masuk|dana\s+masuk|pembayaran\s+masuk|diterima|masuk)\s*(?:rp\.?|idr)?\s*[:=]?\s*([0-9][0-9.,]*)"""
    )

    private val GROUPED_THOUSANDS_PATTERN = Regex(
        """\b([1-9][0-9]{0,2}(?:[.,][0-9]{3})+)\b"""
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
                val m = regex.find(text)
                if (m != null) {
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
        KeywordBankParser(
            name = "OvoParser",
            packageKeywords = listOf("ovo")
        ),
        KeywordBankParser(
            name = "ShopeePayParser",
            packageKeywords = listOf("shopee")
        ),
        KeywordBankParser(
            name = "BcaMyBcaParser",
            packageKeywords = listOf("bca"),
            customPatterns = listOf(
                Regex("""(?i)(?:idr|rp\.?)\s*([0-9][0-9.,]+)""")
            )
        ),
        KeywordBankParser(
            name = "MandiriLivinParser",
            packageKeywords = listOf("mandiri", "livin")
        ),
        KeywordBankParser(
            name = "BriBrimoParser",
            packageKeywords = listOf("bri", "brimo")
        ),
        KeywordBankParser(
            name = "BniJagoBankLainParser",
            packageKeywords = listOf("bni", "wondr", "jago", "seabank", "bsm", "bsi", "cimb", "permata")
        )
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

        // Prioritaskan BigText sebelum text ringkas bila BigText memuat pesan lebih lengkap
        if (fields.bigText.isNotBlank()) {
            addUnique(fields.bigText)
        }
        if (fields.text.isNotBlank() && !fields.bigText.contains(fields.text.trim())) {
            addUnique(fields.text)
        }

        for (line in fields.inboxLines) {
            addUnique(line)
        }
        for (msg in fields.messagingMessages) {
            addUnique(msg)
        }
        for (rvText in fields.remoteViewTexts) {
            addUnique(rvText)
        }

        addUnique(fields.subText)
        addUnique(fields.infoText)
        addUnique(fields.summaryText)
        addUnique(fields.tickerText)

        return parts.joinToString(" ").replace(Regex("""\s+"""), " ").trim()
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
                rawCombinedText = combined,
                sanitizedText = "",
                parsedAmount = 0L,
                parserName = parserName,
                isSecurityAlert = false,
                isEmpty = true,
                metadataSummary = metadataSummary
            )
        }

        if (NotificationPrivacyFilter.isSecurityAlert(combined)) {
            return ParsedPaymentPayload(
                packageName = packageName,
                rawCombinedText = combined,
                sanitizedText = "",
                parsedAmount = 0L,
                parserName = parserName,
                isSecurityAlert = true,
                isEmpty = false,
                metadataSummary = metadataSummary
            )
        }

        val sanitized = NotificationPrivacyFilter.sanitize(combined)
        val amount = parser?.extractAmount(sanitized) ?: extractAmountDefault(sanitized)

        return ParsedPaymentPayload(
            packageName = packageName,
            rawCombinedText = combined,
            sanitizedText = sanitized,
            parsedAmount = amount,
            parserName = parserName,
            isSecurityAlert = false,
            isEmpty = false,
            metadataSummary = metadataSummary
        )
    }

    fun extractAmountDefault(text: String): Long {
        val currencyMatches = CURRENCY_PATTERN.findAll(text).toList()
        for (m in currencyMatches) {
            val valNum = normalizeAmount(m.groupValues[1])
            if (valNum > 0L) return valNum
        }

        val contextualMatches = CONTEXTUAL_AMOUNT_PATTERN.findAll(text).toList()
        for (m in contextualMatches) {
            val valNum = normalizeAmount(m.groupValues[1])
            if (valNum > 0L) return valNum
        }

        val groupedMatches = GROUPED_THOUSANDS_PATTERN.findAll(text).toList()
        for (m in groupedMatches) {
            val valNum = normalizeAmount(m.groupValues[1])
            if (valNum >= 100L) return valNum
        }

        return 0L
    }

    /**
     * Menormalisasi format rupiah / IDR menjadi nilai Long utuh:
     * - "25.412" -> 25412
     * - "150.317,00" -> 150317
     * - "150,000.00" -> 150000
     * - "50000" -> 50000
     */
    fun normalizeAmount(raw: String?): Long {
        if (raw.isNullOrBlank()) return 0L
        var clean = raw.trim().replace(" ", "")
        // Hapus pecahan desimal ,00 atau .00 di akhir string
        clean = clean.replace(Regex("""[.,]0{2}$"""), "")
        // Hapus semua pemisah ribuan
        clean = clean.replace(".", "").replace(",", "")
        val parsed = clean.toLongOrNull() ?: 0L
        return if (parsed > 0L) parsed else 0L
    }
}

/**
 * Ekstraktor metadata Android Notification (termasuk BigText, InboxStyle, MessagingStyle,
 * Ticker text, dan RemoteViews aplikasi pihak ketiga).
 */
object NotificationExtractor {

    fun extract(context: Context, sbn: StatusBarNotification): ParsedPaymentPayload {
        val pkg = sbn.packageName ?: ""
        val notification = sbn.notification ?: return ParsedPaymentPayload(
            packageName = pkg,
            rawCombinedText = "",
            sanitizedText = "",
            parsedAmount = 0L,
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

        // InboxStyle lines
        val inboxLines = mutableListOf<String>()
        val rawLines = extras?.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
        if (rawLines != null) {
            for (line in rawLines) {
                val s = line?.toString()?.trim() ?: ""
                if (s.isNotBlank()) inboxLines.add(s)
            }
        }

        // MessagingStyle messages (EXTRA_MESSAGES & historical messages)
        val messagingMessages = mutableListOf<String>()
        extractMessagingBundles(extras, Notification.EXTRA_MESSAGES, messagingMessages)
        extractMessagingBundles(extras, "android.messages.historic", messagingMessages)

        val tickerText = notification.tickerText?.toString()?.trim() ?: ""

        // RemoteViews selalu diperiksa dengan aman karena sebagian app perbankan menaruh nominal hanya di RemoteViews
        val remoteViewTexts = mutableListOf<String>()
        extractRemoteViewSafe(context, pkg, notification.bigContentView, remoteViewTexts)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            @Suppress("DEPRECATION")
            extractRemoteViewSafe(context, pkg, notification.headsUpContentView, remoteViewTexts)
        }
        @Suppress("DEPRECATION")
        extractRemoteViewSafe(context, pkg, notification.contentView, remoteViewTexts)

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
                    val msgText = bundle.getCharSequence("text")?.toString()?.trim() ?: ""
                    var sender = bundle.getCharSequence("sender")?.toString()?.trim() ?: ""
                    if (sender.isBlank() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        sender = extractSenderPersonName(bundle)
                    }
                    val entry = listOf(sender, msgText).filter { it.isNotBlank() }.joinToString(": ")
                    if (entry.isNotBlank()) target.add(entry)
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
