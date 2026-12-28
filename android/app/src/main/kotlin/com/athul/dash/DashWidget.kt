package com.athul.dash

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.view.View
import android.widget.RemoteViews
import java.util.Calendar

/** What every Dash widget shares: reading off the main thread, sizes, taps and errors. */
internal abstract class DashWidget : AppWidgetProvider() {

    /** The widget's drawable area in dp, as the phone is held now. */
    class Size(val width: Int, val height: Int)

    /** Builds one widget. `data` is null until Dash has been opened once. */
    abstract fun build(context: Context, data: WidgetData?, size: Size, now: Calendar): RemoteViews

    /** A tap on a tick or a mood, on a background thread. */
    open fun onTap(context: Context, what: Uri) {}

    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = inBackground {
        draw(context, manager, ids)
        Live.plan(context)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle?) = inBackground {
        draw(context, manager, intArrayOf(id))
    }

    override fun onReceive(context: Context, intent: Intent) {
        val what = intent.data
        if (intent.action != ACTION_TAP || what == null) return super.onReceive(context, intent)
        inBackground {
            onTap(context, what)
            refresh(context)
            Reminders.update(context)
            DashWidgetPlugin.tellApp(context)
        }
    }

    private fun inBackground(work: () -> Unit) = Live.run(goAsync(), work)

    /** Redraws every placed widget of this kind. Call on Live's thread. */
    fun refresh(context: Context) {
        val manager = AppWidgetManager.getInstance(context)
        draw(context, manager, manager.getAppWidgetIds(ComponentName(context, javaClass)))
    }

    private fun draw(context: Context, manager: AppWidgetManager, ids: IntArray) {
        if (ids.isEmpty()) return
        try {
            WidgetData.open(context).use { data ->
                val now = Calendar.getInstance()
                for (id in ids) manager.updateAppWidget(id, build(context, data, sizeOf(context, manager, id), now))
            }
        } catch (e: Exception) {
            Log.e("DashWidget", "${javaClass.simpleName} failed", e)
            for (id in ids) manager.updateAppWidget(id, message(context, R.string.widget_error, "/"))
        }
    }

    private fun sizeOf(context: Context, manager: AppWidgetManager, id: Int): Size {
        val options = manager.getAppWidgetOptions(id)
        val portrait = context.resources.configuration.orientation != Configuration.ORIENTATION_LANDSCAPE
        return Size(
            options.getInt(if (portrait) AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH else AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH),
            options.getInt(if (portrait) AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT),
        )
    }

    /** Calls onTap with `what`. */
    protected fun tap(context: Context, what: Uri): PendingIntent {
        // Without the flag Android may hold a tap back while the phone is busy.
        val intent = Intent(context, javaClass).setAction(ACTION_TAP).setData(what).addFlags(Intent.FLAG_RECEIVER_FOREGROUND)
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    companion object {
        private const val ACTION_TAP = "com.athul.dash.WIDGET_TAP"

        fun views(context: Context, layout: Int) = RemoteViews(context.packageName, layout)

        /** A widget with nothing but a line of text. */
        fun message(context: Context, text: Int, route: String): RemoteViews =
            views(context, R.layout.widget_message).apply {
                setTextViewText(R.id.widget_message, context.getString(text))
                setOnClickPendingIntent(android.R.id.background, open(context, route))
            }

        fun RemoteViews.show(id: Int, visible: Boolean) = setViewVisibility(id, if (visible) View.VISIBLE else View.GONE)

        /** Opens Dash at one of MainActivity's routes. */
        fun open(context: Context, route: String): PendingIntent =
            PendingIntent.getActivity(context, 0, intent(context, route), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

        fun intent(context: Context, route: String): Intent =
            Intent(context, MainActivity::class.java)
                .setAction(Intent.ACTION_VIEW)
                .setData(Uri.parse("dash-widget:$route"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
}
