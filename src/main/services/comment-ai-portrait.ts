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
/** 按时间翻页，尽量拿全。单页 20 条，400 页约 8000 条主评论。 */
const MAX_PAGES = 400;
const PAGE_GAP_MS = 280;
const REPLY_FETCH_BUDGET = 600;
/** Cursor 试跑一批太长会超时；短句分批，全部评论都会送进去 */
const BATCH_LINES = 32;
const BATCH_CHARS = 2800;

type ProgressFn = (progress: CommentAiPortraitProgress) => void;

interface CollectedComments {
  comments: CommentItem[];
  pages: number;
  totalCount: number;
  truncated: boolean;
}

function cacheKey(oid: string | number, type: number): string {
  return `${type}:${oid}:all`;
}

function emit(
  onProgress: ProgressFn | undefined,
  progress: CommentAiPortraitProgress,
) {
  onProgress?.(progress);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cleanText(raw: string, max: number): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, max);
}

function flattenCommentLines(items: CommentItem[]): string[] {
  const lines: string[] = [];
  for (const item of items) {
    const name = item.member?.name || String(item.mid);
    const text = cleanText(item.content || "", 72);
    if (text) {
      const like = item.like > 0 ? ` (赞${item.like})` : "";
      lines.push(`@${name}${like}: ${text}`);
    }
    for (const reply of item.replies ?? []) {
      const rText = cleanText(reply.content || "", 56);
      if (!rText) continue;
      const rName = reply.member?.name || String(reply.mid);
      lines.push(`  ↳ @${rName}: ${rText}`);
    }
  }
  return lines;
}

function splitBatches(lines: string[]): string[][] {
  const batches: string[][] = [];
  let current: string[] = [];
  let chars = 0;
  for (const line of lines) {
    if (
      current.length > 0 &&
      (current.length >= BATCH_LINES || chars + line.length > BATCH_CHARS)
    ) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(line);
    chars += line.length + 1;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

function asStringArray(value: unknown, max = 8): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === "string") return item.trim();
      if (item && typeof item === "object") {
        const row = item as Record<string, unknown>;
        return String(
          row.name ?? row.text ?? row.topic ?? row.point ?? row.title ?? "",
        ).trim();
      }
      return String(item ?? "").trim();
    })
    .filter(Boolean)
    .slice(0, max);
}

function parsePortrait(
  raw: string,
  sampleCount: number,
  samplePages: number,
  totalCount: number,
  truncated: boolean,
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
      totalCount,
      truncated,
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
    totalCount,
    truncated,
  };
}

async function fetchCommentPage(
  oid: string | number,
  type: number,
  page: number,
  offset: string,
) {
  try {
    return await biliApi.getTargetComments(String(oid), type, page, 2, offset);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!/412|安全策略|频繁/.test(message)) throw err;
    await sleep(8000);
    return biliApi.getTargetComments(String(oid), type, page, 2, offset);
  }
}

async function fillReplies(
  oid: string | number,
  type: number,
  comments: CommentItem[],
): Promise<boolean> {
  let budget = REPLY_FETCH_BUDGET;
  let truncated = false;
  const ranked = [...comments].sort(
    (a, b) => b.rcount - a.rcount || b.like - a.like,
  );
  for (const item of ranked) {
    const loaded = item.replies?.length ?? 0;
    if (item.rcount <= loaded) continue;
    if (budget <= 0) {
      truncated = true;
      break;
    }
    const replies = [...(item.replies ?? [])];
    const seen = new Set(replies.map((reply) => reply.rpid));
    let page = 1;
    while (replies.length < item.rcount && budget > 0 && page <= 30) {
      budget -= 1;
      try {
        const result = await biliApi.getTargetCommentReplies(
          String(oid),
          type,
          item.rpid,
          page,
        );
        let added = 0;
        for (const reply of result.comments ?? []) {
          if (seen.has(reply.rpid)) continue;
          seen.add(reply.rpid);
          replies.push(reply);
          added += 1;
        }
        if (!result.hasMore || added === 0) break;
        page += 1;
        await sleep(200);
      } catch {
        truncated = true;
        break;
      }
    }
    item.replies = replies;
    if (replies.length < item.rcount) truncated = true;
  }
  return truncated;
}

async function collectAllComments(
  oid: string | number,
  type: number,
  onProgress?: ProgressFn,
): Promise<CollectedComments> {
  const all: CommentItem[] = [];
  const seen = new Set<number>();
  let offset = "";
  let pages = 0;
  let totalCount = 0;
  let truncated = false;

  for (let page = 1; page <= MAX_PAGES; page++) {
    emit(onProgress, {
      percent: Math.min(38, 6 + page),
      stage: "sample",
      message: `正在拉取评论（第 ${page} 页，已 ${all.length} 条）…`,
      sampled: all.length,
    });

    const result = await fetchCommentPage(oid, type, page, offset);
    pages = page;
    totalCount = result.acount || result.count || totalCount;
    for (const item of result.comments ?? []) {
      if (seen.has(item.rpid)) continue;
      seen.add(item.rpid);
      all.push(item);
    }

    emit(onProgress, {
      percent: Math.min(40, 8 + page),
      stage: "sample",
      message: `已拉取 ${all.length} 条主评论${totalCount ? ` / 共约 ${totalCount}` : ""}`,
      sampled: all.length,
    });

    if (!result.hasMore || (result.comments ?? []).length === 0) break;
    offset = result.nextOffset || "";
    if (!offset && page > 1) {
      truncated = true;
      break;
    }
    if (page === MAX_PAGES) truncated = true;
    await sleep(PAGE_GAP_MS);
  }

  emit(onProgress, {
    percent: 42,
    stage: "sample",
    message: `主评论 ${all.length} 条，正在补楼中楼…`,
    sampled: all.length,
  });
  const replyTruncated = await fillReplies(oid, type, all);
  return {
    comments: all,
    pages,
    totalCount,
    truncated: truncated || replyTruncated,
  };
}

const PORTRAIT_SYSTEM = [
  "你是 B 站评论区分析助手。根据评论，输出「评论区画像」。",
  "只输出一个 JSON 对象，不要 markdown，不要解释。",
  "字段：overview(string 2-4句总览)、topics(string[] 3-6个讨论主题)、keyPoints(string[] 3-6条关键信息/共识)、sentiment(string 一句话情绪倾向)、notable(string[] 0-4条值得注意的观点或槽点)。",
  "用简体中文。不要编造评论里没有的事实。评论很多时抓反复出现的观点，不要只看开头几条。",
  "topics、keyPoints、notable 必须是字符串数组，不要写成对象。",
].join("\n");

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
  const key = cacheKey(oid, type);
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
      "AI 尚未就绪：设置里选「Cursor（试跑）」并填写 Key，或设置 CURSOR_API_KEY，或运行 npm run ai:cursor-login；有第三方 Key 后也可改选其它平台",
    );
  }

  emit(onProgress, {
    percent: 4,
    stage: "sample",
    message: "准备拉取全部评论…",
  });

  const collected = await collectAllComments(oid, type, onProgress);
  const lines = flattenCommentLines(collected.comments);
  if (lines.length === 0) {
    const empty: CommentAiPortrait = {
      overview: "当前评论区几乎没有可读文本，暂无法生成画像。",
      topics: [],
      keyPoints: [],
      sentiment: "无数据",
      notable: [],
      sampleCount: 0,
      samplePages: collected.pages,
      totalCount: collected.totalCount,
      truncated: collected.truncated,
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

  const batches = splitBatches(lines);
  emit(onProgress, {
    percent: 46,
    stage: "analyze",
    message: `已拿到 ${lines.length} 条文本，正在调用 AI…`,
    sampled: lines.length,
  });

  let analyzePercent = 46;
  const heartbeat = setInterval(() => {
    analyzePercent = Math.min(90, analyzePercent + 2);
    emit(onProgress, {
      percent: analyzePercent,
      stage: "analyze",
      message: `AI 分析中…（${lines.length} 条）`,
      sampled: lines.length,
    });
  }, 1500);

  try {
    const partials: string[] = [];
    for (let index = 0; index < batches.length; index++) {
      const batch = batches[index];
      emit(onProgress, {
        percent: Math.min(88, 48 + Math.round((index / batches.length) * 36)),
        stage: "analyze",
        message:
          batches.length > 1
            ? `AI 正在看第 ${index + 1}/${batches.length} 批评论…`
            : `AI 分析中…（${lines.length} 条）`,
        sampled: lines.length,
      });
      const user = [
        input.title ? `内容标题：${input.title}` : "",
        `这是按时间拉取的评论，共 ${lines.length} 条文本。本批 ${batch.length} 条${batches.length > 1 ? `（第 ${index + 1}/${batches.length} 批）` : ""}：`,
        batch.join("\n"),
      ]
        .filter(Boolean)
        .join("\n");
      partials.push(await aiService.chat(PORTRAIT_SYSTEM, user));
    }

    let reply = partials[0] ?? "";
    if (partials.length > 1) {
      emit(onProgress, {
        percent: 90,
        stage: "analyze",
        message: "正在合并各批评论的结论…",
        sampled: lines.length,
      });
      reply = await aiService.chat(
        PORTRAIT_SYSTEM,
        [
          input.title ? `内容标题：${input.title}` : "",
          `下面是同一评论区 ${partials.length} 批分析的 JSON。请合并成一份总画像，不要编造各批里没有的事实。`,
          partials.join("\n\n"),
        ]
          .filter(Boolean)
          .join("\n"),
      );
    }
    clearInterval(heartbeat);

    emit(onProgress, {
      percent: 95,
      stage: "analyze",
      message: "正在整理结果…",
      sampled: lines.length,
    });

    const data = parsePortrait(
      reply,
      lines.length,
      collected.pages,
      collected.totalCount,
      collected.truncated,
    );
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
