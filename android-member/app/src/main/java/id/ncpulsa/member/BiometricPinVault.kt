package id.ncpulsa.member

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.biometric.BiometricManager
import java.security.KeyStore
import java.security.MessageDigest
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Stores only an AES-GCM encrypted transaction PIN. The Android Keystore key
 * requires a fresh strong biometric authentication for every encrypt/decrypt.
 * No biometric template or biometric data is accessed by this class.
 */
internal object BiometricPinVault {
    private const val KEYSTORE = "AndroidKeyStore"
    private const val PREFS = "ncpulsa_biometric_pin_v1"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"

    fun canAuthenticate(context: Context): Boolean =
        BiometricManager.from(context).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) ==
            BiometricManager.BIOMETRIC_SUCCESS

    fun hasCredential(context: Context, memberId: String): Boolean =
        preferences(context).contains(prefKey(memberId))

    fun newEncryptCipher(memberId: String): Cipher {
        val alias = keyAlias(memberId)
        val keyStore = KeyStore.getInstance(KEYSTORE).apply { load(null) }
        val existingKey = if (keyStore.containsAlias(alias)) {
            runCatching { keyStore.getKey(alias, null) as? SecretKey }.getOrNull()
        } else null
        if (keyStore.containsAlias(alias) && existingKey == null) {
            keyStore.deleteEntry(alias)
        }
        val key = existingKey ?: run {
            val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
            val builder = KeyGenParameterSpec.Builder(
                alias,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .setUserAuthenticationRequired(true)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                builder.setInvalidatedByBiometricEnrollment(true)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                builder.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
            } else {
                @Suppress("DEPRECATION")
                builder.setUserAuthenticationValidityDurationSeconds(-1)
            }
            generator.init(builder.build())
            generator.generateKey()
        }
        return Cipher.getInstance(TRANSFORMATION).apply { init(Cipher.ENCRYPT_MODE, key) }
    }

    fun newDecryptCipher(context: Context, memberId: String): Cipher {
        val encoded = preferences(context).getString(prefKey(memberId), null)
            ?: throw IllegalStateException("Kredensial biometrik belum tersedia.")
        val payload = Base64.decode(encoded, Base64.NO_WRAP)
        if (payload.size <= 12) throw IllegalStateException("Data biometrik tidak valid.")
        val iv = payload.copyOfRange(0, 12)
        val keyStore = KeyStore.getInstance(KEYSTORE).apply { load(null) }
        val key = keyStore.getKey(keyAlias(memberId), null) as? SecretKey
            ?: throw IllegalStateException("Kunci biometrik tidak tersedia.")
        return Cipher.getInstance(TRANSFORMATION).apply {
            init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
        }
    }

    fun saveAfterBiometric(pin: String, cipher: Cipher, context: Context, memberId: String) {
        require(pin.matches(Regex("[0-9]{6}"))) { "PIN transaksi harus 6 digit." }
        val encrypted = cipher.doFinal(pin.toByteArray(Charsets.UTF_8))
        val payload = cipher.iv + encrypted
        val saved = preferences(context).edit()
            .putString(prefKey(memberId), Base64.encodeToString(payload, Base64.NO_WRAP))
            .commit()
        if (!saved) throw IllegalStateException("Kredensial biometrik tidak dapat disimpan.")
    }

    fun decryptAfterBiometric(cipher: Cipher, context: Context, memberId: String): String {
        val encoded = preferences(context).getString(prefKey(memberId), null)
            ?: throw IllegalStateException("Kredensial biometrik tidak tersedia.")
        val payload = Base64.decode(encoded, Base64.NO_WRAP)
        val plain = cipher.doFinal(payload.copyOfRange(12, payload.size))
        return try {
            String(plain, Charsets.UTF_8).also {
                if (!it.matches(Regex("[0-9]{6}"))) throw IllegalStateException("PIN tersimpan tidak valid.")
            }
        } finally {
            plain.fill(0)
        }
    }

    fun clear(context: Context, memberId: String) {
        runCatching { preferences(context).edit().remove(prefKey(memberId)).commit() }
        runCatching {
            val keyStore = KeyStore.getInstance(KEYSTORE).apply { load(null) }
            val alias = keyAlias(memberId)
            if (keyStore.containsAlias(alias)) keyStore.deleteEntry(alias)
        }
    }

    private fun preferences(context: Context) =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun prefKey(memberId: String) = "pin_" + digest(memberId).take(32)
    private fun keyAlias(memberId: String) = "NcPulsaTransactionPin_" + digest(memberId).take(32)
    private fun digest(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it.toInt() and 0xff) }
}
