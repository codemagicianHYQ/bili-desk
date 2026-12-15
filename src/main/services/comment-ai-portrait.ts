import type {
  CommentAiPortrait,
  CommentAiPortraitProgress,
  CommentAiSampleOptions,
  CommentItem,
} from "@shared/types";
import { biliApi } from "./bili-api";
import { aiService } from "./ai-service";

const cache = new Map<string, { at: number; data: CommentAiPortrait }>();
const CACHE_TTL_MS = 15 * 60 * 1000;
const DEFAULT_PAGES = 3;
const MIN_PAGES = 1;
const MAX_PAGES_CAP = 5;
const MIN_LINES = 20;
const MAX_LINES_CAP = 120;

type ProgressFn = (progress: CommentAiPortraitProgress) => void;

function clampPages(raw?: number): number {
  const n = Math.round(Number(raw ?? DEFAULT_PAGES));
  if (!Number.isFinite(n)) return DEFAULT_PAGES;
  return Math.min(MAX_PAGES_CAP, Math.max(MIN_PAGES, n));
}

function defaultLinesForPages(pages: number): number {
  return Math.min(MAX_LINES_CAP, Math.max(MIN_LINES, pages * 20));
}

function clampLines(raw: number | undefined, pages: number): number {
  const fallback = defaultLinesForPages(pages);
  const n = Math.round(Number(raw ?? fallback));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MAX_LINES_CAP, Math.max(MIN_LINES, n));
}

function resolveSample(sample?: CommentAiSampleOptions): {
  pages: number;
  maxLines: number;
} {
  const pages = clampPages(sample?.pages);
  const maxLines = clampLines(sample?.maxLines, pages);
  return { pages, maxLines };
}

function cacheKey(
  oid: string | number,
  type: number,
  pages: number,
  maxLines: number,
): string {
  return `${type}:${oid}:p${pages}:l${maxLines}`;
}

function emit(
  onProgress: ProgressFn | undefined,
  progress: CommentAiPortraitProgress,
) {
  onProgress?.(progress);
}

function flattenCommentLines(items: CommentItem[], maxLines: number): string[] {
  const lines: string[] = [];
  for (const item of items) {
    const name = item.member?.name || String(item.mid);
    const text = (item.content || "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const like = item.like > 0 ? ` (赞${item.like})` : "";
    lines.push(`@${name}${like}: ${text.slice(0, 160)}`);
    for (const reply of item.replies?.slice(0, 1) ?? []) {
      const rText = (reply.content || "").replace(/\s+/g, " ").trim();
      if (!rText) continue;
      const rName = reply.member?.name || String(reply.mid);
      lines.push(`  ↳ @${rName}: ${rText.slice(0, 100)}`);
    }
    if (lines.length >= maxLines) break;
  }
  return lines.slice(0, maxLines);
}

function asStringArray(value: unknown, max = 8): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item ?? "").trim())
    .filter(Boolean)
    .slice(0, max);
}

function parsePortrait(
  raw: string,
  sampleCount: number,
  samplePages: number,
): CommentAiPortrait {
  const jsonText = raw.match(/\{[\s\S]*\}/)?.[0] ?? "";
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(jsonText || "null") as Record<string, unknown>;
  } catch {
    parsed = {};
  }

  const overview = String(parsed.overview ?? "").trim();
  const topics = asStringArray(parsed.topics, 8);
  const keyPoints = asStringArray(parsed.keyPoints ?? parsed.key_points, 8);
  const notable = asStringArray(parsed.notable, 6);
  const sentiment = String(parsed.sentiment ?? "").trim() || "中性偏讨论";

  if (!overview && topics.length === 0 && keyPoints.length === 0) {
    const fallback = raw
      .replace(/```[\s\S]*?```/g, "")
      .trim()
      .slice(0, 400);
    return {
      overview: fallback || "暂未能生成有效画像，请稍后重试。",
      topics: [],
      keyPoints: [],
      sentiment,
      notable: [],
      sampleCount,
      samplePages,
    };
  }

  return {
    overview: overview || "评论区话题较分散，见下方要点。",
    topics,
    keyPoints,
    sentiment,
    notable,
    sampleCount,
    samplePages,
  };
}

async function collectHotComments(
  oid: string | number,
  type: number,
  pages: number,
  maxLines: number,
  onProgress?: ProgressFn,
): Promise<CommentItem[]> {
  const all: CommentItem[] = [];
  let offset = "";
  for (let page = 1; page <= pages; page++) {
    const pagePercent = Math.round(8 + (page / pages) * 32);
    emit(onProgress, {
      percent: pagePercent,
      stage: "sample",
      message: `正在采样热评（第 ${page}/${pages} 页）…`,
      sampled: all.length,
    });

    const result = await biliApi.getTargetComments(
      String(oid),
      type,
      page,
      0,
      offset,
    );
    all.push(...(result.comments ?? []));
    emit(onProgress, {
      percent: Math.min(40, pagePercent + 4),
      stage: "sample",
      message: `已采样 ${all.length} 条热评`,
      sampled: all.length,
    });

    if (!result.hasMore || all.length >= maxLines) break;
    offset = result.nextOffset || "";
    if (!offset && page > 1) break;
  }
  return all;
}

export async function buildCommentAiPortrait(
  input: {
    oid: string | number;
    type?: number;
    title?: string;
    sample?: CommentAiSampleOptions;
  },
  onProgress?: ProgressFn,
): Promise<CommentAiPortrait> {
  const type = Number(input.type ?? 1) || 1;
  const oid = input.oid;
  const { pages, maxLines } = resolveSample(input.sample);
  const key = cacheKey(oid, type, pages, maxLines);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    emit(onProgress, {
      percent: 100,
      stage: "cache",
      message: "命中缓存，直接展示",
    });
    return hit.data;
  }

  if (!aiService.isReady()) {
    emit(onProgress, {
      percent: 0,
      stage: "error",
      message: "AI 尚未就绪",
    });
    throw new Error(
      "AI 尚未就绪：设置里选「Cursor（试跑）」并填写 Key，或设置 CURSOR_API_KEY，或运行 npm run ai:cursor-login；有第三方 Key 后也可改选 DeepSeek 等",
    );
  }

  emit(onProgress, {
    percent: 5,
    stage: "sample",
    message: `准备采样：最多 ${pages} 页 / 约 ${maxLines} 条…`,
  });

  const comments = await collectHotComments(
    oid,
    type,
    pages,
    maxLines,
    onProgress,
  );
  const lines = flattenCommentLines(comments, maxLines);
  if (lines.length === 0) {
    const empty: CommentAiPortrait = {
      overview: "当前评论区几乎没有可读文本，暂无法生成画像。",
      topics: [],
      keyPoints: [],
      sentiment: "无数据",
      notable: [],
      sampleCount: 0,
      samplePages: pages,
    };
    cache.set(key, { at: Date.now(), data: empty });
    emit(onProgress, {
      percent: 100,
      stage: "done",
      message: "无可用评论",
      sampled: 0,
    });
    return empty;
  }

  emit(onProgress, {
    percent: 45,
    stage: "analyze",
    message: `采样完成（${lines.length} 条 / ${pages} 页），正在调用 AI…`,
    sampled: lines.length,
  });

  let analyzePercent = 45;
  const heartbeat = setInterval(() => {
    analyzePercent = Math.min(88, analyzePercent + 3);
    emit(onProgress, {
      percent: analyzePercent,
      stage: "analyze",
      message: `AI 分析中…（${lines.length} 条 / ${pages} 页）`,
      sampled: lines.length,
    });
  }, 1500);

  try {
    const system = [
      "你是 B 站评论区分析助手。根据采样评论，输出「评论区画像」。",
      "只输出一个 JSON 对象，不要 markdown，不要解释。",
      "字段：overview(string 2-4句总览)、topics(string[] 3-6个讨论主题)、keyPoints(string[] 3-6条关键信息/共识)、sentiment(string 一句话情绪倾向)、notable(string[] 0-4条值得注意的观点或槽点)。",
      "用简体中文。不要编造评论里没有的事实。",
    ].join("\n");

    const user = [
      input.title ? `内容标题：${input.title}` : "",
      `评论采样（按热度，${pages} 页，共 ${lines.length} 条）：`,
      lines.join("\n"),
    ]
      .filter(Boolean)
      .join("\n");

    const reply = await aiService.chat(system, user);
    clearInterval(heartbeat);

    emit(onProgress, {
      percent: 95,
      stage: "analyze",
      message: "正在整理结果…",
      sampled: lines.length,
    });

    const data = parsePortrait(reply, lines.length, pages);
    cache.set(key, { at: Date.now(), data });
    emit(onProgress, {
      percent: 100,
      stage: "done",
      message: "画像生成完成",
      sampled: lines.length,
    });
    return data;
  } catch (err) {
    clearInterval(heartbeat);
    emit(onProgress, {
      percent: analyzePercent,
      stage: "error",
      message: err instanceof Error ? err.message : "生成失败",
      sampled: lines.length,
    });
    throw err;
  }
}
