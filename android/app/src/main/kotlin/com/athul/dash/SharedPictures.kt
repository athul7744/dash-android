package com.athul.dash

import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import androidx.core.content.IntentCompat
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.concurrent.Callable
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.Future

/**
 * Pictures shared from another app. They are copied into the cache off the main
 * thread, while Android still lets Dash read them, and wait there until the share
 * screen saves or drops them. Only the last share is kept.
 */
internal object SharedPictures {

    /** The most one share may bring. */
    const val MOST = 10
    /** What the web app may store (`MAX_ATTACHMENT_BYTES`). A larger picture is made smaller. */
    const val STORED_BYTES = 10 * 1024 * 1024
    private const val READ_BYTES = 60 * 1024 * 1024
    private const val LONGEST_SIDE = 4096

    class Picture(val file: File, val name: String, val type: String)

    private class Job(val id: String, val pictures: Future<List<Picture>>)

    private val worker = Executors.newSingleThreadExecutor()
    @Volatile private var job: Job? = null

    /** The pictures a share holds. Dash's own files don't count, or another app could have it hand them over. */
    fun of(context: Context, intent: Intent): List<Uri> {
        if (intent.type?.startsWith("image/") != true) return emptyList()
        val all =
            if (intent.action == Intent.ACTION_SEND_MULTIPLE) IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
            else listOfNotNull(IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java))
        return all.filter { allowed(it.scheme, it.authority, context.packageName) }
    }

    fun allowed(scheme: String?, authority: String?, app: String) =
        scheme == ContentResolver.SCHEME_CONTENT && authority != null && authority.substringAfter('@').let { it != app && !it.startsWith("$app.") }

    /** Starts copying. `id` is how the share screen asks for them. */
    fun copy(context: Context, id: String, uris: List<Uri>) {
        val app = context.applicationContext
        // The activity's own resolver holds the right to read them.
        val resolver = context.contentResolver
        job = Job(id, worker.submit(Callable {
            clear(app)
            val folder = folder(app)
            if (!folder.mkdirs() && !folder.isDirectory) throw IOException("No cache folder")
            uris.take(MOST).mapIndexedNotNull { i, uri ->
                try {
                    copy(resolver, uri, File(folder, "$id-$i"))
                } catch (e: Exception) {
                    // One that can't be read doesn't stop the rest; the screen says how many came.
                    null
                }
            }
        }))
    }

    /** Waits for the copies. Null when that share is no longer kept. */
    fun wait(id: String): List<Picture>? {
        val job = job?.takeIf { it.id == id } ?: return null
        return try {
            job.pictures.get()
        } catch (e: ExecutionException) {
            emptyList()
        }
    }

    /** Drops the pictures once the share screen is done with them. */
    fun drop(context: Context, id: String) {
        if (job?.id != id) return
        job = null
        val app = context.applicationContext
        worker.execute { if (job == null) clear(app) }
    }

    private fun folder(context: Context) = File(context.cacheDir, "shared-in")

    private fun clear(context: Context) {
        folder(context).deleteRecursively()
    }

    private fun copy(resolver: ContentResolver, uri: Uri, file: File): Picture? {
        val type = resolver.getType(uri)?.lowercase() ?: "image/jpeg"
        if (!type.startsWith("image/")) return null
        val bytes = resolver.openInputStream(uri)?.use { from -> file.outputStream().use { to -> copy(from, to) } } ?: return null
        if (bytes == 0 || bytes > READ_BYTES) return null
        val name = name(resolver, uri) ?: "picture"
        if (!mustConvert(type, bytes)) return Picture(file, name, type)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return null
        val bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(file)) { decoder, info, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            val side = maxOf(info.size.width, info.size.height)
            if (side > LONGEST_SIDE) {
                val scale = LONGEST_SIDE.toFloat() / side
                decoder.setTargetSize(maxOf(1, (info.size.width * scale).toInt()), maxOf(1, (info.size.height * scale).toInt()))
            }
        }
        file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.JPEG, 88, it) }
        // Up to 64 MB each, and ten may follow one another.
        bitmap.recycle()
        return Picture(file, name.substringBeforeLast('.') + ".jpg", "image/jpeg")
    }

    /** The size, or a little over the limit when there is more. */
    private fun copy(from: InputStream, to: OutputStream): Int {
        val buffer = ByteArray(64 * 1024)
        var size = 0
        while (size <= READ_BYTES) {
            val read = from.read(buffer)
            if (read < 0) break
            to.write(buffer, 0, read)
            size += read
        }
        return size
    }

    /** The web view can't draw a HEIC, and the web app won't store a large file. */
    fun mustConvert(type: String, bytes: Int) = type == "image/heic" || type == "image/heif" || bytes > STORED_BYTES

    private fun name(resolver: ContentResolver, uri: Uri): String? =
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
            if (it.moveToFirst() && !it.isNull(0)) it.getString(0)?.take(200)?.ifBlank { null } else null
        }
}
