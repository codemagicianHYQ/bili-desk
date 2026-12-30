import axios, { AxiosError, AxiosHeaders, CanceledError, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import { fromBase64, native, toBase64 } from "../native";
import { Buffer } from "./globals";
import { unwrapMediaUrl } from "./media-proxy";

export * from "axios";

function flatten(headers: AxiosHeaders): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(AxiosHeaders.from(headers).toJSON())) {
    if (v === undefined || v === null || v === false || v === "") continue;
    out[k] = Array.isArray(v) ? v.join(", ") : String(v);
  }
  return out;
}

function dropHeader(h: Record<string, string>, name: string) {
  for (const k of Object.keys(h)) if (k.toLowerCase() === name) delete h[k];
}

async function encodeBody(data: unknown, headers: Record<string, string>): Promise<string | undefined> {
  if (data === undefined || data === null) return undefined;
  if (typeof data === "string") return toBase64(new TextEncoder().encode(data));
  if (data instanceof URLSearchParams) return toBase64(new TextEncoder().encode(data.toString()));
  if (data instanceof FormData || data instanceof Blob) {
    const r = new Response(data);
    const type = r.headers.get("content-type");
    if (type) {
      dropHeader(headers, "content-type");
      headers["Content-Type"] = type;
    }
    return toBase64(new Uint8Array(await r.arrayBuffer()));
  }
  if (data instanceof ArrayBuffer) return toBase64(new Uint8Array(data));
  if (ArrayBuffer.isView(data)) return toBase64(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  return toBase64(new TextEncoder().encode(JSON.stringify(data)));
}

async function adapter(config: InternalAxiosRequestConfig): Promise<AxiosResponse> {
  const url = axios.getUri(config);
  const method = (config.method || "get").toUpperCase();
  const headers = flatten(config.headers);
  if (config.responseType === "stream") {
    dropHeader(headers, "cookie");
    dropHeader(headers, "origin");
    return {
      data: { url: unwrapMediaUrl(url), headers },
      status: 200,
      statusText: "OK",
      headers: new AxiosHeaders(),
      config,
    };
  }
  if (config.signal?.aborted) throw new CanceledError(undefined, config as any);
  let body = await encodeBody(config.data, headers);
  if (body === undefined && (method === "POST" || method === "PUT" || method === "PATCH")) body = "";
  const binary = config.responseType === "arraybuffer";
  const timeout = config.timeout && config.timeout > 0 ? config.timeout : 30000;
  let res;
  try {
    res = await native.request({
      url,
      method,
      headers,
      body,
      timeout,
      maxRedirects: config.maxRedirects ?? 10,
      binary,
      limit: config.maxContentLength && config.maxContentLength > 0 ? config.maxContentLength : 0,
    });
  } catch (err: any) {
    const code = err?.code === "ECONNABORTED" ? AxiosError.ECONNABORTED : AxiosError.ERR_NETWORK;
    const message = code === AxiosError.ECONNABORTED ? `timeout of ${timeout}ms exceeded` : String(err?.message || "Network Error");
    throw new AxiosError(message, code, config);
  }
  const resHeaders = new AxiosHeaders(res.headers);
  if (res.cookies?.length) resHeaders.set("set-cookie", res.cookies);
  const response: AxiosResponse = {
    data: binary ? Buffer.from(fromBase64(res.base64 ?? "")) : (res.text ?? ""),
    status: res.status,
    statusText: res.statusText,
    headers: resHeaders,
    config,
    request: { res: { responseUrl: res.url }, responseURL: res.url },
  };
  const validate = config.validateStatus;
  if (validate && !validate(res.status)) {
    throw new AxiosError(
      `Request failed with status code ${res.status}`,
      res.status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST,
      config,
      response.request,
      response,
    );
  }
  return response;
}

axios.defaults.adapter = adapter;
export default axios;
