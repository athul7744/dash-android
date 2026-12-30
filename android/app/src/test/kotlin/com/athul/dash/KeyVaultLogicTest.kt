package com.athul.dash

import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import com.athul.dash.KeyVaultLogic.Ending
import java.io.File
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class KeyVaultLogicTest {

    private val keys = listOf("a-1" to ByteArray(32) { it.toByte() }, "ಕೀ" to ByteArray(32) { (-it).toByte() })

    @Test
    fun givesBackEveryKeyWithItsId() {
        val back = KeyVaultLogic.unpack(KeyVaultLogic.pack(keys))
        assertEquals(keys.map { it.first }, back.map { it.first })
        keys.zip(back) { put, got -> assertArrayEquals(put.second, got.second) }
    }

    @Test
    fun refusesNoKeysAndCutBytes() {
        assertThrows(IllegalArgumentException::class.java) { KeyVaultLogic.pack(emptyList()) }
        val packed = KeyVaultLogic.pack(keys)
        for (size in packed.indices) assertThrows(Exception::class.java) { KeyVaultLogic.unpack(packed.copyOf(size)) }
    }

    @Test
    fun takesCancelAndUsePasswordAsNoFailure() {
        for (code in listOf(BiometricPrompt.ERROR_NEGATIVE_BUTTON, BiometricPrompt.ERROR_USER_CANCELED, BiometricPrompt.ERROR_CANCELED, BiometricPrompt.ERROR_TIMEOUT)) {
            assertEquals(Ending.CANCELLED, KeyVaultLogic.ending(code))
        }
        assertEquals(Ending.WAIT, KeyVaultLogic.ending(BiometricPrompt.ERROR_LOCKOUT))
        assertEquals(Ending.LOCKED, KeyVaultLogic.ending(BiometricPrompt.ERROR_LOCKOUT_PERMANENT))
        assertEquals(Ending.NONE_ENROLLED, KeyVaultLogic.ending(BiometricPrompt.ERROR_NO_BIOMETRICS))
        assertEquals(Ending.FAILED, KeyVaultLogic.ending(BiometricPrompt.ERROR_HW_UNAVAILABLE))
    }

    @Test
    fun saysReadyOnlyWhenItIs() {
        assertEquals("ready", KeyVaultLogic.state(BiometricManager.BIOMETRIC_SUCCESS))
        assertEquals("none-enrolled", KeyVaultLogic.state(BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED))
        for (code in listOf(BiometricManager.BIOMETRIC_STATUS_UNKNOWN, BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE, BiometricManager.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED)) {
            assertEquals("unavailable", KeyVaultLogic.state(code))
        }
    }

    @Test
    fun keepsTheVaultFileOutOfBackupAndTransfer() {
        val rules = File("src/main/res/xml/data_extraction_rules.xml").readText()
        assertEquals(2, rules.split("<exclude domain=\"sharedpref\" path=\"${KeyVault.FILE}.xml\" />").size - 1)
    }
}
