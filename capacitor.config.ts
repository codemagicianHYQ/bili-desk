import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.bilidesk.app",
  appName: "BiliLoft",
  webDir: "dist/mobile",
  // 桥接日志会带上 Cookie 和接口返回，全部关闭
  loggingBehavior: "none",
  android: {
    // 本地媒体代理走 http://127.0.0.1
    allowMixedContent: true,
    backgroundColor: "#141216",
  },
  plugins: {
    // 请求统一走 BiliNative，保留原生 fetch / XHR 给播放器
    CapacitorHttp: { enabled: false },
    // 安全区由 MainActivity 自己处理
    SystemBars: { insetsHandling: "disable" },
  },
};

export default config;
