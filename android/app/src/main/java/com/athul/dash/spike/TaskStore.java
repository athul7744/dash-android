package com.athul.dash.spike;

import android.content.Context;
import java.io.File;
import net.zetetic.database.sqlcipher.SQLiteDatabase;
import org.json.JSONObject;

/**
 * Reads tasks straight from the app's database file.
 *
 * It must open the file with SQLCipher, the library the app uses. A second copy
 * of SQLite in the same process breaks the first one's file locks and can
 * corrupt the database.
 */
final class TaskStore {

    /** The SQLite plugin adds this suffix to the name the web app passes. */
    private static final String FILE = "todo-app.sqliteSQLite.db";

    private TaskStore() {}

    /** The newest open task's title, or null when there is none. */
    static String newestOpenTask(Context context) throws Exception {
        File file = context.getDatabasePath(FILE);
        if (!file.exists()) return null;
        System.loadLibrary("sqlcipher");
        SQLiteDatabase db = SQLiteDatabase.openDatabase(file.getPath(), "", null, SQLiteDatabase.OPEN_READONLY, null);
        try (android.database.Cursor rows = db.rawQuery("SELECT data FROM ps_data__tasks", new String[0])) {
            String title = null;
            String newest = "";
            while (rows.moveToNext()) {
                JSONObject task = new JSONObject(rows.getString(0));
                String created = task.optString("created_at");
                if (!"pending".equals(task.optString("state")) || created.compareTo(newest) < 0) continue;
                newest = created;
                title = task.optString("title");
            }
            return title;
        } finally {
            db.close();
        }
    }
}
