package com.athul.dash

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import java.security.ProviderException
import java.security.UnrecoverableKeyException
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Keeps encrypted copies of keys on this phone. The key that encrypts them never
 * leaves Android's Keystore, which uses it only right after a fingerprint or face
 * check, once per check. There is one for each purpose.
 */
internal object KeyVault {

    /** The stored copy can't be opened any more, and is now forgotten. */
    class Gone : Exception()

    /** Named in `res/xml/data_extraction_rules.xml`, which keeps it on this phone. */
    const val FILE = "key_vault"

    private const val STORE = "AndroidKeyStore"

    private fun prefs(context: Context) = context.getSharedPreferences(FILE, Context.MODE_PRIVATE)
    private fun alias(purpose: String) = "$FILE.$purpose"
    private fun store() = KeyStore.getInstance(STORE).apply { load(null) }
    private fun cipher() = Cipher.getInstance("AES/GCM/NoPadding")

    fun has(context: Context, purpose: String) = prefs(context).contains(purpose)

    fun forget(context: Context, purpose: String) {
        check(prefs(context).edit().remove(purpose).commit())
        store().deleteEntry(alias(purpose))
    }

    /** A cipher to store with. It works only once the prompt has approved it. */
    fun sealer(context: Context, purpose: String): Cipher {
        try {
            val key = store().getKey(alias(purpose), null)
            if (key != null) return cipher().apply { init(Cipher.ENCRYPT_MODE, key) }
        } catch (e: KeyPermanentlyInvalidatedException) {
            forget(context, purpose)
        } catch (e: UnrecoverableKeyException) {
            forget(context, purpose)
        }
        return cipher().apply { init(Cipher.ENCRYPT_MODE, create(purpose)) }
    }

    fun save(context: Context, purpose: String, approved: Cipher, plain: ByteArray) {
        val sealed = approved.doFinal(plain)
        val copy = listOf(approved.iv, sealed).joinToString(".") { Base64.encodeToString(it, Base64.NO_WRAP) }
        check(prefs(context).edit().putString(purpose, copy).commit())
    }

    /** A cipher to read with. It works only once the prompt has approved it. */
    fun opener(context: Context, purpose: String): Cipher {
        try {
            val key = store().getKey(alias(purpose), null)
            val (iv) = copy(context, purpose) ?: throw Gone()
            if (key != null) return cipher().apply { init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv)) }
        } catch (e: KeyPermanentlyInvalidatedException) {
            // A fingerprint or face was added, or all were removed.
        } catch (e: UnrecoverableKeyException) {
            // Some phones say it this way.
        }
        forget(context, purpose)
        throw Gone()
    }

    /** The caller wipes the result. */
    fun read(context: Context, purpose: String, approved: Cipher): ByteArray {
        val (_, sealed) = copy(context, purpose) ?: throw Gone()
        try {
            return approved.doFinal(sealed)
        } catch (e: AEADBadTagException) {
            forget(context, purpose)
            throw Gone()
        }
    }

    private fun copy(context: Context, purpose: String) =
        prefs(context).getString(purpose, null)?.split(".")?.map { Base64.decode(it, Base64.NO_WRAP) }

    private fun create(purpose: String): SecretKey {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            try {
                return generate(purpose, true)
            } catch (e: ProviderException) {
                // No separate security chip, or it can't do this. The normal store is still in secure hardware on most phones.
            }
        }
        return generate(purpose, false)
    }

    private fun generate(purpose: String, strongBox: Boolean): SecretKey {
        val spec = KeyGenParameterSpec.Builder(alias(purpose), KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            spec.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
        } else {
            // -1: a check for every use, and only a fingerprint or face counts.
            @Suppress("DEPRECATION")
            spec.setUserAuthenticationValidityDurationSeconds(-1)
        }
        if (strongBox && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) spec.setIsStrongBoxBacked(true)
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE).apply { init(spec.build()) }.generateKey()
    }
}
