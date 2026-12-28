package com.athul.dash

import java.net.URI
import java.net.URLDecoder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
    fun opensForPicturesWithNoWords() {
        assertEquals("1", read(Share.route("", "", true)!!)["pictures"])
        assertNull(read(Share.route("", "a")!!)["pictures"])
    }

    @Test
    fun readsOnlyOtherAppsPictures() {
        val app = "com.athul.dash"
        assertTrue(SharedPictures.allowed("content", "media", app))
        assertTrue(SharedPictures.allowed("content", "com.athul.dashboard.files", app))
        assertFalse(SharedPictures.allowed("content", "com.athul.dash.fileprovider", app))
        assertFalse(SharedPictures.allowed("content", "0@com.athul.dash.fileprovider", app))
        assertFalse(SharedPictures.allowed("file", null, app))
    }

    @Test
    fun convertsWhatTheWebAppCannotKeep() {
        assertTrue(SharedPictures.mustConvert("image/heic", 10))
        assertTrue(SharedPictures.mustConvert("image/png", SharedPictures.STORED_BYTES + 1))
        assertFalse(SharedPictures.mustConvert("image/jpeg", SharedPictures.STORED_BYTES))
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
