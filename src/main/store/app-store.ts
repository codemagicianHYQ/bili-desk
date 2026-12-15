import { app } from "electron";
import Store from "electron-store";
import type {
  AbnormalFollowingRecord,
  AiConfig,
  CollectionGroupMap,
  InvalidCollectionRecord,
  InvalidVideoRecord,
  Theme,
  ToViewItem,
  UpActivityRecord,
  UpVideoSpecial,
  UserInfo,
} from "@shared/types";

interface StoreSchema {
  theme: Theme;
  /** 液态玻璃：启动时就要开透明窗 + Acrylic，不能等渲染进程 */
  windowGlass: boolean;
  /** 与渲染进程 themePreset 同步，避免只改 localStorage 导致启动未开透明 */
  themePreset: string;
  cookies: {
    SESSDATA: string;
    bili_jct: string;
    DedeUserID: string;
    DedeUserID__ckMd5: string;
    buvid3: string;
  };
  user: UserInfo | null;
  ai: AiConfig;
  refreshToken: string;
  accessToken: string;
  /** TV 扫码登录令牌到期时间（毫秒时间戳），0 表示未知 */
  tokenExpiresAt: number;
  localDb: unknown;
  /** 官方稍后再看满员后溢出到本机的列表 */
  localToView: ToViewItem[];
  /** 失效视频归档（收藏 / 稍后再看） */
  invalidVideos: InvalidVideoRecord[];
  /** 关注里被封 / 注销的 UP */
  abnormalFollowings: AbnormalFollowingRecord[];
  /** 仍有效时缓存标题/UP，失效后用来还原展示 */
  videoMetaCache: Record<
    string,
    {
      title: string;
      cover: string;
      upperMid: number;
      upperName: string;
      updatedAt: number;
    }
  >;
  lastIntegrityScanAt: number;
  /** 关注 UP 活跃度（最新稿件 / 动态时间） */
  upActivityCache: UpActivityRecord[];
  lastUpActivityScanAt: number;
  /** 合集 AI / 规则整理结果，key 见 collectionGroupKey */
  collectionGroups: CollectionGroupMap;
  /** 合集分类用的视频标题 / 标签缓存，避免重整时重复抓取 */
  collectionSamples: Record<
    string,
    { titles: string[]; bvids: string[]; tags?: string[]; at: number }
  >;
  /** 仍有效时缓存合集名 / UP，失效后用来还原展示 */
  collectionMetaCache: Record<
    string,
    {
      title: string;
      cover: string;
      description: string;
      ownerMid: number;
      ownerName: string;
      ownerFace: string;
      total: number;
      updatedAt: number;
    }
  >;
  invalidCollections: InvalidCollectionRecord[];
  lastInvalidCollectionScanAt: number;
  /** 关注分类用的 UP 近期稿件标题缓存，key 为 mid */
  upTitleCache: Record<string, { titles: string[]; at: number }>;
  /** 投稿筛选（充电专属等）。arc/search 被限流时备用列表没有这项，用上次确认的结果 */
  upVideoSpecials: Record<string, UpVideoSpecial[]>;
  /** 稿件是否充电专属。空串表示已经确认不是 */
  chargeVideoBadges: Record<string, { v: string; at: number }>;
  /** 每位 UP 的分类结果；浅层整理直接沿用，深度整理重新判断 */
  upClassifyCache: Record<string, UpClassifyCacheEntry>;
  /** 进行中的深度整理；中断后再跑会跳过这次已经判断过的 UP */
  upClassifyDeepRun: { startedAt: number; version: string } | null;
  /** 关注 UP 画像：多标签领域，供领域图读取 */
  upPortraits: {
    updatedAt: number;
    titledCount: number;
    items: Array<{
      mid: number;
      uname: string;
      face: string;
      tags: Array<{ l1: string; l2: string; score: number }>;
      headline: string;
      updatedAt: number;
    }>;
  };
}

export interface UpClassifyCacheEntry {
  /** 空串表示没有线索，留在未分组 */
  l1: string;
  l2: string;
  source: "rule" | "ai" | "rule-weak" | "none";
  confidence: number;
  at: number;
  /** 判断时的规则指纹 */
  version: string;
  /** 判断时有没有可用的 AI；没 AI 时的低把握结果，配上 AI 后浅层整理会重判 */
  aiTried: boolean;
}

const defaults: StoreSchema = {
  theme: "dark",
  windowGlass: false,
  themePreset: "rose",
  cookies: {
    SESSDATA: "",
    bili_jct: "",
    DedeUserID: "",
    DedeUserID__ckMd5: "",
    buvid3: "",
  },
  user: null,
  refreshToken: "",
  accessToken: "",
  tokenExpiresAt: 0,
  localDb: null,
  ai: {
    /** 默认 Cursor 试跑；正式 Key 以后可在设置里改 DeepSeek 等 */
    provider: "cursor",
    baseUrl: "cursor://sdk",
    apiKey: "",
    model: "composer-2.5",
  },
  localToView: [],
  invalidVideos: [],
  abnormalFollowings: [],
  videoMetaCache: {},
  lastIntegrityScanAt: 0,
  upActivityCache: [],
  lastUpActivityScanAt: 0,
  collectionGroups: {},
  collectionSamples: {},
  collectionMetaCache: {},
  invalidCollections: [],
  lastInvalidCollectionScanAt: 0,
  upTitleCache: {},
  upVideoSpecials: {},
  chargeVideoBadges: {},
  upClassifyCache: {},
  upClassifyDeepRun: null,
  upPortraits: { updatedAt: 0, titledCount: 0, items: [] },
};

const diskStore = new Store<StoreSchema>({
  name: "bilidesk-config",
  defaults,
});

/**
 * electron-store 每次 get 都同步读 + 解析整个配置文件（几 MB），每次 set 还要整份重写，
 * 后台任务频繁读写时会卡住主进程。这里改成内存为准、合并延迟落盘。
 * get / set 都做深拷贝，保持和 electron-store 一样「拿到的是副本」的语义。
 */
const memory = diskStore.store as unknown as Record<string, unknown>;
const FLUSH_DELAY_MS = 3000;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let dirty = false;

function cloneValue<T>(value: T): T {
  return value === undefined || value === null || typeof value !== "object"
    ? value
    : structuredClone(value);
}

export function flushAppStore(): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (!dirty) return;
  dirty = false;
  diskStore.store = memory as unknown as StoreSchema;
}

function scheduleFlush(): void {
  dirty = true;
  if (flushTimer) return;
  flushTimer = setTimeout(flushAppStore, FLUSH_DELAY_MS);
}

/** 杀进程也丢不起的数据：写完立刻落盘，不走 3 秒延迟 */
const CRITICAL_FLUSH_KEYS = new Set([
  "localToView",
  "collectionGroups",
  "invalidCollections",
  "invalidVideos",
  "abnormalFollowings",
  "upActivityCache",
  "cookies",
  "accessToken",
  "refreshToken",
  "tokenExpiresAt",
  "favClassifyRun",
  "organizeSkipAids",
]);

interface CachedAppStore {
  get<K extends keyof StoreSchema>(key: K): StoreSchema[K];
  set<K extends keyof StoreSchema>(key: K, value: StoreSchema[K]): void;
  set(key: string, value: unknown): void;
  /** 立刻落盘；关键路径可显式调用，未列入 CRITICAL 的 key 也可用 */
  setImmediate(key: string, value: unknown): void;
}

export const appStore: CachedAppStore = {
  get(key: string) {
    return cloneValue(memory[key]) as never;
  },
  set(key: string, value: unknown) {
    memory[key] = cloneValue(value);
    if (CRITICAL_FLUSH_KEYS.has(key)) {
      dirty = true;
      flushAppStore();
      return;
    }
    scheduleFlush();
  },
  setImmediate(key: string, value: unknown) {
    memory[key] = cloneValue(value);
    dirty = true;
    flushAppStore();
  },
};

app.on("will-quit", flushAppStore);
process.on("exit", flushAppStore);

export function getCookieString(): string {
  const c = appStore.get("cookies");
  const parts: string[] = [];
  if (c.SESSDATA) parts.push(`SESSDATA=${c.SESSDATA}`);
  if (c.bili_jct) parts.push(`bili_jct=${c.bili_jct}`);
  if (c.DedeUserID) parts.push(`DedeUserID=${c.DedeUserID}`);
  if (c.DedeUserID__ckMd5)
    parts.push(`DedeUserID__ckMd5=${c.DedeUserID__ckMd5}`);
  if (c.buvid3) parts.push(`buvid3=${c.buvid3}`);
  return parts.join("; ");
}

export function setCookies(cookies: Partial<StoreSchema["cookies"]>): void {
  appStore.set("cookies", { ...appStore.get("cookies"), ...cookies });
}

export function clearAuth(): void {
  appStore.set("cookies", defaults.cookies);
  appStore.set("user", null);
  appStore.set("refreshToken", "");
  appStore.set("accessToken", "");
  appStore.set("tokenExpiresAt", 0);
}

export function isLoggedIn(): boolean {
  return Boolean(appStore.get("cookies").SESSDATA);
}
