package com.bilidesk.app;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import java.util.zip.Inflater;
import java.util.zip.InflaterInputStream;

/** 与桌面端 Node axios 行为对齐的 HTTP 客户端：手动跟随重定向、保留 Set-Cookie、解压 deflate。 */
final class HttpEngine {
  static final String UA =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

  static final class Opened {
    HttpURLConnection conn;
    int status;
    String finalUrl;
    final List<String> cookies = new ArrayList<>();
  }

  private static boolean isBili(String host) {
    String h = host.toLowerCase(Locale.ROOT);
    return h.equals("bilibili.com") || h.endsWith(".bilibili.com");
  }

  static Opened open(
      String url,
      String method,
      Map<String, String> headers,
      byte[] body,
      int timeout,
      int maxRedirects,
      boolean compress)
      throws IOException {
    Opened out = new Opened();
    URL current = new URL(url);
    String originHost = current.getHost();
    String verb = method.toUpperCase(Locale.ROOT);
    byte[] payload = body;
    for (int hop = 0; ; hop++) {
      String proto = current.getProtocol();
      if (!"http".equals(proto) && !"https".equals(proto)) throw new IOException("不支持的协议");
      HttpURLConnection conn = (HttpURLConnection) current.openConnection();
      conn.setInstanceFollowRedirects(false);
      conn.setUseCaches(false);
      conn.setConnectTimeout(timeout > 0 ? timeout : 20000);
      conn.setReadTimeout(timeout > 0 ? timeout : 60000);
      conn.setRequestMethod(verb);
      boolean sameSite =
          current.getHost().equalsIgnoreCase(originHost)
              || (isBili(originHost) && isBili(current.getHost()));
      boolean hasUa = false;
      for (Map.Entry<String, String> e : headers.entrySet()) {
        String key = e.getKey();
        String lower = key.toLowerCase(Locale.ROOT);
        if (lower.equals("content-length") || lower.equals("host") || lower.equals("accept-encoding")) continue;
        if (!sameSite && (lower.equals("cookie") || lower.equals("authorization") || lower.equals("x-api-key"))) continue;
        if (payload == null && lower.equals("content-type") && body != null) continue;
        if (lower.equals("user-agent")) hasUa = true;
        if (e.getValue() == null || e.getValue().isEmpty()) continue;
        conn.setRequestProperty(key, e.getValue());
      }
      if (!hasUa) conn.setRequestProperty("User-Agent", UA);
      conn.setRequestProperty("Accept-Encoding", compress ? "gzip, deflate" : "identity");
      if (payload != null && !verb.equals("GET") && !verb.equals("HEAD")) {
        conn.setDoOutput(true);
        conn.setFixedLengthStreamingMode(payload.length);
        try (OutputStream os = conn.getOutputStream()) {
          os.write(payload);
        }
      }
      int status = conn.getResponseCode();
      for (Map.Entry<String, List<String>> e : conn.getHeaderFields().entrySet()) {
        if (e.getKey() != null && e.getKey().equalsIgnoreCase("set-cookie")) out.cookies.addAll(e.getValue());
      }
      String location = conn.getHeaderField("Location");
      if (status >= 300 && status < 400 && status != 304 && location != null && hop < maxRedirects) {
        conn.disconnect();
        current = new URL(current, location);
        if (status == 303 || ((status == 301 || status == 302) && verb.equals("POST"))) {
          if (!verb.equals("HEAD")) verb = "GET";
          payload = null;
        }
        continue;
      }
      out.conn = conn;
      out.status = status;
      out.finalUrl = current.toString();
      return out;
    }
  }

  static Map<String, String> headers(HttpURLConnection conn) {
    Map<String, String> map = new LinkedHashMap<>();
    for (Map.Entry<String, List<String>> e : conn.getHeaderFields().entrySet()) {
      if (e.getKey() == null) continue;
      String key = e.getKey().toLowerCase(Locale.ROOT);
      if (key.equals("set-cookie")) continue;
      map.put(key, String.join(", ", e.getValue()));
    }
    return map;
  }

  static InputStream stream(Opened o) throws IOException {
    return o.status >= 400 ? o.conn.getErrorStream() : o.conn.getInputStream();
  }

  static byte[] readAll(InputStream in, int limit) throws IOException {
    if (in == null) return new byte[0];
    ByteArrayOutputStream bos = new ByteArrayOutputStream();
    byte[] buf = new byte[16384];
    int n;
    try (InputStream src = in) {
      while ((n = src.read(buf)) != -1) {
        bos.write(buf, 0, n);
        if (limit > 0 && bos.size() >= limit) break;
      }
    }
    return bos.toByteArray();
  }

  static byte[] readBody(Opened o, int limit) throws IOException {
    byte[] raw = readAll(stream(o), limit);
    String enc = o.conn.getContentEncoding();
    if (enc == null || raw.length == 0) return raw;
    enc = enc.toLowerCase(Locale.ROOT).trim();
    try {
      if (enc.equals("gzip")) return readAll(new GZIPInputStream(new java.io.ByteArrayInputStream(raw)), 0);
      if (enc.equals("deflate")) {
        try {
          return inflate(raw, false);
        } catch (IOException e) {
          // B 站弹幕接口返回不带 zlib 头的 raw deflate
          return inflate(raw, true);
        }
      }
    } catch (IOException e) {
      if (limit <= 0) throw e;
    }
    return raw;
  }

  private static byte[] inflate(byte[] raw, boolean nowrap) throws IOException {
    Inflater inflater = new Inflater(nowrap);
    try {
      byte[] data = raw;
      if (nowrap) data = java.util.Arrays.copyOf(raw, raw.length + 1);
      return readAll(new InflaterInputStream(new java.io.ByteArrayInputStream(data), inflater), 0);
    } finally {
      inflater.end();
    }
  }
}
