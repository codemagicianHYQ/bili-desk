import axios from "axios";
import { appStore } from "../store/app-store";
import {
  getAiProviderPreset,
  inferAiProviderId,
  isCursorProvider,
} from "@shared/ai-providers";
import type { AiConfig } from "@shared/types";
import { cursorChat, hasCursorCredentials, normalizeApiKey } from "./cursor-ai";

export class AiService {
  getConfig(): AiConfig {
    const raw = appStore.get("ai");
    const provider = raw.provider ?? inferAiProviderId(raw.baseUrl);
    const keyEmpty = !String(raw.apiKey ?? "").trim();
    const looksLikeUnsetDeepseek =
      keyEmpty &&
      (provider === "deepseek" || !raw.provider) &&
      (!raw.baseUrl || /deepseek\.com/i.test(raw.baseUrl));
    // 还没填过第三方 Key 时，自动切到 Cursor 试跑，设置页其它平台字段仍可随时改
    if (looksLikeUnsetDeepseek) {
      const migrated: AiConfig = {
        provider: "cursor",
        baseUrl: "cursor://sdk",
        apiKey: "",
        model: "composer-2.5",
      };
      appStore.set("ai", migrated);
      return migrated;
    }
    return { ...raw, provider };
  }

  setConfig(config: Partial<AiConfig>): AiConfig {
    const current = this.getConfig();
    let provider =
      config.provider ??
      current.provider ??
      inferAiProviderId(config.baseUrl ?? current.baseUrl);
    const baseUrl = (config.baseUrl ?? current.baseUrl ?? "").trim();
    // 误点「自定义」但 URL 仍是 cursor://sdk 时，纠正回 cursor，避免 Key 语义混乱
    if (
      isCursorProvider(provider, baseUrl) ||
      baseUrl.startsWith("cursor://")
    ) {
      provider = "cursor";
    }
    const next: AiConfig = {
      ...current,
      ...config,
      provider,
      baseUrl: baseUrl || current.baseUrl,
    };
    // 未显式传入 apiKey 时保留原值；禁止用空串误覆盖已保存的 Key
    if (!("apiKey" in config)) {
      next.apiKey = current.apiKey;
    } else if (!String(config.apiKey ?? "").trim() && current.apiKey) {
      next.apiKey = current.apiKey;
    } else if ("apiKey" in config) {
      next.apiKey = normalizeApiKey(config.apiKey) ?? "";
    }
    appStore.set("ai", next);
    return next;
  }

  /** 评论画像 / 分组等调用前：是否已具备可用凭据 */
  isReady(): boolean {
    const config = this.getConfig();
    if (isCursorProvider(config.provider, config.baseUrl)) {
      return hasCursorCredentials(config.apiKey);
    }
    const preset = getAiProviderPreset(config.provider);
    const baseUrl = (config.baseUrl || preset.baseUrl).trim();
    if (!baseUrl) return false;
    const isLocal =
      Boolean(preset.local) || /11434|localhost|127\.0\.0\.1/i.test(baseUrl);
    return Boolean(config.apiKey) || isLocal;
  }

  async chat(systemPrompt: string, userPrompt: string): Promise<string> {
    const config = this.getConfig();
    if (isCursorProvider(config.provider, config.baseUrl)) {
      const { text } = await cursorChat(systemPrompt, userPrompt, {
        apiKey: config.apiKey,
        model: config.model,
      });
      return text;
    }

    const preset = getAiProviderPreset(config.provider);
    const baseUrl = (config.baseUrl || preset.baseUrl).replace(/\/$/, "");
    if (!baseUrl) {
      throw new Error("请先在设置页填写 API Base URL");
    }

    const isLocal =
      Boolean(preset.local) || /11434|localhost|127\.0\.0\.1/i.test(baseUrl);
    if (!config.apiKey && !isLocal) {
      throw new Error("请先在设置页配置 AI API Key");
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (config.apiKey) {
      headers.Authorization = `Bearer ${config.apiKey}`;
    }

    const res = await axios.post(
      `${baseUrl}/chat/completions`,
      {
        model: config.model || preset.models[0] || "deepseek-chat",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.2,
      },
      {
        headers,
        timeout: 60000,
      },
    );

    return res.data?.choices?.[0]?.message?.content ?? "";
  }

  /** 轻量连通测试：发一句极短对话 */
  async testConnection(): Promise<
    { ok: true; reply: string } | { ok: false; message: string }
  > {
    try {
      if (
        isCursorProvider(this.getConfig().provider, this.getConfig().baseUrl)
      ) {
        const config = this.getConfig();
        if (!hasCursorCredentials(config.apiKey)) {
          // 仍尝试：可能有 SDK 登录态
        }
      }
      const reply = await this.chat(
        "你是连通性测试助手。只回复两个字：成功",
        "ping",
      );
      const text = String(reply || "").trim();
      if (!text) {
        return { ok: false, message: "接口有响应，但返回内容为空" };
      }
      return { ok: true, reply: text.slice(0, 80) };
    } catch (err) {
      const ax = err as {
        response?: {
          status?: number;
          data?: { error?: { message?: string }; message?: string };
        };
        message?: string;
      };
      const apiMsg =
        ax.response?.data?.error?.message ||
        ax.response?.data?.message ||
        ax.message ||
        "请求失败";
      const status = ax.response?.status;
      const hint = /api.?key|auth|401|未登录|CURSOR_API_KEY/i.test(
        String(apiMsg),
      )
        ? "（可在设置填 Cursor Key，或运行 npm run ai:cursor-login）"
        : "";
      return {
        ok: false,
        message: status
          ? `[${status}] ${apiMsg}${hint}`
          : `${String(apiMsg)}${hint}`,
      };
    }
  }
}

export const aiService = new AiService();
