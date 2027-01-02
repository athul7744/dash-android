package com.athul.dash

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.text.format.DateUtils
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import java.util.Calendar

/**
 * The reminders Dash has, made on the phone: a task at the time it was given and on
 * chosen days ahead of its due date, tasks due today, a nudge when nothing is logged, and the quote of the day. They read the database as the widgets do, so
 * they need no server and work while Dash is closed.
 */
internal object Reminders {

    data class Settings(val tasks: Boolean, val tasksAt: Int, val time: Boolean, val timeFrom: Int, val timeTo: Int, val quote: Boolean, val quoteAt: Int)

    private enum class Kind(val id: Int, val channel: String, val channelName: Int) {
        TASKS(1, "tasks", R.string.reminder_tasks_channel),
        TIME(2, "time", R.string.reminder_time_channel),
        QUOTE(3, "quote", R.string.reminder_quote_channel),
    }

    /** One task, at its time or ahead of its day. Each has a notification to itself, tagged with its id. */
    private const val TIMED_ID = 4
    private const val TIMED_CHANNEL = "timed"
    private const val AHEAD_CHANNEL = "ahead"
    private const val PUT_OFF = "later-"
    private const val PUT_OFF_MS = 3_600_000L

    /** A reminder the phone slept or was off through still shows if it is at most this late. */
    private const val LATE_MS = 2 * 3_600_000L
    private const val LINES = 6

    private fun prefs(context: Context) = context.getSharedPreferences("reminders", Context.MODE_PRIVATE)

    fun settings(context: Context): Settings = with(prefs(context)) {
        Settings(
            tasks = getBoolean("tasks", false), tasksAt = getInt("tasksAt", 9 * 60),
            time = getBoolean("time", false), timeFrom = getInt("timeFrom", 10 * 60), timeTo = getInt("timeTo", 22 * 60),
            quote = getBoolean("quote", false), quoteAt = getInt("quoteAt", 8 * 60),
        )
    }

    fun save(context: Context, new: Settings) {
        val edit = prefs(context).edit()
            .putBoolean("tasks", new.tasks).putInt("tasksAt", new.tasksAt)
            .putBoolean("time", new.time).putInt("timeFrom", new.timeFrom).putInt("timeTo", new.timeTo)
            .putBoolean("quote", new.quote).putInt("quoteAt", new.quoteAt)
        // What was planned followed the old settings.
        for (kind in Kind.entries) edit.remove("due-$kind")
        edit.commit()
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
                Kind.QUOTE -> if (settings.quote) listOf(settings.quoteAt) else emptyList()
            }
            if (times.isEmpty()) {
                NotificationManagerCompat.from(context).cancel(kind.id)
                return@mapNotNull null
            }
            val key = "due-$kind"
            val due = prefs(context).getLong(key, 0)
            val following = ReminderLogic.next(now, times)
            // Saved before it shows, so a failure can't bring the same one back.
            if (following != due) prefs(context).edit().putLong(key, following).commit()
            if (due in now.timeInMillis - LATE_MS..now.timeInMillis) {
                try {
                    show(context, kind, now)
                } catch (e: Exception) {
                    // One that can't be shown must not leave the next without an alarm.
                    Log.e("DashReminders", "Could not show $kind", e)
                }
            }
            following
        }.plus(listOfNotNull(planTimed(context, now.timeInMillis))).minOrNull()
        val alarm = DashReceiver.alarm(context, DashReceiver.REMIND)
        if (next == null) context.getSystemService(AlarmManager::class.java).cancel(alarm)
        else Live.setAlarm(context, AlarmManager.RTC_WAKEUP, next, alarm)
    }

    /** Brings reminders on screen in line with the data, and takes away those with nothing left to say. */
    fun update(context: Context) {
        val shown = context.getSystemService(NotificationManager::class.java).activeNotifications.map { it.id }
        for (kind in Kind.entries) if (kind.id in shown) show(context, kind, Calendar.getInstance())
        if (TIMED_ID in shown) updateTimed(context)
    }

    /** Tasks that ring and are still to do, and when each does. A tick that Dash has still to save counts as done. */
    private fun ringing(context: Context): Map<ReminderLogic.Ringing, List<Long>> {
        val ticks = WidgetActions.ticks(context)
        val putOff = prefs(context).all.filterKeys { it.startsWith(PUT_OFF) }.map { (key, value) -> key.removePrefix(PUT_OFF) to value.toString() }.toMap()
        val open = WidgetData.open(context)?.use { it.ringing() + TodayTasks.ahead(context, it, Calendar.getInstance()) }.orEmpty().filter { ticks[it.id] != true }
        val edit = prefs(context).edit()
        for (id in putOff.keys - open.map { it.id }.toSet()) edit.remove(PUT_OFF + id)
        edit.apply()
        return open.associateWith { ReminderLogic.rings(it, putOff) }
    }

    /** Shows each task whose time came since the last look, and gives the next time. */
    private fun planTimed(context: Context, now: Long): Long? {
        val tasks = ringing(context)
        val since = maxOf(prefs(context).getLong("timedUntil", now), now - LATE_MS)
        prefs(context).edit().putLong("timedUntil", now).commit()
        for ((task, rings) in tasks) if (rings.any { it > since && it <= now }) try {
            // One still there from yesterday would take this as an update, and stay silent.
            NotificationManagerCompat.from(context).cancel(task.id, TIMED_ID)
            showTimed(context, task)
        } catch (e: Exception) {
            Log.e("DashReminders", "Could not show a task", e)
        }
        return tasks.values.flatten().filter { it > now }.minOrNull()
    }

    private fun updateTimed(context: Context) {
        val now = System.currentTimeMillis()
        val rung = ringing(context).filterValues { rings -> rings.any { it <= now } }.keys.associateBy { it.id }
        for (shown in context.getSystemService(NotificationManager::class.java).activeNotifications.filter { it.id == TIMED_ID }) {
            val task = rung[shown.tag]
            if (task == null) NotificationManagerCompat.from(context).cancel(shown.tag, TIMED_ID) else showTimed(context, task)
        }
    }

    /** Takes a task's reminder away for an hour. Its own time stays. */
    fun putOff(context: Context, id: String) {
        val due = ringing(context).keys.find { it.id == id }?.due
        if (due != null) prefs(context).edit().putString(PUT_OFF + id, "${System.currentTimeMillis() + PUT_OFF_MS}/$due").commit()
        NotificationManagerCompat.from(context).cancel(id, TIMED_ID)
        plan(context)
    }

    private fun showTimed(context: Context, task: ReminderLogic.Ringing) {
        val manager = NotificationManagerCompat.from(context)
        if (!manager.areNotificationsEnabled()) return
        val days = ReminderLogic.daysBetween(System.currentTimeMillis(), task.due)
        val channel = if (days > 0) AHEAD_CHANNEL else TIMED_CHANNEL
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val name = if (days > 0) R.string.reminder_ahead_channel else R.string.reminder_timed_channel
            manager.createNotificationChannel(NotificationChannel(channel, context.getString(name), NotificationManager.IMPORTANCE_HIGH))
        }
        fun button(action: String) = DashReceiver.send(context, Intent(action).setData(Uri.fromParts("task", task.id, null)).putExtra(DashReceiver.FROM, task.from))
        fun date(flags: Int) = DateUtils.formatDateTime(context, task.due, flags)
        val day = date(DateUtils.FORMAT_SHOW_WEEKDAY or DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_ABBREV_ALL)
        val text = when {
            days > 1 -> context.getString(R.string.reminder_ahead_text, days, day)
            days == 1 -> context.getString(R.string.reminder_tomorrow_text)
            days < 0 -> context.getString(R.string.reminder_past_text, day)
            task.hasTime -> context.getString(R.string.reminder_timed_text, date(DateUtils.FORMAT_SHOW_TIME))
            else -> context.getString(R.string.reminder_today_text)
        }
        manager.notify(
            task.id, TIMED_ID,
            builder(context, channel, "/tasks")
                .setContentTitle(task.title.ifEmpty { context.getString(R.string.task_untitled) })
                .setContentText(text)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .addAction(0, context.getString(R.string.reminder_done), button(DashReceiver.DONE))
                .addAction(0, context.getString(R.string.reminder_later), button(DashReceiver.LATER))
                .build(),
        )
    }

    private fun show(context: Context, kind: Kind, now: Calendar) {
        val manager = NotificationManagerCompat.from(context)
        if (!manager.areNotificationsEnabled()) return
        val notification = (WidgetData.open(context) ?: return).use { data ->
            when (kind) {
                Kind.TASKS -> tasks(context, data, now)
                Kind.TIME -> time(context, data, now)
                Kind.QUOTE -> quote(context, data, now)
            }
        }
        if (notification == null) return manager.cancel(kind.id)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(NotificationChannel(kind.channel, context.getString(kind.channelName), NotificationManager.IMPORTANCE_DEFAULT))
        }
        manager.notify(kind.id, notification)
    }

    private fun builder(context: Context, channel: String, route: String) =
        NotificationCompat.Builder(context, channel)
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
        val builder = builder(context, Kind.TASKS.channel, "/tasks").setContentTitle(title).setContentText(names.joinToString(", "))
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
        return builder(context, Kind.TIME.channel, "/tracker")
            .setContentTitle(context.getString(R.string.reminder_time_title))
            .setContentText(context.getString(R.string.reminder_time_text))
            .setTimeoutAfter(ReminderLogic.EVERY * 60_000L)
            .build()
    }

    /** The quote the widget and the dashboard show, until the day is over. */
    private fun quote(context: Context, data: WidgetData, now: Calendar): Notification? {
        val quote = WidgetLogic.quoteOfTheDay(data.quotes(), WidgetLogic.dayNumber(now)) ?: return null
        val builder = builder(context, Kind.QUOTE.channel, "/quotes")
            .setContentTitle(context.getString(R.string.reminder_quote_channel))
            .setContentText(quote.text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(ReminderLogic.quoteText(quote.text, quote.author)))
            .setTimeoutAfter(ReminderLogic.next(now, listOf(0)) - now.timeInMillis)
        return builder.build()
    }
}
