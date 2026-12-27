package com.athul.dash

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import java.util.Calendar

/**
 * The two reminders the web app has, made on the phone: tasks due today, and a
 * nudge when nothing is logged. They read the database as the widgets do, so
 * they need no server and work while Dash is closed.
 */
internal object Reminders {

    data class Settings(val tasks: Boolean, val tasksAt: Int, val time: Boolean, val timeFrom: Int, val timeTo: Int)

    private enum class Kind(val id: Int, val channel: String, val channelName: Int) {
        TASKS(1, "tasks", R.string.reminder_tasks_channel),
        TIME(2, "time", R.string.reminder_time_channel),
    }

    /** A reminder the phone slept or was off through still shows if it is at most this late. */
    private const val LATE_MS = 2 * 3_600_000L
    private const val LINES = 6

    private fun prefs(context: Context) = context.getSharedPreferences("reminders", Context.MODE_PRIVATE)

    fun settings(context: Context): Settings = with(prefs(context)) {
        Settings(getBoolean("tasks", false), getInt("tasksAt", 9 * 60), getBoolean("time", false), getInt("timeFrom", 10 * 60), getInt("timeTo", 22 * 60))
    }

    fun save(context: Context, new: Settings) {
        prefs(context).edit()
            .putBoolean("tasks", new.tasks).putInt("tasksAt", new.tasksAt)
            .putBoolean("time", new.time).putInt("timeFrom", new.timeFrom).putInt("timeTo", new.timeTo)
            // What was planned followed the old settings.
            .remove("due-TASKS").remove("due-TIME")
            .commit()
        plan(context)
    }

    /**
     * Shows what has come due and sets the alarm for what comes next. Any start of
     * Dash calls this, so it must not skip a reminder whose alarm is still on its way.
     */
    fun plan(context: Context) {
        val now = Calendar.getInstance()
        val settings = settings(context)
        val next = Kind.entries.mapNotNull { kind ->
            val times = when (kind) {
                Kind.TASKS -> if (settings.tasks) listOf(settings.tasksAt) else emptyList()
                Kind.TIME -> if (settings.time) ReminderLogic.askTimes(settings.timeFrom, settings.timeTo) else emptyList()
            }
            if (times.isEmpty()) {
                NotificationManagerCompat.from(context).cancel(kind.id)
                return@mapNotNull null
            }
            val key = "due-$kind"
            val due = prefs(context).getLong(key, 0)
            val following = ReminderLogic.next(now, times)
            // Saved before it shows, so a failure can't bring the same one back.
            prefs(context).edit().putLong(key, following).commit()
            if (due in now.timeInMillis - LATE_MS..now.timeInMillis) show(context, kind, now)
            following
        }.minOrNull()
        val alarm = DashReceiver.alarm(context, DashReceiver.REMIND)
        if (next == null) context.getSystemService(AlarmManager::class.java).cancel(alarm)
        else Live.setAlarm(context, AlarmManager.RTC_WAKEUP, next, alarm)
    }

    /** Brings reminders on screen in line with the data, and takes away those with nothing left to say. */
    fun update(context: Context) {
        val shown = context.getSystemService(NotificationManager::class.java).activeNotifications.map { it.id }
        for (kind in Kind.entries) if (kind.id in shown) show(context, kind, Calendar.getInstance())
    }

    private fun show(context: Context, kind: Kind, now: Calendar) {
        val manager = NotificationManagerCompat.from(context)
        if (!manager.areNotificationsEnabled()) return
        val notification = (WidgetData.open(context) ?: return).use { data ->
            if (kind == Kind.TASKS) tasks(context, data, now) else time(context, data, now)
        }
        if (notification == null) manager.cancel(kind.id) else notify(context, kind, notification)
    }

    private fun notify(context: Context, kind: Kind, notification: Notification) {
        val manager = context.getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(NotificationChannel(kind.channel, context.getString(kind.channelName), NotificationManager.IMPORTANCE_DEFAULT))
        }
        manager.notify(kind.id, notification)
    }

    private fun builder(context: Context, kind: Kind, route: String) =
        NotificationCompat.Builder(context, kind.channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(context.getColor(R.color.ic_launcher_background))
            .setContentIntent(DashWidget.open(context, route))
            .setAutoCancel(true)
            // An update of one on screen makes no sound.
            .setOnlyAlertOnce(true)

    private fun tasks(context: Context, data: WidgetData, now: Calendar): Notification? {
        val open = TodayTasks.read(context, data, now).filter { !it.done }
        if (open.isEmpty()) return null
        val today = WidgetLogic.midnight(now, 0)
        val overdue = open.count { it.due < today }
        val due = open.size - overdue
        val title = when {
            overdue == 0 -> context.getString(R.string.reminder_due, due)
            due == 0 -> context.getString(R.string.reminder_overdue, overdue)
            else -> context.getString(R.string.reminder_both, due, overdue)
        }
        val names = open.map { it.title.ifEmpty { context.getString(R.string.task_untitled) } }
        val builder = builder(context, Kind.TASKS, "/tasks").setContentTitle(title).setContentText(names.joinToString(", "))
        if (open.size == 1) {
            val done = Intent(DashReceiver.DONE).setData(Uri.fromParts("task", open[0].id, null)).putExtra(DashReceiver.FROM, open[0].from)
            builder.addAction(0, context.getString(R.string.reminder_done), DashReceiver.send(context, done))
        } else {
            val lines = NotificationCompat.InboxStyle()
            for (name in names.take(LINES)) lines.addLine(name)
            builder.setStyle(lines)
        }
        return builder.build()
    }

    private fun time(context: Context, data: WidgetData, now: Calendar): Notification? {
        val (from, before) = ReminderLogic.askedSpan(now)
        if (data.hasLog(from, before)) return null
        return builder(context, Kind.TIME, "/tracker")
            .setContentTitle(context.getString(R.string.reminder_time_title))
            .setContentText(context.getString(R.string.reminder_time_text))
            .setTimeoutAfter(ReminderLogic.EVERY * 60_000L)
            .build()
    }
}
