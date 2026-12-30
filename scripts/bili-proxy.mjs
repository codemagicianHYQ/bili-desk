import http from "node:http";
import https from "node:https";
import zlib from "node:zlib";

function upstream(url, method, headers, body) {
  return new Promise((ok, fail) => {
    const lib = url.startsWith("https:") ? https : http;
    const req = lib.request(url, { method, headers, timeout: 30000 }, ok);
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", fail);
    req.end(body);
  });
}

async function collect(stream) {
  const chunks = [];
  for await (const c of stream) chunks.push(Buffer.from(c));
  return Buffer.concat(chunks);
}

async function handleHttp(req, res) {
  const o = JSON.parse((await collect(req)).toString());
  let url = o.url;
  let method = o.method;
  let body = o.body !== undefined ? Buffer.from(o.body, "base64") : undefined;
  const cookies = [];
  let r;
  for (let hop = 0; ; hop += 1) {
    const headers = { ...o.headers, "accept-encoding": "gzip, deflate" };
    if (body) headers["content-length"] = String(body.length);
    r = await upstream(url, method, headers, body);
    cookies.push(...(r.headers["set-cookie"] ?? []));
    const st = r.statusCode ?? 0;
    if (st >= 300 && st < 400 && r.headers.location && hop < o.maxRedirects) {
      r.resume();
      url = new URL(r.headers.location, url).href;
      if (method === "POST") {
        method = "GET";
        body = undefined;
      }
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
  const headers = { ...r.headers };
  delete headers["set-cookie"];
  res.setHeader("content-type", "application/json");
  res.end(
    JSON.stringify({
      status: r.statusCode,
      statusText: r.statusMessage ?? "",
      url,
      headers,
      cookies,
      ...(o.binary
        ? { base64: data.toString("base64") }
        : { text: data.toString() }),
    }),
  );
}

async function handleMedia(req, res, path) {
  const [ref, scheme, host, ...rest] = path
    .slice("/__bili_media/".length)
    .split("/");
  const headers = {
    referer: Buffer.from(ref, "base64url").toString(),
    "user-agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0 Safari/537.36",
  };
  if (req.headers.range) headers.range = req.headers.range;
  const r = await upstream(
    `${scheme}://${host}/${rest.join("/")}`,
    req.method ?? "GET",
    headers,
  );
  const out = {};
  for (const k of [
    "content-type",
    "content-length",
    "content-range",
    "accept-ranges",
    "location",
  ]) {
    if (r.headers[k]) out[k] = String(r.headers[k]);
  }
  res.writeHead(r.statusCode ?? 502, out);
  r.pipe(res);
  res.on("close", () => r.destroy());
}

/** 开发预览和生产网页服务器共用：代发 B 站接口和媒体请求 */
export async function handleBiliProxy(req, res) {
  const path = req.url ?? "";
  if (path === "/__bili_http") {
    try {
      await handleHttp(req, res);
    } catch (err) {
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          error: `Network Error: ${String(err)}`,
          code: "ERR_NETWORK",
        }),
      );
    }
    return true;
  }
  if (path.startsWith("/__bili_media/")) {
    try {
      await handleMedia(req, res, path);
    } catch {
      res.statusCode = 502;
      res.end();
    }
    return true;
  }
  return false;
}
