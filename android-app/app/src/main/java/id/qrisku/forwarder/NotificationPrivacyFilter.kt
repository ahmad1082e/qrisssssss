package id.qrisku.forwarder

/**
 * Filter privasi dan klasifikasi keamanan notifikasi.
 * Menjamin OTP, PIN, MPIN, CVV, password, serta peringatan keamanan
 * TIDAK PERNAH disimpan maupun dikirim ke server.
 */
object NotificationPrivacyFilter {

    private val CARD_NUMBER_PATTERN = Regex("""\b(?:\d{4}[ -]?){3}\d{4}\b""")

    private val OTP_PATTERN = Regex(
        """(?i)\b(?:kode\s+otp|otp|kode\s+verifikasi|verification\s+code)\D{0,10}(\d{4,8})\b"""
    )

    private val PIN_PATTERN = Regex(
        """(?i)\b(?:pin|mpin|pin\s+anda|passcode)\s*[:=]?\s*(\d{4,6})\b"""
    )

    private val CVV_PATTERN = Regex(
        """(?i)\b(?:cvv|cvc)\s*[:=]?\s*(\d{3,4})\b"""
    )

    private val STRICT_OTP_OR_SECURITY_PATTERNS = listOf(
        Regex("""(?i)\bkode\s+otp\b"""),
        Regex("""(?i)\botp\b"""),
        Regex("""(?i)kode\s+verifikasi"""),
        Regex("""(?i)verification\s+code"""),
        Regex("""(?i)one[- ]time\s+password"""),
        Regex("""(?i)kode\s+keamanan"""),
        Regex("""(?i)jangan\s+(?:berikan|bagikan)\s+kode"""),
        Regex("""(?i)\bmpin\b"""),
        Regex("""(?i)\bpin\s+(?:anda|transaksi)\b"""),
        Regex("""(?i)masukkan\s+pin"""),
        Regex("""(?i)ganti\s+pin"""),
        Regex("""(?i)\bubah\s+pin\b"""),
        Regex("""(?i)\b(?:cvv|cvc)\b"""),
        Regex("""(?i)\bpassword\b|\bkata\s+sandi\b|\bpasscode\b"""),
        Regex("""(?i)login\s+dari\s+perangkat"""),
        Regex("""(?i)percobaan\s+masuk"""),
        Regex("""(?i)device\s+baru\s+terdeteksi"""),
        Regex("""(?i)reset\s+password"""),
        Regex("""(?i)aktivitas\s+mencurigakan""")
    )

    /**
     * Memeriksa apakah notifikasi memuat OTP, PIN, kata sandi, CVV, atau peringatan keamanan akun.
     * Notifikasi jenis ini wajib dihentikan di perangkat lokal dan tidak boleh diteruskan.
     */
    fun isSecurityAlert(text: String): Boolean {
        if (text.isBlank()) return false
        return STRICT_OTP_OR_SECURITY_PATTERNS.any { it.containsMatchIn(text) }
    }

    /**
     * Membersihkan token sensitif dari string teks sebelum diproses atau disimpan ke log lokal.
     */
    fun sanitize(rawText: String): String {
        if (rawText.isBlank()) return ""
        var sanitized = rawText

        sanitized = CARD_NUMBER_PATTERN.replace(sanitized) { matchResult ->
            val clean = matchResult.value.replace(" ", "").replace("-", "")
            "****-****-****-" + clean.takeLast(4)
        }

        sanitized = OTP_PATTERN.replace(sanitized) { matchResult ->
            matchResult.value.replace(matchResult.groupValues[1], "[KODE-TERLINDUNGI]")
        }

        sanitized = PIN_PATTERN.replace(sanitized) { matchResult ->
            matchResult.value.replace(matchResult.groupValues[1], "[PIN-TERLINDUNGI]")
        }

        sanitized = CVV_PATTERN.replace(sanitized) { matchResult ->
            matchResult.value.replace(matchResult.groupValues[1], "[CVV-TERLINDUNGI]")
        }

        return sanitized
    }
}
