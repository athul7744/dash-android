package com.athul.dash

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat

/**
 * What a long press on Dash's icon offers. Set from code and not a file: a file
 * has to name the app's id, and the test build has another.
 */
internal object Shortcuts {

    fun set(context: Context) {
        val all = listOf(
            shortcut(context, "task", R.string.add_task, R.drawable.ic_widget_task, R.color.widget_tasks_tint, "/tasks?new=1"),
            shortcut(context, "note", R.string.add_note, R.drawable.ic_widget_note, R.color.widget_notes_tint, "/notes?new=1"),
            shortcut(context, "capture", R.string.add_capture, R.drawable.ic_shortcut_capture, R.color.widget_field, "/?capture=1"),
            shortcut(context, "track", R.string.shortcut_track, R.drawable.ic_shortcut_track, R.color.widget_tracker_tint, "/tracker"),
        )
        try {
            ShortcutManagerCompat.setDynamicShortcuts(context, all)
        } catch (e: RuntimeException) {
            // Some launchers take fewer, or none.
            Log.w("DashShortcuts", "Not set", e)
        }
    }

    private fun shortcut(context: Context, id: String, label: Int, glyph: Int, tint: Int, route: String) =
        ShortcutInfoCompat.Builder(context, id)
            .setShortLabel(context.getString(label))
            .setIcon(IconCompat.createWithAdaptiveBitmap(icon(context, glyph, tint)))
            .setIntent(DashWidget.intent(context, route))
            .build()

    /** The glyph on its tint, 108 across, of which the launcher shows the middle 72. */
    private fun icon(context: Context, glyph: Int, tint: Int): Bitmap {
        val dp = context.resources.displayMetrics.density
        val size = (108 * dp).toInt()
        val edge = (39 * dp).toInt()
        val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        bitmap.eraseColor(ContextCompat.getColor(context, tint))
        ContextCompat.getDrawable(context, glyph)!!.apply {
            setBounds(edge, edge, size - edge, size - edge)
            draw(Canvas(bitmap))
        }
        return bitmap
    }
}
