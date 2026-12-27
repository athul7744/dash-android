package com.athul.dash;

import android.content.Context;
import android.database.Cursor;
import com.athul.dash.WidgetLogic.Quote;
import com.athul.dash.WidgetLogic.Task;
import java.io.Closeable;
import java.io.File;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import net.zetetic.database.sqlcipher.SQLiteDatabase;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Reads what the widgets show straight from the app's database file. It never
 * writes: a write from here would not reach the sync queue (see WidgetActions).
 *
 * It must open the file with SQLCipher, the library the app uses. A second copy
 * of SQLite in the same process breaks the first one's file locks and can
 * corrupt the database.
 */
final class WidgetData implements Closeable {

    static final class Mood {

        final String label;
        final String color;
        final int value;

        Mood(String label, String color, int value) {
            this.label = label;
            this.color = color;
            this.value = value;
        }
    }

    /** The SQLite plugin adds this suffix to the name the web app passes. */
    private static final String FILE = "todo-app.sqliteSQLite.db";

    static final Long STILL_OPEN = -1L;

    final SQLiteDatabase db;

    private WidgetData(SQLiteDatabase db) {
        this.db = db;
    }

    /** Null until Dash has been opened once. */
    static WidgetData open(Context context) {
        File file = context.getDatabasePath(FILE);
        if (!file.exists()) return null;
        System.loadLibrary("sqlcipher");
        return new WidgetData(SQLiteDatabase.openDatabase(file.getPath(), "", null, SQLiteDatabase.OPEN_READONLY, null));
    }

    @Override
    public void close() {
        db.close();
    }

    /** Overdue and due today, plus those of them finished today. */
    List<Task> today(Calendar now) {
        String start = String.valueOf(WidgetLogic.midnight(now, 0));
        String end = String.valueOf(WidgetLogic.midnight(now, 1));
        String sql =
            "SELECT id, title, CAST(strftime('%s', due_date) AS INTEGER) AS due, state FROM tasks" +
            " WHERE parent_id IS NULL AND due_date <> '' AND CAST(strftime('%s', due_date) AS INTEGER) < CAST(? AS INTEGER)" +
            " AND (state = 'pending' OR (state = 'completed'" +
            " AND CAST(strftime('%s', completed_at) AS INTEGER) >= CAST(? AS INTEGER)))" +
            " ORDER BY due_date";
        List<Task> tasks = new ArrayList<>();
        try (Cursor rows = db.rawQuery(sql, new String[] { end, start })) {
            while (rows.moveToNext()) {
                String title = WidgetLogic.stripRefs(rows.getString(1));
                tasks.add(new Task(rows.getString(0), title, rows.getLong(2), "completed".equals(rows.getString(3))));
            }
        }
        return tasks;
    }

    /** What each hour of the day holds. The tracker stores local clock time as if it were UTC. */
    String[] hours(String dateKey) {
        String[] hours = new String[24];
        String sql =
            "SELECT CAST(strftime('%H', start_timestamp) AS INTEGER), activity_name FROM time_logs" +
            " WHERE start_timestamp >= ? AND start_timestamp <= ? ORDER BY start_timestamp";
        String[] args = { dateKey + "T00:00:00+00:00", dateKey + "T23:59:59+00:00" };
        try (Cursor rows = db.rawQuery(sql, args)) {
            while (rows.moveToNext()) hours[rows.getInt(0)] = rows.getString(1);
        }
        return hours;
    }

    boolean hasTask(String id) {
        try (Cursor rows = db.rawQuery("SELECT 1 FROM tasks WHERE id = ?", new String[] { id })) {
            return rows.moveToNext();
        }
    }

    /** When a task was finished, in ms; STILL_OPEN; or null if it is gone or in the trash. */
    Long finishedAt(String id) {
        String sql = "SELECT state, CAST(strftime('%s', COALESCE(completed_at, updated_at)) AS INTEGER) FROM tasks WHERE id = ?";
        try (Cursor rows = db.rawQuery(sql, new String[] { id })) {
            if (!rows.moveToNext()) return null;
            if ("pending".equals(rows.getString(0))) return STILL_OPEN;
            return "completed".equals(rows.getString(0)) && !rows.isNull(1) ? rows.getLong(1) * 1000 : null;
        }
    }

    /** Whether an hour that starts in this span is logged. Both ends are local clock time, `yyyy-MM-ddTHH:mm:ss`. */
    boolean hasLog(String from, String before) {
        String sql = "SELECT 1 FROM time_logs WHERE start_timestamp >= ? AND start_timestamp < ? LIMIT 1";
        try (Cursor rows = db.rawQuery(sql, new String[] { from, before })) {
            return rows.moveToNext();
        }
    }

    Map<String, String> activityColors() {
        Map<String, String> colors = new HashMap<>();
        try (Cursor rows = db.rawQuery("SELECT name, color FROM activity_types ORDER BY created_at", new String[0])) {
            while (rows.moveToNext()) colors.put(rows.getString(0), rows.isNull(1) ? "teal" : rows.getString(1));
        }
        return colors;
    }

    List<Mood> moods() {
        List<Mood> moods = new ArrayList<>();
        try (Cursor rows = db.rawQuery("SELECT label, color, value FROM moods ORDER BY value", new String[0])) {
            while (rows.moveToNext()) {
                moods.add(new Mood(rows.isNull(0) ? "" : rows.getString(0), rows.getString(1), rows.getInt(2)));
            }
        }
        return moods;
    }

    /** The day's saved mood, or null. */
    Integer moodOn(String dateKey) {
        try (Cursor rows = db.rawQuery("SELECT score FROM daily_ratings WHERE rating_date = ? LIMIT 1", new String[] { dateKey })) {
            return rows.moveToNext() && !rows.isNull(0) ? rows.getInt(0) : null;
        }
    }

    /** Every quote, in the order the web app picks from. */
    List<Quote> quotes() {
        List<Quote> quotes = new ArrayList<>();
        String sql = "SELECT content FROM blocks WHERE type = 'quote' AND deleted_at IS NULL ORDER BY sort_rank";
        try (Cursor rows = db.rawQuery(sql, new String[0])) {
            while (rows.moveToNext()) {
                JSONObject content;
                try {
                    content = new JSONObject(rows.isNull(0) ? "{}" : rows.getString(0));
                } catch (JSONException e) {
                    content = new JSONObject();
                }
                boolean favorite = Boolean.TRUE.equals(content.opt("favorite"));
                quotes.add(new Quote(WidgetLogic.stripRefs(content.optString("text")), content.optString("author"), favorite));
            }
        }
        return quotes;
    }
}
