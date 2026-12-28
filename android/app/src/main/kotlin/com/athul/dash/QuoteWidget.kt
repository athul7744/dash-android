package com.athul.dash

import android.content.Context
import android.widget.RemoteViews
import java.util.Calendar

/** The same quote of the day that Dash shows. */
internal class QuoteWidget : DashWidget() {

    override fun build(context: Context, data: WidgetData?, size: Size, now: Calendar): RemoteViews {
        if (data == null) return message(context, R.string.widget_open_first, "/")
        val quote = WidgetLogic.quoteOfTheDay(data.quotes(), WidgetLogic.dayNumber(now)) ?: return message(context, R.string.quote_none, "/quotes?new=1")
        return views(context, R.layout.widget_quote).apply {
            setOnClickPendingIntent(android.R.id.background, open(context, "/quotes"))
            setTextViewText(R.id.quote_text, quote.text)
            setTextViewText(R.id.quote_author, "— ${quote.author}")
            show(R.id.quote_author, quote.author.isNotEmpty())
        }
    }
}
