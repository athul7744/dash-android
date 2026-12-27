package com.athul.dash;

import java.util.HashMap;
import java.util.Map;

/** The web app's item colours (`ITEM_COLOR_PALETTE`); a web test checks that they match. */
final class Palette {

    /** For dots and marks. */
    private static final Map<String, Integer> BRIGHT = new HashMap<>();
    /** For larger fills, as in the tracker's cells. */
    private static final Map<String, Integer> FILL = new HashMap<>();

    static {
        put("amber", 0xfffbbf24, 0xffbb4d00);
        put("orange", 0xfffb923c, 0xffca3500);
        put("yellow", 0xfffacc15, 0xffa65f00);
        put("lime", 0xffa3e635, 0xff497d00);
        put("olive", 0xff15803d, 0xff016630);
        put("green", 0xff4ade80, 0xff008236);
        put("emerald", 0xff34d399, 0xff007a55);
        put("teal", 0xff2dd4bf, 0xff00786f);
        put("cyan", 0xff22d3ee, 0xff007595);
        put("sky", 0xff38bdf8, 0xff0069a8);
        put("blue", 0xff3b82f6, 0xff1447e6);
        put("indigo", 0xff818cf8, 0xff4f39f6);
        put("violet", 0xffa78bfa, 0xff7008e7);
        put("purple", 0xff7c3aed, 0xff8200db);
        put("fuchsia", 0xffe879f9, 0xffa800b7);
        put("pink", 0xfff472b6, 0xffc6005c);
        put("blush", 0xfffbcfe8, 0xff9d4661);
        put("rose", 0xfffb7185, 0xffc70036);
        put("red", 0xffef4444, 0xffc10007);
        put("slate", 0xff475569, 0xff45556c);
        put("zinc", 0xff71717a, 0xff52525c);
        put("stone", 0xff78716c, 0xff57534d);
        put("gray", 0xff6b7280, 0xff4a5565);
    }

    private Palette() {}

    static int bright(String name) {
        Integer color = BRIGHT.get(name);
        return color != null ? color : BRIGHT.get("slate");
    }

    static int fill(String name) {
        Integer color = FILL.get(name);
        return color != null ? color : FILL.get("slate");
    }

    private static void put(String name, int bright, int fill) {
        BRIGHT.put(name, bright);
        FILL.put(name, fill);
    }
}
