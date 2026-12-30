package com.athul.dash

import android.content.Context
import android.graphics.Paint
import android.net.Uri
import android.widget.RemoteViews
import java.util.Calendar

/** Tasks due today or overdue, each with a tick. */
internal class TaskWidget : DashWidget() {

    override fun build(context: Context, data: WidgetData?, size: Size, now: Calendar): RemoteViews {
        if (data == null) return message(context, R.string.widget_open_first, "/")
        val tasks = TodayTasks.read(context, data, now, held)
        val left = WidgetLogic.openCount(tasks)
        val today = WidgetLogic.midnight(now, 0)

        val views = views(context, R.layout.widget_tasks)
        views.setOnClickPendingIntent(android.R.id.background, open(context, "/tasks"))
        views.setOnClickPendingIntent(R.id.widget_add, open(context, "/tasks?new=1"))
        views.setTextViewText(R.id.widget_count, if (left == 0) "" else context.getString(R.string.tasks_left, left))
        views.removeAllViews(R.id.widget_rows)
        views.show(R.id.widget_empty, tasks.isEmpty())

        val scale = maxOf(1f, context.resources.configuration.fontScale)
        val fits = maxOf(1, ((size.height - HEADER_DP) / (ROW_DP * scale)).toInt())
        for (task in tasks.take(fits)) {
            val what = listOfNotNull(task.id, if (task.done) "open" else "done", task.from).joinToString("/")
            val row = views(context, R.layout.widget_task_row).apply {
                setTextViewText(R.id.task_title, task.title.ifEmpty { context.getString(R.string.task_untitled) })
                setImageViewResource(R.id.task_tick, if (task.done) R.drawable.ic_widget_done else R.drawable.ic_widget_open)
                setContentDescription(R.id.task_tick, context.getString(if (task.done) R.string.task_untick else R.string.task_tick, task.title))
                setOnClickPendingIntent(R.id.task_tick, tap(context, Uri.Builder().scheme("task").opaquePart(what).build()))
                if (task.done) {
                    setInt(R.id.task_title, "setPaintFlags", Paint.ANTI_ALIAS_FLAG or Paint.STRIKE_THRU_TEXT_FLAG)
                    setFloat(R.id.task_title, "setAlpha", 0.55f)
                }
                show(R.id.task_overdue, !task.done && task.due < today)
            }
            views.addView(R.id.widget_rows, row)
        }
        return views
    }

    override fun onTap(context: Context, what: Uri) {
        val parts = what.schemeSpecificPart.split("/", limit = 3)
        val (id, done) = parts[0] to (parts[1] == "done")
        WidgetActions.tick(context, id, done, parts.getOrNull(2))
        // Rows that moved at once would put another task under the next tap.
        held.putIfAbsent(id, !done)
        Live.later(HOLD_MS) {
            held.remove(id)
            refresh(context)
        }
    }

    private companion object {
        /** Tasks ticked a moment ago, and whether they were done before. Only Live's thread uses it. */
        val held = mutableMapOf<String, Boolean>()
        const val HOLD_MS = 3_000L
        const val HEADER_DP = 66
        const val ROW_DP = 40
    }
}
