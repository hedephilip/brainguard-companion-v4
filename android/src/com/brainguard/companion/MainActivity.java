package com.brainguard.companion;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * BrainGuard Companion — tablet shell.
 *
 * The assets are served from a loopback HTTP server rather than file://.
 * getUserMedia only works in a secure context, and 127.0.0.1 counts as
 * potentially trustworthy while a file:// origin does not. Without this the
 * camera — which is the primary input — would be refused by the WebView.
 *
 * Nothing leaves the device: the server binds to 127.0.0.1 and is only reachable
 * from inside this app.
 */
public class MainActivity extends Activity {

    private WebView web;
    private LocalServer server;
    private PermissionRequest pending;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);

        server = new LocalServer(getAssets());
        int port = server.start();

        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);

        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        pending = request;
                        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                            grant(Manifest.permission.CAMERA);
                        } else {
                            requestPermissions(new String[]{Manifest.permission.CAMERA}, 71);
                        }
                    }
                });
            }
        });

        setContentView(web);
        web.loadUrl("http://127.0.0.1:" + port + "/index.html");
    }

    /** Grant only the resources this app actually needs. */
    private void grant(String permission) {
        if (pending == null) return;
        java.util.List<String> allowed = new java.util.ArrayList<String>();
        for (String resource : pending.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) allowed.add(resource);
        }
        if (allowed.isEmpty()) {
            pending.deny();
        } else {
            pending.grant(allowed.toArray(new String[0]));
        }
        pending = null;
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (pending != null) {
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
                grant(Manifest.permission.CAMERA);
            } else {
                /* Denied: tell the page, so it can show its own explanation and
                 * offer the device camera app instead of hanging. */
                pending.deny();
                pending = null;
            }
        }
    }

    @Override
    protected void onPause() {
        if (web != null) {
            web.onPause();
            web.pauseTimers();
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) {
            web.resumeTimers();
            web.onResume();
        }
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (pending != null) {
            pending.deny();
            pending = null;
        }
        if (server != null) server.stop();
        if (web != null) web.destroy();
        super.onDestroy();
    }

    /** Minimal static file server over the packaged assets. */
    static final class LocalServer {

        private final AssetManager assets;
        private ServerSocket socket;
        private ExecutorService pool;

        LocalServer(AssetManager assets) {
            this.assets = assets;
        }

        int start() {
            try {
                socket = new ServerSocket(0, 64, InetAddress.getByName("127.0.0.1"));
                pool = Executors.newFixedThreadPool(4);
                Thread thread = new Thread(new Runnable() {
                    @Override
                    public void run() {
                        while (!socket.isClosed()) {
                            try {
                                final Socket client = socket.accept();
                                pool.execute(new Runnable() {
                                    @Override
                                    public void run() {
                                        handle(client);
                                    }
                                });
                            } catch (IOException stopped) {
                                break;
                            }
                        }
                    }
                });
                thread.setDaemon(true);
                thread.start();
                return socket.getLocalPort();
            } catch (IOException error) {
                return -1;
            }
        }

        void stop() {
            try {
                if (socket != null) socket.close();
                if (pool != null) pool.shutdownNow();
            } catch (IOException ignored) {
                // Closing a loopback socket cannot fail in a way that matters here.
            }
        }

        private void handle(Socket client) {
            try {
                InputStream in = client.getInputStream();
                ByteArrayOutputStream head = new ByteArrayOutputStream();
                int previous = 0;
                int current;
                while ((current = in.read()) != -1) {
                    head.write(current);
                    if (previous == '\r' && current == '\n' && head.toString("UTF-8").endsWith("\r\n\r\n")) break;
                    previous = current;
                }

                String request = head.toString("UTF-8");
                String[] firstLine = request.split("\r\n")[0].split(" ");
                String path = firstLine.length > 1 ? firstLine[1] : "/";
                int query = path.indexOf('?');
                if (query >= 0) path = path.substring(0, query);
                if (path.equals("/") || path.isEmpty()) path = "/index.html";

                byte[] body = read(path);
                String type = contentType(path);

                OutputStream out = client.getOutputStream();
                if (body == null) {
                    String missing = "<!doctype html><meta charset=utf-8><title>Not found</title><p>Not found.";
                    out.write(("HTTP/1.1 404 Not Found\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: "
                            + missing.getBytes("UTF-8").length + "\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
                    out.write(missing.getBytes("UTF-8"));
                } else {
                    out.write(("HTTP/1.1 200 OK\r\nContent-Type: " + type
                            + "\r\nContent-Length: " + body.length
                            + "\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
                    out.write(body);
                }
                out.flush();
                client.close();
            } catch (IOException ignored) {
                try {
                    client.close();
                } catch (IOException closing) {
                    // Client already gone.
                }
            }
        }

        private byte[] read(String path) {
            InputStream stream = null;
            try {
                stream = assets.open("web" + path);
                ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                byte[] chunk = new byte[16384];
                int count;
                while ((count = stream.read(chunk)) != -1) buffer.write(chunk, 0, count);
                return buffer.toByteArray();
            } catch (IOException missing) {
                return null;
            } finally {
                if (stream != null) {
                    try {
                        stream.close();
                    } catch (IOException ignored) {
                        // Nothing useful to do.
                    }
                }
            }
        }

        private String contentType(String path) {
            if (path.endsWith(".html")) return "text/html; charset=utf-8";
            if (path.endsWith(".css")) return "text/css; charset=utf-8";
            if (path.endsWith(".js") || path.endsWith(".mjs")) return "text/javascript; charset=utf-8";
            if (path.endsWith(".json") || path.endsWith(".webmanifest")) return "application/manifest+json; charset=utf-8";
            if (path.endsWith(".svg")) return "image/svg+xml";
            if (path.endsWith(".png")) return "image/png";
            if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
            if (path.endsWith(".woff2")) return "font/woff2";
            return "application/octet-stream";
        }
    }
}
