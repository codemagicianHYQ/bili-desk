import { IPC } from "@shared/ipc-channels";
import { getAiProviderPreset } from "@shared/ai-providers";
import { isBiliShortUrl, resolveInAppPathFromUrl } from "@shared/utils/bili-app-link";
import { initDb } from "../main/db";
import { registerAllIpc } from "../main/ipc";
import { biliApi } from "../main/services/bili-api";
import { resolveBiliUrl } from "../main/services/bili-link";
import { appStore } from "../main/store/app-store";
import { overrideHandler } from "./shims/electron";
import "../preload/index";

export function startBackend(): void {
  const ai = appStore.get("ai");
  if (!ai || ai.provider === "cursor" || ai.baseUrl?.startsWith("cursor://")) {
    const preset = getAiProviderPreset("deepseek");
    appStore.set("ai", { ...ai, provider: preset.id, baseUrl: preset.baseUrl, apiKey: ai?.apiKeys?.deepseek ?? "", model: preset.models[0] });
  }
  initDb();
  registerAllIpc();
  overrideHandler(IPC.AI_TEST, (orig) => async (e, ...args) => {
    const res = (await orig(e, ...args)) as { ok: boolean; message?: string };
    if (!res.ok && res.message) res.message = res.message.replace(/（可在设置填 Cursor Key[^）]*）/, "（请检查 API Key）");
    return res;
  });
  setInterval(() => void biliApi.keepLoginFresh(), 6 * 60 * 60 * 1000);
}

/** 从其他 App 分享或打开的链接里找出站内路由 */
export async function resolveSharedLink(text: string): Promise<string | null> {
  const url = /https?:\/\/[^\s"'<>，。）】]+/.exec(text)?.[0];
  if (url) {
    try {
      const resolved = isBiliShortUrl(url) ? await resolveBiliUrl(url) : url;
      const path = resolveInAppPathFromUrl(resolved);
      if (path) return path;
    } catch {
      // 继续尝试 BV 号
    }
  }
  const bv = /BV[0-9A-Za-z]{10}/.exec(text)?.[0];
  return bv ? `/video/${bv}` : null;
}
