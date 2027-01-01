package com.athul.dash

import java.nio.ByteBuffer
import java.security.MessageDigest
import java.util.Calendar
import java.util.TimeZone
import java.util.UUID

/**
 * Which tasks Dash's events would add today: `lib/events/schedule.ts`, step for
 * step, so a reminder can count them before Dash has made them. Days are counted
 * from 1970. `due-events.csv` holds both sides to the same answers.
 */
internal object EventLogic {

    /** `freq` as in the web code; the numbers are its fields in order: weekday, day, month and day, or days. */
    class Schedule(val freq: String, val a: Int = 0, val b: Int = 0, val date: Long? = null)

    /** The namespace of `lib/notes/system-pages.ts`. */
    private val NAMESPACE = UUID.fromString("b6f0e4a2-1c7d-4f3a-9e58-2a4c8d5b1f90")

    /** The id the web code gives the task, so both make the same one. */
    fun taskId(event: String, key: String) = id("$event:$key")

    /** The page that holds this user's events (`systemPageId`). */
    fun page(user: String) = id("event:$user:log")

    private fun id(name: String): String {
        val sha = MessageDigest.getInstance("SHA-1")
        sha.update(ByteBuffer.allocate(16).putLong(NAMESPACE.mostSignificantBits).putLong(NAMESPACE.leastSignificantBits).array())
        val hash = ByteBuffer.wrap(sha.digest(name.toByteArray()))
        val high = hash.long and 0xf000L.inv() or 0x5000L
        val low = hash.long and (3L shl 62).inv() or (1L shl 63)
        return UUID(high, low).toString()
    }

    /** The day whose task is due to be made, or null. Rounds up to `skipped` were passed over. */
    fun due(schedule: Schedule, daysBefore: Int, lastKey: String?, today: Long, last: Long?, skipped: Long? = null): Long? {
        var day = next(schedule, today, last) ?: return null
        if (skipped != null && day <= skipped) day = next(schedule, skipped + 1, skipped) ?: return null
        return if (key(day) != lastKey && today >= day - daysBefore) day else null
    }

    private fun next(schedule: Schedule, today: Long, last: Long?): Long? {
        val now = calendar(today)
        val year = now.get(Calendar.YEAR)
        val month = now.get(Calendar.MONTH)
        return when (schedule.freq) {
            "once" -> schedule.date?.takeIf { it >= today }
            "weekly" -> today + Math.floorMod(schedule.a - (now.get(Calendar.DAY_OF_WEEK) - 1), 7)
            "monthly" -> (0..3).map { clamped(year, month + it, schedule.a) }.firstOrNull { it >= today }
            "yearly" -> (0..1).map { clamped(year + it, schedule.a, schedule.b) }.firstOrNull { it >= today }
            "interval" -> if (last == null) today else last + maxOf(1, schedule.a)
            else -> null
        }
    }

    /** A day of a month, or its last day if it has fewer. */
    private fun clamped(year: Int, month: Int, day: Int): Long {
        val date = calendar(0)
        date.set(year, month, 1)
        date.set(Calendar.DAY_OF_MONTH, minOf(day, date.getActualMaximum(Calendar.DAY_OF_MONTH)))
        return Math.floorDiv(date.timeInMillis, DAY_MS)
    }

    fun key(day: Long): String = WidgetLogic.dateKey(calendar(day))

    /** The day of a `yyyy-MM-dd` key, or null. */
    fun day(key: String?): Long? {
        val (year, month, day) = Regex("(\\d{4})-(\\d{2})-(\\d{2})").matchEntire(key ?: "")?.destructured ?: return null
        val date = calendar(0)
        date.set(year.toInt(), month.toInt() - 1, day.toInt())
        return Math.floorDiv(date.timeInMillis, DAY_MS)
    }

    private const val DAY_MS = 86_400_000L

    private fun calendar(day: Long): Calendar = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply { timeInMillis = day * DAY_MS }
}
