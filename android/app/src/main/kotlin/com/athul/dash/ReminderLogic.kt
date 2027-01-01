package com.athul.dash

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** When reminders and redraws are due, free of Android so it can be tested alone. Clock times are minutes after midnight. */
internal object ReminderLogic {

    const val DAY = 24 * 60
    /** How often to ask for logged time, as on the web. */
    const val EVERY = 120

    /** "09:30" as minutes, or null. */
    fun parse(clock: String?): Int? {
        val (hour, minute) = Regex("(\\d{2}):(\\d{2})").matchEntire(clock ?: "")?.destructured ?: return null
        return if (hour.toInt() < 24 && minute.toInt() < 60) hour.toInt() * 60 + minute.toInt() else null
    }

    fun format(minutes: Int): String = String.format(Locale.ROOT, "%02d:%02d", minutes / 60, minutes % 60)

    /** The clock times to ask at, every two hours from the first to the last, which may be past midnight. */
    fun askTimes(from: Int, to: Int): List<Int> = (0..Math.floorMod(to - from, DAY) step EVERY).map { (from + it) % DAY }

    /** The first of these clock times after now, in ms since 1970. */
    fun next(now: Calendar, times: List<Int>): Long =
        (0..1).flatMap { day -> times.map { at(now, day, it) } }.filter { it > now.timeInMillis }.min()

    /** An open task with a time of its own, and when that is, in ms. */
    data class Timed(val id: String, val title: String, val due: Long)

    /** When a task is to ring: its time, or later if it was put off since that time was set. Both are `until/due`, as `Reminders` keeps them. */
    fun ringsAt(task: Timed, putOff: Map<String, String>): Long {
        val (until, due) = putOff[task.id]?.split("/")?.mapNotNull { it.toLongOrNull() }?.takeIf { it.size == 2 } ?: return task.due
        return if (due == task.due) until else task.due
    }

    /** A quote in full, with who said it on a line of its own. */
    fun quoteText(text: String, author: String): String = if (author.isBlank()) text else "$text\n\u2014 $author"

    private fun at(now: Calendar, days: Int, minutes: Int): Long {
        val time = now.clone() as Calendar
        time.set(Calendar.HOUR_OF_DAY, minutes / 60)
        time.set(Calendar.MINUTE, minutes % 60)
        time.set(Calendar.SECOND, 0)
        time.set(Calendar.MILLISECOND, 0)
        time.add(Calendar.DAY_OF_MONTH, days)
        return time.timeInMillis
    }

    /** Every ten minutes while a ring's dot has to move, else midnight. */
    fun nextTick(now: Calendar, ring: Boolean): Long {
        val midnight = WidgetLogic.midnight(now, 1) * 1000
        if (!ring) return midnight
        val step = 10 * 60_000L
        return minOf(midnight, (now.timeInMillis / step + 1) * step)
    }

    /** The two full hours before this one, up to the end of this one, as the tracker writes them: local clock time. */
    fun askedSpan(now: Calendar): Pair<String, String> {
        val hour = 3_600_000L
        val wall = now.timeInMillis + now.timeZone.getOffset(now.timeInMillis)
        val start = Math.floorDiv(wall, hour) * hour
        val format = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.ROOT)
        format.timeZone = TimeZone.getTimeZone("UTC")
        return format.format(Date(start - 2 * hour)) to format.format(Date(start + hour))
    }
}
