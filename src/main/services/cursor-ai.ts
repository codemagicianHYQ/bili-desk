import { app } from "electron";
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";

export type CursorChatResult = {
  text: string;
  model: string;
};

export type CursorModelOption = {
  id: string;
  displayName: string;
  description?: string;
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** 清理粘贴时带上的引号/空白，避免鉴权失败 */
export function normalizeApiKey(raw?: string): string | undefined {
  let s = String(raw ?? "")
    .replace(/^\uFEFF/, "")
    .trim();
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    s = s.slice(1, -1).trim();
  }
  return s || undefined;
}

function resolveApiKey(explicit?: string): string | undefined {
  return (
    normalizeApiKey(explicit) ||
    normalizeApiKey(process.env.CURSOR_API_KEY) ||
    undefined
  );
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

export function toPlainCursorError(
  err: unknown,
  fallback = "Cursor 调用失败",
): Error {
  if (err instanceof Error) {
    const anyErr = err as Error & {
      code?: string;
      operation?: string;
    };
    const bits = [
      anyErr.message || fallback,
      anyErr.code ? `code=${anyErr.code}` : "",
      anyErr.operation ? `op=${anyErr.operation}` : "",
    ].filter(Boolean);
    return new Error(bits.join(" · "));
  }
  return new Error(String(err || fallback));
}

function resolveWorkerPath(): string {
  const candidates = [
    // 打包后脚本在 resources 里，系统 Node 读不了 asar 内路径
    path.join(process.resourcesPath || "", "cursor-ai", "cursor-ai-worker.mjs"),
    path.join(process.resourcesPath || "", "cursor-ai-worker.mjs"),
    path.join(process.cwd(), "scripts", "cursor-ai-worker.mjs"),
    path.join(app.getAppPath(), "scripts", "cursor-ai-worker.mjs"),
    path.join(__dirname, "..", "..", "..", "scripts", "cursor-ai-worker.mjs"),
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    `找不到 scripts/cursor-ai-worker.mjs（已试：${candidates.join(" | ")}）`,
  );
}

function resolveNodeBin(): string {
  if (process.env.BILIDESK_NODE?.trim())
    return process.env.BILIDESK_NODE.trim();
  return process.platform === "win32" ? "node.exe" : "node";
}

function storeDir(): string {
  return path.join(app.getPath("userData"), "cursor-sdk-store");
}

type WorkerResponse =
  | { ok: true; data: unknown }
  | { ok: false; error: string };

/**
 * 用系统 Node 子进程跑 Cursor SDK。
 * Electron 内嵌 Node 加载 @cursor/sdk 会直接把主进程打崩（exit 4294930435）。
 */
function runCursorWorker(
  payload: Record<string, unknown>,
  timeoutMs = 120_000,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err?: Error, data?: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(data);
    };

    let workerPath: string;
    try {
      workerPath = resolveWorkerPath();
    } catch (err) {
      reject(toPlainCursorError(err));
      return;
    }

    const child = spawn(resolveNodeBin(), [workerPath], {
      cwd: process.cwd(),
      env: { ...process.env },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";

    const timer = setTimeout(() => {
      child.kill();
      finish(new Error(`Cursor 子进程超时（>${timeoutMs / 1000}s）`));
    }, timeoutMs);

    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on("data", (chunk: string) => {
      stderr += chunk;
    });

    child.on("error", (err) => {
      finish(
        new Error(
          `无法启动系统 Node 跑 Cursor SDK：${err.message}。请确认已安装 Node >= 22.13，或设置环境变量 BILIDESK_NODE`,
        ),
      );
    });

    child.on("close", (code) => {
      const line = stdout
        .split(/\r?\n/)
        .map((item) => item.trim())
        .filter(Boolean)
        .pop();
      if (line) {
        try {
          const parsed = JSON.parse(line) as WorkerResponse;
          if (parsed.ok) {
            finish(undefined, parsed.data);
            return;
          }
          finish(new Error(parsed.error || "Cursor 子进程返回失败"));
          return;
        } catch {
          finish(new Error(`Cursor 子进程输出无法解析：${line.slice(0, 200)}`));
          return;
        }
      }
      const detail = stderr.trim() || `exit=${code}`;
      finish(new Error(`Cursor 子进程异常：${detail.slice(0, 400)}`));
    });

    child.stdin?.write(`${JSON.stringify(payload)}\n`);
    child.stdin?.end();
  });
}

function requireApiKey(explicit?: string): string {
  const apiKey = resolveApiKey(explicit);
  if (apiKey) return apiKey;
  if (hasSdkAuthFile()) return "";
  throw new Error(
    "未配置 Cursor API Key。请在设置里保存 Key，或设置环境变量 CURSOR_API_KEY，或运行 npm run ai:cursor-login",
  );
}

export async function cursorChat(
  systemPrompt: string,
  userPrompt: string,
  options?: { apiKey?: string; model?: string },
): Promise<CursorChatResult> {
  try {
    const apiKey = requireApiKey(options?.apiKey);
    const modelId = (options?.model || "composer-2.5").trim() || "composer-2.5";
    const cwd = app.isPackaged
      ? path.dirname(app.getPath("exe"))
      : process.cwd();

    const data = (await runCursorWorker({
      action: "chat",
      apiKey,
      model: modelId,
      system: systemPrompt,
      user: userPrompt,
      cwd,
      storeDir: storeDir(),
    })) as CursorChatResult;

    return {
      text: String(data?.text ?? "").trim(),
      model: String(data?.model ?? modelId),
    };
  } catch (err) {
    throw toPlainCursorError(err, "Cursor 对话失败");
  }
}

export function hasCursorCredentials(apiKey?: string): boolean {
  return Boolean(resolveApiKey(apiKey)) || hasSdkAuthFile();
}

export async function listCursorModels(
  apiKey?: string,
): Promise<CursorModelOption[]> {
  try {
    const key = requireApiKey(apiKey);
    const data = (await runCursorWorker({
      action: "listModels",
      apiKey: key,
      storeDir: storeDir(),
    })) as CursorModelOption[];
    return Array.isArray(data) ? data : [];
  } catch (err) {
    throw toPlainCursorError(err, "拉取 Cursor 模型失败");
  }
}
