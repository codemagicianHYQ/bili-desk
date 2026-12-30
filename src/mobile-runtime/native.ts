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
  init(): Promise<{ files: Record<string, string>; mediaBase: string; sdk: number }>;
  writeFile(o: { key: string; value?: string }): Promise<void>;
  request(o: NativeRequest): Promise<NativeResponse>;
  download(o: { url: string; headers: Record<string, string>; name: string }): Promise<{ path: string }>;
  saveFile(o: { name: string; mime?: string; base64?: string; url?: string }): Promise<{ path: string }>;
  openExternal(o: { url: string; package?: string }): Promise<{ opened: boolean }>;
  share(o: { text: string }): Promise<void>;
  copy(o: { text: string }): Promise<void>;
  toast(o: { text: string }): Promise<void>;
  setChrome(o: { color: string; light: boolean }): Promise<void>;
  setFullscreen(o: { on: boolean; landscape: boolean }): Promise<void>;
  setKeepAwake(o: { on: boolean }): Promise<void>;
  enterPip(o: { width: number; height: number }): Promise<{ ok: boolean }>;
  level(o: { kind: "volume" | "brightness"; value?: number }): Promise<{ value: number }>;
  takeLink(): Promise<{ link: string }>;
  moveToBack(): Promise<void>;
  aicuLoad(o: { url: string; interactive: boolean }): Promise<{ text: string }>;
  aicuClose(): Promise<void>;
  addListener(event: string, cb: Listener): Promise<{ remove: () => Promise<void> }>;
}

export const isNative = Capacitor.isNativePlatform();

const DEV_PREFIX = "bililoft-dev:";
const noop = async () => undefined;

/** 浏览器预览（npm run mobile:dev）：由 vite 开发服务器代发请求 */
const devBridge: BiliNative = {
  async init() {
    const files: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i)!;
      if (k.startsWith(DEV_PREFIX)) files[k.slice(DEV_PREFIX.length)] = localStorage.getItem(k)!;
    }
    return { files, mediaBase: `${location.origin}/__bili_media`, sdk: 0 };
  },
  async writeFile({ key, value }) {
    if (value === undefined) localStorage.removeItem(DEV_PREFIX + key);
    else localStorage.setItem(DEV_PREFIX + key, value);
  },
  async request(o) {
    const res = await fetch("/__bili_http", { method: "POST", body: JSON.stringify(o) });
    const data = await res.json();
    if (data.error) throw Object.assign(new Error(data.error), { code: data.code });
    return data;
  },
  async download() {
    throw new Error("浏览器预览不支持下载，请在安卓 App 中使用");
  },
  async saveFile({ name }) {
    return { path: name };
  },
  async openExternal({ url, package: pkg }) {
    if (pkg) return { opened: false };
    window.open(url, "_blank", "noopener");
    return { opened: true };
  },
  share: ({ text }) => devBridge.copy({ text }),
  copy: noop,
  async toast({ text }) {
    console.info("[toast]", text);
  },
  setChrome: noop,
  setFullscreen: noop,
  setKeepAwake: noop,
  enterPip: async () => ({ ok: false }),
  level: async ({ value }) => ({ value: value ?? 0.5 }),
  takeLink: async () => ({ link: "" }),
  moveToBack: noop,
  aicuLoad: async () => ({ text: "" }),
  aicuClose: noop,
  addListener: async () => ({ remove: noop }),
};

export const native: BiliNative = isNative ? registerPlugin<BiliNative>("BiliNative") : devBridge;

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
  native.writeFile({ key, value }).catch((err) => console.error("[store] 写入失败", key, err));
}

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000) as unknown as number[]);
  }
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i);
  return out;
}
