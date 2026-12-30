import { files, native, persist } from "../native";

export interface PendingDownload {
  url: string;
  headers: Record<string, string>;
}

const fs = {
  existsSync: (p: string) => files.has(p) || [...files.keys()].some((k) => k.startsWith(`${p}/`)),
  mkdirSync: () => undefined,
  readFileSync(p: string) {
    const v = files.get(p);
    if (v === undefined) throw new Error(`ENOENT: ${p}`);
    return v;
  },
  writeFileSync(p: string, data: string) {
    // 临时文件只留在内存，rename 时再落盘
    if (p.endsWith(".tmp")) files.set(p, String(data));
    else persist(p, String(data));
  },
  renameSync(from: string, to: string) {
    const v = fs.readFileSync(from);
    if (from.endsWith(".tmp")) files.delete(from);
    else persist(from, undefined);
    persist(to, v);
  },
  createWriteStream: (dest: string) => ({ dest }),
};

export const { createWriteStream, existsSync, readFileSync, writeFileSync } = fs;
export default fs;

export async function pipeline(src: PendingDownload, out: { dest: string }): Promise<void> {
  void native.toast({ text: "开始下载视频，请稍候" });
  const { path } = await native.download({ url: src.url, headers: src.headers, name: out.dest });
  void native.toast({ text: `已保存到 ${path}` });
}

export const path = {
  join: (...parts: string[]) => parts.join("/").replace(/\/+/g, "/"),
  dirname: (p: string) => p.slice(0, p.lastIndexOf("/")) || "/",
  basename: (p: string) => p.slice(p.lastIndexOf("/") + 1),
};
