package com.athul.dash;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.Plugin;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

public class MainActivity extends BridgeActivity {

    static final List<Class<? extends Plugin>> PLUGINS = Arrays.asList(
        DashWidgetPlugin.class,
        WebFetchPlugin.class,
        BackupPlugin.class,
        RemindersPlugin.class
    );

    /** Dash has a page of its own, on screen or behind. */
    static boolean alive;

    private static final List<String> WIDGET_ROUTES = Arrays.asList(
        "/?capture=1",
        "/tasks",
        "/tasks?new=1",
        "/tracker",
        "/notes?new=1",
        "/quotes",
        "/quotes?new=1",
        "/bookmarks?new=1"
    );

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Before this page opens the database.
        Background.INSTANCE.yield();
        alive = true;
        registerPlugins(PLUGINS);
        super.onCreate(savedInstanceState);
        boolean fresh = savedInstanceState == null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0;
        String route = fresh ? wantedRoute(getIntent()) : null;
        route(getBridge(), route);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                goBack();
            }
        });
    }

    /** Teaches a page the app's routes, and sends it to one of them, if any. */
    static void route(Bridge bridge, String route) {
        bridge.setWebViewClient(new RoutedClient(bridge));
        if (route != null) bridge.getWebView().loadUrl(bridge.getLocalUrl() + route);
    }

    @Override
    public void onDestroy() {
        // Android may keep the process, and a run without a screen needs the database free.
        Background.INSTANCE.finished();
        getBridge().getWebView().destroy();
        Background.INSTANCE.closeDatabase(getBridge());
        super.onDestroy();
        alive = false;
    }

    /** Closes what is open on the page, else goes to the previous screen, else leaves Dash running behind. */
    private void goBack() {
        WebView page = getBridge().getWebView();
        page.evaluateJavascript("window.dashBack ? window.dashBack() : false", closed -> {
            if ("true".equals(closed)) return;
            if (page.canGoBack()) page.goBack();
            else moveTaskToBack(true);
        });
    }

    /** Has the page save edits still in memory now. It learns that it is hidden about a second later, and the widgets would lag. */
    @Override
    public void onPause() {
        super.onPause();
        getBridge().getWebView().evaluateJavascript("window.dashPause && window.dashPause()", null);
        // The sign-in is a cookie. Android writes those late, and may end Dash first.
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String route = wantedRoute(intent);
        if (route != null) ((DashWidgetPlugin) getBridge().getPlugin("DashWidget").getInstance()).open(route);
    }

    /** The screen a widget or a share from another app asks for, if any. */
    private String wantedRoute(Intent intent) {
        String shared = Share.route(this, intent);
        return shared != null ? shared : widgetRoute(intent);
    }

    /** Where a widget asked to go. Any app can start this activity, so only known routes count. */
    private static String widgetRoute(Intent intent) {
        Uri data = intent.getData();
        if (data == null || !"dash-widget".equals(data.getScheme())) return null;
        String route = data.getSchemeSpecificPart();
        return WIDGET_ROUTES.contains(route) ? route : null;
    }

    private static final class RoutedClient extends BridgeWebViewClient {

        private final String host;

        RoutedClient(Bridge bridge) {
            super(bridge);
            host = bridge.getHost();
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            String path = url.getPath();
            if (path == null || !host.equals(url.getHost())) return super.shouldInterceptRequest(view, request);
            String mapped = RouteMapper.map(path);
            if (mapped.equals(path)) return super.shouldInterceptRequest(view, request);
            return super.shouldInterceptRequest(view, new MappedRequest(request, url.buildUpon().path(mapped).build()));
        }
    }

    private static final class MappedRequest implements WebResourceRequest {

        private final WebResourceRequest original;
        private final Uri url;

        MappedRequest(WebResourceRequest original, Uri url) {
            this.original = original;
            this.url = url;
        }

        @Override
        public Uri getUrl() {
            return url;
        }

        @Override
        public boolean isForMainFrame() {
            return original.isForMainFrame();
        }

        @Override
        public boolean isRedirect() {
            return original.isRedirect();
        }

        @Override
        public boolean hasGesture() {
            return original.hasGesture();
        }

        @Override
        public String getMethod() {
            return original.getMethod();
        }

        @Override
        public Map<String, String> getRequestHeaders() {
            return original.getRequestHeaders();
        }
    }
}
