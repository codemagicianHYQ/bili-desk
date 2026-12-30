package com.bilidesk.app;

import android.app.PictureInPictureParams;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.util.Rational;
import java.util.Locale;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.JSObject;

public class MainActivity extends BridgeActivity {
  private int barColor = Color.parseColor("#141216");
  private boolean lightBars = false;
  private boolean immersive = false;
  private boolean inPip = false;
  String pendingLink;

  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(BiliNativePlugin.class);
    super.onCreate(savedInstanceState);
    if (getBridge() == null) return;
    getBridge().setWebViewClient(new BiliBridgeWebViewClient(getBridge()));
    WebView web = getBridge().getWebView();
    web.setBackgroundColor(barColor);
    web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    WebSettings settings = web.getSettings();
    // 系统超大字号会把复用的桌面布局撑破，限制在合理范围
    float scale = getResources().getConfiguration().fontScale;
    settings.setTextZoom(Math.round(Math.max(0.85f, Math.min(1.15f, scale)) * 100));
    settings.setSupportZoom(false);
    settings.setMediaPlaybackRequiresUserGesture(false);

    Window window = getWindow();
    WindowCompat.setDecorFitsSystemWindows(window, false);
    window.setStatusBarColor(Color.TRANSPARENT);
    window.setNavigationBarColor(Color.TRANSPARENT);
    if (Build.VERSION.SDK_INT >= 29) window.setNavigationBarContrastEnforced(false);
    View root = (View) web.getParent();
    ViewCompat.setOnApplyWindowInsetsListener(
        root,
        (v, insets) -> {
          Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
          Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
          Insets gestures = insets.getInsets(WindowInsetsCompat.Type.mandatorySystemGestures());
          boolean keyboard = insets.isVisible(WindowInsetsCompat.Type.ime());
          // 只挡住状态栏/刘海和键盘，左右和底栏交给页面自己铺满
          if (immersive || inPip) {
            v.setPadding(0, 0, 0, keyboard ? ime.bottom : 0);
            pushSafeArea(0, 0, 0, 0);
          } else {
            v.setPadding(0, bars.top, 0, keyboard ? ime.bottom : 0);
            int bottomSafe = keyboard ? 0 : Math.max(bars.bottom, gestures.bottom);
            pushSafeArea(bars.left, 0, bars.right, bottomSafe);
          }
          return WindowInsetsCompat.CONSUMED;
        });
    applyChrome();
    web.post(() -> ViewCompat.requestApplyInsets(root));
    web.postDelayed(() -> ViewCompat.requestApplyInsets(root), 400);
    web.postDelayed(() -> ViewCompat.requestApplyInsets(root), 1200);
    if (savedInstanceState != null) pendingLink = null;
  }

  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    String link = extractLink(intent);
    if (link == null) return;
    intent.setAction(Intent.ACTION_MAIN);
    pendingLink = link;
    emit("link", new JSObject());
  }

  private static String extractLink(Intent intent) {
    if (intent == null) return null;
    if (Intent.ACTION_VIEW.equals(intent.getAction())) return intent.getDataString();
    if (Intent.ACTION_SEND.equals(intent.getAction())) return intent.getStringExtra(Intent.EXTRA_TEXT);
    return null;
  }

  private void pushSafeArea(int left, int top, int right, int bottom) {
    if (getBridge() == null) return;
    WebView web = getBridge().getWebView();
    if (web == null) return;
    float density = Math.max(1f, getResources().getDisplayMetrics().density);
    int l = Math.round(left / density);
    int t = Math.round(top / density);
    int r = Math.round(right / density);
    int b = Math.round(bottom / density);
    String js =
        String.format(
            Locale.US,
            "(function(){var s=document.documentElement.style;"
                + "s.setProperty('--m-safe-left','%dpx');"
                + "s.setProperty('--m-safe-top','%dpx');"
                + "s.setProperty('--m-safe-right','%dpx');"
                + "s.setProperty('--m-safe-bottom','%dpx');})()",
            l,
            t,
            r,
            b);
    web.post(() -> web.evaluateJavascript(js, null));
  }

  private void emit(String event, JSObject data) {
    if (getBridge() == null) return;
    com.getcapacitor.PluginHandle handle = getBridge().getPlugin("BiliNative");
    if (handle != null) ((BiliNativePlugin) handle.getInstance()).emit(event, data);
  }

  void setChrome(String color, boolean light) {
    try {
      barColor = Color.parseColor(color);
    } catch (IllegalArgumentException ignored) {
    }
    lightBars = light;
    applyChrome();
  }

  private void applyChrome() {
    View root = (View) getBridge().getWebView().getParent();
    int color = immersive || inPip ? Color.BLACK : barColor;
    root.setBackgroundColor(color);
    getWindow().getDecorView().setBackgroundColor(color);
    WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
    c.setAppearanceLightStatusBars(lightBars && !immersive);
    c.setAppearanceLightNavigationBars(lightBars && !immersive);
    if (immersive) {
      c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
      c.hide(WindowInsetsCompat.Type.systemBars());
    } else {
      c.show(WindowInsetsCompat.Type.systemBars());
    }
    ViewCompat.requestApplyInsets(root);
  }

  void setImmersive(boolean on, boolean landscape) {
    immersive = on;
    WindowManager.LayoutParams lp = getWindow().getAttributes();
    if (Build.VERSION.SDK_INT >= 28) {
      lp.layoutInDisplayCutoutMode =
          on ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
              : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT;
    }
    if (!on) lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
    getWindow().setAttributes(lp);
    setRequestedOrientation(
        on && landscape ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
    applyChrome();
  }

  void setKeepAwake(boolean on) {
    if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
  }

  boolean enterPip(int w, int h) {
    if (Build.VERSION.SDK_INT < 26) return false;
    double ratio = Math.max(0.45, Math.min(2.3, h > 0 && w > 0 ? (double) w / h : 16.0 / 9));
    try {
      return enterPictureInPictureMode(
          new PictureInPictureParams.Builder().setAspectRatio(new Rational((int) (ratio * 1000), 1000)).build());
    } catch (Exception e) {
      return false;
    }
  }

  @Override
  public void onPictureInPictureModeChanged(boolean active, Configuration config) {
    super.onPictureInPictureModeChanged(active, config);
    inPip = active;
    applyChrome();
    JSObject data = new JSObject();
    data.put("active", active);
    emit("pip", data);
  }

  @Override
  public void onResume() {
    super.onResume();
    if (getBridge() == null) return;
    ViewCompat.requestApplyInsets((View) getBridge().getWebView().getParent());
  }

  @Override
  public void onStop() {
    super.onStop();
    // 关闭画中画小窗或切到后台时暂停播放
    emit("background", new JSObject());
  }

  @Override
  public void onWindowFocusChanged(boolean hasFocus) {
    super.onWindowFocusChanged(hasFocus);
    if (hasFocus && immersive) applyChrome();
  }
}
