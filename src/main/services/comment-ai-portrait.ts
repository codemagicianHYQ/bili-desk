import type { CommentAiPortrait, CommentItem } from "@shared/types";
import { biliApi } from "./bili-api";
import { aiService } from "./ai-service";

const cache = new Map<string, { at: number; data: CommentAiPortrait }>();
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_PAGES = 3;
const MAX_LINES = 80;

function cacheKey(oid: string | number, type: number): string {
  return `${type}:${oid}`;
}

function flattenCommentLines(items: CommentItem[]): string[] {
  const lines: string[] = [];
  for (const item of items) {
    const name = item.member?.name || String(item.mid);
    const text = (item.content || "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const like = item.like > 0 ? ` (赞${item.like})` : "";
    lines.push(`@${name}${like}: ${text.slice(0, 180)}`);
    for (const reply of item.replies?.slice(0, 2) ?? []) {
      const rText = (reply.content || "").replace(/\s+/g, " ").trim();
      if (!rText) continue;
      const rName = reply.member?.name || String(reply.mid);
      lines.push(`  ↳ @${rName}: ${rText.slice(0, 120)}`);
    }
    if (lines.length >= MAX_LINES) break;
  }
  return lines.slice(0, MAX_LINES);
}

function asStringArray(value: unknown, max = 8): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item ?? "").trim())
    .filter(Boolean)
    .slice(0, max);
}

function parsePortrait(raw: string, sampleCount: number): CommentAiPortrait {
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
    };
  }

  return {
    overview: overview || "评论区话题较分散，见下方要点。",
    topics,
    keyPoints,
    sentiment,
    notable,
    sampleCount,
  };
}

async function collectHotComments(
  oid: string | number,
  type: number,
): Promise<CommentItem[]> {
  const all: CommentItem[] = [];
  let offset = "";
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await biliApi.getTargetComments(
      String(oid),
      type,
      page,
      0,
      offset,
    );
    all.push(...(result.comments ?? []));
    if (!result.hasMore || all.length >= MAX_LINES) break;
    offset = result.nextOffset || "";
    if (!offset && page > 1) break;
  }
  return all;
}

export async function buildCommentAiPortrait(input: {
  oid: string | number;
  type?: number;
  title?: string;
}): Promise<CommentAiPortrait> {
  const type = Number(input.type ?? 1) || 1;
  const oid = input.oid;
  const key = cacheKey(oid, type);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    return hit.data;
  }

  if (!aiService.isReady()) {
    throw new Error(
      "AI 尚未就绪：设置里选「Cursor（试跑）」并填写 Key，或设置 CURSOR_API_KEY，或运行 npm run ai:cursor-login；有第三方 Key 后也可改选 DeepSeek 等",
    );
  }

  const comments = await collectHotComments(oid, type);
  const lines = flattenCommentLines(comments);
  if (lines.length === 0) {
    const empty: CommentAiPortrait = {
      overview: "当前评论区几乎没有可读文本，暂无法生成画像。",
      topics: [],
      keyPoints: [],
      sentiment: "无数据",
      notable: [],
      sampleCount: 0,
    };
    cache.set(key, { at: Date.now(), data: empty });
    return empty;
  }

  const system = [
    "你是 B 站评论区分析助手。根据采样评论，输出「评论区画像」。",
    "只输出一个 JSON 对象，不要 markdown，不要解释。",
    "字段：overview(string 2-4句总览)、topics(string[] 3-6个讨论主题)、keyPoints(string[] 3-6条关键信息/共识)、sentiment(string 一句话情绪倾向)、notable(string[] 0-4条值得注意的观点或槽点)。",
    "用简体中文。不要编造评论里没有的事实。",
  ].join("\n");

  const user = [
    input.title ? `内容标题：${input.title}` : "",
    `评论采样（按热度，共 ${lines.length} 条）：`,
    lines.join("\n"),
  ]
    .filter(Boolean)
    .join("\n");

  const reply = await aiService.chat(system, user);
  const data = parsePortrait(reply, lines.length);
  cache.set(key, { at: Date.now(), data });
  return data;
}
