package com.athul.dash;

import android.content.Context;
import android.net.Uri;
import android.widget.RemoteViews;
import java.util.Calendar;
import java.util.List;

/** One tap records today's mood; a second tap on it clears it. */
public class MoodWidget extends DashWidget {

    private static final int ITEM_DP = 44;

    @Override
    RemoteViews build(Context context, WidgetData data, Size size, Calendar now) {
        if (data == null) return message(context, R.string.widget_open_first, "/");
        List<WidgetData.Mood> moods = data.moods();
        if (moods.isEmpty()) return message(context, R.string.mood_none, "/tracker");
        String today = WidgetLogic.dateKey(now);
        Integer score = WidgetActions.moodOn(context, today, data.moodOn(today));

        RemoteViews views = views(context, R.layout.widget_mood);
        views.setOnClickPendingIntent(android.R.id.background, open(context, "/tracker"));
        show(views, R.id.widget_title, size.height >= 100);
        views.removeAllViews(R.id.mood_items);
        boolean labels = (size.width - 24) / moods.size() >= ITEM_DP;
        for (WidgetData.Mood mood : moods) {
            boolean picked = score != null && score == mood.value;
            RemoteViews item = views(context, R.layout.widget_mood_item);
            item.setInt(R.id.mood_dot, "setColorFilter", Palette.bright(mood.color));
            item.setInt(R.id.mood_dot, "setImageAlpha", score == null || picked ? 255 : 90);
            show(item, R.id.mood_check, picked);
            show(item, R.id.mood_label, labels);
            item.setTextViewText(R.id.mood_label, mood.label);
            item.setContentDescription(
                R.id.mood_item,
                context.getString(picked ? R.string.mood_clear : R.string.mood_pick, mood.label)
            );
            // The date travels with the tap: a widget can still show yesterday just after midnight.
            String value = picked ? "clear" : String.valueOf(mood.value);
            item.setOnClickPendingIntent(
                R.id.mood_item,
                tap(context, new Uri.Builder().scheme("mood").opaquePart(today + "/" + value).build())
            );
            views.addView(R.id.mood_items, item);
        }
        return views;
    }

    @Override
    void onTap(Context context, Uri what) {
        String[] parts = what.getSchemeSpecificPart().split("/");
        WidgetActions.mood(context, parts[0], "clear".equals(parts[1]) ? null : Integer.valueOf(parts[1]));
    }
}
