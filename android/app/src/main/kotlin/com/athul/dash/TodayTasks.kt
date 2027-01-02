package com.athul.dash

import android.content.Context
import com.athul.dash.WidgetLogic.Task
import java.util.Calendar
import org.json.JSONException
import org.json.JSONObject

/** The tasks Dash has, with those its events are about to add: what is due today and overdue, for the widget and the daily reminder, and what reminds ahead. */
internal object TodayTasks {

    fun read(context: Context, data: WidgetData, now: Calendar, held: Map<String, Boolean> = emptyMap()): List<Task> {
        val ticks = WidgetActions.tickTimes(context)
        val today = WidgetLogic.midnight(now, 0) * 1000

        // `runMaterialize` in `lib/events/materialize.ts`, without writing anything.
        val fromEvents = events(data).flatMap { (id, content) -> fromEvent(data, id, content, now, ticks) }
        return WidgetLogic.withTicks(data.today(now) + fromEvents, WidgetActions.ticks(context), held)
            // Ticked on an earlier day, and only waiting to be saved.
            .filter { !it.done || (ticks[it.id] ?: today) >= today }
    }

    /** The next task of each event whose tasks remind ahead, if Dash has still to make it, however far off. */
    fun ahead(context: Context, data: WidgetData, now: Calendar): List<ReminderLogic.Ringing> {
        val ticks = WidgetActions.tickTimes(context)
        return events(data).flatMap { (id, content) ->
            val ahead = WidgetData.ahead(content.optJSONObject("remind")) ?: return@flatMap emptyList()
            fromEvent(data, id, content, now, ticks, isAnyDay = true)
                .filter { ticks[it.id] == null }
                .map { ReminderLogic.Ringing(it.id, it.title, it.due * 1000, hasTime = false, ahead, it.from) }
        }
    }

    private fun events(data: WidgetData): List<Pair<String, JSONObject>> {
        val owner = data.db.rawQuery("SELECT value FROM device_state WHERE id = 'owner'", emptyArray<String>()).use { if (it.moveToNext()) it.getString(0) else null } ?: return emptyList()
        val sql = "SELECT id, content FROM blocks WHERE page_id = ? AND type = 'event' AND deleted_at IS NULL"
        return data.db.rawQuery(sql, arrayOf(EventLogic.page(owner))).use { rows ->
            buildList {
                while (rows.moveToNext()) try {
                    add(rows.getString(0) to JSONObject(rows.getString(1) ?: "{}"))
                } catch (e: JSONException) {
                    // One that can't be read makes no task in Dash either.
                }
            }
        }
    }

    private fun fromEvent(data: WidgetData, id: String, content: JSONObject, now: Calendar, ticks: Map<String, Long>, isAnyDay: Boolean = false): List<Task> {
        val today = WidgetLogic.dayNumber(now)
        val title = content.text("title").trim()
        val schedule = content.optJSONObject("schedule")?.let(::schedule)
        if (title.isEmpty() || schedule == null || content.opt("active") == false) return emptyList()
        val daysBefore = (content.opt("daysBefore") as? Number)?.toInt()?.takeIf { it >= 0 } ?: 3
        // `taskLead` in `lib/events/events.ts`, or no limit.
        val lead = if (isAnyDay) Int.MAX_VALUE else maxOf(daysBefore, WidgetData.ahead(content.optJSONObject("remind"))?.start ?: 0)
        val lastTask = content.text("lastTaskId")
        val skipped = EventLogic.day(content.text("skippedThrough"))
        var lastKey: String? = content.text("lastMaterializedKey").ifEmpty { null }
        var last: Long? = null
        if (schedule.freq == "interval") {
            val sql = "SELECT CAST(strftime('%s', MAX(json_extract(content, '$.at'))) AS INTEGER) FROM blocks" +
                " WHERE type = 'occurrence' AND deleted_at IS NULL AND json_extract(content, '$.subjectId') = ?"
            last = data.db.rawQuery(sql, arrayOf(content.text("subjectId").ifEmpty { id })).use { if (it.moveToNext() && !it.isNull(0)) localDay(it.getLong(0) * 1000) else null }
        }

        if (lastTask.isNotEmpty()) {
            val finished = ticks[lastTask] ?: data.finishedAt(lastTask)
            if (finished == WidgetData.STILL_OPEN) return emptyList()
            // Finished, but not yet logged on the event.
            if (finished != null && content.text("lastLoggedKey") != lastKey) last = maxOf(last ?: Long.MIN_VALUE, localDay(finished))
        }

        val tasks = mutableListOf<Task>()
        // Goes on past those ticked here already, as Dash will once it has saved them.
        while (true) {
            val day = EventLogic.due(schedule, lead, lastKey, today, last, skipped) ?: return tasks
            if (day > today && !isAnyDay) return tasks
            val key = EventLogic.key(day)
            val taskId = EventLogic.taskId(id, key)
            if (data.hasTask(taskId)) return tasks
            val due = WidgetLogic.midnight(now, (day - today).toInt())
            tasks += Task(taskId, WidgetLogic.stripRefs(content.text("taskTitle").trim().ifEmpty { title }), due, false, "$id/$key")
            val ticked = ticks[taskId] ?: return tasks
            if (schedule.freq == "once") return tasks
            lastKey = key
            last = localDay(ticked)
        }
    }

    private fun localDay(at: Long) = WidgetLogic.dayNumber(Calendar.getInstance().apply { timeInMillis = at })

    private fun JSONObject.text(name: String) = opt(name) as? String ?: ""

    private fun schedule(from: JSONObject): EventLogic.Schedule? {
        fun number(name: String) = (from.opt(name) as? Number)?.toInt()
        return when (val freq = from.text("freq")) {
            "once" -> EventLogic.Schedule(freq, date = EventLogic.day(from.text("date")) ?: return null)
            "weekly" -> EventLogic.Schedule(freq, number("weekday") ?: return null)
            "monthly" -> EventLogic.Schedule(freq, number("day") ?: return null)
            "yearly" -> EventLogic.Schedule(freq, number("month") ?: return null, number("day") ?: return null)
            "interval" -> EventLogic.Schedule(freq, number("days") ?: return null)
            else -> null
        }
    }
}
