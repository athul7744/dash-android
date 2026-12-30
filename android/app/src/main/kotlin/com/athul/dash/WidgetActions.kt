package com.athul.dash

import android.content.Context
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/**
 * Taps on widgets that Dash still has to save. Widgets show them at once; the web
 * app applies them through its own code, so sync, subtasks and linked events work
 * as they do in the app (`lib/shared/widget.ts`).
 *
 * One entry for each task or day: a later tap replaces an earlier one.
 */
internal object WidgetActions {

    private const val TASK = "task:"
    private const val MOOD = "mood:"

    private fun prefs(context: Context) = context.getSharedPreferences("widget_actions", Context.MODE_PRIVATE)

    /** `from` names the event that has still to add this task; see WidgetLogic.Task. */
    fun tick(context: Context, taskId: String, done: Boolean, from: String?) = put(context, TASK + taskId, done, from)

    /** A null score clears the day's mood. */
    fun mood(context: Context, dateKey: String, score: Int?) = put(context, MOOD + dateKey, score ?: JSONObject.NULL, null)

    /** Locked with `saved`, which must not drop a tap that lands while it looks. */
    @Synchronized
    private fun put(context: Context, key: String, value: Any, from: String?) {
        val action = JSONObject().put("value", value).put("at", System.currentTimeMillis()).putOpt("from", from)
        prefs(context).edit().putString(key, action.toString()).commit()
    }

    private fun entries(context: Context): Map<String, JSONObject> =
        prefs(context).all.mapNotNull { (key, raw) -> parse(raw)?.let { key to it } }.toMap()

    private fun tasks(context: Context) = entries(context).filterKeys { it.startsWith(TASK) }.mapKeys { it.key.removePrefix(TASK) }

    fun ticks(context: Context): Map<String, Boolean> = tasks(context).mapValues { it.value.optBoolean("value") }

    /** When each task ticked here was ticked, in ms. */
    fun tickTimes(context: Context): Map<String, Long> =
        tasks(context).filterValues { it.optBoolean("value") }.mapValues { it.value.optLong("at") }

    /** The day's mood with any unsaved tap on top of the saved one. */
    fun moodOn(context: Context, dateKey: String, saved: Int?): Int? {
        val action = parse(prefs(context).getString(MOOD + dateKey, null)) ?: return saved
        return if (action.isNull("value")) null else action.optInt("value")
    }

    /** All entries as `{ key, value, at, from? }`. */
    fun all(context: Context): JSONArray = JSONArray(entries(context).map { (key, action) -> action.put("key", key) })

    /** Drops an entry once saved, unless a newer tap has replaced it. */
    @Synchronized
    fun saved(context: Context, key: String, at: Long) {
        val action = parse(prefs(context).getString(key, null))
        if (action != null && action.optLong("at") == at) prefs(context).edit().remove(key).commit()
    }

    private fun parse(raw: Any?): JSONObject? = try {
        raw?.let { JSONObject(it.toString()) }
    } catch (e: JSONException) {
        null
    }
}
