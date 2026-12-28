package com.athul.dash

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import java.util.Calendar
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * Keeps the widgets current without opening Dash: when data changes, as time
 * passes, and at midnight. All drawing happens on its one thread, so an older
 * picture can never land on top of a newer one.
 */
internal object Live {

    private val worker = Executors.newSingleThreadExecutor()
    private val waiting: MutableSet<String> = ConcurrentHashMap.newKeySet()

    /** Those that change with the clock. */
    private fun clocked() = listOf(TaskWidget(), RingWidget(), MoodWidget(), QuoteWidget())

    /** Runs work for a broadcast, which Android keeps alive until it finishes. */
    fun run(pending: BroadcastReceiver.PendingResult?, work: () -> Unit) {
        worker.execute {
            try {
                work()
            } catch (e: Exception) {
                Log.e("DashLive", "Failed", e)
            } finally {
                pending?.finish()
            }
        }
    }

    /** Dash saved a change to "tasks", "tracker" or "quotes". Changes that come faster than the drawing share one. */
    fun changed(context: Context, kind: String) {
        if (!waiting.add(kind)) return
        run(null) {
            waiting.remove(kind)
            when (kind) {
                "tasks" -> TaskWidget().refresh(context)
                "tracker" -> {
                    RingWidget().refresh(context)
                    MoodWidget().refresh(context)
                }
                "quotes" -> QuoteWidget().refresh(context)
            }
            Reminders.update(context)
        }
    }

    fun start(context: Context) = run(null) {
        plan(context)
        Shortcuts.set(context)
    }

    fun redrawAll(context: Context) {
        for (widget in clocked()) widget.refresh(context)
    }

    /** Sets every alarm Dash needs next. */
    fun plan(context: Context) {
        planTick(context)
        Reminders.plan(context)
    }

    /**
     * The next redraw. It doesn't wake the phone: with the screen off it waits, and
     * runs as soon as the phone wakes.
     */
    fun planTick(context: Context) {
        val manager = AppWidgetManager.getInstance(context)
        val placed = clocked().filter { manager.getAppWidgetIds(ComponentName(context, it.javaClass)).isNotEmpty() }
        val alarm = DashReceiver.alarm(context, DashReceiver.TICK)
        val alarms = context.getSystemService(AlarmManager::class.java)
        if (placed.isEmpty()) return alarms.cancel(alarm)
        val at = ReminderLogic.nextTick(Calendar.getInstance(), placed.any { it is RingWidget })
        setAlarm(context, AlarmManager.RTC, at, alarm)
    }

    /** On time if the user allows that, else when Android sees fit. */
    fun setAlarm(context: Context, type: Int, at: Long, alarm: PendingIntent) {
        val alarms = context.getSystemService(AlarmManager::class.java)
        val exact = canBeExact(context)
        when {
            type == AlarmManager.RTC && exact -> alarms.setExact(type, at, alarm)
            type == AlarmManager.RTC -> alarms.set(type, at, alarm)
            exact -> alarms.setExactAndAllowWhileIdle(type, at, alarm)
            else -> alarms.setAndAllowWhileIdle(type, at, alarm)
        }
    }

    fun canBeExact(context: Context) =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S || context.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()
}

/** Dash's alarms, the Done button, and what Android tells: a restart, an update, a changed clock. */
class DashReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        val task = intent.data?.schemeSpecificPart
        Live.run(goAsync()) {
            when (action) {
                REMIND -> Reminders.plan(context)
                DONE -> if (task != null) {
                    WidgetActions.tick(context, task, true, intent.getStringExtra(FROM))
                    Reminders.update(context)
                    TaskWidget().refresh(context)
                    DashWidgetPlugin.tellApp(context)
                }
                else -> {
                    Live.redrawAll(context)
                    Live.plan(context)
                }
            }
        }
    }

    internal companion object {
        const val TICK = "com.athul.dash.TICK"
        const val REMIND = "com.athul.dash.REMIND"
        const val DONE = "com.athul.dash.DONE"
        /** Extra on Done: the event a task comes from, as in `Task.from`. */
        const val FROM = "from"

        fun alarm(context: Context, action: String): PendingIntent = send(context, Intent(action))

        fun send(context: Context, intent: Intent): PendingIntent =
            PendingIntent.getBroadcast(
                context,
                0,
                intent.setClass(context, DashReceiver::class.java).addFlags(Intent.FLAG_RECEIVER_FOREGROUND),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
    }
}
