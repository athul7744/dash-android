package com.athul.dash.spike;

/**
 * Maps an app address to its file in the static export.
 *
 * Notes, days, events and tags have one page each, `_`, which reads the real id
 * off the address (see `offline-shells.ts` in the web app). Next also fetches
 * `.txt` data for those pages, so those paths map the same way.
 */
final class RouteMapper {

    private static final String[] SECTIONS = { "notes", "day", "events", "tags" };

    private RouteMapper() {}

    static String map(String path) {
        String p = path.length() > 1 && path.endsWith("/") ? path.substring(0, path.length() - 1) : path;
        if (p.equals("/") || p.startsWith("/_next/") || p.startsWith("/_capacitor_")) return path;
        for (String section : SECTIONS) {
            String prefix = "/" + section + "/";
            if (!p.startsWith(prefix)) continue;
            String rest = p.substring(prefix.length());
            if (rest.startsWith("__next.")) return p;
            int slash = rest.indexOf('/');
            if (slash >= 0) return prefix + "_" + rest.substring(slash);
            return prefix + "_" + (rest.endsWith(".txt") ? ".txt" : ".html");
        }
        String last = p.substring(p.lastIndexOf('/') + 1);
        return last.contains(".") ? p : p + ".html";
    }
}
