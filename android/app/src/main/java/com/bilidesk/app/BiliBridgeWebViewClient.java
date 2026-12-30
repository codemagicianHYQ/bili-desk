package com.bilidesk.app;

import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/** 给 B 站图床补 Referer 和 CORS 头。音视频走 MediaProxyServer。 */
public class BiliBridgeWebViewClient extends BridgeWebViewClient {
  public BiliBridgeWebViewClient(Bridge bridge) {
    super(bridge);
  }

  @Override
  public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
    String host = request.getUrl().getHost();
    if (host == null || !"GET".equalsIgnoreCase(request.getMethod())) {
      return super.shouldInterceptRequest(view, request);
    }
    host = host.toLowerCase(Locale.ROOT);
    if (!(host.endsWith(".hdslb.com") || host.endsWith(".biliimg.com"))) {
      return super.shouldInterceptRequest(view, request);
    }
    try {
      HttpURLConnection conn = (HttpURLConnection) new URL(request.getUrl().toString()).openConnection();
      conn.setConnectTimeout(12000);
      conn.setReadTimeout(20000);
      conn.setRequestProperty("Referer", "https://www.bilibili.com/");
      conn.setRequestProperty("User-Agent", HttpEngine.UA);
      String accept = request.getRequestHeaders().get("Accept");
      if (accept != null) conn.setRequestProperty("Accept", accept);
      int code = conn.getResponseCode();
      if (code >= 300 && code < 400) {
        conn.disconnect();
        return super.shouldInterceptRequest(view, request);
      }
      InputStream stream = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
      if (stream == null) stream = new ByteArrayInputStream(new byte[0]);
      String mime = conn.getContentType();
      if (mime == null || mime.isEmpty()) mime = "application/octet-stream";
      int semi = mime.indexOf(';');
      if (semi > 0) mime = mime.substring(0, semi).trim();
      Map<String, String> headers = new HashMap<>();
      headers.put("Access-Control-Allow-Origin", "*");
      headers.put("Cache-Control", code < 400 ? "max-age=86400" : "no-store");
      return new WebResourceResponse(mime, null, code, code < 400 ? "OK" : "Error", headers, stream);
    } catch (Exception ignored) {
      return super.shouldInterceptRequest(view, request);
    }
  }
}
