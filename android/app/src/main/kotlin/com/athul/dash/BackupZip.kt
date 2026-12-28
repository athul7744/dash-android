package com.athul.dash

import java.io.Closeable
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

/** A backup file: `dash.json` and `files/<id>` (see the web app's `backup/format.ts`). */
internal object BackupZip {

    private const val DATA = "dash.json"
    private const val FILES = "files/"
    // An entry name decides where its bytes are written, so only these two shapes are taken.
    private val FILE = Regex("files/[A-Za-z0-9_-]{1,64}")

    class NotABackup : IOException()

    class Writer(target: File) : Closeable {

        private val zip = ZipOutputStream(target.outputStream().buffered())
        private var open: String? = null

        fun write(name: String, bytes: ByteArray) {
            if (!isKnown(name)) throw IOException("Unknown entry")
            if (name != open) {
                if (open != null) zip.closeEntry()
                zip.putNextEntry(ZipEntry(name))
                open = name
            }
            zip.write(bytes)
        }

        override fun close() = zip.close()
    }

    /** Unpacks into an empty folder and returns the ids of the files. Throws when the zip is cut short. */
    fun unpack(input: InputStream, folder: File, maxBytes: Long): List<String> {
        val ids = mutableListOf<String>()
        var hasData = false
        var left = maxBytes
        val buffer = ByteArray(64 * 1024)
        ZipInputStream(input.buffered()).use { zip ->
            while (true) {
                val name = (zip.nextEntry ?: break).name
                if (!isKnown(name)) continue
                val target = File(folder, name)
                val parent = target.parentFile
                if (parent != null && !parent.isDirectory && !parent.mkdirs()) throw IOException("No room")
                target.outputStream().use { out ->
                    while (true) {
                        val read = zip.read(buffer)
                        if (read < 0) break
                        left -= read
                        if (left < 0) throw IOException("Not enough space")
                        out.write(buffer, 0, read)
                    }
                }
                if (name == DATA) hasData = true else ids += name.removePrefix(FILES)
            }
        }
        if (!hasData) throw NotABackup()
        return ids
    }

    private fun isKnown(name: String) = name == DATA || FILE.matches(name)
}
