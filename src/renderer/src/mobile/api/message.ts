import { assertOk, asRecord, request, stripHtml } from "./http";
import type { MobileNotice } from "./types";

function readNotice(
  row: unknown,
  kind: MobileNotice["kind"],
): MobileNotice | null {
  const item = asRecord(row) ?? {};
  const id = String(item.id ?? item.like_time ?? item.reply_time ?? "");
  if (!id && !item.item) return null;
  const nested = asRecord(item.item) ?? item;
  const subject = asRecord(nested) ?? {};
  const bvid = String(
    subject.uri?.toString().match(/BV[\w]+/)?.[0] ??
      subject.bvid ??
      subject.native_uri?.toString().match(/BV[\w]+/)?.[0] ??
      "",
  );
  const aid =
    Number(subject.subject_id ?? subject.aid ?? subject.topic_id) || 0;
  const title = stripHtml(
    String(subject.title ?? subject.source_content ?? item.title ?? "通知"),
  );
  const content = stripHtml(
    String(
      subject.source_content ??
        subject.content ??
        item.content ??
        nested.source_content ??
        "",
    ),
  );
  const time = Number(
    item.reply_time ?? item.like_time ?? item.at_time ?? item.time ?? 0,
  );
  return {
    id: `${kind}-${id || aid || title}-${time}`,
    kind,
    title,
    content,
    time,
    bvid: bvid || undefined,
    aid: aid || undefined,
    subjectId: String(subject.subject_id ?? "") || undefined,
  };
}

async function fetchFeed(
  path: string,
  kind: MobileNotice["kind"],
  cursorId = 0,
  cursorTime = 0,
): Promise<{
  items: MobileNotice[];
  cursorId: number;
  cursorTime: number;
  isEnd: boolean;
}> {
  const data = await request("api", path, {
    platform: "web",
    build: 0,
    mobi_app: "web",
    ps: 20,
    ...(cursorId > 0
      ? {
          id: cursorId,
          reply_time: cursorTime,
          like_time: cursorTime,
          at_time: cursorTime,
        }
      : {}),
  });
  assertOk(data, "消息加载失败");
  const payload = asRecord(data.data) ?? {};
  const total = asRecord(payload.total) ?? payload;
  const cursor = asRecord(payload.cursor) ?? asRecord(total.cursor) ?? {};
  const rows = Array.isArray(payload.items)
    ? payload.items
    : Array.isArray(total.items)
      ? total.items
      : [];
  const items = rows
    .map((row) => readNotice(row, kind))
    .filter((item): item is MobileNotice => item != null);
  return {
    items,
    cursorId: Number(cursor.id) || 0,
    cursorTime: Number(cursor.time) || 0,
    isEnd:
      cursor.is_end === true ||
      Number(cursor.is_end) === 1 ||
      rows.length === 0,
  };
}

export function getReplyNotices(cursorId = 0, cursorTime = 0) {
  return fetchFeed("/x/msgfeed/reply", "reply", cursorId, cursorTime);
}

export function getAtNotices(cursorId = 0, cursorTime = 0) {
  return fetchFeed("/x/msgfeed/at", "at", cursorId, cursorTime);
}

export function getLikeNotices(cursorId = 0, cursorTime = 0) {
  return fetchFeed("/x/msgfeed/like", "like", cursorId, cursorTime);
}

export async function getUnreadCounts(): Promise<{
  reply: number;
  at: number;
  like: number;
}> {
  const data = await request("api", "/x/msgfeed/unread", {
    build: 0,
    mobi_app: "web",
  });
  if (Number(data.code) !== 0) return { reply: 0, at: 0, like: 0 };
  const payload = asRecord(data.data) ?? {};
  return {
    reply: Number(payload.reply) || 0,
    at: Number(payload.at) || 0,
    like: Number(payload.like) || 0,
  };
}
