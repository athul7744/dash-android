package com.athul.dash

import java.net.URI
import java.net.URLDecoder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ShareTest {

    private fun read(route: String): Map<String, String> {
        val url = URI("https://localhost$route")
        assertEquals("/share", url.path)
        assertNull(url.fragment)
        return url.rawQuery.split("&").associate { it.substringBefore("=") to URLDecoder.decode(it.substringAfter("="), "UTF-8") }
    }

    @Test
    fun keepsTheTextWhole() {
        val text = "50% off & more #1 + a=b?\nhttps://example.com/a?b=1&c=2#d \"ನಮಸ್ಕಾರ\" 🙂"
        assertEquals(mapOf("title" to "A & B", "text" to text), read(Share.route("A & B", text)!!))
    }

    @Test
    fun hasNoScreenForNothing() = assertNull(Share.route(" ", "\n"))

    @Test
    fun cutsWhatAnAddressCannotHold() {
        val route = Share.route("", "ಕ".repeat(500_000))!!
        assertEquals(Share.MOST, read(route)["text"]!!.length)
        assertTrue(route.length < 2_000_000)
    }
}
