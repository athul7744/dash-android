package com.athul.dash

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

/** Settings for reminders. They live on the native side, which works while Dash is closed. */
@CapacitorPlugin(name = "Reminders", permissions = [Permission(strings = [Manifest.permission.POST_NOTIFICATIONS], alias = "notifications")])
class RemindersPlugin : Plugin() {

    @PluginMethod
    fun get(call: PluginCall) = call.resolve(state())

    /** Takes any of the settings; the rest stay. */
    @PluginMethod
    fun set(call: PluginCall) {
        val old = Reminders.settings(context)
        val new = Reminders.Settings(
            tasks = call.getBoolean("tasks") ?: old.tasks,
            tasksAt = ReminderLogic.parse(call.getString("tasksAt")) ?: old.tasksAt,
            time = call.getBoolean("time") ?: old.time,
            timeFrom = ReminderLogic.parse(call.getString("timeFrom")) ?: old.timeFrom,
            timeTo = ReminderLogic.parse(call.getString("timeTo")) ?: old.timeTo,
            quote = call.getBoolean("quote") ?: old.quote,
            quoteAt = ReminderLogic.parse(call.getString("quoteAt")) ?: old.quoteAt,
        )
        Live.run(null) {
            try {
                Reminders.save(context, new)
            } finally {
                // The settings are saved before anything that can fail, and the page waits for an answer.
                call.resolve(state())
            }
        }
    }

    /** Asks to show notifications. Android stops asking after two refusals, and then this answers at once. */
    @PluginMethod
    fun allow(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || enabled()) call.resolve(state())
        else requestPermissionForAlias("notifications", call, "asked")
    }

    @PermissionCallback
    private fun asked(call: PluginCall) = call.resolve(state())

    /** Opens Android's own page for "notifications" or "exact" alarms. */
    @PluginMethod
    fun openSettings(call: PluginCall) {
        val exact = call.getString("page") == "exact" && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
        val intent = when {
            exact -> Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.fromParts("package", context.packageName, null))
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ->
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
        }
        activity.startActivity(intent)
        call.resolve()
    }

    private fun enabled() = NotificationManagerCompat.from(context).areNotificationsEnabled()

    private fun state(): JSObject {
        val now = Reminders.settings(context)
        return JSObject()
            .put("tasks", now.tasks)
            .put("tasksAt", ReminderLogic.format(now.tasksAt))
            .put("time", now.time)
            .put("timeFrom", ReminderLogic.format(now.timeFrom))
            .put("timeTo", ReminderLogic.format(now.timeTo))
            .put("quote", now.quote)
            .put("quoteAt", ReminderLogic.format(now.quoteAt))
            .put("allowed", enabled())
            .put("exact", Live.canBeExact(context))
    }
}
