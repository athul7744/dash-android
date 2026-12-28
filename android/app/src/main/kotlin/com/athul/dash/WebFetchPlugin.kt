package com.athul.dash

import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

private const val USER_AGENT = "Mozilla/5.0 (compatible; DashBookmarks/1.0; +https://dash.local)"

/** Reads a page or an image from another site, which the web view may not do itself. */
@CapacitorPlugin(name = "WebFetch")
class WebFetchPlugin : Plugin() {

    private val workers = Executors.newFixedThreadPool(4)

    @PluginMethod
    fun get(call: PluginCall) {
        val url = call.getString("url")
        val accept = call.getString("accept") ?: "*/*"
        val maxBytes = call.getInt("maxBytes") ?: (1024 * 1024)
        val timeoutMs = call.getInt("timeoutMs") ?: 5000
        val stopAtHead = call.getBoolean("stopAtHead") ?: false
        if (url == null || !url.startsWith("https://")) return call.reject("Only https addresses can be read")
        workers.execute {
            var connection: HttpURLConnection? = null
            try {
                connection = URL(url).openConnection() as HttpURLConnection
                connection.connectTimeout = timeoutMs
                connection.readTimeout = timeoutMs
                connection.setRequestProperty("User-Agent", USER_AGENT)
                connection.setRequestProperty("Accept", accept)
                val status = connection.responseCode
                val body = if (status in 200..299) {
                    connection.inputStream.use { BoundedRead.read(it, maxBytes, stopAtHead, System.nanoTime() + timeoutMs * 2_000_000L) }
                } else {
                    BoundedRead.Result(ByteArray(0), true)
                }
                call.resolve(
                    JSObject()
                        .put("status", status)
                        .put("contentType", connection.contentType.orEmpty())
                        .put("base64", Base64.encodeToString(body.bytes, Base64.NO_WRAP))
                        .put("complete", body.complete),
                )
            } catch (e: Exception) {
                call.reject("Couldn't read the address")
            } finally {
                connection?.disconnect()
            }
        }
    }

    override fun handleOnDestroy() {
        workers.shutdownNow()
    }
}
