package com.athul.dash

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.widget.RemoteViews
import com.athul.dash.WidgetLogic.Run
import java.util.Calendar
import kotlin.math.cos
import kotlin.math.sin

/** Today's hours as Dash's ring: noon at the top, midnight at the bottom. */
internal class RingWidget : DashWidget() {

    override fun build(context: Context, data: WidgetData?, size: Size, now: Calendar): RemoteViews {
        if (data == null) return message(context, R.string.widget_open_first, "/")
        val hours = data.hours(WidgetLogic.dateKey(now))
        val colors = data.activityColors()
        val totals = WidgetLogic.totals(hours)

        val views = views(context, R.layout.widget_ring)
        views.setOnClickPendingIntent(android.R.id.background, open(context, "/tracker"))
        views.setTextViewText(R.id.ring_hours, context.getString(R.string.ring_hours, totals.sumOf { it.hours }))
        // The launcher picks one of the two when the phone changes theme.
        views.setImageViewBitmap(R.id.ring_light, draw(hours, colors, now, 0xffececf0.toInt(), 0xff0c0c0f.toInt(), 0xffffffff.toInt()))
        views.setImageViewBitmap(R.id.ring_dark, draw(hours, colors, now, 0xff26262c.toInt(), 0xfffafafa.toInt(), 0xff121216.toInt()))

        val wide = size.width >= WIDE_DP
        views.show(R.id.ring_side, wide)
        views.removeAllViews(R.id.ring_legend)
        if (wide) {
            views.show(R.id.ring_empty, totals.isEmpty())
            for (total in totals.take(maxOf(1, (size.height - 60) / 24))) {
                val row = views(context, R.layout.widget_ring_row).apply {
                    setInt(R.id.legend_dot, "setColorFilter", colorOf(colors, total.activity))
                    setTextViewText(R.id.legend_name, total.activity)
                    setTextViewText(R.id.legend_hours, context.getString(R.string.ring_hours, total.hours))
                }
                views.addView(R.id.ring_legend, row)
            }
        }
        return views
    }

    /** An activity that was deleted keeps its hours but has no colour. */
    private fun colorOf(colors: Map<String?, String>, activity: String) = Palette.color(colors[activity])

    private fun draw(hours: Array<String?>, colors: Map<String?, String>, now: Calendar, empty: Int, dot: Int, page: Int): Bitmap {
        val bitmap = Bitmap.createBitmap(PIXELS, PIXELS, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val inset = BAND / 2 + 6
        val radius = PIXELS / 2f - inset
        val box = RectF(inset, inset, PIXELS - inset, PIXELS - inset)
        val band = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = BAND
            color = empty
        }
        canvas.drawOval(box, band)

        // Each run is cut out of the grey a little wider than itself, which leaves the gaps.
        val runs = WidgetLogic.runs(hours)
        val gap = Math.toDegrees(4.0 / radius).toFloat()
        val cut = Paint(band).apply { color = page }
        for (run in runs) canvas.arc(box, cut, run, -gap)
        for (run in runs) {
            band.color = colorOf(colors, run.activity)
            canvas.arc(box, band, run, if (run.end - run.start == 24) 0f else gap / 2)
        }

        val angle = Math.toRadians(angle(now[Calendar.HOUR_OF_DAY] + now[Calendar.MINUTE] / 60f).toDouble())
        val x = PIXELS / 2f + radius * cos(angle).toFloat()
        val y = PIXELS / 2f + radius * sin(angle).toFloat()
        val point = Paint(Paint.ANTI_ALIAS_FLAG)
        point.color = page
        canvas.drawCircle(x, y, 20f, point)
        point.color = dot
        canvas.drawCircle(x, y, 13f, point)
        return bitmap
    }

    private fun Canvas.arc(box: RectF, paint: Paint, run: Run, trim: Float) {
        val sweep = (run.end - run.start) * 15f - 2 * trim
        drawArc(box, angle(run.start.toFloat()) + trim, minOf(360f, sweep), false, paint)
    }

    /** Degrees as Canvas counts them: clockwise from three o'clock. */
    private fun angle(hour: Float) = 90 + hour * 15

    private companion object {
        const val PIXELS = 420
        const val BAND = 40f
        const val WIDE_DP = 230
    }
}
