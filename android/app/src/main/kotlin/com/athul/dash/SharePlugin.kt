package com.athul.dash

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.util.Base64
import androidx.core.content.FileProvider
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.util.concurrent.Executors

/** Gives things to other apps, and hands the share screen the pictures they gave. */
@CapacitorPlugin(name = "Share")
class SharePlugin : Plugin() {

    private val worker = Executors.newSingleThreadExecutor()

    /** A copied picture may be of a locked note, so it doesn't outlive the next start. */
    override fun load() {
        worker.execute { File(context.cacheDir, COPIED).deleteRecursively() }
    }

    /** Opens Android's own list of apps to send text to. */
    @PluginMethod
    fun text(call: PluginCall) {
        val text = call.getString("text").orEmpty()
        // Android closes an app that sends too much at once.
        if (text.isBlank() || text.length > Share.MOST) return call.reject("Nothing to share, or too long")
        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
        call.getString("title")?.takeIf { it.isNotBlank() }?.let { send.putExtra(Intent.EXTRA_SUBJECT, it).putExtra(Intent.EXTRA_TITLE, it) }
        activity.startActivity(Intent.createChooser(send, null))
        call.resolve()
    }

    /** Puts a PNG on the clipboard. The web view can't. */
    @PluginMethod
    fun copyImage(call: PluginCall) = work(call, "Couldn't copy the picture") {
        val bytes = Base64.decode(call.getString("base64").orEmpty(), Base64.DEFAULT)
        require(bytes.isNotEmpty())
        val folder = File(context.cacheDir, COPIED)
        // The clipboard holds only the last one, by its address. A new name keeps apps from showing the old picture.
        folder.deleteRecursively()
        folder.mkdirs()
        val file = File(folder, "note-${System.currentTimeMillis()}.png")
        file.writeBytes(bytes)
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val clip = ClipData.newUri(context.contentResolver, "Note", uri)
        context.getSystemService(ClipboardManager::class.java).setPrimaryClip(clip)
        call.resolve()
    }

    /** The pictures of the share `id`, once they are copied. `gone` when Dash no longer has them. */
    @PluginMethod
    fun pictures(call: PluginCall) = work(call, "Couldn't read the pictures") {
        val pictures = SharedPictures.wait(call.getString("id").orEmpty())
        val list = JSArray()
        pictures?.forEach { list.put(JSObject().put("path", it.file.absolutePath).put("name", it.name).put("type", it.type)) }
        call.resolve(JSObject().put("gone", pictures == null).put("pictures", list))
    }

    @PluginMethod
    fun drop(call: PluginCall) {
        SharedPictures.drop(context, call.getString("id").orEmpty())
        call.resolve()
    }

    private fun work(call: PluginCall, failed: String, run: () -> Unit) {
        worker.execute {
            try {
                run()
            } catch (e: Exception) {
                call.reject(failed)
            }
        }
    }

    override fun handleOnDestroy() {
        worker.shutdown()
    }

    private companion object {
        const val COPIED = "copied"
    }
}
