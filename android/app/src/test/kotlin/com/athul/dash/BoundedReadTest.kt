package com.athul.dash

import java.io.IOException
import java.io.InputStream
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class BoundedReadTest {

    private val later = System.nanoTime() + 60_000_000_000L

    @Test
    fun readsAllThatFits() {
        val result = BoundedRead.read("12345".byteInputStream(), 5, false, later)
        assertEquals("12345", String(result.bytes))
        assertTrue(result.complete)
    }

    @Test
    fun cutsWhatIsTooLarge() {
        val result = BoundedRead.read("123456".byteInputStream(), 5, false, later)
        assertEquals(5, result.bytes.size)
        assertFalse(result.complete)
    }

    @Test
    fun stopsAtTheHeadEvenWhenTheTagIsSplit() {
        val slow = object : InputStream() {
            private val page = "<head><title>T</title></HEAD><body>rest".toByteArray()
            private var at = 0

            override fun read() = if (at < page.size) page[at++].toInt() else -1

            override fun read(buffer: ByteArray, from: Int, length: Int): Int {
                if (at >= page.size) return -1
                buffer[from] = page[at++]
                return 1
            }
        }
        assertEquals("<head><title>T</title></HEAD>", String(BoundedRead.read(slow, 1000, true, later).bytes))
    }

    @Test
    fun givesUpAtTheDeadline() {
        assertThrows(IOException::class.java) { BoundedRead.read("123".byteInputStream(), 100, false, System.nanoTime() - 1) }
    }
}
