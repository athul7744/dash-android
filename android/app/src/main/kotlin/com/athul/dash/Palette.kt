package com.athul.dash

/** The web app's item colours (`ITEM_COLOR_PALETTE`); a web test checks that they match. */
internal object Palette {

    private val colors = HashMap<String, Int>()

    init {
        put("amber", 0xfffbbf24)
        put("orange", 0xfffb923c)
        put("peach", 0xfffed7aa)
        put("rust", 0xffc2410c)
        put("brown", 0xff92400e)
        put("yellow", 0xfffacc15)
        put("mustard", 0xffa16207)
        put("lime", 0xffa3e635)
        put("olive", 0xff15803d)
        put("green", 0xff4ade80)
        put("emerald", 0xff34d399)
        put("mint", 0xffa7f3d0)
        put("teal", 0xff2dd4bf)
        put("cyan", 0xff22d3ee)
        put("sky", 0xff38bdf8)
        put("blue", 0xff3b82f6)
        put("cobalt", 0xff1d4ed8)
        put("indigo", 0xff818cf8)
        put("violet", 0xffa78bfa)
        put("lavender", 0xffddd6fe)
        put("purple", 0xff7c3aed)
        put("fuchsia", 0xffe879f9)
        put("plum", 0xffa21caf)
        put("pink", 0xfff472b6)
        put("blush", 0xfffbcfe8)
        put("rose", 0xfffb7185)
        put("crimson", 0xffbe123c)
        put("red", 0xffef4444)
        put("slate", 0xff475569)
        put("zinc", 0xff71717a)
        put("stone", 0xff78716c)
        put("gray", 0xff6b7280)
    }

    fun color(name: String?): Int = colors[name] ?: colors.getValue("slate")

    private fun put(name: String, color: Long) {
        colors[name] = color.toInt()
    }
}
