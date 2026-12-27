package com.athul.dash;

import android.content.Context;
import android.content.pm.PackageManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONException;

/** Links the web app and the widgets, both ways. */
@CapacitorPlugin(name = "DashWidget")
public class DashWidgetPlugin extends Plugin {

    /** The running app, or null. */
    private static volatile DashWidgetPlugin running;

    @Override
    public void load() {
        running = this;
        // Force-stopping an app cancels its alarms, so set them each time it opens.
        Live.INSTANCE.start(getContext());
    }

    @Override
    protected void handleOnDestroy() {
        if (running == this) running = null;
    }

    /** Redraws the widgets that show `kind`: "tasks", "tracker" or "quotes". */
    @PluginMethod
    public void refresh(PluginCall call) {
        Live.INSTANCE.changed(getContext(), call.getString("kind", ""));
        call.resolve();
    }

    /** The taps the web app still has to save. */
    @PluginMethod
    public void actions(PluginCall call) {
        try {
            call.resolve(new JSObject().put("actions", WidgetActions.all(getContext())));
        } catch (JSONException e) {
            call.reject("Could not read widget taps", e);
        }
    }

    @PluginMethod
    public void saved(PluginCall call) {
        Long at = call.getLong("at");
        String key = call.getString("key");
        if (key == null || at == null) {
            call.reject("key and at are required");
            return;
        }
        WidgetActions.saved(getContext(), key, at);
        call.resolve();
    }

    /** Has a tap saved: by Dash if it runs, else by a run without a screen. */
    static void tellApp(Context context) {
        DashWidgetPlugin plugin = running;
        if (plugin != null) plugin.notifyListeners("action", new JSObject());
        Background.INSTANCE.soon(context);
    }

    /** Asks the page for what Background is for, now or once it listens. */
    static void askToWork() {
        DashWidgetPlugin plugin = running;
        if (plugin != null) plugin.notifyListeners("work", new JSObject(), true);
        else Background.INSTANCE.finished();
    }

    @PluginMethod
    public void worked(PluginCall call) {
        call.resolve();
        getBridge().executeOnMainThread(Background.INSTANCE::finished);
    }

    /** The installed app's `version`, such as 1.1. */
    @PluginMethod
    public void version(PluginCall call) throws PackageManager.NameNotFoundException {
        call.resolve(new JSObject().put("version", getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0).versionName));
    }

    /** What to do while Dash is closed: `sync`, `backup`. */
    @PluginMethod
    public void plan(PluginCall call) {
        Background.INSTANCE.plan(getContext(), call.getBoolean("sync", false), call.getBoolean("backup", false));
        call.resolve();
    }

    /** Asks the web app to go to a route, now or once it listens. */
    void open(String route) {
        notifyListeners("open", new JSObject().put("route", route), true);
    }
}
