package com.athul.dash

import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

/** The widgets' rules, free of Android so they can be tested alone. */
internal object WidgetLogic {

    /** `from` is `event id/yyyy-MM-dd` for a task that event has still to add, else null. */
    data class Task(val id: String, val title: String, val due: Long, val done: Boolean, val from: String? = null)

    data class Quote(val text: String, val author: String, val favorite: Boolean)

    /** Neighbouring hours that hold the same activity. */
    data class Run(val start: Int, val end: Int, val activity: String)

    data class Total(val activity: String, val hours: Int)

    /** Same grammar as `lib/links/tokens.ts`. */
    private val REF = Regex("""\[\[([^\]|]+?)(?:\|(?:note|task|bookmark|quote|event|day):[0-9a-fA-F-]+)?]]""")

    /**
     * Applies ticks that Dash hasn't saved yet and puts finished tasks last. `held` says which
     * tasks keep the place they had, and whether that was among the finished.
     */
    fun withTicks(tasks: List<Task>, ticks: Map<String, Boolean>, held: Map<String, Boolean> = emptyMap()): List<Task> =
        tasks.map { it.copy(done = ticks[it.id] ?: it.done) }.sortedBy { held[it.id] ?: it.done }

    fun openCount(tasks: List<Task>) = tasks.count { !it.done }

    fun stripRefs(text: String?): String = REF.replace(text.orEmpty()) { it.groupValues[1].trim() }

    fun runs(hours: Array<String?>): List<Run> {
        val runs = mutableListOf<Run>()
        hours.forEachIndexed { hour, activity ->
            if (activity == null) return@forEachIndexed
            val last = runs.lastOrNull()
            if (last != null && last.end == hour && last.activity == activity) runs[runs.lastIndex] = last.copy(end = hour + 1)
            else runs += Run(hour, hour + 1, activity)
        }
        return runs
    }

    /** Hours for each activity, most first. */
    fun totals(hours: Array<String?>): List<Total> =
        hours.filterNotNull().groupingBy { it }.eachCount()
            .map { (activity, count) -> Total(activity, count) }
            .sortedWith(compareByDescending<Total> { it.hours }.thenBy { it.activity })

    /** The quote Dash shows on this day: `lib/quotes/daily.ts`, step for step. */
    fun quoteOfTheDay(quotes: List<Quote>, day: Long): Quote? {
        if (quotes.isEmpty()) return null
        val favorites = quotes.filter { it.favorite }
        val fromFavorites = favorites.isNotEmpty() && hash(day.toInt() xor 0x9e3779b9.toInt()) % 100 < 65
        val pool = if (fromFavorites) favorites else quotes
        return pool[(hash(day.toInt() xor 0x85ebca6b.toInt()) % pool.size).toInt()]
    }

    private fun hash(value: Int): Long {
        var h = value
        h = (h xor (h ushr 16)) * 0x45d9f3b
        h = (h xor (h ushr 16)) * 0x45d9f3b
        return (h xor (h ushr 16)).toLong() and 0xffffffffL
    }

    /** Days since 1970 for a local calendar date. */
    fun dayNumber(local: Calendar): Long {
        val utc = Calendar.getInstance(TimeZone.getTimeZone("UTC"), Locale.ROOT)
        utc.clear()
        utc.set(local[Calendar.YEAR], local[Calendar.MONTH], local[Calendar.DAY_OF_MONTH])
        return utc.timeInMillis / 86_400_000L
    }

    fun dateKey(local: Calendar): String =
        "%04d-%02d-%02d".format(Locale.ROOT, local[Calendar.YEAR], local[Calendar.MONTH] + 1, local[Calendar.DAY_OF_MONTH])

    /** Seconds since 1970 at midnight, `days` from the given date. */
    fun midnight(local: Calendar, days: Int): Long {
        val day = local.clone() as Calendar
        day[Calendar.HOUR_OF_DAY] = 0
        day[Calendar.MINUTE] = 0
        day[Calendar.SECOND] = 0
        day[Calendar.MILLISECOND] = 0
        day.add(Calendar.DAY_OF_MONTH, days)
        return day.timeInMillis / 1000
    }
}
