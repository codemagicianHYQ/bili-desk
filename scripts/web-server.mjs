import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleBiliProxy } from "./bili-proxy.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist", "web");
const port = Number(process.env.BILILOFT_WEB_PORT || 15176);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".map": "application/json",
};

function sendFile(res, file) {
  const ext = path.extname(file).toLowerCase();
  res.writeHead(200, {
    "content-type": MIME[ext] || "application/octet-stream",
  });
  fs.createReadStream(file).pipe(res);
}

if (!fs.existsSync(path.join(dist, "index.html"))) {
  console.error("请先运行 npm run web:build");
  process.exit(1);
}

const server = http.createServer(async (req, res) => {
  if (await handleBiliProxy(req, res)) return;
  const url = decodeURIComponent((req.url || "/").split("?")[0]);
  const rel = url === "/" ? "/index.html" : url;
  const file = path.normalize(path.join(dist, rel));
  if (!file.startsWith(dist)) {
    res.statusCode = 403;
    res.end();
    return;
  }
  if (fs.existsSync(file) && fs.statSync(file).isFile()) {
    sendFile(res, file);
    return;
  }
  sendFile(res, path.join(dist, "index.html"));
});

server.listen(port, "127.0.0.1", () => {
  console.log(`BiliLoft 网页版: http://127.0.0.1:${port}/`);
});
