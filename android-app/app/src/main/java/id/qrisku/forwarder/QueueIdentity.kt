package id.qrisku.forwarder

import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.Locale

/**
 * Identitas antrean dan event yang murni (tanpa Android) agar bisa
 * diuji unit test JVM.
 *
 * Antrean offline terikat ke key yang aktif saat event ditangkap.
 * Yang disimpan hanya awalan hash SHA-256 dari key, bukan key mentah,
 * sehingga item toko lama tidak bisa terkirim memakai key toko baru
 * dan key tidak bocor lewat database lokal.
 */
object QueueIdentity {

    /** Awalan hash key (32 hex = 128 bit). Kosong bila key kosong. */
    fun keyHash(apiKey: String): String {
        val clean = apiKey.trim()
        if (clean.isEmpty()) return ""
        return sha256Hex("falyzx-key-v1|$clean").take(32)
    }

    /** Item hanya boleh dikirim bila hash-nya sama dengan key aktif. */
    fun belongsToKey(itemKeyHash: String, activeKeyHash: String): Boolean {
        return itemKeyHash.isNotBlank() && activeKeyHash.isNotBlank() &&
            itemKeyHash == activeKeyHash
    }

    /**
     * Backoff per item: 30 detik, 1, 2, 4, ... menit, maksimum
     * 30 menit, plus jitter deterministik dari seed (id item) supaya
     * banyak item tidak mencoba lagi pada detik yang sama.
     */
    fun backoffMs(retryCount: Int, seed: Long): Long {
        val shift = retryCount.coerceIn(0, 6)
        val base = minOf(30_000L shl shift, 30L * 60_000L)
        val jitter = ((seed * 2654435761L) ushr 16) % 15_000L
        return base + jitter
    }

    fun sha256Hex(input: String): String {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(input.toByteArray(StandardCharsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }
}

/**
 * Idempotency key dan kunci dedupe deterministik dari isi event.
 *
 * Desain agar pembayaran sah kembar tidak dibuang:
 * - Ada referensi transaksi: identitas dari pemilik + package +
 *   referensi + nominal. Posting ulang notifikasi yang sama (update,
 *   group summary, listener tersambung lagi) menghasilkan key yang
 *   sama sehingga server mengenalinya sebagai duplikat, berapa pun
 *   jedanya. Dua pembayaran berbeda punya referensi berbeda.
 * - Tanpa referensi: identitas ikut memakai waktu posting notifikasi
 *   persis (postTime) dan kunci notifikasi sistem. Dua pelanggan
 *   membayar nominal sama dengan teks sama adalah dua notifikasi
 *   berbeda (postTime berbeda) sehingga tidak saling membuang;
 *   pengiriman ulang notifikasi yang sama persis tetap sama.
 */
object EventIdentity {

    fun normalizeText(text: String): String {
        return text.lowercase(Locale.ROOT)
            .replace(Regex("""\s+"""), " ")
            .trim()
    }

    fun idempotencyKey(
        ownerIdentity: String,
        pkg: String,
        amount: Long,
        reference: String,
        sanitizedText: String,
        postTimeMs: Long,
        notificationKey: String = ""
    ): String {
        val ref = reference.trim().uppercase(Locale.ROOT)
        val material = if (ref.isNotBlank()) {
            "ref|$ownerIdentity|${pkg.lowercase(Locale.ROOT)}|$ref|$amount"
        } else {
            "evt|$ownerIdentity|${pkg.lowercase(Locale.ROOT)}|$amount|" +
                "${normalizeText(sanitizedText)}|$postTimeMs|$notificationKey"
        }
        return "idemp_" + QueueIdentity.sha256Hex(material).take(40)
    }

    /**
     * Kunci dedupe lokal. Dengan referensi, jendela panjang aman
     * karena referensi membedakan pembayaran. Tanpa referensi,
     * dedupe hanya untuk notifikasi yang sama persis (postTime +
     * kunci sistem sama), bukan teks/nominal yang sama.
     */
    fun dedupKey(
        pkg: String,
        amount: Long,
        reference: String,
        sanitizedText: String,
        postTimeMs: Long,
        notificationKey: String = ""
    ): String {
        val ref = reference.trim().uppercase(Locale.ROOT)
        return if (ref.isNotBlank()) {
            "ref|${pkg.lowercase(Locale.ROOT)}|$ref|$amount"
        } else {
            "evt|${pkg.lowercase(Locale.ROOT)}|$amount|" +
                "${normalizeText(sanitizedText)}|$postTimeMs|$notificationKey"
        }
    }

    /** Jendela dedupe: 30 menit bila ada referensi, 2 menit bila tidak. */
    fun dedupWindowMs(reference: String): Long {
        return if (reference.isNotBlank()) 30L * 60_000L else 2L * 60_000L
    }
}
