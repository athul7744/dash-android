package com.athul.dash

import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import java.io.ByteArrayInputStream
import java.io.DataInputStream
import java.nio.ByteBuffer

/** The parts of the key vault that need no phone. */
internal object KeyVaultLogic {

    /** How a prompt that opened nothing ended. */
    enum class Ending { CANCELLED, WAIT, LOCKED, NONE_ENROLLED, FAILED }

    /**
     * Keys and their ids as one run of bytes. Not JSON: text can't be wiped from memory, bytes can.
     * The caller wipes the result.
     */
    fun pack(keys: List<Pair<String, ByteArray>>): ByteArray {
        require(keys.isNotEmpty())
        val ids = keys.map { it.first.toByteArray() }
        // Sized up front, as a buffer that grows leaves copies behind.
        val out = ByteBuffer.allocate(4 + keys.indices.sumOf { 4 + ids[it].size + 4 + keys[it].second.size })
        out.putInt(keys.size)
        for ((i, key) in keys.withIndex()) {
            out.putInt(ids[i].size).put(ids[i])
            out.putInt(key.second.size).put(key.second)
        }
        return out.array()
    }

    /** The caller wipes both the keys and what they came from. */
    fun unpack(packed: ByteArray): List<Pair<String, ByteArray>> {
        val input = DataInputStream(ByteArrayInputStream(packed))
        fun next(): ByteArray {
            val size = input.readInt()
            require(size in 0..input.available())
            return ByteArray(size).also { input.readFully(it) }
        }
        return List(input.readInt().also { require(it in 1..packed.size) }) { String(next()) to next() }
    }

    fun ending(error: Int) = when (error) {
        BiometricPrompt.ERROR_NEGATIVE_BUTTON,
        BiometricPrompt.ERROR_USER_CANCELED,
        BiometricPrompt.ERROR_CANCELED,
        BiometricPrompt.ERROR_TIMEOUT -> Ending.CANCELLED
        BiometricPrompt.ERROR_LOCKOUT -> Ending.WAIT
        BiometricPrompt.ERROR_LOCKOUT_PERMANENT -> Ending.LOCKED
        BiometricPrompt.ERROR_NO_BIOMETRICS -> Ending.NONE_ENROLLED
        else -> Ending.FAILED
    }

    /** What `biometricState` in `biometric.ts` answers. */
    fun state(canAuthenticate: Int) = when (canAuthenticate) {
        BiometricManager.BIOMETRIC_SUCCESS -> "ready"
        BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "none-enrolled"
        else -> "unavailable"
    }
}
