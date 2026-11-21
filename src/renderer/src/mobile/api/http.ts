import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { extractWbiKey, signWbiParams } from "@shared/wbi-sign";

const COOKIE_KEY = "bililoft-mobile-cookies";
export const MOBILE_UA =
  "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

export type CookieJar = Record<string, string>;
export type ApiHost = "api" | "passport" | "live";

let wbiKeys: { imgKey: string; subKey: string; expires: number } | null = null;

export function readCookies(): CookieJar {
  try {
    const raw = localStorage.getItem(COOKIE_KEY);
    const parsed = raw ? (JSON.parse(raw) as CookieJar) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function writeCookies(next: CookieJar): void {
  localStorage.setItem(COOKIE_KEY, JSON.stringify(next));
}

export function cookieHeader(): string {
  return Object.entries(readCookies())
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}=${value}`)
    .join("; ");
}

export function getCsrf(): string {
  return readCookies().bili_jct ?? "";
}

export function isLoggedIn(): boolean {
  return Boolean(readCookies().SESSDATA && readCookies().DedeUserID);
}

export function currentUserId(): string {
  return readCookies().DedeUserID ?? "";
}

export function logout(): void {
  const jar = readCookies();
  writeCookies({ buvid3: jar.buvid3 ?? "" });
  wbiKeys = null;
}

function absorbSetCookie(
  headers: Record<string, string | string[]> | undefined,
): void {
  if (!headers) return;
  const raw =
    headers["set-cookie"] ??
    headers["Set-Cookie"] ??
    headers["set-cookie".toLowerCase()];
  const list = Array.isArray(raw)
    ? raw
    : raw
      ? String(raw).split(/,(?=\s*[A-Za-z0-9_]+=)/)
      : [];
  if (list.length === 0) return;
  const jar = readCookies();
  for (const item of list) {
    const pair = item.split(";")[0]?.trim();
    if (!pair || !pair.includes("=")) continue;
    const eq = pair.indexOf("=");
    const key = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (!key || value === "EXPIRED" || value === "deleted") {
      delete jar[key];
      continue;
    }
    jar[key] = value;
  }
  writeCookies(jar);
}

function apiBase(kind: ApiHost): string {
  if (Capacitor.isNativePlatform()) {
    if (kind === "passport") return "https://passport.bilibili.com";
    if (kind === "live") return "https://api.live.bilibili.com";
    return "https://api.bilibili.com";
  }
  if (kind === "passport") return "/bili-passport";
  if (kind === "live") return "/bili-live";
  return "/bili-api";
}

function parseBody(raw: unknown, status: number): Record<string, unknown> {
  let data: unknown = raw;
  if (typeof data === "string") {
    const text = data.trim();
    if (!text) {
      throw new Error(`接口返回空内容（HTTP ${status}）`);
    }
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(
        `接口返回了非 JSON（HTTP ${status}）：${text.slice(0, 80)}`,
      );
    }
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`接口没有返回数据（HTTP ${status}）`);
  }
  return data as Record<string, unknown>;
}

export async function request(
  kind: ApiHost,
  path: string,
  query?: Record<string, string | number>,
  init?: { method?: string; body?: string; referer?: string },
): Promise<Record<string, unknown>> {
  const url = new URL(apiBase(kind) + path, window.location.origin);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      url.searchParams.set(key, String(value));
    }
  }
  const method = (init?.method ?? "GET").toUpperCase();
  const headers: Record<string, string> = {
    "User-Agent": MOBILE_UA,
    Referer: init?.referer ?? "https://www.bilibili.com/",
    Origin: "https://www.bilibili.com",
    Accept: "application/json, text/plain, */*",
  };
  const cookie = cookieHeader();
  if (cookie) headers.Cookie = cookie;
  if (init?.body) headers["Content-Type"] = "application/x-www-form-urlencoded";

  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.request({
      url: url.toString(),
      method,
      headers,
      ...(init?.body ? { data: init.body } : {}),
      responseType: "text",
    });
    absorbSetCookie(response.headers as Record<string, string | string[]>);
    return parseBody(response.data, Number(response.status) || 0);
  }

  const response = await fetch(url.toString(), {
    method,
    headers,
    body: init?.body,
  });
  const text = await response.text();
  return parseBody(text, response.status);
}

export async function ensureBuvid3(): Promise<void> {
  if (readCookies().buvid3) return;
  const data = await request("api", "/x/frontend/finger/spi");
  const b3 = String((data.data as { b_3?: string } | undefined)?.b_3 ?? "");
  if (!b3) return;
  writeCookies({ ...readCookies(), buvid3: b3 });
}

export async function wbiKeysNow(): Promise<{
  imgKey: string;
  subKey: string;
}> {
  if (wbiKeys && Date.now() < wbiKeys.expires) return wbiKeys;
  await ensureBuvid3();
  const data = await request("api", "/x/web-interface/nav");
  const img = (
    data.data as
      | { wbi_img?: { img_url?: string; sub_url?: string } }
      | undefined
  )?.wbi_img;
  const imgKey = extractWbiKey(String(img?.img_url ?? ""));
  const subKey = extractWbiKey(String(img?.sub_url ?? ""));
  if (!imgKey || !subKey) throw new Error("没拿到签名参数");
  wbiKeys = { imgKey, subKey, expires: Date.now() + 30 * 60 * 1000 };
  return wbiKeys;
}

export async function signedGet(
  path: string,
  params: Record<string, string | number>,
  referer?: string,
): Promise<Record<string, unknown>> {
  const keys = await wbiKeysNow();
  const signed = signWbiParams(params, keys.imgKey, keys.subKey);
  return request("api", path, signed, { referer });
}

export async function postForm(
  path: string,
  fields: Record<string, string | number>,
  referer?: string,
): Promise<Record<string, unknown>> {
  const csrf = getCsrf();
  if (!csrf) throw new Error("请先登录");
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) {
    body.set(key, String(value));
  }
  body.set("csrf", csrf);
  body.set("csrf_token", csrf);
  return request("api", path, undefined, {
    method: "POST",
    body: body.toString(),
    referer,
  });
}

export function stripHtml(text: string): string {
  return text
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .trim();
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

export function assertOk(
  data: Record<string, unknown>,
  fallback: string,
): void {
  const code = Number(data.code);
  if (code === -412 || code === 412) {
    throw new Error("请求被 B 站安全策略拦截，请稍后重试");
  }
  if (Number.isFinite(code) && code !== 0) {
    throw new Error(String(data.message ?? fallback));
  }
}

export function httpsUrl(url: string): string {
  return String(url || "").replace(/^http:/, "https:");
}
