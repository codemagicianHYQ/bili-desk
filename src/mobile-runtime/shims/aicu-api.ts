import type { FootprintItem } from "@shared/types";
import { native } from "../native";

const BASE = "https://api.aicu.cc/api/v3";
const GAP = 900;

export interface AicuPageResult {
  items: FootprintItem[];
  isEnd: boolean;
  allCount: number;
}
type ChallengeListener = (state: "open" | "waiting" | "done" | "fail", detail?: string) => void;

let listener: ChallengeListener | null = null;
let lastAt = 0;
let useWebView = false;
let prompted = false;

export function resetAicuChallengeGate(_uid = 0): void {
  useWebView = false;
  prompted = false;
}
export function setAicuChallengeListener(l: ChallengeListener | null): void {
  listener = l;
}
export function closeAicuBridge(): void {
  useWebView = false;
  void native.aicuClose();
}

const isJson = (t: string) => t.trim().startsWith("{");

async function load(url: string): Promise<string> {
  let failure = "";
  if (!useWebView) {
    try {
      const res = await native.request({
        url,
        method: "GET",
        headers: { Accept: "application/json", Referer: "https://www.aicu.cc/" },
        timeout: 15000,
        maxRedirects: 5,
        binary: false,
      });
      if (res.status < 300 && isJson(res.text ?? "")) return res.text!;
      failure = `HTTP ${res.status}`;
    } catch (err) {
      failure = err instanceof Error ? err.message : String(err);
    }
  }
  let { text } = await native.aicuLoad({ url, interactive: false });
  if (!isJson(text) && !prompted) {
    prompted = true;
    listener?.("open", "请在弹出的窗口中完成 AICU 验证");
    ({ text } = await native.aicuLoad({ url, interactive: true }));
    listener?.(isJson(text) ? "done" : "fail");
  }
  if (!isJson(text)) throw new Error(`AICU 访问失败${failure ? `（${failure}）` : ""}，请检查网络或完成验证后重试`);
  useWebView = true;
  return text;
}

async function aicuGet(pathName: string, params: Record<string, string | number>) {
  const url = new URL(`${BASE}${pathName}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const wait = lastAt + GAP - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastAt = Date.now();
  const data = JSON.parse(await load(url.toString())) as { code?: number; message?: string; data?: Record<string, unknown> };
  if (data.code !== 0) throw new Error(data.message || `AICU 错误 code=${String(data.code)}`);
  return (data.data ?? {}) as Record<string, unknown>;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

export async function fetchAicuReplies(
  uid: number,
  pn: number,
  ps = 50,
): Promise<AicuPageResult> {
  const data = await aicuGet("/search/getreply", {
    uid,
    pn,
    ps,
    mode: 0,
  });
  const cursor = asRecord(data.cursor);
  const replies = Array.isArray(data.replies) ? data.replies : [];
  const items: FootprintItem[] = [];

  for (const raw of replies) {
    const row = asRecord(raw);
    const dyn = asRecord(row.dyn);
    const rpid = String(row.rpid ?? "").trim();
    if (!rpid) continue;
    const oid = Number(dyn.oid) || 0;
    const type = Number(dyn.type) || 1;
    const time = Number(row.time) || 0;
    items.push({
      id: `comment:${rpid}`,
      kind: "comment",
      text: String(row.message ?? ""),
      time,
      oid,
      type,
      rpid,
      source: "aicu",
    });
  }

  return {
    items,
    isEnd: Boolean(cursor.is_end) || replies.length === 0,
    allCount: Number(cursor.all_count) || 0,
  };
}

export async function fetchAicuVideoDanmaku(
  uid: number,
  pn: number,
  ps = 50,
): Promise<AicuPageResult> {
  const data = await aicuGet("/search/getvideodm", {
    uid,
    pn,
    ps,
  });
  const cursor = asRecord(data.cursor);
  const list = Array.isArray(data.videodmlist)
    ? data.videodmlist
    : Array.isArray(data.danmaku)
      ? data.danmaku
      : [];
  const items: FootprintItem[] = [];

  for (const raw of list) {
    const row = asRecord(raw);
    const id = String(row.id ?? row.idStr ?? row.dmid ?? "").trim();
    if (!id) continue;
    const oid = Number(row.oid) || 0;
    const time = Number(row.ctime ?? row.time) || 0;
    const progress = Number(row.progress ?? row.progress_ms);
    items.push({
      id: `danmaku:${id}`,
      kind: "danmaku",
      text: String(row.content ?? row.text ?? row.message ?? ""),
      time,
      oid,
      progressMs: Number.isFinite(progress) ? Math.max(0, progress) : undefined,
      source: "aicu",
    });
  }

  return {
    items,
    isEnd: Boolean(cursor.is_end) || list.length === 0,
    allCount: Number(cursor.all_count) || 0,
  };
}
