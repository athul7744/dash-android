package com.athul.dash;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.widget.RemoteViews;
import java.util.Calendar;

/** What every Dash widget shares: reading off the main thread, sizes, taps and errors. */
abstract class DashWidget extends AppWidgetProvider {

    private static final String TAG = "DashWidget";
    private static final String ACTION_TAP = "com.athul.dash.WIDGET_TAP";

    /** The widget's drawable area in dp, as the phone is held now. */
    static final class Size {

        final int width;
        final int height;

        Size(int width, int height) {
            this.width = width;
            this.height = height;
        }
    }

    /** Builds one widget. `data` is null until Dash has been opened once. */
    abstract RemoteViews build(Context context, WidgetData data, Size size, Calendar now) throws Exception;

    /** A tap on a tick or a mood, on a background thread. */
    void onTap(Context context, Uri what) {}

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        inBackground(() -> {
            draw(context, manager, ids);
            Live.INSTANCE.plan(context);
        });
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        inBackground(() -> draw(context, manager, new int[] { id }));
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!ACTION_TAP.equals(intent.getAction()) || intent.getData() == null) {
            super.onReceive(context, intent);
            return;
        }
        Uri what = intent.getData();
        inBackground(() -> {
            onTap(context, what);
            refresh(context);
            Reminders.INSTANCE.update(context);
            DashWidgetPlugin.tellApp(context);
        });
    }

    private void inBackground(Runnable work) {
        Live.INSTANCE.run(goAsync(), work);
    }

    /** Redraws every placed widget of this kind. Call on Live's thread. */
    void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        draw(context, manager, manager.getAppWidgetIds(new ComponentName(context, getClass())));
    }

    private void draw(Context context, AppWidgetManager manager, int[] ids) {
        if (ids.length == 0) return;
        try (WidgetData data = WidgetData.open(context)) {
            Calendar now = Calendar.getInstance();
            for (int id : ids) manager.updateAppWidget(id, build(context, data, sizeOf(context, manager, id), now));
        } catch (Exception e) {
            Log.e(TAG, getClass().getSimpleName() + " failed", e);
            for (int id : ids) manager.updateAppWidget(id, message(context, R.string.widget_error, "/"));
        }
    }

    private static Size sizeOf(Context context, AppWidgetManager manager, int id) {
        Bundle options = manager.getAppWidgetOptions(id);
        boolean portrait = context.getResources().getConfiguration().orientation != Configuration.ORIENTATION_LANDSCAPE;
        return new Size(
            options.getInt(portrait ? AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH : AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH),
            options.getInt(portrait ? AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT : AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)
        );
    }

    static RemoteViews views(Context context, int layout) {
        return new RemoteViews(context.getPackageName(), layout);
    }

    /** A widget with nothing but a line of text. */
    static RemoteViews message(Context context, int text, String route) {
        RemoteViews views = views(context, R.layout.widget_message);
        views.setTextViewText(R.id.widget_message, context.getString(text));
        views.setOnClickPendingIntent(android.R.id.background, open(context, route));
        return views;
    }

    static void show(RemoteViews views, int id, boolean visible) {
        views.setViewVisibility(id, visible ? View.VISIBLE : View.GONE);
    }

    /** Opens Dash at one of MainActivity's routes. */
    static PendingIntent open(Context context, String route) {
        Intent intent = new Intent(context, MainActivity.class)
            .setAction(Intent.ACTION_VIEW)
            .setData(Uri.parse("dash-widget:" + route))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Calls onTap with `what`. */
    PendingIntent tap(Context context, Uri what) {
        Intent intent = new Intent(context, getClass()).setAction(ACTION_TAP).setData(what)
            // Without this Android may hold a tap back while the phone is busy.
            .addFlags(Intent.FLAG_RECEIVER_FOREGROUND);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
}
