package com.athul.dash

/**
 * Maps an app address to its file in the static export.
 *
 * Notes, days, events, tags and saved articles have one page each, `_`, which reads the real id
 * off the address (see `offline-shells.ts` in the web app). Next also fetches
 * `.txt` data for those pages, so those paths map the same way.
 */
internal object RouteMapper {

    private val SECTIONS = listOf("notes", "day", "events", "tags", "read")

    fun map(path: String): String {
        val p = if (path.length > 1) path.removeSuffix("/") else path
        if (p == "/" || p.startsWith("/_next/") || p.startsWith("/_capacitor_")) return path
        for (section in SECTIONS) {
            val prefix = "/$section/"
            if (!p.startsWith(prefix)) continue
            val rest = p.substring(prefix.length)
            if (rest.startsWith("__next.")) return p
            val slash = rest.indexOf('/')
            if (slash >= 0) return "${prefix}_${rest.substring(slash)}"
            return "${prefix}_${if (rest.endsWith(".txt")) ".txt" else ".html"}"
        }
        return if ('.' in p.substringAfterLast('/')) p else "$p.html"
    }
}
