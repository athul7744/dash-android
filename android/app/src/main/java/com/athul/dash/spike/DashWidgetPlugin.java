package com.athul.dash.spike;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Lets the web app redraw the widget after a task changes. */
@CapacitorPlugin(name = "DashWidget")
public class DashWidgetPlugin extends Plugin {

    @PluginMethod
    public void refresh(PluginCall call) {
        TaskWidget.refresh(getContext());
        call.resolve();
    }
}
