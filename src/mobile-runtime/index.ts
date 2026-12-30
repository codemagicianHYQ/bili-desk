import { initNative, isNative, native, runtime, toBase64 } from "./native";
import { flushAll } from "./shims/globals";

if (typeof globalThis.structuredClone !== "function") {
  (globalThis as any).structuredClone = (v: unknown) =>
    v === undefined ? v : JSON.parse(JSON.stringify(v));
}

export async function bootRuntime(): Promise<void> {
  await initNative();
  const backend = await import("./backend");
  backend.startBackend();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushAll();
  });
  window.addEventListener("pagehide", flushAll);

  (window as any).biliMobile = {
    isNative,
    sdk: runtime.sdk,
    ...Object.fromEntries(
      (
        [
          "openExternal",
          "share",
          "copy",
          "toast",
          "setChrome",
          "setKeepAwake",
          "enterPip",
          "level",
          "takeLink",
          "moveToBack",
          "saveFile",
          "addListener",
        ] as const
      ).map((k) => [k, (a: any, b: any) => (native as any)[k](a, b)]),
    ),
    resolveSharedLink: backend.resolveSharedLink,
    flush: flushAll,
  };

  if (!isNative) return;

  // 剪贴板走原生，避免 WebView 权限或失焦导致复制失败
  const writeText = (text: string) => native.copy({ text: String(text) });
  try {
    if (navigator.clipboard)
      Object.defineProperty(navigator.clipboard, "writeText", {
        value: writeText,
        configurable: true,
      });
    else
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText },
        configurable: true,
      });
  } catch {
    // 保留浏览器实现
  }

  installDownloadHook();
}

function installDownloadHook() {
  // <a download> 在 WebView 里无效，改为保存到系统目录
  const saveAnchor = async (a: HTMLAnchorElement) => {
    try {
      const name = a.download || `bililoft-${Date.now()}`;
      const href = a.href;
      const res = /^https?:/.test(href)
        ? await native.saveFile({ name, url: href })
        : await fetch(href)
            .then((r) => r.blob())
            .then(async (b) =>
              native.saveFile({
                name,
                mime: b.type || undefined,
                base64: toBase64(new Uint8Array(await b.arrayBuffer())),
              }),
            );
      void native.toast({ text: `已保存到 ${res.path}` });
    } catch (err) {
      void native.toast({
        text: err instanceof Error ? err.message : "保存失败",
      });
    }
  };
  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute("download") && this.href) void saveAnchor(this);
    else origClick.call(this);
  };
  document.addEventListener(
    "click",
    (e) => {
      const a = (e.target as Element | null)?.closest?.("a");
      if (a?.hasAttribute("download") && a.href) {
        e.preventDefault();
        void saveAnchor(a);
      }
    },
    true,
  );
}

function showBootError(err: unknown) {
  console.error(err);
  const el = document.getElementById("boot");
  if (el) {
    el.style.fontSize = "15px";
    el.textContent = `启动失败：${(err as { message?: string })?.message ?? err}（点此重试）`;
    el.onclick = () => location.reload();
  }
}

/** 界面代码由 tsconfig.web 检查，这里只约定入口 */
export function startMobileApp(
  loadUi: () => Promise<{
    installMobileShell(): void;
    loadMobileStyles(): void;
    mount(): Promise<unknown>;
  }>,
) {
  bootRuntime()
    .then(async () => {
      const shell = await loadUi();
      shell.installMobileShell();
      await shell.mount();
      shell.loadMobileStyles();
    })
    .catch(showBootError);
}

/** 网页版：桌面界面 + 浏览器里的本地后端，不套安卓壳 */
export function startWebApp(mount: () => Promise<unknown>) {
  bootRuntime()
    .then(() => mount())
    .catch(showBootError);
}
