import { runtime, toBase64 } from "../native";

export const MEDIA_SCHEME = "bilimedia";
const WEB = "https://www.bilibili.com/";

function isProxied(url: string): boolean {
  return Boolean(runtime.mediaBase) && url.startsWith(runtime.mediaBase);
}

export function wrapMediaUrl(realUrl: string, referer: string): string {
  if (!realUrl || isProxied(realUrl) || !runtime.mediaBase) return realUrl;
  const m = /^(?:(https?):)?\/\/([^/?#]+)(.*)$/i.exec(realUrl);
  if (!m) return realUrl;
  const ref = toBase64(new TextEncoder().encode(referer || WEB))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const rest = m[3].startsWith("/") ? m[3] : `/${m[3]}`;
  return `${runtime.mediaBase}/${ref}/${(m[1] || "https").toLowerCase()}/${m[2]}${rest}`;
}

export function unwrapMediaUrl(url: string): string {
  if (!isProxied(url)) return url;
  const [, scheme, host, ...rest] = url.slice(runtime.mediaBase.length + 1).split("/");
  return `${scheme}://${host}/${rest.join("/")}`;
}

export function wrapMpd(xml: string): string {
  if (!xml) return xml;
  return `data:application/dash+xml;base64,${toBase64(new TextEncoder().encode(xml))}`;
}

function isAllowedMediaUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    return [".bilivideo.com", ".bilivideo.cn", ".bilivideo.net", ".mountaintoys.cn", ".szbdyd.com", ".akamaized.net", ".hdslb.com"].some(
      (s) => host.endsWith(s),
    );
  } catch {
    return false;
  }
}

export async function fetchMediaRange(url: string, referer: string, range?: string): Promise<Uint8Array> {
  if (!isAllowedMediaUrl(url)) throw new Error("非法媒体地址");
  const headers: Record<string, string> = {};
  if (range) headers.Range = range.startsWith("bytes=") ? range : `bytes=${range}`;
  const res = await fetch(wrapMediaUrl(url, referer), { headers });
  if (res.status >= 400) throw new Error(`媒体分片 HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** 直播、音频、低清 MP4 在桌面端是直连的，安卓端统一改走本机代理 */
export function rewriteMediaDeep<T>(value: T, depth = 0): T {
  if (depth > 6 || value == null) return value;
  if (typeof value === "string") {
    if (!/^(https?:)?\/\//.test(value) || isProxied(value)) return value;
    const m = /^(?:https?:)?\/\/([^/?#:]+)[^?#]*?([^/?#]*)(?:[?#]|$)/i.exec(value);
    if (!m) return value;
    const host = m[1].toLowerCase();
    const isCdn = /(bilivideo\.(com|cn|net)|mountaintoys\.cn|szbdyd\.com|akamaized\.net)$/.test(host);
    const isMedia = /\.(flv|m3u8|m4a|m4s|mp4|mp3)$/i.test(m[2]);
    if (!isCdn && !isMedia) return value;
    const live = /live-bvc|\/live[_/-]/i.test(value) || host.includes("live");
    return wrapMediaUrl(value, live ? "https://live.bilibili.com/" : WEB) as T;
  }
  if (typeof value !== "object" || ArrayBuffer.isView(value)) return value;
  if (Array.isArray(value)) return value.map((v) => rewriteMediaDeep(v, depth + 1)) as T;
  const obj = value as Record<string, unknown>;
  // DASH 分片由 fetchMediaRange 拉取，保留原始地址
  for (const k of Object.keys(obj)) if (k !== "dash") obj[k] = rewriteMediaDeep(obj[k], depth + 1);
  return value;
}
