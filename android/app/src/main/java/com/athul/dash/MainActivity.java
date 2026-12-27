package com.athul.dash;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

public class MainActivity extends BridgeActivity {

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
        registerPlugin(DashWidgetPlugin.class);
        registerPlugin(WebFetchPlugin.class);
        registerPlugin(BackupPlugin.class);
        super.onCreate(savedInstanceState);
        getBridge().setWebViewClient(new RoutedClient(getBridge()));
        boolean fresh = savedInstanceState == null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0;
        String route = fresh ? widgetRoute(getIntent()) : null;
        if (route != null) getBridge().getWebView().loadUrl(getBridge().getLocalUrl() + route);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                goBack();
            }
        });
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

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String route = widgetRoute(intent);
        if (route != null) ((DashWidgetPlugin) getBridge().getPlugin("DashWidget").getInstance()).open(route);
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
