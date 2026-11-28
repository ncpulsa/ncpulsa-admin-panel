package id.ncpulsa.member

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyStore
import java.security.MessageDigest
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Private, device-local cache for the member-facing catalog.
 *
 * The payload is encrypted with an Android Keystore AES-GCM key and bound to a
 * one-way fingerprint of the current session token. The raw token is never stored.
 * This cache is presentation-only; transaction prices and eligibility are always
 * revalidated by the API.
 */
internal object ProductCatalogCache {
    data class Snapshot(
        val version: String,
        val fetchedAt: Long,
        val items: JSONArray
    )

    private const val PREFS = "ncpulsa_catalog_cache_v1"
    private const val PAYLOAD_KEY = "encrypted_payload"
    private const val KEY_ALIAS = "ncpulsa_product_catalog_cache_v1"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val AAD = "NcPulsa:member-catalog:v1"

    fun read(context: Context, sessionToken: String): Snapshot? {
        return try {
            val encrypted = context.applicationContext
                .getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .getString(PAYLOAD_KEY, null) ?: return null
            val envelope = JSONObject(encrypted)
            val iv = Base64.decode(envelope.getString("iv"), Base64.NO_WRAP)
            val cipherText = Base64.decode(envelope.getString("data"), Base64.NO_WRAP)
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(128, iv))
            cipher.updateAAD(AAD.toByteArray(Charsets.UTF_8))
            val plain = cipher.doFinal(cipherText).toString(Charsets.UTF_8)
            val payload = JSONObject(plain)
            if (payload.optString("session_fingerprint") != fingerprint(sessionToken)) {
                clear(context)
                return null
            }
            val items = payload.optJSONArray("items") ?: return null
            if (items.length() == 0) return null
            Snapshot(
                version = payload.optString("version"),
                fetchedAt = payload.optLong("fetched_at", 0L),
                items = JSONArray(items.toString())
            )
        } catch (_: Exception) {
            // Corrupt, expired-key, or unreadable cache is discarded; never fall back
            // to plaintext storage and never let cache failure block a server request.
            clear(context)
            null
        }
    }

    fun write(context: Context, sessionToken: String, version: String, items: JSONArray) {
        if (sessionToken.isBlank() || version.isBlank() || items.length() == 0) return
        try {
            val payload = JSONObject()
                .put("session_fingerprint", fingerprint(sessionToken))
                .put("version", version)
                .put("fetched_at", System.currentTimeMillis())
                .put("items", JSONArray(items.toString()))
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
            cipher.updateAAD(AAD.toByteArray(Charsets.UTF_8))
            val cipherText = cipher.doFinal(payload.toString().toByteArray(Charsets.UTF_8))
            val envelope = JSONObject()
                .put("iv", Base64.encodeToString(cipher.iv, Base64.NO_WRAP))
                .put("data", Base64.encodeToString(cipherText, Base64.NO_WRAP))
            context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit()
                .putString(PAYLOAD_KEY, envelope.toString())
                .apply()
        } catch (_: Exception) {
            // Cache is an optimization only. A Keystore failure must not affect
            // catalog retrieval or transaction processing.
            clear(context)
        }
    }

    fun clear(context: Context) {
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().remove(PAYLOAD_KEY).apply()
    }

    private fun fingerprint(token: String): String {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(token.toByteArray(Charsets.UTF_8))
        return Base64.encodeToString(digest, Base64.NO_WRAP)
    }

    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val existing = keyStore.getKey(KEY_ALIAS, null) as? SecretKey
        if (existing != null) return existing

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build()
        )
        return generator.generateKey()
    }
}
