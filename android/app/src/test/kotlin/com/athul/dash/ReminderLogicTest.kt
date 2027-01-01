package com.athul.dash

import java.util.Calendar
import java.util.GregorianCalendar
import java.util.TimeZone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ReminderLogicTest {

    private val india = TimeZone.getTimeZone("Asia/Kolkata")

    private fun time(day: Int, hour: Int, minute: Int, zone: TimeZone = india, month: Int = Calendar.MARCH) =
        GregorianCalendar(zone).apply { clear(); set(2026, month, day, hour, minute, 0) }

    @Test
    fun readsClockTimes() {
        assertEquals(570, ReminderLogic.parse("09:30"))
        assertEquals("09:30", ReminderLogic.format(570))
        for (bad in listOf(null, "", "9:30", "24:00", "12:60", "12:30:00")) assertNull(bad, ReminderLogic.parse(bad))
    }

    @Test
    fun ringsATaskLaterIfPutOffUnlessItsTimeChanged() {
        val task = ReminderLogic.Timed("t", "Call", 1000)
        assertEquals(1000, ReminderLogic.ringsAt(task, emptyMap()))
        assertEquals(5000, ReminderLogic.ringsAt(task, mapOf("t" to "5000/1000")))
        assertEquals(1000, ReminderLogic.ringsAt(task, mapOf("t" to "5000/900")))
        assertEquals(1000, ReminderLogic.ringsAt(task, mapOf("t" to "odd")))
    }

    @Test
    fun asksEveryTwoHoursAlsoPastMidnight() {
        assertEquals(listOf(600, 720, 840), ReminderLogic.askTimes(600, 899))
        assertEquals(listOf(22 * 60, 0, 120), ReminderLogic.askTimes(22 * 60, 120))
        assertEquals(listOf(600), ReminderLogic.askTimes(600, 600))
    }

    @Test
    fun findsTheNextTime() {
        val times = listOf(22 * 60, 0, 120)
        assertEquals(time(4, 22, 0).timeInMillis, ReminderLogic.next(time(4, 9, 0), times))
        assertEquals(time(5, 0, 0).timeInMillis, ReminderLogic.next(time(4, 22, 0), times))
        assertEquals(time(5, 9, 0).timeInMillis, ReminderLogic.next(time(4, 9, 0), listOf(540)))
    }

    @Test
    fun keepsTheClockTimeWhenClocksChange() {
        val york = TimeZone.getTimeZone("America/New_York")
        assertEquals(time(8, 9, 0, york).timeInMillis, ReminderLogic.next(time(7, 10, 0, york), listOf(540)))
    }

    @Test
    fun redrawsEveryTenMinutesForTheRingElseAtMidnight() {
        assertEquals(time(4, 9, 10).timeInMillis, ReminderLogic.nextTick(time(4, 9, 0), true))
        assertEquals(time(5, 0, 0).timeInMillis, ReminderLogic.nextTick(time(4, 23, 55), true))
        assertEquals(time(5, 0, 0).timeInMillis, ReminderLogic.nextTick(time(4, 9, 0), false))
    }

    @Test
    fun namesWhoSaidAQuoteOnlyWhenKnown() {
        assertEquals("Begin.\n\u2014 Ann", ReminderLogic.quoteText("Begin.", "Ann"))
        assertEquals("Begin.", ReminderLogic.quoteText("Begin.", ""))
    }

    @Test
    fun looksTwoFullHoursBackInLocalTime() {
        assertEquals("2026-03-04T12:00:00" to "2026-03-04T15:00:00", ReminderLogic.askedSpan(time(4, 14, 20)))
        assertEquals("2026-03-03T23:00:00" to "2026-03-04T02:00:00", ReminderLogic.askedSpan(time(4, 1, 0)))
    }
}
