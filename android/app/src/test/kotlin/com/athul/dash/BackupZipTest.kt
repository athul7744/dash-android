package com.athul.dash

import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class BackupZipTest {

    @get:Rule
    val temp = TemporaryFolder()

    private fun backup(): ByteArray {
        val zip = temp.newFile()
        BackupZip.Writer(zip).use {
            it.write("dash.json", "{\"a\":".toByteArray())
            it.write("dash.json", "1}".toByteArray())
            it.write("files/abc-1", byteArrayOf(1, 2, 3))
        }
        return zip.readBytes()
    }

    private fun zipOf(vararg names: String): ByteArray {
        val bytes = ByteArrayOutputStream()
        ZipOutputStream(bytes).use { zip ->
            for (name in names) {
                zip.putNextEntry(ZipEntry(name))
                zip.write(1)
            }
        }
        return bytes.toByteArray()
    }

    @Test
    fun givesBackWhatWasWritten() {
        val out = temp.newFolder()
        assertEquals(listOf("abc-1"), BackupZip.unpack(backup().inputStream(), out, 1000))
        assertEquals("{\"a\":1}", File(out, "dash.json").readText())
        assertArrayEquals(byteArrayOf(1, 2, 3), File(out, "files/abc-1").readBytes())
    }

    @Test
    fun neverWritesOutsideTheFolder() {
        val parent = temp.newFolder()
        val out = File(parent, "in")
        out.mkdirs()
        val zip = zipOf("dash.json", "../evil", "files/../../evil", "/evil", "files/a/b")
        assertEquals(0, BackupZip.unpack(zip.inputStream(), out, 1000).size)
        assertFalse(File(parent, "evil").exists())
        assertEquals(1, out.list()!!.size)
    }

    @Test
    fun refusesWhatIsNotABackup() {
        assertThrows(BackupZip.NotABackup::class.java) { BackupZip.unpack(zipOf("photo.jpg").inputStream(), temp.newFolder(), 1000) }
        assertThrows(BackupZip.NotABackup::class.java) { BackupZip.unpack("text".byteInputStream(), temp.newFolder(), 1000) }
    }

    @Test
    fun refusesOneCutShortOrTooLarge() {
        val whole = backup()
        assertThrows(IOException::class.java) { BackupZip.unpack(whole.inputStream(0, 45), temp.newFolder(), 1000) }
        assertThrows(IOException::class.java) { BackupZip.unpack(whole.inputStream(), temp.newFolder(), 5) }
    }
}
