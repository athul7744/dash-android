package com.athul.dash;

import android.content.Context;
import android.widget.RemoteViews;
import com.athul.dash.WidgetLogic.Quote;
import java.util.Calendar;

/** The same quote of the day that Dash shows. */
public class QuoteWidget extends DashWidget {

    @Override
    RemoteViews build(Context context, WidgetData data, Size size, Calendar now) {
        if (data == null) return message(context, R.string.widget_open_first, "/");
        Quote quote = WidgetLogic.quoteOfTheDay(data.quotes(), WidgetLogic.dayNumber(now));
        if (quote == null) return message(context, R.string.quote_none, "/quotes?new=1");

        RemoteViews views = views(context, R.layout.widget_quote);
        views.setOnClickPendingIntent(android.R.id.background, open(context, "/quotes"));
        views.setTextViewText(R.id.quote_text, quote.text);
        views.setTextViewText(R.id.quote_author, "\u2014 " + quote.author);
        show(views, R.id.quote_author, !quote.author.isEmpty());
        return views;
    }
}
