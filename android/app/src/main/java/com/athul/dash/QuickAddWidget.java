package com.athul.dash;

import android.content.Context;
import android.widget.RemoteViews;
import java.util.Calendar;

/** A bar that opens capture, or a new task, note, quote or bookmark. */
public class QuickAddWidget extends DashWidget {

    @Override
    RemoteViews build(Context context, WidgetData data, Size size, Calendar now) {
        RemoteViews views = views(context, R.layout.widget_quick_add);
        views.setOnClickPendingIntent(R.id.add_capture, open(context, "/?capture=1"));
        views.setOnClickPendingIntent(R.id.add_task, open(context, "/tasks?new=1"));
        views.setOnClickPendingIntent(R.id.add_note, open(context, "/notes?new=1"));
        views.setOnClickPendingIntent(R.id.add_quote, open(context, "/quotes?new=1"));
        views.setOnClickPendingIntent(R.id.add_bookmark, open(context, "/bookmarks?new=1"));
        show(views, R.id.add_quote, size.width >= 250);
        show(views, R.id.add_bookmark, size.width >= 300);
        return views;
    }
}
