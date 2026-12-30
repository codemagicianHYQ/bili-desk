import { fromBase64, toBase64 } from "../native";

const enc = new TextEncoder();
const dec = new TextDecoder();

class MobileBuffer extends Uint8Array {
  toString(encoding = "utf8"): string {
    const e = encoding.toLowerCase();
    if (e === "base64") return toBase64(this);
    if (e === "hex")
      return Array.from(this, (b) => b.toString(16).padStart(2, "0")).join("");
    return dec.decode(this);
  }
}

function wrap(bytes: Uint8Array): MobileBuffer {
  const out = new MobileBuffer(bytes.length);
  out.set(bytes);
  return out;
}

export const Buffer = {
  from(
    input: string | ArrayBuffer | ArrayBufferView | number[],
    encoding = "utf8",
  ): MobileBuffer {
    if (typeof input === "string") {
      return wrap(
        encoding === "base64" ? fromBase64(input) : enc.encode(input),
      );
    }
    if (ArrayBuffer.isView(input)) {
      return wrap(
        new Uint8Array(input.buffer, input.byteOffset, input.byteLength),
      );
    }
    return wrap(new Uint8Array(input as ArrayBuffer));
  },
  isBuffer: (v: unknown) => v instanceof MobileBuffer,
  byteLength: (s: string) => enc.encode(s).length,
  alloc: (n: number) => new MobileBuffer(n),
};

const flushers: Array<() => void> = [];
export function flushAll(): void {
  for (const fn of flushers) {
    try {
      fn();
    } catch (err) {
      console.error(err);
    }
  }
}

export const process = {
  env: {} as Record<string, string | undefined>,
  platform:
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("bili-web")
      ? "linux"
      : "android",
  versions: {},
  cwd: () => "/",
  nextTick: (fn: (...a: unknown[]) => void, ...a: unknown[]) =>
    queueMicrotask(() => fn(...a)),
  on(event: string, fn: () => void) {
    if (event === "exit") flushers.push(fn);
    return process;
  },
};

export function setImmediate(fn: (...a: unknown[]) => void, ...a: unknown[]) {
  return setTimeout(fn, 0, ...a);
}
