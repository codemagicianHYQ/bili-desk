/**
 * 在系统 Node（>=22.13）里跑 @cursor/sdk，避免 Electron 内嵌 Node 加载 SDK 时整进程闪退。
 *
 * 用法：stdin 一行 JSON，stdout 一行 JSON
 *   { "action": "chat", "apiKey": "...", "model": "composer-2.5", "system": "...", "user": "...", "cwd": "...", "storeDir": "..." }
 *   { "action": "listModels", "apiKey": "...", "storeDir": "..." }
 */
import fs from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";

const workerDir = path.dirname(fileURLToPath(import.meta.url));
let cursorSdkPromise;

function sdkPackageRoots() {
  return [
    workerDir,
    path.join(workerDir, "..", "resources", "cursor-ai"),
    path.join(workerDir, "..", "app.asar.unpacked"),
    process.cwd(),
    path.join(process.cwd(), "resources", "cursor-ai"),
  ];
}

function resolveSdkEntry(root) {
  const pkgPath = path.join(
    root,
    "node_modules",
    "@cursor",
    "sdk",
    "package.json",
  );
  if (!fs.existsSync(pkgPath)) return "";
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const exported = pkg.exports?.["."];
  const relative =
    (exported &&
      typeof exported === "object" &&
      (exported.import || exported.default)) ||
    pkg.module ||
    "dist/esm/index.js";
  const entry = path.join(path.dirname(pkgPath), relative);
  return fs.existsSync(entry) ? entry : "";
}

async function loadCursorSdk() {
  if (!cursorSdkPromise) {
    cursorSdkPromise = (async () => {
      try {
        return await import("@cursor/sdk");
      } catch (firstError) {
        for (const root of sdkPackageRoots()) {
          const entry = resolveSdkEntry(root);
          if (!entry) continue;
          return import(pathToFileURL(entry).href);
        }
        const detail =
          firstError instanceof Error ? firstError.message : String(firstError);
        throw new Error(`找不到 @cursor/sdk（${detail}）`);
      }
    })();
  }
  return cursorSdkPromise;
}

function reply(payload) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

function fail(message) {
  reply({ ok: false, error: String(message || "unknown error") });
  process.exitCode = 1;
}

async function readRequest() {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of rl) {
    const text = String(line || "").trim();
    if (!text) continue;
    return JSON.parse(text);
  }
  throw new Error("未收到请求 JSON");
}

async function ensureStore(storeDir) {
  const { Cursor, JsonlLocalAgentStore } = await loadCursorSdk();
  const root = storeDir || path.join(process.cwd(), ".cursor-sdk-store");
  fs.mkdirSync(root, { recursive: true });
  const store = new JsonlLocalAgentStore(root);
  Cursor.configure({ local: { store } });
  return { Cursor, store };
}

async function runChat(req, store) {
  const { Agent } = await loadCursorSdk();
  const apiKey = String(req.apiKey || "").trim();
  const modelId = String(req.model || "composer-2.5").trim() || "composer-2.5";
  const cwd = String(req.cwd || process.cwd());
  const system = String(req.system || "");
  const user = String(req.user || "");

  const message = [
    "你是 bili-desk 内的文本助手。只根据用户给出的材料回答，不要读写仓库、不要执行命令。",
    "若要求 JSON，只输出 JSON 对象本身，不要 markdown 代码围栏。",
    "",
    "【系统要求】",
    system,
    "",
    "【用户输入】",
    user,
  ].join("\n");

  const result = await Agent.prompt(message, {
    ...(apiKey ? { apiKey } : {}),
    model: { id: modelId },
    local: { cwd, store },
    tools: [],
  });

  if (result.status === "error") {
    throw new Error(result.error?.message || "Cursor Agent 运行失败");
  }
  const text = String(result.result ?? "").trim();
  if (!text) throw new Error("Cursor Agent 返回为空");
  return { text, model: modelId };
}

async function runListModels(req) {
  const { Cursor } = await ensureStore(req.storeDir);
  const apiKey = String(req.apiKey || "").trim();
  const models = await Cursor.models.list(apiKey ? { apiKey } : undefined);
  return (models ?? [])
    .map((item) => ({
      id: String(item.id ?? "").trim(),
      displayName: String(item.displayName || item.id || "").trim(),
      description: item.description?.trim() || undefined,
    }))
    .filter((item) => item.id)
    .sort((a, b) => a.displayName.localeCompare(b.displayName, "en"));
}

async function main() {
  const req = await readRequest();
  const action = String(req.action || "");

  if (action === "listModels") {
    if (!String(req.apiKey || "").trim() && !process.env.CURSOR_API_KEY) {
      // 仍尝试：可能有 ~/.cursor/sdk/auth.json
    }
    const models = await runListModels(req);
    reply({ ok: true, data: models });
    return;
  }

  if (action === "chat") {
    const { store } = await ensureStore(req.storeDir);
    const data = await runChat(req, store);
    reply({ ok: true, data });
    return;
  }

  throw new Error(`未知 action: ${action}`);
}

main().catch((err) => {
  const message =
    err instanceof Error
      ? [
          err.message,
          err.code && `code=${err.code}`,
          err.operation && `op=${err.operation}`,
        ]
          .filter(Boolean)
          .join(" · ")
      : String(err);
  fail(message);
});
