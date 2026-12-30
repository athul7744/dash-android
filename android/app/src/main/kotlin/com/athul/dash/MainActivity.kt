package com.athul.dash

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import androidx.activity.addCallback
import com.getcapacitor.Bridge
import com.getcapacitor.BridgeActivity
import com.getcapacitor.BridgeWebViewClient
import com.getcapacitor.Plugin

class MainActivity : BridgeActivity() {

    private var created = false

    override fun onCreate(savedInstanceState: Bundle?) {
        // Before this page opens the database.
        Background.giveWay()
        open++
        registerPlugins(PLUGINS)
        super.onCreate(savedInstanceState)
        val fresh = savedInstanceState == null && intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0
        route(bridge, if (fresh) wantedRoute(intent) else null)
        created = true
        // Closes what is open on the page, else goes to the previous screen, else leaves Dash running behind.
        onBackPressedDispatcher.addCallback(this) {
            val page = bridge.webView
            page.evaluateJavascript("window.dashBack ? window.dashBack() : false") { closed ->
                when {
                    closed == "true" -> Unit
                    page.canGoBack() -> page.goBack()
                    else -> moveTaskToBack(true)
                }
            }
        }
    }

    override fun onDestroy() {
        // Android may keep the process, and a run without a screen needs the database free.
        Background.finished()
        bridge.webView.destroy()
        Background.closeDatabase(bridge)
        super.onDestroy()
        open--
    }

    /** Has the page save edits still in memory now. It learns that it is hidden about a second later, and the widgets would lag. */
    override fun onPause() {
        super.onPause()
        bridge.webView.evaluateJavascript("window.dashPause && window.dashPause()", null)
        // The sign-in is a cookie. Android writes those late, and may end Dash first.
        CookieManager.getInstance().flush()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // Capacitor also calls this from `onCreate`, with the intent that is handled there.
        if (!created) return
        val route = wantedRoute(intent) ?: return
        (bridge.getPlugin("DashWidget").instance as DashWidgetPlugin).open(route)
    }

    /** The screen a widget or a share from another app asks for, if any. */
    private fun wantedRoute(intent: Intent) = Share.route(this, intent) ?: widgetRoute(intent)

    /** Where a widget asked to go. Any app can start this activity, so only known routes count. */
    private fun widgetRoute(intent: Intent) =
        intent.data?.takeIf { it.scheme == "dash-widget" }?.schemeSpecificPart?.takeIf { it in WIDGET_ROUTES }

    private class RoutedClient(bridge: Bridge) : BridgeWebViewClient(bridge) {

        private val host = bridge.host

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            val url = request.url
            val path = url.path
            if (path == null || url.host != host) return super.shouldInterceptRequest(view, request)
            val mapped = RouteMapper.map(path)
            if (mapped == path) return super.shouldInterceptRequest(view, request)
            return super.shouldInterceptRequest(view, MappedRequest(request, url.buildUpon().path(mapped).build()))
        }
    }

    private class MappedRequest(original: WebResourceRequest, private val mapped: Uri) : WebResourceRequest by original {
        override fun getUrl() = mapped
    }

    internal companion object {
        val PLUGINS: List<Class<out Plugin>> = listOf(
            DashWidgetPlugin::class.java,
            WebFetchPlugin::class.java,
            BackupPlugin::class.java,
            RemindersPlugin::class.java,
            SharePlugin::class.java,
        )

        /** Dash has a page of its own, on screen or behind. */
        val alive get() = open > 0

        /** Counted, since a new screen may open before the old one is gone. */
        private var open = 0

        private val WIDGET_ROUTES = setOf(
            "/?capture=1",
            "/tasks",
            "/tasks?new=1",
            "/tracker",
            "/notes?new=1",
            "/quotes",
            "/quotes?new=1",
            "/bookmarks?new=1",
        )

        /** Teaches a page the app's routes, and sends it to one of them, if any. */
        fun route(bridge: Bridge, route: String?) {
            bridge.setWebViewClient(RoutedClient(bridge))
            if (route != null) bridge.webView.loadUrl(bridge.localUrl + route)
        }
    }
}
