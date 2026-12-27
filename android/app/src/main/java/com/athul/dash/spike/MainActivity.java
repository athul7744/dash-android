package com.athul.dash.spike;

import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.util.Map;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DashWidgetPlugin.class);
        registerPlugin(WebFetchPlugin.class);
        registerPlugin(BackupPlugin.class);
        super.onCreate(savedInstanceState);
        getBridge().setWebViewClient(new RoutedClient(getBridge()));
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
