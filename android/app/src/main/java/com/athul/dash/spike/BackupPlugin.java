package com.athul.dash.spike;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ProviderInfo;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Saves and opens backups through Android's file screen, where Google Drive is one
 * of the places. The file is built and unpacked in the app's cache, so a failure
 * half way never leaves half a backup in Drive.
 */
@CapacitorPlugin(name = "Backup")
public class BackupPlugin extends Plugin {

    private static final int KEEP_ACCESS = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private static final long SPARE_BYTES = 50L * 1024 * 1024;

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private BackupZip.Writer writer;

    private File folder() {
        return new File(getContext().getCacheDir(), "backup");
    }

    private File zip() {
        return new File(folder(), "new.zip");
    }

    @PluginMethod
    public void begin(PluginCall call) {
        run(call, "Couldn't start the backup", () -> {
            discard();
            if (!folder().mkdirs()) throw new IOException("No cache folder");
            writer = new BackupZip.Writer(zip());
            call.resolve();
        });
    }

    @PluginMethod
    public void write(PluginCall call) {
        run(call, "Couldn't write the backup. Check the free space on this device", () -> {
            if (writer == null) throw new IOException("No backup started");
            writer.write(call.getString("name", ""), Base64.decode(call.getString("base64", ""), Base64.DEFAULT));
            call.resolve();
        });
    }

    @PluginMethod
    public void save(PluginCall call) {
        run(call, "Couldn't finish the backup. Check the free space on this device", () -> {
            finish();
            startActivityForResult(call, newFile(call), "onPlaceChosen");
        });
    }

    private void finish() throws IOException {
        if (writer == null) throw new IOException("No backup started");
        writer.close();
        writer = null;
    }

    private static Intent newFile(PluginCall call) {
        return new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/zip")
            .putExtra(Intent.EXTRA_TITLE, call.getString("fileName", "Dash backup.zip"));
    }

    /** Copies the finished zip over the document, cutting off anything longer that was there. */
    private void copyTo(Uri target) throws IOException {
        try (InputStream in = new FileInputStream(zip()); OutputStream out = getContext().getContentResolver().openOutputStream(target, "wt")) {
            if (out == null) throw new IOException("No access");
            copy(in, out);
        }
    }

    @PluginMethod
    public void choosePlace(PluginCall call) {
        startActivityForResult(call, newFile(call).addFlags(KEEP_ACCESS | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION), "onDailyPlaceChosen");
    }

    @ActivityCallback
    private void onDailyPlaceChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri target = chosen(result);
        if (target == null) {
            call.resolve(new JSObject());
            return;
        }
        try {
            getContext().getContentResolver().takePersistableUriPermission(target, KEEP_ACCESS);
        } catch (SecurityException error) {
            deleteQuietly(target);
            call.reject("This place doesn't let Dash write there again later. Choose another.");
            return;
        }
        call.resolve(new JSObject().put("uri", target.toString()).put("place", placeName(target)));
    }

    /** "Drive", "this phone", or the name of the app whose place it is. */
    private String placeName(Uri target) {
        String authority = String.valueOf(target.getAuthority());
        if (authority.startsWith("com.android.externalstorage") || authority.startsWith("com.android.providers.")) return "this phone";
        PackageManager apps = getContext().getPackageManager();
        ProviderInfo provider = apps.resolveContentProvider(authority, 0);
        return provider == null ? "another app" : provider.applicationInfo.loadLabel(apps).toString();
    }

    @PluginMethod
    public void saveTo(PluginCall call) {
        run(call, "Couldn't write the backup. The file may have been deleted or moved", () -> {
            finish();
            copyTo(Uri.parse(call.getString("uri", "")));
            call.resolve();
        });
    }

    @PluginMethod
    public void forgetPlace(PluginCall call) {
        try {
            getContext().getContentResolver().releasePersistableUriPermission(Uri.parse(call.getString("uri", "")), KEEP_ACCESS);
        } catch (SecurityException ignored) {
            // Already gone.
        }
        call.resolve();
    }

    private void deleteQuietly(Uri target) {
        try {
            DocumentsContract.deleteDocument(getContext().getContentResolver(), target);
        } catch (Exception ignored) {}
    }

    @ActivityCallback
    private void onPlaceChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri target = chosen(result);
        if (target == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        run(call, "Couldn't save the backup there. Try again, or choose another place", () -> {
            try {
                copyTo(target);
            } catch (IOException | RuntimeException error) {
                // Half a file would pass for a backup.
                deleteQuietly(target);
                throw error;
            }
            call.resolve(new JSObject().put("saved", true));
        });
    }

    @PluginMethod
    public void open(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*")
            .putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "application/zip", "application/x-zip-compressed", "application/octet-stream" });
        startActivityForResult(call, intent, "onBackupChosen");
    }

    @ActivityCallback
    private void onBackupChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri source = chosen(result);
        if (source == null) {
            call.resolve(new JSObject());
            return;
        }
        run(call, "Couldn't open this backup. It may be damaged, or not downloaded", () -> {
            discard();
            File target = new File(folder(), "opened");
            if (!target.mkdirs()) throw new IOException("No cache folder");
            try (InputStream in = getContext().getContentResolver().openInputStream(source)) {
                if (in == null) throw new IOException("No access");
                List<String> files = BackupZip.unpack(in, target, folder().getUsableSpace() - SPARE_BYTES);
                call.resolve(new JSObject().put("path", target.getAbsolutePath()).put("files", new JSArray(files)));
            } catch (BackupZip.NotABackup error) {
                call.reject("This isn't a Dash backup.");
            }
        });
    }

    @PluginMethod
    public void clear(PluginCall call) {
        run(call, "Couldn't clear the backup cache", () -> {
            discard();
            call.resolve();
        });
    }

    private static Uri chosen(ActivityResult result) {
        Intent data = result.getData();
        return result.getResultCode() == Activity.RESULT_OK && data != null ? data.getData() : null;
    }

    private interface Work {
        void run() throws IOException;
    }

    /** Off the main thread, one at a time and in order. */
    private void run(PluginCall call, String failure, Work work) {
        worker.execute(() -> {
            try {
                work.run();
            } catch (IOException | RuntimeException error) {
                call.reject(failure + ".", new Exception(error));
            }
        });
    }

    private void discard() throws IOException {
        if (writer != null) {
            BackupZip.Writer old = writer;
            writer = null;
            try {
                old.close();
            } catch (IOException ignored) {
                // An empty zip can't be closed cleanly on older Android; it is deleted next.
            }
        }
        delete(folder());
    }

    private static void delete(File file) {
        File[] children = file.listFiles();
        if (children != null) for (File child : children) delete(child);
        file.delete();
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buffer = new byte[64 * 1024];
        for (int read = in.read(buffer); read >= 0; read = in.read(buffer)) out.write(buffer, 0, read);
        out.flush();
    }

    @Override
    protected void handleOnDestroy() {
        worker.shutdown();
    }
}
