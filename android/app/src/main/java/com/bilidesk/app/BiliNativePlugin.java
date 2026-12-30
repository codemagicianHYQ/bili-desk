package com.bilidesk.app;

import android.app.Dialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONTokener;

@CapacitorPlugin(name = "BiliNative")
public class BiliNativePlugin extends Plugin {
  private final ExecutorService net = Executors.newFixedThreadPool(16);
  private final ExecutorService disk = Executors.newSingleThreadExecutor();
  private final ExecutorService downloads = Executors.newSingleThreadExecutor();
  private final Handler ui = new Handler(Looper.getMainLooper());

  void emit(String event, JSObject data) {
    notifyListeners(event, data);
  }

  private MainActivity main() {
    return (MainActivity) getActivity();
  }

  private File storeDir() {
    File dir = new File(getContext().getFilesDir(), "store");
    dir.mkdirs();
    return dir;
  }

  @PluginMethod
  public void init(PluginCall call) {
    disk.execute(
        () -> {
          try {
            JSObject files = new JSObject();
            File[] list = storeDir().listFiles();
            if (list != null) {
              for (File f : list) {
                if (!f.getName().endsWith(".dat")) continue;
                String key = Uri.decode(f.getName().substring(0, f.getName().length() - 4));
                files.put(key, new String(HttpEngine.readAll(new FileInputStream(f), 0), StandardCharsets.UTF_8));
              }
            }
            JSObject res = new JSObject();
            res.put("files", files);
            res.put("mediaBase", MediaProxyServer.get().base());
            res.put("sdk", Build.VERSION.SDK_INT);
            call.resolve(res);
          } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
          }
        });
  }

  @PluginMethod
  public void writeFile(PluginCall call) {
    String key = call.getString("key", "");
    String value = call.getString("value");
    disk.execute(
        () -> {
          try {
            File target = new File(storeDir(), Uri.encode(key) + ".dat");
            if (value == null) {
              target.delete();
            } else {
              File tmp = new File(storeDir(), Uri.encode(key) + ".tmp");
              try (FileOutputStream os = new FileOutputStream(tmp)) {
                os.write(value.getBytes(StandardCharsets.UTF_8));
                os.getFD().sync();
              }
              if (!tmp.renameTo(target)) throw new IOException("rename failed");
            }
            call.resolve();
          } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
          }
        });
  }

  private static Map<String, String> readHeaders(PluginCall call) {
    Map<String, String> map = new HashMap<>();
    JSObject obj = call.getObject("headers", new JSObject());
    Iterator<String> it = obj.keys();
    while (it.hasNext()) {
      String k = it.next();
      map.put(k, obj.optString(k, ""));
    }
    return map;
  }

  @PluginMethod
  public void request(PluginCall call) {
    net.execute(
        () -> {
          try {
            String b64 = call.getString("body");
            byte[] body = b64 == null ? null : Base64.decode(b64, Base64.DEFAULT);
            String method = call.getString("method", "GET");
            int timeout = call.getInt("timeout", 30000);
            HttpEngine.Opened o =
                HttpEngine.open(call.getString("url"), method, readHeaders(call), body, timeout, call.getInt("maxRedirects", 10), true);
            byte[] data;
            if ("HEAD".equalsIgnoreCase(method)) {
              data = new byte[0];
              o.conn.disconnect();
            } else {
              data = HttpEngine.readBody(o, call.getInt("limit", 0));
            }
            JSObject headers = new JSObject();
            for (Map.Entry<String, String> e : HttpEngine.headers(o.conn).entrySet()) headers.put(e.getKey(), e.getValue());
            JSArray cookies = new JSArray();
            for (String c : o.cookies) cookies.put(c);
            JSObject res = new JSObject();
            res.put("status", o.status);
            res.put("statusText", o.conn.getResponseMessage() == null ? "" : o.conn.getResponseMessage());
            res.put("url", o.finalUrl);
            res.put("headers", headers);
            res.put("cookies", cookies);
            if (call.getBoolean("binary", false)) res.put("base64", Base64.encodeToString(data, Base64.NO_WRAP));
            else res.put("text", new String(data, StandardCharsets.UTF_8));
            call.resolve(res);
          } catch (SocketTimeoutException e) {
            call.reject("timeout", "ECONNABORTED");
          } catch (Exception e) {
            call.reject("Network Error: " + e.getMessage(), "ERR_NETWORK");
          }
        });
  }

  private interface Writer {
    void write(OutputStream os) throws IOException;
  }

  private String saveToPublic(String name, String mime, Writer writer) throws IOException {
    name = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
    if (name.length() > 80) {
      int dot = name.lastIndexOf('.');
      String ext = dot > 0 && name.length() - dot <= 6 ? name.substring(dot) : "";
      name = name.substring(0, 74) + ext;
    }
    boolean image = mime.startsWith("image/");
    String folder = (image ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS) + "/BiliLoft";
    if (Build.VERSION.SDK_INT >= 29) {
      ContentValues v = new ContentValues();
      v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
      v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
      v.put(MediaStore.MediaColumns.RELATIVE_PATH, folder);
      v.put(MediaStore.MediaColumns.IS_PENDING, 1);
      Uri collection = image ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : MediaStore.Downloads.EXTERNAL_CONTENT_URI;
      Uri uri = getContext().getContentResolver().insert(collection, v);
      if (uri == null) throw new IOException("无法创建文件");
      try (OutputStream os = getContext().getContentResolver().openOutputStream(uri)) {
        writer.write(os);
      } catch (IOException e) {
        getContext().getContentResolver().delete(uri, null, null);
        throw e;
      }
      v.clear();
      v.put(MediaStore.MediaColumns.IS_PENDING, 0);
      getContext().getContentResolver().update(uri, v, null, null);
      return folder + "/" + name;
    }
    File dir = getContext().getExternalFilesDir(image ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS);
    File f = new File(dir, name);
    try (OutputStream os = new FileOutputStream(f)) {
      writer.write(os);
    } catch (IOException e) {
      f.delete();
      throw e;
    }
    return f.getAbsolutePath();
  }

  @PluginMethod
  public void download(PluginCall call) {
    downloads.execute(
        () -> {
          HttpEngine.Opened o = null;
          try {
            o = HttpEngine.open(call.getString("url"), "GET", readHeaders(call), null, 60000, 5, false);
            if (o.status >= 400) {
              call.reject("下载失败（" + o.status + "）");
              return;
            }
            final InputStream in = HttpEngine.stream(o);
            String path =
                saveToPublic(
                    call.getString("name", "video.mp4"),
                    "video/mp4",
                    os -> {
                      byte[] buf = new byte[65536];
                      int n;
                      while ((n = in.read(buf)) != -1) os.write(buf, 0, n);
                    });
            JSObject res = new JSObject();
            res.put("path", path);
            call.resolve(res);
          } catch (Exception e) {
            call.reject("下载失败：" + e.getMessage());
          } finally {
            if (o != null) o.conn.disconnect();
          }
        });
  }

  @PluginMethod
  public void saveFile(PluginCall call) {
    downloads.execute(
        () -> {
          try {
            byte[] data;
            String mime = call.getString("mime", "application/octet-stream");
            String url = call.getString("url");
            if (url != null) {
              Map<String, String> h = new HashMap<>();
              h.put("Referer", "https://www.bilibili.com/");
              HttpEngine.Opened o = HttpEngine.open(url, "GET", h, null, 30000, 5, true);
              if (o.status >= 400) throw new IOException("HTTP " + o.status);
              data = HttpEngine.readBody(o, 0);
              String type = o.conn.getContentType();
              if (type != null) mime = type.split(";")[0].trim();
            } else {
              data = Base64.decode(call.getString("base64", ""), Base64.DEFAULT);
            }
            String name = call.getString("name", "file");
            if (!name.contains(".") && mime.startsWith("image/")) name += "." + mime.substring(6).replace("jpeg", "jpg");
            final byte[] bytes = data;
            JSObject res = new JSObject();
            res.put("path", saveToPublic(name, mime, os -> os.write(bytes)));
            call.resolve(res);
          } catch (Exception e) {
            call.reject("保存失败：" + e.getMessage());
          }
        });
  }

  @PluginMethod
  public void openExternal(PluginCall call) {
    String url = call.getString("url", "");
    String pkg = call.getString("package");
    ui.post(
        () -> {
          JSObject res = new JSObject();
          try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            if (pkg != null) i.setPackage(pkg);
            else if (url.startsWith("http")) {
              // 本应用也注册了 B 站链接，外部打开时直接交给浏览器，避免绕回自己
              Intent probe = new Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com"));
              probe.addCategory(Intent.CATEGORY_BROWSABLE);
              android.content.pm.ResolveInfo r = getContext().getPackageManager().resolveActivity(probe, android.content.pm.PackageManager.MATCH_DEFAULT_ONLY);
              String target = r == null ? null : r.activityInfo.packageName;
              if (target == null || "android".equals(target)) {
                java.util.List<android.content.pm.ResolveInfo> all = getContext().getPackageManager().queryIntentActivities(probe, 0);
                target = all.isEmpty() ? null : all.get(0).activityInfo.packageName;
              }
              if (target != null) i.setPackage(target);
            }
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(i);
            res.put("opened", true);
          } catch (Exception e) {
            res.put("opened", false);
          }
          call.resolve(res);
        });
  }

  @PluginMethod
  public void share(PluginCall call) {
    Intent i = new Intent(Intent.ACTION_SEND);
    i.setType("text/plain");
    i.putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
    ui.post(
        () -> {
          getActivity().startActivity(Intent.createChooser(i, "分享到"));
          call.resolve();
        });
  }

  @PluginMethod
  public void copy(PluginCall call) {
    ui.post(
        () -> {
          ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
          cm.setPrimaryClip(ClipData.newPlainText("BiliLoft", call.getString("text", "")));
          call.resolve();
        });
  }

  @PluginMethod
  public void toast(PluginCall call) {
    ui.post(() -> Toast.makeText(getContext(), call.getString("text", ""), Toast.LENGTH_SHORT).show());
    call.resolve();
  }

  @PluginMethod
  public void setChrome(PluginCall call) {
    ui.post(() -> main().setChrome(call.getString("color", "#141216"), call.getBoolean("light", false)));
    call.resolve();
  }

  @PluginMethod
  public void setFullscreen(PluginCall call) {
    ui.post(
        () -> {
          main().setImmersive(call.getBoolean("on", false), call.getBoolean("landscape", true));
          call.resolve();
        });
  }

  @PluginMethod
  public void setKeepAwake(PluginCall call) {
    ui.post(() -> main().setKeepAwake(call.getBoolean("on", false)));
    call.resolve();
  }

  @PluginMethod
  public void enterPip(PluginCall call) {
    ui.post(
        () -> {
          JSObject res = new JSObject();
          res.put("ok", main().enterPip(call.getInt("width", 16), call.getInt("height", 9)));
          call.resolve(res);
        });
  }

  @PluginMethod
  public void level(PluginCall call) {
    String kind = call.getString("kind", "volume");
    // getDouble 读不到整数 0 和 1
    Object raw = call.getData().opt("value");
    Double value = raw instanceof Number ? ((Number) raw).doubleValue() : null;
    ui.post(
        () -> {
          double result;
          if ("volume".equals(kind)) {
            AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            int max = Math.max(1, am.getStreamMaxVolume(AudioManager.STREAM_MUSIC));
            if (value != null) {
              try {
                am.setStreamVolume(AudioManager.STREAM_MUSIC, (int) Math.round(value * max), 0);
              } catch (SecurityException ignored) {
              }
            }
            result = value != null ? value : (double) am.getStreamVolume(AudioManager.STREAM_MUSIC) / max;
          } else {
            WindowManager.LayoutParams lp = getActivity().getWindow().getAttributes();
            if (value != null) {
              lp.screenBrightness = (float) Math.max(0.02, Math.min(1, value));
              getActivity().getWindow().setAttributes(lp);
            }
            result = lp.screenBrightness;
            if (result < 0) result = Settings.System.getInt(getContext().getContentResolver(), Settings.System.SCREEN_BRIGHTNESS, 128) / 255.0;
            result = Math.min(1, result);
          }
          JSObject res = new JSObject();
          res.put("value", result);
          call.resolve(res);
        });
  }

  @PluginMethod
  public void takeLink(PluginCall call) {
    ui.post(
        () -> {
          JSObject res = new JSObject();
          res.put("link", main().pendingLink == null ? "" : main().pendingLink);
          main().pendingLink = null;
          call.resolve(res);
        });
  }

  @PluginMethod
  public void moveToBack(PluginCall call) {
    ui.post(() -> getActivity().moveTaskToBack(true));
    call.resolve();
  }

  // ---- AICU：普通 WebView 加载，需要验证时由用户在弹窗里手动完成 ----
  private WebView aicuView;
  private LinearLayout aicuBox;
  private Dialog aicuDialog;
  private Runnable aicuCancel;

  private boolean isAicu(String url) {
    try {
      URL u = new URL(url);
      return "https".equals(u.getProtocol()) && "api.aicu.cc".equals(u.getHost().toLowerCase(Locale.ROOT));
    } catch (Exception e) {
      return false;
    }
  }

  @PluginMethod
  public void aicuLoad(PluginCall call) {
    String url = call.getString("url", "");
    boolean interactive = call.getBoolean("interactive", false);
    if (!isAicu(url)) {
      call.reject("不支持的地址");
      return;
    }
    ui.post(
        () -> {
          if (aicuCancel != null) aicuCancel.run();
          if (aicuView == null) {
            aicuView = new WebView(getActivity());
            aicuView.getSettings().setJavaScriptEnabled(true);
            aicuView.getSettings().setDomStorageEnabled(true);
            aicuView.setWebViewClient(new WebViewClient());
            CookieManager.getInstance().setAcceptThirdPartyCookies(aicuView, true);
            aicuBox = new LinearLayout(getActivity());
            aicuBox.setOrientation(LinearLayout.VERTICAL);
            aicuBox.setBackgroundColor(Color.WHITE);
            LinearLayout bar = new LinearLayout(getActivity());
            bar.setGravity(Gravity.CENTER_VERTICAL);
            bar.setPadding(32, 16, 16, 16);
            TextView title = new TextView(getActivity());
            title.setText("请完成 AICU 验证，通过后自动继续");
            title.setTextColor(Color.BLACK);
            bar.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            Button close = new Button(getActivity());
            close.setText("取消");
            close.setOnClickListener(v -> { if (aicuCancel != null) aicuCancel.run(); });
            bar.addView(close);
            aicuBox.addView(bar);
            aicuBox.addView(aicuView, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
            aicuDialog = new Dialog(getActivity(), android.R.style.Theme_DeviceDefault_Light_NoActionBar);
            aicuBox.setFitsSystemWindows(true);
            androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(aicuBox, (v, insets) -> {
              androidx.core.graphics.Insets b = insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars() | androidx.core.view.WindowInsetsCompat.Type.ime());
              v.setPadding(b.left, b.top, b.right, b.bottom);
              return insets;
            });
            aicuDialog.setContentView(aicuBox);
            aicuDialog.setOnCancelListener(d -> { if (aicuCancel != null) aicuCancel.run(); });
          }
          final long deadline = System.currentTimeMillis() + (interactive ? 180000 : 12000);
          final boolean[] done = {false};
          final Runnable[] poll = new Runnable[1];
          final java.util.function.Consumer<String> finish =
              text -> {
                if (done[0]) return;
                done[0] = true;
                aicuCancel = null;
                ui.removeCallbacks(poll[0]);
                if (aicuDialog != null && aicuDialog.isShowing()) aicuDialog.hide();
                JSObject res = new JSObject();
                res.put("text", text);
                call.resolve(res);
              };
          poll[0] =
              () -> {
                if (done[0]) return;
                if (aicuView == null || System.currentTimeMillis() > deadline) {
                  finish.accept("");
                  return;
                }
                aicuView.evaluateJavascript(
                    "(function(){var p=document.querySelector('pre')||document.body;return location.href+'\\n'+(p?(p.textContent||''):'');})()",
                    raw -> {
                      if (done[0]) return;
                      try {
                        Object val = new JSONTokener(raw).nextValue();
                        String s = String.valueOf(val);
                        int nl = s.indexOf('\n');
                        String here = nl > 0 ? s.substring(0, nl) : "";
                        String text = nl > 0 ? s.substring(nl + 1).trim() : "";
                        if (isAicu(here) && Uri.decode(here).equals(Uri.decode(url)) && text.startsWith("{") && text.endsWith("}")) {
                          finish.accept(text);
                          return;
                        }
                      } catch (Exception ignored) {
                      }
                      ui.postDelayed(poll[0], 600);
                    });
              };
          aicuCancel = () -> finish.accept("");
          if (interactive) aicuDialog.show();
          aicuView.loadUrl(url);
          ui.postDelayed(poll[0], 800);
        });
  }

  private void destroyAicu() {
    if (aicuCancel != null) aicuCancel.run();
    if (aicuDialog != null) aicuDialog.dismiss();
    if (aicuView != null) aicuView.destroy();
    aicuDialog = null;
    aicuView = null;
    aicuBox = null;
  }

  @PluginMethod
  public void aicuClose(PluginCall call) {
    ui.post(this::destroyAicu);
    call.resolve();
  }

  @Override
  protected void handleOnDestroy() {
    destroyAicu();
    super.handleOnDestroy();
  }
}
