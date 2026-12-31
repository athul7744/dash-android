package com.athul.dash

import org.junit.Assert.assertEquals
import org.junit.Test

class RouteMapperTest {

    @Test
    fun mapsPagesAndTheirData() {
        assertEquals("/", RouteMapper.map("/"))
        assertEquals("/tasks.html", RouteMapper.map("/tasks"))
        assertEquals("/tasks.html", RouteMapper.map("/tasks/"))
        assertEquals("/tasks.txt", RouteMapper.map("/tasks.txt"))
        assertEquals("/tracker/week.html", RouteMapper.map("/tracker/week"))
        assertEquals("/notes.html", RouteMapper.map("/notes"))
        assertEquals("/notes/_.html", RouteMapper.map("/notes/3f2a"))
        assertEquals("/notes/_.txt", RouteMapper.map("/notes/3f2a.txt"))
        assertEquals("/notes/_/__next._tree.txt", RouteMapper.map("/notes/3f2a/__next._tree.txt"))
        assertEquals("/notes/__next._tree.txt", RouteMapper.map("/notes/__next._tree.txt"))
        assertEquals("/day/_.html", RouteMapper.map("/day/2026-12-27"))
        assertEquals("/read/_.html", RouteMapper.map("/read/3f2a"))
        assertEquals("/bookmarks/sort.html", RouteMapper.map("/bookmarks/sort"))
        assertEquals("/_next/static/a.js", RouteMapper.map("/_next/static/a.js"))
        assertEquals("/icon.svg", RouteMapper.map("/icon.svg"))
    }
}
