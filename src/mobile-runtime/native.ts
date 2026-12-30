import { Capacitor, registerPlugin } from "@capacitor/core";

export interface NativeRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
  timeout: number;
  maxRedirects: number;
  binary: boolean;
  limit?: number;
}

export interface NativeResponse {
  status: number;
  statusText: string;
  url: string;
  headers: Record<string, string>;
  cookies: string[];
  text?: string;
  base64?: string;
}

type Listener = (data: any) => void;

interface BiliNative {
  init(): Promise<{
    files: Record<string, string>;
    mediaBase: string;
    sdk: number;
  }>;
  writeFile(o: { key: string; value?: string }): Promise<void>;
  request(o: NativeRequest): Promise<NativeResponse>;
  download(o: {
    url: string;
    headers: Record<string, string>;
    name: string;
  }): Promise<{ path: string }>;
  saveFile(o: {
    name: string;
    mime?: string;
    base64?: string;
    url?: string;
  }): Promise<{ path: string }>;
  openExternal(o: {
    url: string;
    package?: string;
  }): Promise<{ opened: boolean }>;
  share(o: { text: string }): Promise<void>;
  copy(o: { text: string }): Promise<void>;
  toast(o: { text: string }): Promise<void>;
  setChrome(o: { color: string; light: boolean }): Promise<void>;
  setFullscreen(o: { on: boolean; landscape: boolean }): Promise<void>;
  setKeepAwake(o: { on: boolean }): Promise<void>;
  enterPip(o: { width: number; height: number }): Promise<{ ok: boolean }>;
  level(o: {
    kind: "volume" | "brightness";
    value?: number;
  }): Promise<{ value: number }>;
  takeLink(): Promise<{ link: string }>;
  moveToBack(): Promise<void>;
  aicuLoad(o: { url: string; interactive: boolean }): Promise<{ text: string }>;
  aicuClose(): Promise<void>;
  addListener(
    event: string,
    cb: Listener,
  ): Promise<{ remove: () => Promise<void> }>;
}

export const isNative = Capacitor.isNativePlatform();

const STORE_PREFIX = document.documentElement.classList.contains("bili-web")
  ? "bililoft-web:"
  : "bililoft-dev:";
const noop = async () => undefined;

function browserToast(text: string) {
  let el = document.getElementById("bili-web-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "bili-web-toast";
    el.style.cssText =
      "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:99999;padding:8px 14px;border-radius:10px;background:rgba(0,0,0,.78);color:#fff;font:13px/1.4 sans-serif;pointer-events:none;opacity:0;transition:opacity .15s";
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.style.opacity = "1";
  window.clearTimeout((el as HTMLElement & { timer?: number }).timer);
  (el as HTMLElement & { timer?: number }).timer = window.setTimeout(() => {
    el!.style.opacity = "0";
  }, 2200);
}

function proxiedMediaUrl(
  url: string,
  referer = "https://www.bilibili.com/",
): string {
  if (
    !runtime.mediaBase ||
    url.startsWith(runtime.mediaBase) ||
    url.startsWith(location.origin)
  )
    return url;
  const m = /^(https?):\/\/([^/?#]+)(.*)$/i.exec(url);
  if (!m) return url;
  const ref = toBase64(new TextEncoder().encode(referer))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const rest = m[3].startsWith("/") ? m[3] : `/${m[3]}`;
  return `${runtime.mediaBase}/${ref}/${m[1].toLowerCase()}/${m[2]}${rest}`;
}

async function browserSaveBlob(name: string, blob: Blob) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = name.split(/[/\\]/).pop() || name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 2000);
  return { path: a.download };
}

/** 浏览器预览 / 网页版：由本地服务代发请求 */
const devBridge: BiliNative = {
  async init() {
    const files: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i)!;
      if (k.startsWith(STORE_PREFIX))
        files[k.slice(STORE_PREFIX.length)] = localStorage.getItem(k)!;
    }
    return { files, mediaBase: `${location.origin}/__bili_media`, sdk: 0 };
  },
  async writeFile({ key, value }) {
    if (value === undefined) localStorage.removeItem(STORE_PREFIX + key);
    else localStorage.setItem(STORE_PREFIX + key, value);
  },
  async request(o) {
    const res = await fetch("/__bili_http", {
      method: "POST",
      body: JSON.stringify(o),
    });
    const data = await res.json();
    if (data.error)
      throw Object.assign(new Error(data.error), { code: data.code });
    return data;
  },
  async download({ url, headers, name }) {
    const target = proxiedMediaUrl(url, headers.referer || headers.Referer);
    const res = await fetch(target);
    if (!res.ok) throw new Error(`下载失败 HTTP ${res.status}`);
    return browserSaveBlob(name, await res.blob());
  },
  async saveFile({ name, mime, base64, url }) {
    if (base64) {
      const bytes = fromBase64(base64);
      return browserSaveBlob(
        name,
        new Blob([bytes], { type: mime || "application/octet-stream" }),
      );
    }
    if (url) {
      const res = await fetch(proxiedMediaUrl(url));
      return browserSaveBlob(name, await res.blob());
    }
    return { path: name };
  },
  async openExternal({ url, package: pkg }) {
    if (pkg) return { opened: false };
    window.open(url, "_blank", "noopener");
    return { opened: true };
  },
  async share({ text }) {
    if (navigator.share) {
      await navigator.share({ text });
      return;
    }
    await devBridge.copy({ text });
    browserToast("链接已复制");
  },
  async copy({ text }) {
    await navigator.clipboard.writeText(text);
  },
  async toast({ text }) {
    browserToast(text);
  },
  setChrome: noop,
  async setFullscreen({ on }) {
    if (on && !document.fullscreenElement)
      await document.documentElement.requestFullscreen().catch(() => undefined);
    if (!on && document.fullscreenElement)
      await document.exitFullscreen().catch(() => undefined);
  },
  setKeepAwake: noop,
  enterPip: async () => ({ ok: false }),
  level: async ({ value }) => ({ value: value ?? 0.5 }),
  takeLink: async () => ({ link: "" }),
  moveToBack: noop,
  aicuLoad: async () => ({ text: "" }),
  aicuClose: noop,
  addListener: async () => ({ remove: noop }),
};

export const native: BiliNative = isNative
  ? registerPlugin<BiliNative>("BiliNative")
  : devBridge;

export const files = new Map<string, string>();
export const runtime = { mediaBase: "", sdk: 0 };

export async function initNative(): Promise<void> {
  const info = await native.init();
  runtime.mediaBase = info.mediaBase;
  runtime.sdk = info.sdk;
  for (const [k, v] of Object.entries(info.files ?? {})) files.set(k, v);
}

export function persist(key: string, value: string | undefined): void {
  if (value !== undefined && files.get(key) === value) return;
  if (value === undefined) files.delete(key);
  else files.set(key, value);
  native
    .writeFile({ key, value })
    .catch((err) => console.error("[store] 写入失败", key, err));
}

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode.apply(
      null,
      bytes.subarray(i, i + 0x8000) as unknown as number[],
    );
  }
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i);
  return out;
}
