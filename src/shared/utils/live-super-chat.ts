import type { LiveSuperChat } from "@shared/types";

export function safeHexColor(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(text) ? text : "";
}

/** 列表接口与 WebSocket 推送的醒目留言结构一致 */
export function parseLiveSuperChat(raw: unknown): LiveSuperChat | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const user = (data.user_info ?? {}) as Record<string, unknown>;
  const id = String(data.id ?? "").trim();
  const message = String(data.message ?? "").trim();
  if (!id || !message) return null;
  // time 为剩余秒数，用它换算可避开本机时钟偏差
  const remaining = Number(data.time) || 0;
  const endTime = Number(data.end_time) || 0;
  return {
    id,
    uid: data.is_mystery ? 0 : Number(data.uid) || 0,
    uname: String(user.uname ?? "用户"),
    face: String(user.face ?? ""),
    message,
    price: Number(data.price) || 0,
    color: safeHexColor(data.background_color) || "#EDF5FF",
    bottomColor: safeHexColor(data.background_bottom_color) || "#2A60B2",
    priceColor: safeHexColor(data.background_price_color) || "#7497CD",
    expiresAt:
      remaining > 0
        ? Date.now() + remaining * 1000
        : endTime > 0
          ? endTime * 1000
          : Date.now() + 60_000,
  };
}
