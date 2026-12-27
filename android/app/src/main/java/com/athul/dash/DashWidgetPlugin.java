package com.athul.dash;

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
    }

    @Override
    protected void handleOnDestroy() {
        if (running == this) running = null;
    }

    /** Redraws the widgets that show `kind`: "tasks", "tracker" or "quotes". */
    @PluginMethod
    public void refresh(PluginCall call) {
        String kind = call.getString("kind", "");
        if ("tasks".equals(kind)) new TaskWidget().refresh(getContext());
        if ("tracker".equals(kind)) {
            new RingWidget().refresh(getContext());
            new MoodWidget().refresh(getContext());
        }
        if ("quotes".equals(kind)) new QuoteWidget().refresh(getContext());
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

    static void tellApp() {
        DashWidgetPlugin plugin = running;
        if (plugin != null) plugin.notifyListeners("action", new JSObject());
    }

    /** Asks the web app to go to a route, now or once it listens. */
    void open(String route) {
        notifyListeners("open", new JSObject().put("route", route), true);
    }
}
