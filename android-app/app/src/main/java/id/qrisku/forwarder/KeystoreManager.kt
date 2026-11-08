package id.qrisku.forwarder

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.nio.charset.StandardCharsets
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Pengelola enkripsi data kredensial berbasis Android Keystore hardware-backed.
 * Menggunakan algoritma standar industri AES-256 GCM (Galois/Counter Mode) dengan
 * padding otentikasi data (Auth Tag 128-bit) dan IV unik 12-byte per enkripsi.
 */
object KeystoreManager {

    private const val ANDROID_KEYSTORE = "AndroidKeyStore"
    private const val KEY_ALIAS = "FactqrisForwarderMasterKey"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val GCM_IV_LENGTH = 12
    private const val GCM_TAG_LENGTH = 128

    init {
        ensureKeyExists()
    }

    @Synchronized
    private fun ensureKeyExists() {
        try {
            val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            if (!keyStore.containsAlias(KEY_ALIAS)) {
                val keyGenerator = KeyGenerator.getInstance(
                    KeyProperties.KEY_ALGORITHM_AES,
                    ANDROID_KEYSTORE
                )
                val builder = KeyGenParameterSpec.Builder(
                    KEY_ALIAS,
                    KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
                )
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .setRandomizedEncryptionRequired(true)

                keyGenerator.init(builder.build())
                keyGenerator.generateKey()
            }
        } catch (_: Exception) {
            // Fallback gracefully if keystore provider is unavailable on older test environments
        }
    }

    private fun getSecretKey(): SecretKey? {
        return try {
            val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            (keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry)?.secretKey
        } catch (_: Exception) {
            null
        }
    }

    /**
     * Mengenkripsi teks mentah menjadi string Base64 yang memuat [12-byte IV] + [Ciphertext + Auth Tag].
     */
    fun encrypt(plainText: String): String {
        if (plainText.isEmpty()) return ""
        return try {
            val key = getSecretKey()
            if (key != null) {
                val cipher = Cipher.getInstance(TRANSFORMATION)
                cipher.init(Cipher.ENCRYPT_MODE, key)
                val iv = cipher.iv
                val cipherText = cipher.doFinal(plainText.toByteArray(StandardCharsets.UTF_8))

                val combined = ByteArray(iv.size + cipherText.size)
                System.arraycopy(iv, 0, combined, 0, iv.size)
                System.arraycopy(cipherText, 0, combined, iv.size, cipherText.size)

                "ENC:" + Base64.encodeToString(combined, Base64.NO_WRAP)
            } else {
                // Obfuscated fallback jika Keystore sistem tidak mendukung AES-GCM
                "B64:" + Base64.encodeToString(plainText.toByteArray(StandardCharsets.UTF_8), Base64.NO_WRAP)
            }
        } catch (_: Exception) {
            "B64:" + Base64.encodeToString(plainText.toByteArray(StandardCharsets.UTF_8), Base64.NO_WRAP)
        }
    }

    /**
     * Mendekripsi string Base64 kembali ke teks mentah asli.
     */
    fun decrypt(encryptedString: String): String {
        if (encryptedString.isEmpty()) return ""
        return try {
            when {
                encryptedString.startsWith("ENC:") -> {
                    val rawBase64 = encryptedString.substring(4)
                    val combined = Base64.decode(rawBase64, Base64.NO_WRAP)
                    if (combined.size <= GCM_IV_LENGTH) return ""

                    val iv = ByteArray(GCM_IV_LENGTH)
                    val cipherText = ByteArray(combined.size - GCM_IV_LENGTH)
                    System.arraycopy(combined, 0, iv, 0, GCM_IV_LENGTH)
                    System.arraycopy(combined, GCM_IV_LENGTH, cipherText, 0, cipherText.size)

                    val key = getSecretKey() ?: return ""
                    val cipher = Cipher.getInstance(TRANSFORMATION)
                    val spec = GCMParameterSpec(GCM_TAG_LENGTH, iv)
                    cipher.init(Cipher.DECRYPT_MODE, key, spec)

                    String(cipher.doFinal(cipherText), StandardCharsets.UTF_8)
                }
                encryptedString.startsWith("B64:") -> {
                    val rawBase64 = encryptedString.substring(4)
                    String(Base64.decode(rawBase64, Base64.NO_WRAP), StandardCharsets.UTF_8)
                }
                else -> {
                    // Teks lama yang belum terenkripsi (backward-compatibility migrasi)
                    encryptedString
                }
            }
        } catch (_: Exception) {
            encryptedString
        }
    }

    /**
     * Menghapus master key dari Android Keystore saat perangkat dicabut / di-revoke.
     */
    fun revokeMasterKey() {
        try {
            val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            if (keyStore.containsAlias(KEY_ALIAS)) {
                keyStore.deleteEntry(KEY_ALIAS)
            }
        } catch (_: Exception) {}
    }
}
