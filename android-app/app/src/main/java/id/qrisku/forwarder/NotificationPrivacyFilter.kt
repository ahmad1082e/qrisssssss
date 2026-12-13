package id.qrisku.forwarder

/**
 * Filter privasi dan klasifikasi keamanan notifikasi.
 * Menjamin OTP, PIN, MPIN, CVV, password, serta peringatan keamanan
 * TIDAK PERNAH disimpan maupun dikirim ke server. Teks pembayaran
 * yang diteruskan dimask dari email, nomor HP, nomor rekening/kartu
 * panjang, dan kode keamanan sebelum disimpan atau dikirim.
 */
object NotificationPrivacyFilter {

    private val CARD_NUMBER_PATTERN = Regex("""\b(?:\d{4}[ -]?){3}\d{4}\b""")

    private val EMAIL_PATTERN = Regex(
        """\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"""
    )

    private val PHONE_PATTERN = Regex(
        """(?:\+62|62|0)[ -]?8(?:[ -]?\d){7,12}\b"""
    )

    /** Deretan digit panjang (rekening/nomor kartu tanpa pemisah). */
    private val LONG_DIGITS_PATTERN = Regex("""\b\d{10,19}\b""")

    /** Digit berkelompok pemisah spasi/strip, mis. nomor rekening. */
    private val GROUPED_DIGITS_PATTERN = Regex("""\b\d{3,4}(?:[ -]\d{3,4}){2,4}\b""")

    private val OTP_PATTERN = Regex(
        """(?i)\b(?:kode\s+otp|otp|kode\s+verifikasi|verification\s+code|kode\s+rahasia|kode\s+masuk|kode\s+token)\D{0,10}(\d{4,8})\b"""
    )

    private val PIN_PATTERN = Regex(
        """(?i)\b(?:pin|mpin|passcode)\s*[:=]?\s*(\d{4,6})\b"""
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
        Regex("""(?i)kode\s+rahasia"""),
        Regex("""(?i)kode\s+masuk"""),
        Regex("""(?i)kode\s+token"""),
        Regex("""(?i)jangan\s+(?:berikan|bagikan)\s+(?:kode|pin|otp|password|kata\s+sandi)"""),
        Regex("""(?i)jangan\s+(?:berikan|bagikan)\s+kepada\s+siapa\s*pun"""),
        Regex("""(?i)do\s+not\s+share"""),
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
        Regex("""(?i)aktivitas\s+mencurigakan"""),
        Regex("""(?i)\b2fa\b|authenticator"""),
        // Redaksi kode tanpa kata OTP: "123456 adalah kode untuk...",
        // "your code is 123456", "kode: 123456", "token 123456".
        // Sempit agar "kode QRIS Rp 100000" / "token listrik" pembayaran
        // sah tidak ikut terblokir.
        Regex("""(?i)\b\d{4,8}\s+(?:adalah|is)\s+(?:kode|code)\b"""),
        Regex("""(?i)\b(?:kode|code)\s*[:=]\s*\d{4,8}\b"""),
        Regex("""(?i)\b\d{4,8}\b[^.]{0,20}\brahasia\b"""),
        Regex("""(?i)\brahasia\b[^.]{0,20}\b\d{4,8}\b"""),
        Regex("""(?i)your\s+code\s+is\s*\d{4,8}"""),
        Regex("""(?i)\btoken\s*[:=]?\s*\d{4,8}\b""")
    )

    /**
     * Memeriksa apakah notifikasi memuat OTP, PIN, kata sandi, CVV, atau peringatan keamanan akun.
     * Notifikasi jenis ini wajib dihentikan di perangkat lokal dan tidak boleh diteruskan.
     * Pola angka berkode (PIN: 1234, kode 123456) ikut diperiksa, bukan hanya frasa.
     */
    fun isSecurityAlert(text: String): Boolean {
        if (text.isBlank()) return false
        if (OTP_PATTERN.containsMatchIn(text)) return true
        if (PIN_PATTERN.containsMatchIn(text)) return true
        if (CVV_PATTERN.containsMatchIn(text)) return true
        return STRICT_OTP_OR_SECURITY_PATTERNS.any { it.containsMatchIn(text) }
    }

    private fun maskKeepingLast4(raw: String): String {
        val digits = raw.filter { it.isDigit() }
        return "****" + digits.takeLast(4)
    }

    /**
     * Membersihkan data sensitif dari teks sebelum disimpan/dikirim:
     * kartu, rekening/digit panjang, nomor HP, email, OTP/PIN/CVV.
     * Nominal berkelompok titik (Rp 10.000) dan referensi
     * alfanumerik tidak ikut termask.
     */
    fun sanitize(rawText: String): String {
        if (rawText.isBlank()) return ""
        var sanitized = rawText

        sanitized = EMAIL_PATTERN.replace(sanitized, "[EMAIL-TERLINDUNGI]")

        sanitized = CARD_NUMBER_PATTERN.replace(sanitized) { matchResult ->
            val clean = matchResult.value.replace(" ", "").replace("-", "")
            "****-****-****-" + clean.takeLast(4)
        }

        sanitized = PHONE_PATTERN.replace(sanitized) { maskKeepingLast4(it.value) }
        sanitized = GROUPED_DIGITS_PATTERN.replace(sanitized) { maskKeepingLast4(it.value) }
        sanitized = LONG_DIGITS_PATTERN.replace(sanitized) { maskKeepingLast4(it.value) }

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
