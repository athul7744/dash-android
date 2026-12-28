package com.athul.dash

import android.content.Context
import android.net.Uri
import android.widget.RemoteViews
import java.util.Calendar

/** One tap records today's mood; a second tap on it clears it. */
internal class MoodWidget : DashWidget() {

    override fun build(context: Context, data: WidgetData?, size: Size, now: Calendar): RemoteViews {
        if (data == null) return message(context, R.string.widget_open_first, "/")
        val moods = data.moods()
        if (moods.isEmpty()) return message(context, R.string.mood_none, "/tracker")
        val today = WidgetLogic.dateKey(now)
        val score = WidgetActions.moodOn(context, today, data.moodOn(today))

        val views = views(context, R.layout.widget_mood)
        views.setOnClickPendingIntent(android.R.id.background, open(context, "/tracker"))
        views.show(R.id.widget_title, size.height >= 100)
        views.removeAllViews(R.id.mood_items)
        val labels = (size.width - 24) / moods.size >= ITEM_DP
        for (mood in moods) {
            val picked = score == mood.value
            // The date travels with the tap: a widget can still show yesterday just after midnight.
            val what = Uri.Builder().scheme("mood").opaquePart("$today/${if (picked) "clear" else mood.value}").build()
            val item = views(context, R.layout.widget_mood_item).apply {
                setInt(R.id.mood_dot, "setColorFilter", Palette.bright(mood.color))
                setInt(R.id.mood_dot, "setImageAlpha", if (score == null || picked) 255 else 90)
                show(R.id.mood_check, picked)
                show(R.id.mood_label, labels)
                setTextViewText(R.id.mood_label, mood.label)
                setContentDescription(R.id.mood_item, context.getString(if (picked) R.string.mood_clear else R.string.mood_pick, mood.label))
                setOnClickPendingIntent(R.id.mood_item, tap(context, what))
            }
            views.addView(R.id.mood_items, item)
        }
        return views
    }

    override fun onTap(context: Context, what: Uri) {
        val (day, value) = what.schemeSpecificPart.split("/")
        WidgetActions.mood(context, day, if (value == "clear") null else value.toInt())
    }

    private companion object {
        const val ITEM_DP = 44
    }
}
