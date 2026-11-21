import { md5 } from "@shared/md5";
import {
  assertOk,
  asRecord,
  ensureBuvid3,
  logout as clearSession,
  currentUserId,
  isLoggedIn,
  request,
  writeCookies,
  readCookies,
} from "./http";

export { isLoggedIn, currentUserId };

const TV_APPKEY = "4409e2ce8ffd12b8";
const TV_APPSEC = "59b43e04ad6965f34319062b478f83dd";

export function logout(): void {
  clearSession();
}

function tvSign(
  extra: Record<string, string | number>,
): Record<string, string> {
  const params: Record<string, string> = {
    appkey: TV_APPKEY,
    ts: String(Math.floor(Date.now() / 1000)),
    ...Object.fromEntries(
      Object.entries(extra).map(([key, value]) => [key, String(value)]),
    ),
  };
  const query = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  params.sign = md5(query + TV_APPSEC);
  return params;
}

async function createWebQr(): Promise<{ url: string; key: string }> {
  const data = await request(
    "passport",
    "/x/passport-login/web/qrcode/generate",
  );
  assertOk(data, "二维码获取失败");
  const payload = asRecord(data.data) ?? {};
  const url = String(payload.url ?? "");
  const key = String(payload.qrcode_key ?? "");
  if (!url || !key) throw new Error("二维码获取失败");
  return { url, key };
}

async function createTvQr(): Promise<{ url: string; key: string }> {
  const body = new URLSearchParams(tvSign({ local_id: 0 }));
  const data = await request(
    "passport",
    "/x/passport-tv-login/qrcode/auth_code",
    undefined,
    {
      method: "POST",
      body: body.toString(),
      referer: "https://www.bilibili.com/",
    },
  );
  assertOk(data, "电视端二维码获取失败");
  const payload = asRecord(data.data) ?? {};
  const url = String(payload.url ?? "");
  const key = String(payload.auth_code ?? "");
  if (!url || !key) throw new Error("电视端二维码获取失败");
  return { url, key };
}

export async function createLoginQr(): Promise<{
  url: string;
  key: string;
  mode: "web" | "tv";
}> {
  await ensureBuvid3().catch(() => undefined);
  try {
    const web = await createWebQr();
    return { ...web, mode: "web" };
  } catch {
    const tv = await createTvQr();
    return { ...tv, mode: "tv" };
  }
}

async function pollWeb(
  key: string,
): Promise<"wait" | "scanned" | "ok" | "expired"> {
  const data = await request("passport", "/x/passport-login/web/qrcode/poll", {
    qrcode_key: key,
  });
  assertOk(data, "登录状态获取失败");
  const payload = asRecord(data.data) ?? {};
  const code = Number(payload.code);
  if (code === 0) {
    const jump = String(payload.url ?? "");
    if (jump.startsWith("https://passport.bilibili.com")) {
      await request(
        "passport",
        `${new URL(jump).pathname}${new URL(jump).search}`,
      );
    }
    try {
      await request("api", "/x/web-interface/nav");
      const jar = readCookies();
      if (jar.SESSDATA) writeCookies(jar);
    } catch {
      // ignore
    }
    return "ok";
  }
  if (code === 86090) return "scanned";
  if (code === 86038) return "expired";
  return "wait";
}

async function pollTv(
  key: string,
): Promise<"wait" | "scanned" | "ok" | "expired"> {
  const body = new URLSearchParams(tvSign({ auth_code: key, local_id: 0 }));
  const data = await request(
    "passport",
    "/x/passport-tv-login/qrcode/poll",
    undefined,
    { method: "POST", body: body.toString() },
  );
  const code = Number(data.code);
  if (code === 0) {
    const payload = asRecord(data.data) ?? {};
    const cookieInfo = asRecord(payload.cookie_info) ?? {};
    const cookies = Array.isArray(cookieInfo.cookies) ? cookieInfo.cookies : [];
    const jar = readCookies();
    for (const row of cookies) {
      const item = asRecord(row) ?? {};
      const name = String(item.name ?? "");
      const value = String(item.value ?? "");
      if (name && value) jar[name] = value;
    }
    writeCookies(jar);
    return "ok";
  }
  // 86039 未扫码；86090 已扫待确认；86038 过期
  if (code === 86090) return "scanned";
  if (code === 86038) return "expired";
  if (code === 86039) return "wait";
  throw new Error(String(data.message ?? "登录状态获取失败"));
}

export async function pollLogin(
  key: string,
  mode: "web" | "tv" = "web",
): Promise<"wait" | "scanned" | "ok" | "expired"> {
  return mode === "tv" ? pollTv(key) : pollWeb(key);
}

export async function getNavName(): Promise<string> {
  if (!isLoggedIn()) return "";
  const data = await request("api", "/x/web-interface/nav");
  const payload = asRecord(data.data) ?? {};
  return String(payload.uname ?? "");
}

export async function getNavFace(): Promise<string> {
  if (!isLoggedIn()) return "";
  const data = await request("api", "/x/web-interface/nav");
  const payload = asRecord(data.data) ?? {};
  return String(payload.face ?? "").replace(/^http:/, "https:");
}
