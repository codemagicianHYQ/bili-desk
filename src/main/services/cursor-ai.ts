import { app } from "electron";
import fs from "fs";
import os from "os";
import path from "path";

export type CursorChatResult = {
  text: string;
  model: string;
};

function resolveApiKey(explicit?: string): string | undefined {
  const fromConfig = explicit?.trim();
  if (fromConfig) return fromConfig;
  const fromEnv = process.env.CURSOR_API_KEY?.trim();
  if (fromEnv) return fromEnv;
  return undefined;
}

function hasSdkAuthFile(): boolean {
  try {
    const authPath = path.join(os.homedir(), ".cursor", "sdk", "auth.json");
    if (!fs.existsSync(authPath)) return false;
    const raw = fs.readFileSync(authPath, "utf8");
    return /apiKey|accessToken|token/i.test(raw) && raw.length > 20;
  } catch {
    return false;
  }
}

/**
 * 用 Cursor SDK 跑一轮「纯文本」对话（tools: []），不改仓库文件。
 * Key 优先级：设置页 apiKey → 环境变量 CURSOR_API_KEY → SDK 本机登录态。
 */
export async function cursorChat(
  systemPrompt: string,
  userPrompt: string,
  options?: { apiKey?: string; model?: string },
): Promise<CursorChatResult> {
  const { Agent } = await import("@cursor/sdk");
  const apiKey = resolveApiKey(options?.apiKey);
  const modelId = (options?.model || "composer-2.5").trim() || "composer-2.5";
  const cwd = app.isPackaged ? path.dirname(app.getPath("exe")) : process.cwd();

  const message = [
    "你是 bili-desk 内的文本助手。只根据用户给出的材料回答，不要读写仓库、不要执行命令。",
    "若要求 JSON，只输出 JSON 对象本身，不要 markdown 代码围栏。",
    "",
    "【系统要求】",
    systemPrompt,
    "",
    "【用户输入】",
    userPrompt,
  ].join("\n");

  const result = await Agent.prompt(message, {
    ...(apiKey ? { apiKey } : {}),
    model: { id: modelId },
    local: { cwd },
    tools: [],
  });

  if (result.status === "error") {
    throw new Error(result.error?.message || "Cursor Agent 运行失败");
  }

  const text = String(result.result ?? "").trim();
  if (!text) {
    throw new Error("Cursor Agent 返回为空");
  }

  return { text, model: modelId };
}

export function hasCursorCredentials(apiKey?: string): boolean {
  return Boolean(resolveApiKey(apiKey)) || hasSdkAuthFile();
}
