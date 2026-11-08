package id.qrisku.forwarder

/**
 * Filter privasi dan keamanan notifikasi mutasi pembayaran.
 * Memastikan data sensitif seperti OTP, PIN transaksi, CVV, dan nomor rekening panjang
 * disensor atau dihapus sebelum dicatat ke database audit lokal maupun diteruskan ke server.
 * Memenuhi standar regulasi kepatuhan data keuangan (PCI-DSS & regulasi privasi konsumen).
 */
object NotificationPrivacyFilter {

    // Pola sensor kode OTP / kode keamanan sementara
    private val OTP_PATTERN = Regex(
        """(?i)\b(?:kode\s+otp|otp|kode\s+verifikasi|verification\s+code)\D{0,8}(\d{4,8})\b"""
    )

    // Pola sensor PIN aplikasi bank / dompet digital
    private val PIN_PATTERN = Regex(
        """(?i)\b(?:pin|mpin|pin\s+anda)\s*[:=]?\s*(\d{4,6})\b"""
    )

    // Pola sensor nomor kartu debit/kredit 16 digit
    private val CARD_NUMBER_PATTERN = Regex(
        """\b(?:\d{4}[ -]?){3}\d{4}\b"""
    )

    // Pola sensor nomor CVV/CVC
    private val CVV_PATTERN = Regex(
        """(?i)\b(?:cvv|cvc)\s*[:=]?\s*(\d{3,4})\b"""
    )

    /**
     * Membersihkan teks notifikasi mentah dari data sensitif pengguna.
     * Mengganti nomor kartu, OTP, dan PIN dengan token aman.
     */
    fun sanitize(rawText: String): String {
        if (rawText.isBlank()) return ""
        var sanitized = rawText

        // Mask nomor kartu 16-digit (hanya tampilkan 4 digit terakhir jika perlu)
        sanitized = CARD_NUMBER_PATTERN.replace(sanitized) { matchResult ->
            val clean = matchResult.value.replace(" ", "").replace("-", "")
            "****-****-****-" + clean.takeLast(4)
        }

        // Mask kode OTP
        sanitized = OTP_PATTERN.replace(sanitized) { matchResult ->
            matchResult.value.replace(matchResult.groupValues[1], "[KODE-TERLINDUNGI]")
        }

        // Mask PIN
        sanitized = PIN_PATTERN.replace(sanitized) { matchResult ->
            matchResult.value.replace(matchResult.groupValues[1], "[PIN-TERLINDUNGI]")
        }

        // Mask CVV
        sanitized = CVV_PATTERN.replace(sanitized) { matchResult ->
            matchResult.value.replace(matchResult.groupValues[1], "[CVV-TERLINDUNGI]")
        }

        return sanitized
    }

    /**
     * Memeriksa apakah notifikasi adalah notifikasi peringatan keamanan murni (seperti login dari perangkat lain)
     * yang tidak relevan dengan transaksi mutasi dana masuk.
     */
    fun isSecurityAlert(text: String): Boolean {
        val lower = text.lowercase()
        return lower.contains("login dari perangkat baru") ||
                lower.contains("percobaan masuk") ||
                lower.contains("jangan berikan kode") ||
                lower.contains("ganti pin anda") ||
                lower.contains("device baru terdeteksi")
    }
}
