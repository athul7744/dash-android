package com.athul.dash

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream

/** Reads a stream up to a size, a deadline, or the end of an HTML head. */
internal object BoundedRead {

    /** `complete` is false when the stream had more. */
    class Result(val bytes: ByteArray, val complete: Boolean)

    private const val HEAD_END = "</head>"

    fun read(input: InputStream, maxBytes: Int, stopAtHead: Boolean, deadlineNanos: Long): Result {
        val out = ByteArrayOutputStream()
        val buffer = ByteArray(16 * 1024)
        var tail = ""
        while (true) {
            // One past the limit tells a full body from a cut one.
            val read = input.read(buffer, 0, minOf(buffer.size, maxBytes + 1 - out.size()))
            if (read < 0) return Result(out.toByteArray(), true)
            if (out.size() + read > maxBytes) {
                out.write(buffer, 0, maxBytes - out.size())
                return Result(out.toByteArray(), false)
            }
            out.write(buffer, 0, read)
            if (stopAtHead) {
                // The tag can fall across two reads.
                val text = tail + String(buffer, 0, read, Charsets.ISO_8859_1).lowercase()
                if (HEAD_END in text) return Result(out.toByteArray(), false)
                tail = text.takeLast(HEAD_END.length)
            }
            if (System.nanoTime() > deadlineNanos) throw IOException("Too slow")
        }
    }
}
