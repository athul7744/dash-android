package com.athul.dash

import android.content.Context
import android.widget.RemoteViews
import java.util.Calendar

/** A bar that opens capture, or a new task, note, quote or bookmark. */
internal class QuickAddWidget : DashWidget() {

    override fun build(context: Context, data: WidgetData?, size: Size, now: Calendar): RemoteViews =
        views(context, R.layout.widget_quick_add).apply {
            setOnClickPendingIntent(R.id.add_capture, open(context, "/?capture=1"))
            setOnClickPendingIntent(R.id.add_task, open(context, "/tasks?new=1"))
            setOnClickPendingIntent(R.id.add_note, open(context, "/notes?new=1"))
            setOnClickPendingIntent(R.id.add_quote, open(context, "/quotes?new=1"))
            setOnClickPendingIntent(R.id.add_bookmark, open(context, "/bookmarks?new=1"))
            show(R.id.add_quote, size.width >= 250)
            show(R.id.add_bookmark, size.width >= 300)
        }
}
