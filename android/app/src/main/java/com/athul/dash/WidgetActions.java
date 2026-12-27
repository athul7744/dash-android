package com.athul.dash;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Taps on widgets that Dash still has to save. Widgets show them at once; the web
 * app applies them through its own code, so sync, subtasks and linked events work
 * as they do in the app (`lib/shared/widget.ts`).
 *
 * One entry for each task or day: a later tap replaces an earlier one.
 */
final class WidgetActions {

    private static final String TASK = "task:";
    private static final String MOOD = "mood:";

    private WidgetActions() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("widget_actions", Context.MODE_PRIVATE);
    }

    /** `from` names the event that has still to add this task; see WidgetLogic.Task. */
    static void tick(Context context, String taskId, boolean done, String from) {
        put(context, TASK + taskId, done, from);
    }

    /** A null score clears the day's mood. */
    static void mood(Context context, String dateKey, Integer score) {
        put(context, MOOD + dateKey, score == null ? JSONObject.NULL : score, null);
    }

    private static void put(Context context, String key, Object value, String from) {
        try {
            JSONObject action = new JSONObject().put("value", value).put("at", System.currentTimeMillis()).putOpt("from", from);
            prefs(context).edit().putString(key, action.toString()).commit();
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    static Map<String, Boolean> ticks(Context context) {
        Map<String, Boolean> ticks = new HashMap<>();
        for (Map.Entry<String, ?> entry : prefs(context).getAll().entrySet()) {
            if (!entry.getKey().startsWith(TASK)) continue;
            JSONObject action = parse(entry.getValue());
            if (action != null) ticks.put(entry.getKey().substring(TASK.length()), action.optBoolean("value"));
        }
        return ticks;
    }

    /** When each task ticked here was ticked, in ms. */
    static Map<String, Long> tickTimes(Context context) {
        Map<String, Long> times = new HashMap<>();
        for (Map.Entry<String, ?> entry : prefs(context).getAll().entrySet()) {
            JSONObject action = entry.getKey().startsWith(TASK) ? parse(entry.getValue()) : null;
            if (action != null && action.optBoolean("value")) times.put(entry.getKey().substring(TASK.length()), action.optLong("at"));
        }
        return times;
    }

    /** The day's mood with any unsaved tap on top of the saved one. */
    static Integer moodOn(Context context, String dateKey, Integer saved) {
        JSONObject action = parse(prefs(context).getString(MOOD + dateKey, null));
        if (action == null) return saved;
        return action.isNull("value") ? null : Integer.valueOf(action.optInt("value"));
    }

    /** All entries as `{ key, value, at, from? }`. */
    static JSONArray all(Context context) throws JSONException {
        JSONArray list = new JSONArray();
        for (Map.Entry<String, ?> entry : prefs(context).getAll().entrySet()) {
            JSONObject action = parse(entry.getValue());
            if (action != null) list.put(action.put("key", entry.getKey()));
        }
        return list;
    }

    /** Drops an entry once saved, unless a newer tap has replaced it. */
    static void saved(Context context, String key, long at) {
        JSONObject action = parse(prefs(context).getString(key, null));
        if (action != null && action.optLong("at") == at) prefs(context).edit().remove(key).commit();
    }

    private static JSONObject parse(Object raw) {
        if (raw == null) return null;
        try {
            return new JSONObject(raw.toString());
        } catch (JSONException e) {
            return null;
        }
    }
}
