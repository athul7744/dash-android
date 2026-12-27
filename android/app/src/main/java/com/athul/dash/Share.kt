package com.athul.dash

import android.content.Context
import android.content.Intent
import android.widget.Toast
import java.net.URLEncoder

/** Text or a link shared from another app. Dash's share screen shows it, and nothing is saved until the user says so. */
internal object Share {

    /** A page address may hold 2 MB, and one character can take nine bytes of it. */
    const val MOST = 200_000

    /** The screen to open, or null if this isn't a share. */
    @JvmStatic
    fun route(context: Context, intent: Intent): String? {
        if (intent.action != Intent.ACTION_SEND) return null
        val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString().orEmpty()
        val title = (intent.getCharSequenceExtra(Intent.EXTRA_SUBJECT) ?: intent.getCharSequenceExtra(Intent.EXTRA_TITLE))?.toString().orEmpty()
        val route = route(title, text)
        if (route == null) Toast.makeText(context, R.string.share_nothing, Toast.LENGTH_LONG).show()
        else if (text.length > MOST) Toast.makeText(context, R.string.share_cut, Toast.LENGTH_LONG).show()
        // The same thing shared twice is a new form, not the old one.
        return route?.let { "$it&at=${System.currentTimeMillis()}" }
    }

    /** The web app reads these names in `readIncomingSharePayload`. */
    fun route(title: String, text: String): String? {
        if (title.isBlank() && text.isBlank()) return null
        return "/share?title=${encode(title.take(1000))}&text=${encode(text.take(MOST))}"
    }

    private fun encode(text: String) = URLEncoder.encode(text, "UTF-8")
}
