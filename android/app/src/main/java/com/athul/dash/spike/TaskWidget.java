package com.athul.dash.spike;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.util.Log;
import android.widget.RemoteViews;

public class TaskWidget extends AppWidgetProvider {

    private static final String TAG = "DashWidget";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                draw(context, manager, ids);
            } finally {
                pending.finish();
            }
        }).start();
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        draw(context, manager, manager.getAppWidgetIds(new ComponentName(context, TaskWidget.class)));
    }

    private static void draw(Context context, AppWidgetManager manager, int[] ids) {
        String text;
        try {
            String title = TaskStore.newestOpenTask(context);
            text = title == null ? context.getString(R.string.widget_empty) : title;
            Log.i(TAG, "read ok, open task found: " + (title != null) + ", widgets: " + ids.length);
        } catch (Exception e) {
            Log.e(TAG, "read failed", e);
            text = context.getString(R.string.widget_error);
        }
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.task_widget);
        views.setTextViewText(R.id.widget_task, text);
        views.setOnClickPendingIntent(
            R.id.widget_root,
            PendingIntent.getActivity(context, 0, new Intent(context, MainActivity.class), PendingIntent.FLAG_IMMUTABLE)
        );
        manager.updateAppWidget(ids, views);
    }
}
