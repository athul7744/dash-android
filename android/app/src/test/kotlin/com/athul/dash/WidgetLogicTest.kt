package com.athul.dash

import com.athul.dash.WidgetLogic.Quote
import com.athul.dash.WidgetLogic.Run
import com.athul.dash.WidgetLogic.Task
import com.athul.dash.WidgetLogic.Total
import java.io.File
import java.util.Calendar
import java.util.GregorianCalendar
import java.util.TimeZone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetLogicTest {

    /** The web app's tests check the same lines (`native-copies.test.ts`). */
    @Test
    fun picksTheSameQuoteAsTheWebApp() {
        val lines = File("../../web/tests/widgets/daily-quotes.csv").readLines()
        assertTrue(lines.size > 50)
        for (line in lines) {
            val (date, count, favorites, pick) = line.split(",")
            val (year, month, dayOfMonth) = date.split("-").map(String::toInt)
            val quotes = List(count.toInt()) { Quote("$it", "", it < favorites.toInt()) }
            val day = GregorianCalendar(year, month - 1, dayOfMonth, 23, 59)
            assertEquals(date, WidgetLogic.dateKey(day))
            assertEquals(line, pick, WidgetLogic.quoteOfTheDay(quotes, WidgetLogic.dayNumber(day))!!.text)
        }
        assertNull(WidgetLogic.quoteOfTheDay(emptyList(), 1))
    }

    @Test
    fun showsUnsavedTicksAndPutsFinishedTasksLast() {
        val tasks = listOf(Task("a", "", 1, false), Task("b", "", 2, true), Task("c", "", 3, false))
        val shown = WidgetLogic.withTicks(tasks, mapOf("a" to true, "b" to false))
        assertEquals("b-c-a+", shown.joinToString("") { it.id + if (it.done) "+" else "-" })
        assertEquals(2, WidgetLogic.openCount(shown))
        // One ticked a moment ago stays where it was, ticked.
        val held = WidgetLogic.withTicks(tasks, mapOf("a" to true), mapOf("a" to false))
        assertEquals("a+c-b+", held.joinToString("") { it.id + if (it.done) "+" else "-" })
    }

    @Test
    fun joinsHoursAndCountsThem() {
        val hours = arrayOfNulls<String>(24)
        for (hour in listOf(0, 1, 5, 23)) hours[hour] = "Sleep"
        for (hour in listOf(2, 3)) hours[hour] = "Work"
        assertEquals(listOf(Run(0, 2, "Sleep"), Run(2, 4, "Work"), Run(5, 6, "Sleep"), Run(23, 24, "Sleep")), WidgetLogic.runs(hours))
        assertEquals(listOf(Total("Sleep", 4), Total("Work", 2)), WidgetLogic.totals(hours))
    }

    @Test
    fun turnsLinksIntoTheirLabels() {
        assertEquals("Call Sam about Trip", WidgetLogic.stripRefs("Call [[Sam]] about [[ Trip |note:3f2a-00]]"))
        assertEquals("$5 [[a|b:1]]", WidgetLogic.stripRefs("$5 [[a|b:1]]"))
        assertEquals("", WidgetLogic.stripRefs(null))
    }

    @Test
    fun findsMidnightAcrossAClockChange() {
        val day = GregorianCalendar(TimeZone.getTimeZone("America/New_York"))
        day.set(2026, Calendar.MARCH, 8, 15, 30, 10)
        assertEquals(23 * 3600L, WidgetLogic.midnight(day, 1) - WidgetLogic.midnight(day, 0))
    }
}
