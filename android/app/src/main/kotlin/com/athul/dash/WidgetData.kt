package com.athul.dash

import android.content.Context
import android.database.Cursor
import com.athul.dash.WidgetLogic.Quote
import com.athul.dash.WidgetLogic.Task
import java.io.Closeable
import java.util.Calendar
import net.zetetic.database.sqlcipher.SQLiteDatabase
import org.json.JSONException
import org.json.JSONObject

/**
 * Reads what the widgets show straight from the app's database file. It never
 * writes: a write from here would not reach the sync queue (see WidgetActions).
 *
 * It must open the file with SQLCipher, the library the app uses. A second copy
 * of SQLite in the same process breaks the first one's file locks and can
 * corrupt the database.
 */
internal class WidgetData private constructor(val db: SQLiteDatabase) : Closeable {

    class Mood(val label: String, val color: String?, val value: Int)

    override fun close() = db.close()

    private fun <T> read(sql: String, vararg args: String, row: (Cursor) -> T): List<T> =
        db.rawQuery(sql, arrayOf(*args)).use { rows ->
            buildList { while (rows.moveToNext()) add(row(rows)) }
        }

    /** Overdue and due today, plus those of them finished today. */
    fun today(now: Calendar): List<Task> {
        val start = WidgetLogic.midnight(now, 0).toString()
        val end = WidgetLogic.midnight(now, 1).toString()
        val sql = """
            SELECT id, title, CAST(strftime('%s', due_date) AS INTEGER) AS due, state FROM tasks
            WHERE parent_id IS NULL AND due_date <> '' AND CAST(strftime('%s', due_date) AS INTEGER) < CAST(? AS INTEGER)
              AND (state = 'pending' OR (state = 'completed'
                AND CAST(strftime('%s', completed_at) AS INTEGER) >= CAST(? AS INTEGER)))
            ORDER BY due_date
        """
        return read(sql, end, start) { Task(it.getString(0), WidgetLogic.stripRefs(it.getString(1)), it.getLong(2), it.getString(3) == "completed") }
    }

    /** Open tasks with a time of their own (`dueTime` in `lib/tasks/due-time.ts` says how one is marked) or with reminders ahead of their day. */
    fun ringing(): List<ReminderLogic.Ringing> {
        val ahead = read("SELECT content FROM blocks WHERE type = 'reminder' AND deleted_at IS NULL") {
            try {
                JSONObject(it.getString(0) ?: "{}").let { content -> content.optString("subjectId") to ahead(content) }
            } catch (e: JSONException) {
                "" to null
            }
        }.toMap()
        val sql = "SELECT id, title, CAST(strftime('%s', due_date) AS INTEGER), strftime('%f', due_date) = '01.000' FROM tasks" +
            " WHERE parent_id IS NULL AND state = 'pending' AND due_date <> ''"
        return read(sql) { ReminderLogic.Ringing(it.getString(0), WidgetLogic.stripRefs(it.getString(1)), it.getLong(2) * 1000, it.getInt(3) == 1, ahead[it.getString(0)]) }
            .filter { it.hasTime || it.ahead != null }
    }

    /** What each hour of the day holds. The tracker stores local clock time as if it were UTC. */
    fun hours(dateKey: String): Array<String?> {
        val hours = arrayOfNulls<String>(24)
        val sql = "SELECT CAST(strftime('%H', start_timestamp) AS INTEGER), activity_name FROM time_logs" +
            " WHERE start_timestamp >= ? AND start_timestamp <= ? ORDER BY start_timestamp"
        read(sql, "${dateKey}T00:00:00+00:00", "${dateKey}T23:59:59+00:00") { hours[it.getInt(0)] = it.getString(1) }
        return hours
    }

    fun hasTask(id: String) = read("SELECT 1 FROM tasks WHERE id = ?", id) {}.isNotEmpty()

    /** When a task was finished, in ms; STILL_OPEN; or null if it is gone or in the trash. */
    fun finishedAt(id: String): Long? {
        val sql = "SELECT state, CAST(strftime('%s', COALESCE(completed_at, updated_at)) AS INTEGER) FROM tasks WHERE id = ?"
        return read(sql, id) {
            when (it.getString(0)) {
                "pending" -> STILL_OPEN
                "completed" -> if (it.isNull(1)) null else it.getLong(1) * 1000
                else -> null
            }
        }.firstOrNull()
    }

    /** Whether an hour that starts in this span is logged. Both ends are local clock time, `yyyy-MM-ddTHH:mm:ss`. */
    fun hasLog(from: String, before: String) =
        read("SELECT 1 FROM time_logs WHERE start_timestamp >= ? AND start_timestamp < ? LIMIT 1", from, before) {}.isNotEmpty()

    fun activityColors(): Map<String?, String> =
        read("SELECT name, color FROM activity_types ORDER BY created_at") { it.getString(0) to (it.getString(1) ?: "teal") }.toMap()

    fun moods(): List<Mood> =
        read("SELECT label, color, value FROM moods ORDER BY value") { Mood(it.getString(0).orEmpty(), it.getString(1), it.getInt(2)) }

    /** The day's saved mood, or null. */
    fun moodOn(dateKey: String): Int? =
        read("SELECT score FROM daily_ratings WHERE rating_date = ? LIMIT 1", dateKey) { if (it.isNull(0)) null else it.getInt(0) }.firstOrNull()

    /** Every quote, in the order the web app picks from. */
    fun quotes(): List<Quote> =
        read("SELECT content FROM blocks WHERE type = 'quote' AND deleted_at IS NULL ORDER BY sort_rank") {
            val content = try {
                JSONObject(it.getString(0) ?: "{}")
            } catch (e: JSONException) {
                JSONObject()
            }
            Quote(WidgetLogic.stripRefs(content.optString("text")), content.optString("author"), content.opt("favorite") == true)
        }

    companion object {
        /** The SQLite plugin adds this suffix to the name the web app passes. */
        private const val FILE = "todo-app.sqliteSQLite.db"

        const val STILL_OPEN = -1L

        /** Reminders ahead of a due date, as the web code saves them, or null. */
        fun ahead(from: JSONObject?): ReminderLogic.Ahead? {
            val start = (from?.opt("start") as? Number)?.toInt()?.takeIf { it in 1..365 } ?: return null
            val every = (from.opt("every") as? Number)?.toInt()?.takeIf { it in 0..365 } ?: return null
            return ReminderLogic.Ahead(start, every, ReminderLogic.parse(from.opt("at") as? String) ?: return null)
        }

        /** Null until Dash has been opened once. */
        fun open(context: Context): WidgetData? {
            val file = context.getDatabasePath(FILE)
            if (!file.exists()) return null
            System.loadLibrary("sqlcipher")
            return WidgetData(SQLiteDatabase.openDatabase(file.path, "", null, SQLiteDatabase.OPEN_READONLY, null))
        }
    }
}
