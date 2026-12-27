package com.athul.dash.spike;

import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Reads a page or an image from another site, which the web view may not do itself. */
@CapacitorPlugin(name = "WebFetch")
public class WebFetchPlugin extends Plugin {

    private static final String USER_AGENT = "Mozilla/5.0 (compatible; DashBookmarks/1.0; +https://dash.local)";
    private final ExecutorService workers = Executors.newFixedThreadPool(4);

    @PluginMethod
    public void get(PluginCall call) {
        String url = call.getString("url");
        String accept = call.getString("accept", "*/*");
        int maxBytes = call.getInt("maxBytes", 1024 * 1024);
        int timeoutMs = call.getInt("timeoutMs", 5000);
        boolean stopAtHead = Boolean.TRUE.equals(call.getBoolean("stopAtHead", false));
        if (url == null || !url.startsWith("https://")) {
            call.reject("Only https addresses can be read");
            return;
        }
        workers.execute(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(url).openConnection();
                connection.setConnectTimeout(timeoutMs);
                connection.setReadTimeout(timeoutMs);
                connection.setRequestProperty("User-Agent", USER_AGENT);
                connection.setRequestProperty("Accept", accept);
                int status = connection.getResponseCode();
                JSObject answer = new JSObject();
                answer.put("status", status);
                String type = connection.getContentType();
                answer.put("contentType", type == null ? "" : type);
                BoundedRead.Result body = new BoundedRead.Result(new byte[0], true);
                if (status >= 200 && status < 300) {
                    try (InputStream in = connection.getInputStream()) {
                        body = BoundedRead.read(in, maxBytes, stopAtHead, System.nanoTime() + timeoutMs * 2_000_000L);
                    }
                }
                answer.put("base64", Base64.encodeToString(body.bytes, Base64.NO_WRAP));
                answer.put("complete", body.complete);
                call.resolve(answer);
            } catch (IOException | RuntimeException error) {
                call.reject("Couldn't read the address");
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        workers.shutdownNow();
    }
}
