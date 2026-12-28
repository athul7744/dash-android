package com.athul.dash

import android.annotation.SuppressLint
import android.app.Dialog
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.ContextThemeWrapper
import android.view.View
import android.view.Window
import android.webkit.CookieManager
import androidx.appcompat.app.AppCompatActivity
import com.getcapacitor.Bridge
import com.getcapacitor.CapacitorWebView
import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginManager
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Runs Dash's own code with no screen, for what must not wait until Dash is
 * opened: saving widget taps, cloud sync and the daily backup. The page does the
 * work (`lib/shared/background.ts`), so nothing is written twice, in two languages.
 *
 * Only one page may have the database open. While Dash itself runs, its page is
 * asked instead, and opening Dash ends a run at once. Main thread only.
 */
internal object Background {

    private const val TAG = "DashBackground"
    private const val REGULAR = 1
    private const val SOON = 2
    private const val HOUR = 3_600_000L
    /** Android ends a job after ten minutes. */
    private const val LIMIT_MS = 9 * 60_000L

    private val main = Handler(Looper.getMainLooper())
    private val tooLong = Runnable { finished() }
    private var bridge: Bridge? = null
    private var whenDone: (() -> Unit)? = null
    private var again = false

    private fun prefs(context: Context) = context.getSharedPreferences("background", Context.MODE_PRIVATE)

    /** What runs while Dash is closed. With both off, nothing does. */
    fun plan(context: Context, sync: Boolean, backup: Boolean) {
        val jobs = context.getSystemService(JobScheduler::class.java)
        val old = prefs(context)
        val same = old.getBoolean("sync", false) == sync && old.getBoolean("backup", false) == backup
        old.edit().putBoolean("sync", sync).putBoolean("backup", backup).apply()
        if (!sync && !backup) return jobs.cancelAll()
        // Setting it again would start its hour over.
        if (same && jobs.allPendingJobs.any { it.id == REGULAR }) return
        jobs.schedule(
            job(context, REGULAR)
                .setPeriodic(if (sync) HOUR else 6 * HOUR)
                .setRequiredNetworkType(if (sync) JobInfo.NETWORK_TYPE_ANY else JobInfo.NETWORK_TYPE_NONE)
                .setRequiresBatteryNotLow(true)
                .setPersisted(true)
                .build(),
        )
    }

    /** After a tap: saves and uploads it as soon as there is a network. Without sync it can wait for Dash. */
    fun soon(context: Context) {
        if (!prefs(context).getBoolean("sync", false)) return
        main.post {
            // The page in this run may have read the taps already.
            if (whenDone != null) again = true else request(context)
        }
    }

    private fun request(context: Context) {
        val jobs = context.getSystemService(JobScheduler::class.java)
        val job = { job(context, SOON).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY) }
        val now = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) jobs.schedule(job().setExpedited(true).build()) else JobScheduler.RESULT_FAILURE
        // Android limits how often an app may ask to go first.
        if (now == JobScheduler.RESULT_FAILURE) jobs.schedule(job().setOverrideDeadline(HOUR).build())
    }

    private fun job(context: Context, id: Int) = JobInfo.Builder(id, ComponentName(context, BackgroundJob::class.java))

    fun run(context: Context, done: () -> Unit) {
        if (whenDone != null) {
            again = true
            return done()
        }
        whenDone = {
            done()
            if (again) {
                again = false
                request(context)
            }
        }
        main.postDelayed(tooLong, LIMIT_MS)
        try {
            if (!MainActivity.alive) bridge = open(context.applicationContext)
            DashWidgetPlugin.askToWork()
        } catch (e: Exception) {
            Log.e(TAG, "Could not start", e)
            finished()
        }
    }

    /** The page is done, or its time is up. */
    fun finished() {
        val done = whenDone ?: return
        stop()
        done()
    }

    /** Ends a run where it is. What it had not finished stays for the next one, as after a crash. */
    fun stop() {
        main.removeCallbacks(tooLong)
        if (whenDone == null) return
        whenDone = null
        // The run may have renewed the sign-in, and a used-up one signs the user out.
        CookieManager.getInstance().flush()
        bridge?.let {
            bridge = null
            it.webView.destroy()
            closeDatabase(it)
            it.onDestroy()
        }
    }

    /** Opening Dash. Its page takes over the work. */
    fun giveWay() {
        val done = whenDone ?: return
        again = false
        stop()
        done()
    }

    private fun open(context: Context): Bridge {
        val host = NoScreen(context)
        val builder = Bridge.Builder(host).addPlugins(PluginManager(context.assets).loadPluginClasses()).addPlugins(MainActivity.PLUGINS)
        val bridge = builder.create()
        MainActivity.route(bridge, "/background")
        return bridge
    }

    /** A page that goes away leaves its connections open, maybe inside a transaction, which would lock out the next one. */
    fun closeDatabase(bridge: Bridge) {
        val closed = CountDownLatch(1)
        for ((method, readonly) in listOf("rollbackTransaction" to false, "closeConnection" to false, "closeConnection" to true)) {
            bridge.callPluginMethod("CapacitorSQLite", method, Unanswered(method, JSObject().put("database", "todo-app.sqlite").put("readonly", readonly)))
        }
        bridge.execute { closed.countDown() }
        if (!closed.await(3, TimeUnit.SECONDS)) Log.w(TAG, "The database is still busy")
    }

    /** A call made from here, so there is no page to answer. */
    private class Unanswered(method: String, data: JSObject) : PluginCall(null, "CapacitorSQLite", CALLBACK_ID_DANGLING, method, data) {
        override fun successCallback(result: com.getcapacitor.PluginResult?) = Unit
        override fun resolve(data: JSObject?) = Unit
        override fun resolve() = Unit
        override fun errorCallback(message: String?) = Unit
        override fun reject(message: String?, code: String?, error: Exception?, data: JSObject?) = Unit
    }

    /**
     * Capacitor asks for an activity but uses it for little more than its context.
     * This one is never shown, and answers the few questions a real one would.
     */
    @SuppressLint("Registered")
    private class NoScreen(context: Context) : AppCompatActivity() {

        private val page = CapacitorWebView(context, null)
        private val themed = ContextThemeWrapper(context, R.style.AppTheme_NoActionBar)
        private val unseen by lazy { Dialog(themed).window!! }

        init {
            attachBaseContext(themed)
        }

        override fun getIntent() = Intent()

        override fun getWindow(): Window = unseen

        @Suppress("UNCHECKED_CAST")
        override fun <T : View?> findViewById(id: Int): T = (if (id == com.getcapacitor.android.R.id.webview) page else null) as T
    }
}

/** Android calls this when a run is due. */
class BackgroundJob : JobService() {

    override fun onStartJob(params: JobParameters): Boolean {
        Background.run(this) { jobFinished(params, false) }
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        Background.stop()
        return true
    }
}
