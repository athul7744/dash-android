package com.athul.dash;

import android.content.Context;
import android.graphics.Paint;
import android.net.Uri;
import android.widget.RemoteViews;
import com.athul.dash.WidgetLogic.Task;
import java.util.Calendar;
import java.util.List;

/** Tasks due today or overdue, each with a tick. */
public class TaskWidget extends DashWidget {

    private static final int HEADER_DP = 66;
    private static final int ROW_DP = 40;

    @Override
    RemoteViews build(Context context, WidgetData data, Size size, Calendar now) {
        if (data == null) return message(context, R.string.widget_open_first, "/");
        List<Task> tasks = TodayTasks.INSTANCE.read(context, data, now);
        int left = WidgetLogic.openCount(tasks);
        long today = WidgetLogic.midnight(now, 0);

        RemoteViews views = views(context, R.layout.widget_tasks);
        views.setOnClickPendingIntent(android.R.id.background, open(context, "/tasks"));
        views.setOnClickPendingIntent(R.id.widget_add, open(context, "/tasks?new=1"));
        views.setTextViewText(R.id.widget_count, left == 0 ? "" : context.getString(R.string.tasks_left, left));
        views.removeAllViews(R.id.widget_rows);
        show(views, R.id.widget_empty, tasks.isEmpty());

        float scale = Math.max(1, context.getResources().getConfiguration().fontScale);
        int fits = Math.max(1, (int) ((size.height - HEADER_DP) / (ROW_DP * scale)));
        for (Task task : tasks.subList(0, Math.min(fits, tasks.size()))) {
            RemoteViews row = views(context, R.layout.widget_task_row);
            row.setTextViewText(R.id.task_title, task.title.isEmpty() ? context.getString(R.string.task_untitled) : task.title);
            row.setImageViewResource(R.id.task_tick, task.done ? R.drawable.ic_widget_done : R.drawable.ic_widget_open);
            row.setContentDescription(
                R.id.task_tick,
                context.getString(task.done ? R.string.task_untick : R.string.task_tick, task.title)
            );
            row.setOnClickPendingIntent(
                R.id.task_tick,
                tap(context, new Uri.Builder().scheme("task").opaquePart(task.id + (task.done ? "/open" : "/done") + (task.from == null ? "" : "/" + task.from)).build())
            );
            if (task.done) {
                row.setInt(R.id.task_title, "setPaintFlags", Paint.ANTI_ALIAS_FLAG | Paint.STRIKE_THRU_TEXT_FLAG);
                row.setFloat(R.id.task_title, "setAlpha", 0.55f);
            }
            show(row, R.id.task_overdue, !task.done && task.due < today);
            views.addView(R.id.widget_rows, row);
        }
        return views;
    }

    @Override
    void onTap(Context context, Uri what) {
        String[] parts = what.getSchemeSpecificPart().split("/", 3);
        WidgetActions.tick(context, parts[0], "done".equals(parts[1]), parts.length > 2 ? parts[2] : null);
    }
}
