package com.bilidesk.app;

import android.util.Base64;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 本机回环媒体代理，对应桌面端 media-proxy。
 * 路径格式 /{secret}/{referer}/{scheme}/{host}/{path}?{query}，HLS 的相对分片地址可直接解析。
 */
final class MediaProxyServer {
  private static MediaProxyServer instance;
  private final ServerSocket server;
  private final String secret = UUID.randomUUID().toString().replace("-", "");
  private final ExecutorService pool = Executors.newCachedThreadPool();

  static synchronized MediaProxyServer get() throws IOException {
    if (instance == null) instance = new MediaProxyServer();
    return instance;
  }

  private MediaProxyServer() throws IOException {
    server = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
    Thread t =
        new Thread(
            () -> {
              while (!server.isClosed()) {
                try {
                  Socket s = server.accept();
                  pool.execute(() -> handle(s));
                } catch (IOException ignored) {
                }
              }
            },
            "bili-media-proxy");
    t.setDaemon(true);
    t.start();
  }

  String base() {
    return "http://127.0.0.1:" + server.getLocalPort() + "/" + secret;
  }

  private static String readHead(InputStream in) throws IOException {
    ByteArrayOutputStream bos = new ByteArrayOutputStream();
    int state = 0;
    while (bos.size() < 32768) {
      int b = in.read();
      if (b < 0) return null;
      bos.write(b);
      if ((state % 2 == 0 && b == '\r') || (state % 2 == 1 && b == '\n')) state++;
      else state = b == '\r' ? 1 : 0;
      if (state == 4) return bos.toString("ISO-8859-1");
    }
    return null;
  }

  private static final String CORS =
      "Access-Control-Allow-Origin: *\r\n"
          + "Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n"
          + "Access-Control-Allow-Headers: *\r\n"
          + "Access-Control-Allow-Private-Network: true\r\n"
          + "Access-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges, Content-Type\r\n"
          + "Connection: close\r\n";

  private static void head(OutputStream out, int status, String extra) throws IOException {
    String reason = status == 206 ? "Partial Content" : status < 400 ? "OK" : "Error";
    out.write(("HTTP/1.1 " + status + " " + reason + "\r\n" + CORS + extra + "\r\n").getBytes(StandardCharsets.ISO_8859_1));
  }

  private static void simple(OutputStream out, int status, String type, byte[] body, boolean headOnly)
      throws IOException {
    head(out, status, "Content-Type: " + type + "\r\nContent-Length: " + body.length + "\r\nCache-Control: no-store\r\n");
    if (!headOnly) out.write(body);
    out.flush();
  }

  private void handle(Socket socket) {
    HttpEngine.Opened opened = null;
    try (Socket s = socket) {
      s.setSoTimeout(30000);
      s.setTcpNoDelay(true);
      InputStream in = new BufferedInputStream(s.getInputStream());
      OutputStream out = s.getOutputStream();
      String req = readHead(in);
      if (req == null) return;
      String[] lines = req.split("\r\n");
      String[] first = lines[0].split(" ");
      if (first.length < 2) return;
      String method = first[0];
      boolean headOnly = method.equals("HEAD");
      if (method.equals("OPTIONS")) {
        simple(out, 204, "text/plain", new byte[0], true);
        return;
      }
      String prefix = "/" + secret + "/";
      if (!first[1].startsWith(prefix)) {
        simple(out, 403, "text/plain", new byte[0], true);
        return;
      }
      String rest = first[1].substring(prefix.length());
      String[] parts = rest.split("/", 4);
      if (parts.length < 4) {
        simple(out, 400, "text/plain", new byte[0], true);
        return;
      }
      String referer = new String(Base64.decode(parts[0], Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP), StandardCharsets.UTF_8);
      String target = parts[1] + "://" + parts[2] + "/" + parts[3];
      Map<String, String> headers = new HashMap<>();
      headers.put("Referer", referer);
      headers.put("User-Agent", HttpEngine.UA);
      for (String line : lines) {
        if (line.toLowerCase(Locale.ROOT).startsWith("range:")) headers.put("Range", line.substring(6).trim());
      }
      try {
        opened = HttpEngine.open(target, headOnly ? "HEAD" : "GET", headers, null, 30000, 5, false);
      } catch (IOException e) {
        simple(out, 502, "text/plain", new byte[0], true);
        return;
      }
      Map<String, String> up = HttpEngine.headers(opened.conn);
      String type = up.containsKey("content-type") ? up.get("content-type") : "application/octet-stream";
      String path = new URL(target).getPath().toLowerCase(Locale.ROOT);
      if (!headOnly && opened.status < 300 && (path.endsWith(".m3u8") || type.toLowerCase(Locale.ROOT).contains("mpegurl"))) {
        String text = new String(HttpEngine.readAll(HttpEngine.stream(opened), 0), StandardCharsets.UTF_8);
        simple(out, 200, "application/vnd.apple.mpegurl", rewriteHls(text, opened.finalUrl, parts[0]).getBytes(StandardCharsets.UTF_8), false);
        return;
      }
      StringBuilder extra = new StringBuilder("Content-Type: " + type + "\r\n");
      if (up.containsKey("content-length")) extra.append("Content-Length: ").append(up.get("content-length")).append("\r\n");
      if (up.containsKey("content-range")) extra.append("Content-Range: ").append(up.get("content-range")).append("\r\n");
      extra.append("Accept-Ranges: ").append(up.containsKey("accept-ranges") ? up.get("accept-ranges") : "bytes").append("\r\n");
      head(out, opened.status, extra.toString());
      if (!headOnly) {
        InputStream body = HttpEngine.stream(opened);
        if (body != null) {
          byte[] buf = new byte[32768];
          int n;
          while ((n = body.read(buf)) != -1) out.write(buf, 0, n);
        }
      }
      out.flush();
    } catch (Exception ignored) {
      // 播放器拖动进度或关闭时会主动断开
    } finally {
      if (opened != null) opened.conn.disconnect();
    }
  }

  private String wrap(String ref, URL base, String link) {
    try {
      URL u = new URL(base, link.trim());
      return base() + "/" + ref + "/" + u.getProtocol() + "/" + u.getAuthority() + (u.getFile().startsWith("/") ? u.getFile() : "/" + u.getFile());
    } catch (Exception e) {
      return link;
    }
  }

  private String rewriteHls(String text, String from, String ref) throws IOException {
    URL base = new URL(from);
    Pattern uri = Pattern.compile("URI=\"([^\"]+)\"");
    StringBuilder sb = new StringBuilder();
    for (String line : text.split("\r?\n")) {
      String t = line.trim();
      if (t.startsWith("#")) {
        Matcher m = uri.matcher(t);
        StringBuffer b = new StringBuffer();
        while (m.find()) m.appendReplacement(b, Matcher.quoteReplacement("URI=\"" + wrap(ref, base, m.group(1)) + "\""));
        m.appendTail(b);
        sb.append(b);
      } else if (!t.isEmpty()) {
        sb.append(wrap(ref, base, t));
      }
      sb.append('\n');
    }
    return sb.toString();
  }
}
