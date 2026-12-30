import { files, persist } from "../native";

/** 每个顶层键单独存一个文件，避免改一个小字段就重写整份配置 */
export default class Store<T extends Record<string, any>> {
  private prefix: string;
  private value: Record<string, any>;

  constructor(opts: { name?: string; defaults?: T }) {
    this.prefix = `${opts.name ?? "config"}/`;
    this.value = structuredClone(opts.defaults ?? {}) as Record<string, any>;
    for (const [k, v] of files) {
      if (!k.startsWith(this.prefix)) continue;
      try {
        this.value[k.slice(this.prefix.length)] = JSON.parse(v);
      } catch {
        console.error("[store] 配置损坏", k);
      }
    }
    this.migrateLegacyLogin();
  }

  private migrateLegacyLogin() {
    const raw = localStorage.getItem("bililoft-mobile-cookies");
    if (!raw) return;
    try {
      const old = JSON.parse(raw) as Record<string, string>;
      if (old.SESSDATA && !this.value.cookies?.SESSDATA) {
        const next = { ...this.value.cookies };
        for (const key of Object.keys(next)) if (old[key]) next[key] = old[key];
        this.value.cookies = next;
        persist(`${this.prefix}cookies`, JSON.stringify(next));
      }
      localStorage.removeItem("bililoft-mobile-cookies");
    } catch {
      // ignore
    }
  }

  get store(): T {
    return this.value as T;
  }

  set store(next: T) {
    this.value = next;
    for (const [k, v] of Object.entries(next)) {
      if (v !== undefined) persist(this.prefix + k, JSON.stringify(v));
    }
  }
}
