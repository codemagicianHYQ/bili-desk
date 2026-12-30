import { resolve } from "path";
import http from "http";
import https from "https";
import zlib from "zlib";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";

const projectRoot = resolve(".");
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

/** 让桌面端主进程的业务代码在 WebView 里运行：替换 Node / Electron 依赖 */
function mainInWebView(): Plugin {
  return {
    name: "bili-main-in-webview",
    enforce: "pre",
    resolveId(source, importer) {
      if (!importer) return null;
      const from = norm(importer.split("?")[0]);
      if (!from.startsWith(mainDir) && !from.startsWith(preloadDir)) return null;
      const builtin = BUILTINS[source.replace(/^node:/, "")];
      if (builtin) return shim(builtin);
      if (source.startsWith(".")) {
        const target = norm(resolve(importer, "..", source)).replace(/\.ts$/, "");
        if (REPLACED[target]) return shim(REPLACED[target]);
      }
      return null;
    },
    transform(code, id) {
      const file = norm(id.split("?")[0]);
      if (file.startsWith(mainDir) || file.startsWith(preloadDir)) {
        const g = JSON.stringify(shim("globals").replace(/\\/g, "/"));
        return { code: `import { Buffer, process, setImmediate } from ${g};\n${code}`, map: null };
      }
      return null;
    },
  };
}

/** 去掉桌面专属的 Cursor 默认迁移逻辑 */
function patchAiService(): Plugin {
  return {
    name: "bili-mobile-ai",
    enforce: "pre",
    transform(code, id) {
      const file = norm(id.split("?")[0]);
      if (file.endsWith("/src/main/services/ai-service.ts")) {
        return code.replace("if (looksLikeUnsetDeepseek) {", "if (false && looksLikeUnsetDeepseek) {");
      }
      if (file.endsWith("/src/shared/ai-providers.ts")) {
        return code.replace(/\{\s*id: "cursor",[\s\S]*?\r?\n  \},/, "");
      }
      return null;
    },
  };
}

function upstream(url: string, method: string, headers: Record<string, string>, body?: Buffer): Promise<http.IncomingMessage> {
  return new Promise((ok, fail) => {
    const lib = url.startsWith("https:") ? https : http;
    const req = lib.request(url, { method, headers, timeout: 30000 }, ok);
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", fail);
    req.end(body);
  });
}

async function collect(stream: NodeJS.ReadableStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(Buffer.from(c));
  return Buffer.concat(chunks);
}

/** 仅开发预览使用，模拟安卓原生网络层 */
function devBridge(): Plugin {
  return {
    name: "bili-mobile-dev-bridge",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url ?? "";
        if (path === "/__bili_http") {
          try {
            const o = JSON.parse((await collect(req)).toString());
            let url: string = o.url;
            let method: string = o.method;
            let body = o.body !== undefined ? Buffer.from(o.body, "base64") : undefined;
            const cookies: string[] = [];
            let r!: http.IncomingMessage;
            for (let hop = 0; ; hop += 1) {
              const headers: Record<string, string> = { ...o.headers, "accept-encoding": "gzip, deflate" };
              if (body) headers["content-length"] = String(body.length);
              r = await upstream(url, method, headers, body);
              cookies.push(...(r.headers["set-cookie"] ?? []));
              const st = r.statusCode ?? 0;
              if (st >= 300 && st < 400 && r.headers.location && hop < o.maxRedirects) {
                r.resume();
                url = new URL(r.headers.location, url).href;
                if (method === "POST") [method, body] = ["GET", undefined];
                continue;
              }
              break;
            }
            let data = await collect(r);
            const enc = r.headers["content-encoding"];
            if (data.length && enc === "gzip") data = zlib.gunzipSync(data);
            else if (data.length && enc === "deflate") {
              try {
                data = zlib.inflateSync(data);
              } catch {
                data = zlib.inflateRawSync(data);
              }
            }
            const headers = { ...r.headers } as Record<string, unknown>;
            delete headers["set-cookie"];
            res.setHeader("content-type", "application/json");
            res.end(
              JSON.stringify({
                status: r.statusCode,
                statusText: r.statusMessage ?? "",
                url,
                headers,
                cookies,
                ...(o.binary ? { base64: data.toString("base64") } : { text: data.toString() }),
              }),
            );
          } catch (err) {
            res.end(JSON.stringify({ error: `Network Error: ${String(err)}`, code: "ERR_NETWORK" }));
          }
          return;
        }
        if (path.startsWith("/__bili_media/")) {
          const [ref, scheme, host, ...rest] = path.slice("/__bili_media/".length).split("/");
          try {
            const headers: Record<string, string> = {
              referer: Buffer.from(ref, "base64url").toString(),
              "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36",
            };
            if (req.headers.range) headers.range = req.headers.range;
            const r = await upstream(`${scheme}://${host}/${rest.join("/")}`, req.method ?? "GET", headers);
            const out: Record<string, string> = {};
            for (const k of ["content-type", "content-length", "content-range", "accept-ranges", "location"]) {
              if (r.headers[k]) out[k] = String(r.headers[k]);
            }
            res.writeHead(r.statusCode ?? 502, out);
            r.pipe(res);
            res.on("close", () => r.destroy());
          } catch {
            res.statusCode = 502;
            res.end();
          }
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  base: "./",
  root: resolve("src/renderer"),
  plugins: [patchAiService(), mainInWebView(), devBridge(), react()],
  optimizeDeps: { exclude: ["electron", "electron-store"], entries: ["mobile.html"] },
  cacheDir: resolve(projectRoot, "node_modules/.vite-mobile"),
  resolve: {
    alias: {
      "@": resolve("src/renderer/src"),
      "@shared": resolve("src/shared"),
      "@mobile-runtime": resolve(runtime, "index.ts"),
    },
  },
  css: {
    postcss: {
      plugins: [tailwindcss({ config: resolve(projectRoot, "tailwind.config.js") }), autoprefixer()],
    },
  },
  server: { host: "127.0.0.1", port: 15174, strictPort: true, fs: { allow: [projectRoot] } },
  build: {
    target: ["chrome87"],
    outDir: resolve(projectRoot, "dist/mobile"),
    emptyOutDir: true,
    chunkSizeWarningLimit: 6000,
    rollupOptions: { input: { index: resolve("src/renderer/mobile.html") } },
  },
});
