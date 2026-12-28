package com.athul.dash

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.util.Base64
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.io.IOException
import java.util.concurrent.Executors

private const val KEEP_ACCESS = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
private const val SPARE_BYTES = 50L * 1024 * 1024

/** Shared, so a run cut short finishes its copy before another starts. */
private val worker = Executors.newSingleThreadExecutor()

/**
 * Saves and opens backups through Android's file screen, where Google Drive is one
 * of the places. The file is built and unpacked in the app's cache, so a failure
 * half way never leaves half a backup in Drive.
 */
@CapacitorPlugin(name = "Backup")
class BackupPlugin : Plugin() {

    private var writer: BackupZip.Writer? = null

    private val folder get() = File(context.cacheDir, "backup")
    private val zip get() = File(folder, "new.zip")

    @PluginMethod
    fun begin(call: PluginCall) = run(call, "Couldn't start the backup") {
        discard()
        if (!folder.mkdirs()) throw IOException("No cache folder")
        writer = BackupZip.Writer(zip)
        call.resolve()
    }

    @PluginMethod
    fun write(call: PluginCall) = run(call, "Couldn't write the backup. Check the free space on this device") {
        val writer = writer ?: throw IOException("No backup started")
        writer.write(call.getString("name").orEmpty(), Base64.decode(call.getString("base64").orEmpty(), Base64.DEFAULT))
        call.resolve()
    }

    @PluginMethod
    fun save(call: PluginCall) = run(call, "Couldn't finish the backup. Check the free space on this device") {
        finish()
        startActivityForResult(call, newFile(call), "onPlaceChosen")
    }

    private fun finish() {
        (writer ?: throw IOException("No backup started")).close()
        writer = null
    }

    private fun newFile(call: PluginCall) =
        Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/zip")
            .putExtra(Intent.EXTRA_TITLE, call.getString("fileName") ?: "Dash backup.zip")

    /** Copies the finished zip over the document, cutting off anything longer that was there. */
    private fun copyTo(target: Uri) {
        zip.inputStream().use { input ->
            (context.contentResolver.openOutputStream(target, "wt") ?: throw IOException("No access")).use { out ->
                input.copyTo(out, 64 * 1024)
                out.flush()
            }
        }
    }

    @PluginMethod
    fun choosePlace(call: PluginCall) {
        startActivityForResult(call, newFile(call).addFlags(KEEP_ACCESS or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION), "onDailyPlaceChosen")
    }

    @ActivityCallback
    private fun onDailyPlaceChosen(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val target = chosen(result) ?: return call.resolve(JSObject())
        try {
            context.contentResolver.takePersistableUriPermission(target, KEEP_ACCESS)
        } catch (e: SecurityException) {
            deleteQuietly(target)
            return call.reject("This place doesn't let Dash write there again later. Choose another.")
        }
        call.resolve(JSObject().put("uri", target.toString()).put("place", placeName(target)))
    }

    /** "Drive", "this phone", or the name of the app whose place it is. */
    private fun placeName(target: Uri): String {
        val authority = target.authority.orEmpty()
        if (authority.startsWith("com.android.externalstorage") || authority.startsWith("com.android.providers.")) return "this phone"
        val apps = context.packageManager
        return apps.resolveContentProvider(authority, 0)?.applicationInfo?.loadLabel(apps)?.toString() ?: "another app"
    }

    @PluginMethod
    fun saveTo(call: PluginCall) = run(call, "Couldn't write the backup. The file may have been deleted or moved") {
        finish()
        copyTo(Uri.parse(call.getString("uri").orEmpty()))
        call.resolve()
    }

    @PluginMethod
    fun forgetPlace(call: PluginCall) {
        try {
            context.contentResolver.releasePersistableUriPermission(Uri.parse(call.getString("uri").orEmpty()), KEEP_ACCESS)
        } catch (e: SecurityException) {
            // Already gone.
        }
        call.resolve()
    }

    private fun deleteQuietly(target: Uri) {
        try {
            DocumentsContract.deleteDocument(context.contentResolver, target)
        } catch (e: Exception) {
            // Nothing more to do.
        }
    }

    @ActivityCallback
    private fun onPlaceChosen(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val target = chosen(result) ?: return call.resolve(JSObject().put("saved", false))
        run(call, "Couldn't save the backup there. Try again, or choose another place") {
            try {
                copyTo(target)
            } catch (e: Exception) {
                // Half a file would pass for a backup.
                deleteQuietly(target)
                throw e
            }
            call.resolve(JSObject().put("saved", true))
        }
    }

    @PluginMethod
    fun open(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*")
            .putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/zip", "application/x-zip-compressed", "application/octet-stream"))
        startActivityForResult(call, intent, "onBackupChosen")
    }

    @ActivityCallback
    private fun onBackupChosen(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val source = chosen(result) ?: return call.resolve(JSObject())
        run(call, "Couldn't open this backup. It may be damaged, or not downloaded") {
            discard()
            val target = File(folder, "opened")
            if (!target.mkdirs()) throw IOException("No cache folder")
            try {
                val files = (context.contentResolver.openInputStream(source) ?: throw IOException("No access")).use {
                    BackupZip.unpack(it, target, folder.usableSpace - SPARE_BYTES)
                }
                call.resolve(JSObject().put("path", target.absolutePath).put("files", JSArray(files)))
            } catch (e: BackupZip.NotABackup) {
                call.reject("This isn't a Dash backup.")
            }
        }
    }

    @PluginMethod
    fun clear(call: PluginCall) = run(call, "Couldn't clear the backup cache") {
        discard()
        call.resolve()
    }

    private fun chosen(result: ActivityResult): Uri? = result.data?.data.takeIf { result.resultCode == Activity.RESULT_OK }

    /** Off the main thread, one at a time and in order. */
    private fun run(call: PluginCall, failure: String, work: () -> Unit) {
        worker.execute {
            try {
                work()
            } catch (e: Exception) {
                call.reject("$failure.", e)
            }
        }
    }

    private fun discard() {
        val old = writer
        writer = null
        try {
            old?.close()
        } catch (e: IOException) {
            // An empty zip can't be closed cleanly on older Android; it is deleted next.
        }
        folder.deleteRecursively()
    }
}
