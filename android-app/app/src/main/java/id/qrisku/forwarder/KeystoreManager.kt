package id.qrisku.forwarder

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import java.nio.charset.StandardCharsets
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Pengelola enkripsi data kredensial berbasis Android Keystore hardware-backed.
 * Menggunakan AES-256 GCM (Galois/Counter Mode) dengan 12-byte IV acak per enkripsi.
 */
object KeystoreManager {

    private const val TAG = "KeystoreManager"
    private const val ANDROID_KEYSTORE = "AndroidKeyStore"
    private const val KEY_ALIAS = "FactqrisForwarderMasterKey"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val GCM_IV_LENGTH = 12
    private const val GCM_TAG_LENGTH = 128

    @Volatile
    private var cachedKey: SecretKey? = null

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
            // Fallback bila keystore tidak tersedia di lingkungan unit test JVM
        }
    }

    private fun getSecretKey(): SecretKey? {
        cachedKey?.let { return it }
        return try {
            ensureKeyExists()
            val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            val key = (keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry)?.secretKey
            cachedKey = key
            key
        } catch (_: Exception) {
            null
        }
    }

    /**
     * Mengenkripsi teks mentah menjadi string Base64 berisi [12-byte IV] + [Ciphertext + Auth Tag].
     * Melempar exception bila Android Keystore gagal (tidak pernah fallback ke plaintext).
     */
    fun encrypt(plainText: String): String {
        if (plainText.isEmpty()) return ""
        return try {
            val key = getSecretKey()
                ?: throw IllegalStateException("Android Keystore master key unavailable")
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, key)
            val iv = cipher.iv
            val cipherText = cipher.doFinal(plainText.toByteArray(StandardCharsets.UTF_8))

            val combined = ByteArray(iv.size + cipherText.size)
            System.arraycopy(iv, 0, combined, 0, iv.size)
            System.arraycopy(cipherText, 0, combined, iv.size, cipherText.size)

            "ENC:" + Base64.encodeToString(combined, Base64.NO_WRAP)
        } catch (e: Exception) {
            Log.e(TAG, "Enkripsi Keystore gagal: ${e.javaClass.simpleName}", e)
            throw IllegalStateException("Android Keystore encryption failed", e)
        }
    }

    /**
     * Mendekripsi string terenkripsi kembali ke teks asli.
     * Jika dekripsi payload terenkripsi ("ENC:" / "B64:") gagal karena korup/key berubah,
     * mengembalikan "" agar ciphertext mentah tidak pernah dikirim sebagai kredensial ke server.
     */
    fun decrypt(encryptedString: String): String {
        if (encryptedString.isEmpty()) return ""
        return when {
            encryptedString.startsWith("ENC:") -> {
                try {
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
                } catch (_: Exception) {
                    ""
                }
            }
            encryptedString.startsWith("B64:") -> {
                try {
                    val rawBase64 = encryptedString.substring(4)
                    String(Base64.decode(rawBase64, Base64.NO_WRAP), StandardCharsets.UTF_8)
                } catch (_: Exception) {
                    ""
                }
            }
            else -> encryptedString
        }
    }

    /**
     * Menghapus master key dari Android Keystore HANYA saat perangkat dicabut (revoke).
     * Tidak pernah dipanggil ketika pengguna sekadar mengganti API Key.
     */
    fun revokeMasterKey() {
        cachedKey = null
        try {
            val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            if (keyStore.containsAlias(KEY_ALIAS)) {
                keyStore.deleteEntry(KEY_ALIAS)
            }
        } catch (_: Exception) {}
    }
}
