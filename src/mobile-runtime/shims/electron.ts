import { IPC } from "@shared/ipc-channels";
import { native } from "../native";
import { rewriteMediaDeep } from "./media-proxy";

type Handler = (event: any, ...args: any[]) => unknown;
const handlers = new Map<string, Handler>();
const listeners = new Map<string, Set<(e: unknown, ...a: any[]) => void>>();
const MEDIA_CHANNELS = new Set<string>([IPC.BILI_PLAY_URL, IPC.BILI_SEASON_PLAY, IPC.BILI_LIVE_PLAY_URL, IPC.BILI_AUDIO_SONG]);

function clone<T>(v: T): T {
  if (v === null || typeof v !== "object" || ArrayBuffer.isView(v)) return v;
  try {
    return structuredClone(v);
  } catch {
    return v;
  }
}

export function emit(channel: string, ...args: unknown[]): void {
  const set = listeners.get(channel);
  if (!set) return;
  const payload = args.map(clone);
  setTimeout(() => {
    for (const fn of [...set]) fn({}, ...payload);
  }, 0);
}

const webContents = { send: emit, isDestroyed: () => false };
const win = { webContents, isDestroyed: () => false, minimize() {}, close: () => void native.moveToBack() };
const event = { sender: webContents };

export const ipcMain = {
  handle(channel: string, fn: Handler) {
    handlers.set(channel, fn);
  },
};

export function overrideHandler(channel: string, wrap: (orig: Handler) => Handler) {
  handlers.set(channel, wrap(handlers.get(channel)!));
}

export const ipcRenderer = {
  async invoke(channel: string, ...args: unknown[]) {
    const fn = handlers.get(channel);
    if (!fn) throw new Error(`No handler registered for '${channel}'`);
    try {
      const result = clone(await fn(event, ...args.map(clone)));
      return MEDIA_CHANNELS.has(channel) ? rewriteMediaDeep(result) : result;
    } catch (err) {
      const e = err instanceof Error ? err : new Error(String(err));
      throw new Error(`Error invoking remote method '${channel}': ${e.name === "AxiosError" ? "Error" : e.name}: ${e.message}`);
    }
  },
  on(channel: string, fn: (e: unknown, ...a: any[]) => void) {
    if (!listeners.has(channel)) listeners.set(channel, new Set());
    listeners.get(channel)!.add(fn);
    return ipcRenderer;
  },
  removeListener(channel: string, fn: (e: unknown, ...a: any[]) => void) {
    listeners.get(channel)?.delete(fn);
    return ipcRenderer;
  },
};

export const contextBridge = {
  exposeInMainWorld(key: string, api: unknown) {
    (window as any)[key] = api;
  },
};

export const app = { on() {}, getPath: () => "/data", isPackaged: true, getVersion: () => "" };
export const BrowserWindow = { fromWebContents: () => win, getAllWindows: () => [win] };
export const globalShortcut = { register: () => true, unregister() {} };
export const dialog = {
  async showSaveDialog(a: any, b?: any) {
    return { canceled: false, filePath: (b ?? a)?.defaultPath || "video.mp4" };
  },
};
export const shell = {
  async openExternal(url: string) {
    const { opened } = await native.openExternal({ url });
    if (!opened) throw new Error("没有可以打开该链接的应用");
  },
};

const jar = new Map<string, string>();
export const session = {
  defaultSession: {
    cookies: {
      async set(c: { name: string; value: string }) {
        jar.set(c.name, c.value);
      },
      async get() {
        return [...jar].map(([name, value]) => ({ name, value }));
      },
    },
    async fetch(url: string, init?: { headers?: Record<string, string> }) {
      const res = await native.request({ url, method: "GET", headers: init?.headers ?? {}, timeout: 10000, maxRedirects: 5, binary: false });
      return new Response(res.text ?? "", { status: res.status < 200 ? 502 : res.status });
    },
  },
};
