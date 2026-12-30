package com.athul.dash

import android.util.Base64
import android.view.WindowManager
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricPrompt
import androidx.lifecycle.Lifecycle
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.util.concurrent.atomic.AtomicReference
import javax.crypto.Cipher

/** Unlocks with a fingerprint or face, and hides the screen from screenshots. The web half is `lib/encryption/biometric.ts`. */
@CapacitorPlugin(name = "DashKeyVault")
class KeyVaultPlugin : Plugin() {

    /** What waits for the open prompt. Cleared by the first answer, so there is only one. */
    private val waiting = AtomicReference<((Answer) -> Unit)?>()

    /**
     * The page locks as Dash leaves the screen and then asks to show it again, about when Android
     * takes its picture for the list of recent apps. The note may still be in that picture, so wait.
     * Main thread only.
     */
    private var clearOnResume = false

    private sealed interface Answer {
        class Approved(val cipher: Cipher) : Answer
        data object Cancelled : Answer
        class Failed(val message: String, val code: String?) : Answer
    }

    @PluginMethod
    fun state(call: PluginCall) = call.resolve(JSObject().put("state", state()))

    @PluginMethod
    fun has(call: PluginCall) = attempt(call) { call.resolve(JSObject().put("has", KeyVault.has(context, purpose(call)))) }

    @PluginMethod
    fun forget(call: PluginCall) = attempt(call) {
        KeyVault.forget(context, purpose(call))
        call.resolve()
    }

    /** Stores the keys, each `{ id, key }` with the key in base64. `saved` is false when the user cancels, and an older copy stays. */
    @PluginMethod
    fun remember(call: PluginCall) = attempt(call) {
        val purpose = purpose(call)
        if (state() != "ready") return@attempt call.reject(context.getString(R.string.vault_none))
        // Before `sealer`: a new key made now would leave what the open prompt saves unreadable.
        check(waiting.get() == null)
        val packed = packed(call)
        try {
            ask(call, KeyVault.sealer(context, purpose), R.string.vault_remember, packed) { cipher ->
                if (cipher != null) KeyVault.save(context, purpose, cipher, packed)
                call.resolve(JSObject().put("saved", cipher != null))
            }
        } catch (e: Exception) {
            packed.fill(0)
            throw e
        }
    }

    /** The stored keys, or none when the user cancels. Fails with the code "gone" when they can't be opened any more. */
    @PluginMethod
    fun recall(call: PluginCall) = attempt(call) {
        val purpose = purpose(call)
        ask(call, KeyVault.opener(context, purpose), R.string.vault_recall) { cipher ->
            if (cipher == null) return@ask call.resolve()
            val packed = KeyVault.read(context, purpose, cipher)
            val list = JSArray()
            try {
                for ((id, key) in KeyVaultLogic.unpack(packed)) {
                    list.put(JSObject().put("id", id).put("key", Base64.encodeToString(key, Base64.NO_WRAP)))
                    key.fill(0)
                }
            } finally {
                packed.fill(0)
            }
            call.resolve(JSObject().put("keys", list))
        }
    }

    /** Keeps the screen out of screenshots, recordings and the list of recent apps. */
    @PluginMethod
    fun setScreenPrivate(call: PluginCall) {
        val on = call.getBoolean("on") ?: return call.reject("Missing on")
        activity.runOnUiThread {
            clearOnResume = !on && !activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
            if (on) activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
            else if (!clearOnResume) activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
            call.resolve()
        }
    }

    override fun handleOnResume() {
        if (clearOnResume) activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        clearOnResume = false
    }

    /** Android ends the prompt when Dash leaves the screen, but tells of it only on return. The page must not wait for that. */
    override fun handleOnStop() {
        waiting.get()?.let { settle(it, Answer.Cancelled) }
    }

    private fun state() = KeyVaultLogic.state(BiometricManager.from(context).canAuthenticate(BIOMETRIC_STRONG))

    private fun purpose(call: PluginCall) = requireNotNull(call.getString("purpose")?.takeIf { it.isNotBlank() })

    private fun packed(call: PluginCall): ByteArray {
        val list = requireNotNull(call.getArray("keys"))
        val keys = List(list.length()) { i ->
            list.getJSONObject(i).let { it.getString("id") to Base64.decode(it.getString("key"), Base64.DEFAULT) }
        }
        try {
            return KeyVaultLogic.pack(keys)
        } finally {
            keys.forEach { it.second.fill(0) }
        }
    }

    /**
     * Shows the prompt for one use of `cipher`. Keystore refuses the cipher until the
     * check passes, so nothing here can skip it. `then` gets null when the user
     * cancels. `wipe` is cleared however it ends.
     */
    private fun ask(call: PluginCall, cipher: Cipher, reason: Int, wipe: ByteArray? = null, then: (Cipher?) -> Unit) {
        val asker = { answer: Answer ->
            // Off the main thread: a security chip can be slow.
            bridge.execute {
                attempt(call) {
                    when (answer) {
                        is Answer.Approved -> then(answer.cipher)
                        Answer.Cancelled -> then(null)
                        is Answer.Failed -> call.reject(answer.message, answer.code)
                    }
                }
                wipe?.fill(0)
            }
        }
        check(waiting.compareAndSet(null, asker))
        activity.runOnUiThread {
            try {
                show(cipher, reason, asker)
            } catch (e: Exception) {
                settle(asker, Answer.Failed(context.getString(R.string.vault_failed), null))
            }
        }
    }

    private fun show(cipher: Cipher, reason: Int, asker: (Answer) -> Unit) {
        // Off screen, Android shows no prompt and gives no answer.
        if (!activity.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED) || activity.supportFragmentManager.isStateSaved) {
            return settle(asker, Answer.Cancelled)
        }
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle(context.getString(R.string.vault_title))
            .setSubtitle(context.getString(reason))
            .setNegativeButtonText(context.getString(R.string.vault_password))
            .setAllowedAuthenticators(BIOMETRIC_STRONG)
            .build()
        BiometricPrompt(activity, Listener(asker)).authenticate(info, BiometricPrompt.CryptoObject(cipher))
    }

    private inner class Listener(private val asker: (Answer) -> Unit) : BiometricPrompt.AuthenticationCallback() {

        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
            val cipher = result.cryptoObject?.cipher
            settle(asker, if (cipher != null) Answer.Approved(cipher) else Answer.Failed(context.getString(R.string.vault_failed), null))
        }

        override fun onAuthenticationError(code: Int, text: CharSequence) = settle(
            asker,
            when (KeyVaultLogic.ending(code)) {
                KeyVaultLogic.Ending.CANCELLED -> Answer.Cancelled
                KeyVaultLogic.Ending.WAIT -> Answer.Failed(context.getString(R.string.vault_wait), "lockout")
                KeyVaultLogic.Ending.LOCKED -> Answer.Failed(context.getString(R.string.vault_locked), "lockout")
                KeyVaultLogic.Ending.NONE_ENROLLED -> Answer.Failed(context.getString(R.string.vault_none), null)
                KeyVaultLogic.Ending.FAILED -> Answer.Failed(text.toString().ifBlank { context.getString(R.string.vault_failed) }, null)
            },
        )
    }

    /** Answers `asker` if it still waits. A prompt that ended off screen can speak up late, when another one is open. */
    private fun settle(asker: (Answer) -> Unit, answer: Answer) {
        if (waiting.compareAndSet(asker, null)) asker(answer)
    }

    private fun attempt(call: PluginCall, run: () -> Unit) {
        try {
            run()
        } catch (e: KeyVault.Gone) {
            call.reject(context.getString(R.string.vault_gone), "gone")
        } catch (e: Exception) {
            // The cause is left out: it could say something about a key.
            call.reject(context.getString(R.string.vault_failed))
        }
    }
}
