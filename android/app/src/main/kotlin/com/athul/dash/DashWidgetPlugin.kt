package com.athul.dash

import android.content.Context
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/** Links the web app and the widgets, both ways. */
@CapacitorPlugin(name = "DashWidget")
class DashWidgetPlugin : Plugin() {

    override fun load() {
        running = this
        // Force-stopping an app cancels its alarms, so set them each time it opens.
        Live.run(null) {
            Live.plan(context)
            Shortcuts.set(context)
        }
    }

    override fun handleOnDestroy() {
        if (running === this) running = null
    }

    /** Redraws the widgets that show `kind`: "tasks", "tracker" or "quotes". */
    @PluginMethod
    fun refresh(call: PluginCall) {
        Live.changed(context, call.getString("kind").orEmpty())
        call.resolve()
    }

    /** The taps the web app still has to save. */
    @PluginMethod
    fun actions(call: PluginCall) = call.resolve(JSObject().put("actions", WidgetActions.all(context)))

    @PluginMethod
    fun saved(call: PluginCall) {
        val key = call.getString("key")
        val at = call.getLong("at")
        if (key == null || at == null) return call.reject("key and at are required")
        WidgetActions.saved(context, key, at)
        call.resolve()
    }

    @PluginMethod
    fun worked(call: PluginCall) {
        call.resolve()
        bridge.executeOnMainThread { Background.finished() }
    }

    /** The installed app's `version`, such as 1.1. */
    @PluginMethod
    fun version(call: PluginCall) =
        call.resolve(JSObject().put("version", context.packageManager.getPackageInfo(context.packageName, 0).versionName))

    /** What to do while Dash is closed: `sync`, `backup`. */
    @PluginMethod
    fun plan(call: PluginCall) {
        Background.plan(context, sync = call.getBoolean("sync") ?: false, backup = call.getBoolean("backup") ?: false)
        call.resolve()
    }

    /** Asks the web app to go to a route, now or once it listens. */
    internal fun open(route: String) = notifyListeners("open", JSObject().put("route", route), true)

    internal companion object {
        /** The running app, or null. */
        @Volatile
        private var running: DashWidgetPlugin? = null

        /** Has a tap saved: by Dash if it runs, else by a run without a screen. */
        fun tellApp(context: Context) {
            running?.notifyListeners("action", JSObject())
            Background.soon(context)
        }

        /** Asks the page for what Background is for, now or once it listens. */
        fun askToWork() {
            running?.notifyListeners("work", JSObject(), true) ?: Background.finished()
        }
    }
}
