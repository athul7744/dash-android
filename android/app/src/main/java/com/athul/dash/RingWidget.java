package com.athul.dash;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.widget.RemoteViews;
import com.athul.dash.WidgetLogic.Run;
import com.athul.dash.WidgetLogic.Total;
import java.util.Calendar;
import java.util.List;
import java.util.Map;

/** Today's hours as Dash's ring: noon at the top, midnight at the bottom. */
public class RingWidget extends DashWidget {

    private static final int PIXELS = 420;
    private static final float BAND = 40;
    private static final int WIDE_DP = 230;

    @Override
    RemoteViews build(Context context, WidgetData data, Size size, Calendar now) {
        if (data == null) return message(context, R.string.widget_open_first, "/");
        String[] hours = data.hours(WidgetLogic.dateKey(now));
        Map<String, String> colors = data.activityColors();
        List<Total> totals = WidgetLogic.totals(hours);
        int logged = 0;
        for (Total total : totals) logged += total.hours;

        RemoteViews views = views(context, R.layout.widget_ring);
        views.setOnClickPendingIntent(android.R.id.background, open(context, "/tracker"));
        views.setTextViewText(R.id.ring_hours, context.getString(R.string.ring_hours, logged));
        // The launcher picks one of the two when the phone changes theme.
        views.setImageViewBitmap(R.id.ring_light, draw(hours, colors, now, 0xffececf0, 0xff0c0c0f, 0xffffffff));
        views.setImageViewBitmap(R.id.ring_dark, draw(hours, colors, now, 0xff26262c, 0xfffafafa, 0xff121216));

        boolean wide = size.width >= WIDE_DP;
        show(views, R.id.ring_side, wide);
        views.removeAllViews(R.id.ring_legend);
        if (wide) {
            show(views, R.id.ring_empty, totals.isEmpty());
            int fits = Math.max(1, (size.height - 60) / 24);
            for (Total total : totals.subList(0, Math.min(fits, totals.size()))) {
                RemoteViews row = views(context, R.layout.widget_ring_row);
                row.setInt(R.id.legend_dot, "setColorFilter", Palette.fill(colorOf(colors, total.activity)));
                row.setTextViewText(R.id.legend_name, total.activity);
                row.setTextViewText(R.id.legend_hours, context.getString(R.string.ring_hours, total.hours));
                views.addView(R.id.ring_legend, row);
            }
        }
        return views;
    }

    /** An activity that was deleted keeps its hours but has no colour. */
    private static String colorOf(Map<String, String> colors, String activity) {
        String color = colors.get(activity);
        return color != null ? color : "slate";
    }

    private static Bitmap draw(String[] hours, Map<String, String> colors, Calendar now, int empty, int dot, int page) {
        Bitmap bitmap = Bitmap.createBitmap(PIXELS, PIXELS, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        float inset = BAND / 2 + 6;
        float radius = PIXELS / 2f - inset;
        RectF box = new RectF(inset, inset, PIXELS - inset, PIXELS - inset);
        Paint band = new Paint(Paint.ANTI_ALIAS_FLAG);
        band.setStyle(Paint.Style.STROKE);
        band.setStrokeWidth(BAND);
        band.setColor(empty);
        canvas.drawOval(box, band);

        // Each run is cut out of the grey a little wider than itself, which leaves the gaps.
        List<Run> runs = WidgetLogic.runs(hours);
        float gap = (float) Math.toDegrees(4 / radius);
        Paint cut = new Paint(band);
        cut.setColor(page);
        for (Run run : runs) arc(canvas, box, cut, run, -gap);
        for (Run run : runs) {
            band.setColor(Palette.fill(colorOf(colors, run.activity)));
            arc(canvas, box, band, run, run.end - run.start == 24 ? 0 : gap / 2);
        }

        double angle = Math.toRadians(angle(now.get(Calendar.HOUR_OF_DAY) + now.get(Calendar.MINUTE) / 60f));
        float x = PIXELS / 2f + radius * (float) Math.cos(angle);
        float y = PIXELS / 2f + radius * (float) Math.sin(angle);
        Paint point = new Paint(Paint.ANTI_ALIAS_FLAG);
        point.setColor(page);
        canvas.drawCircle(x, y, 20, point);
        point.setColor(dot);
        canvas.drawCircle(x, y, 13, point);
        return bitmap;
    }

    private static void arc(Canvas canvas, RectF box, Paint paint, Run run, float trim) {
        float sweep = (run.end - run.start) * 15f - 2 * trim;
        canvas.drawArc(box, angle(run.start) + trim, Math.min(360, sweep), false, paint);
    }

    /** Degrees as Canvas counts them: clockwise from three o'clock. */
    private static float angle(float hour) {
        return 90 + hour * 15;
    }
}
