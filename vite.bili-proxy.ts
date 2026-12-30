import { resolve } from "path";
import type { Plugin } from "vite";
import { handleBiliProxy } from "./scripts/bili-proxy.mjs";

const runtime = resolve("src/mobile-runtime");
const shim = (name: string) => resolve(runtime, "shims", `${name}.ts`);
const norm = (p: string) => p.replace(/\\/g, "/").toLowerCase();
const mainDir = norm(resolve("src/main"));
const preloadDir = norm(resolve("src/preload"));

const BUILTINS: Record<string, string> = {
  electron: "electron",
  "electron-store": "electron-store",
  axios: "axios",
  crypto: "crypto",
  fs: "fs",
  "stream/promises": "fs",
  path: "path",
};
const REPLACED: Record<string, string> = {
  [`${mainDir}/window`]: "window",
  [`${mainDir}/services/media-proxy`]: "media-proxy",
  [`${mainDir}/services/cursor-ai`]: "cursor-ai",
  [`${mainDir}/services/aicu-api`]: "aicu-api",
};

/** 让桌面端主进程的业务代码在浏览器 / WebView 里运行：替换 Node / Electron 依赖 */
export function mainInWebView(): Plugin {
  return {
    name: "bili-main-in-webview",
    enforce: "pre",
    resolveId(source, importer) {
      if (!importer) return null;
      const from = norm(importer.split("?")[0]);
      if (!from.startsWith(mainDir) && !from.startsWith(preloadDir))
        return null;
      const builtin = BUILTINS[source.replace(/^node:/, "")];
      if (builtin) return shim(builtin);
      if (source.startsWith(".")) {
        const target = norm(resolve(importer, "..", source)).replace(
          /\.ts$/,
          "",
        );
        if (REPLACED[target]) return shim(REPLACED[target]);
      }
      return null;
    },
    transform(code, id) {
      const file = norm(id.split("?")[0]);
      if (file.startsWith(mainDir) || file.startsWith(preloadDir)) {
        const g = JSON.stringify(shim("globals").replace(/\\/g, "/"));
        return {
          code: `import { Buffer, process, setImmediate } from ${g};\n${code}`,
          map: null,
        };
      }
      return null;
    },
  };
}

/** 去掉桌面专属的 Cursor 默认迁移逻辑 */
export function patchAiService(): Plugin {
  return {
    name: "bili-browser-ai",
    enforce: "pre",
    transform(code, id) {
      const file = norm(id.split("?")[0]);
      if (file.endsWith("/src/main/services/ai-service.ts")) {
        return code.replace(
          "if (looksLikeUnsetDeepseek) {",
          "if (false && looksLikeUnsetDeepseek) {",
        );
      }
      if (file.endsWith("/src/shared/ai-providers.ts")) {
        return code.replace(/\{\s*id: "cursor",[\s\S]*?\r?\n  \},/, "");
      }
      return null;
    },
  };
}

export function biliProxyPlugin(): Plugin {
  return {
    name: "bili-browser-proxy",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (await handleBiliProxy(req, res)) return;
        next();
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (await handleBiliProxy(req, res)) return;
        next();
      });
    },
  };
}
