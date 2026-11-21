import {
  assertOk,
  asRecord,
  httpsUrl,
  request,
  signedGet,
  stripHtml,
} from "./http";
import type {
  MobileDynamic,
  MobileLiveCard,
  MobileUser,
  MobileVideo,
} from "./types";

function readVideo(item: Record<string, unknown>): MobileVideo | null {
  const bvid = String(item.bvid ?? "");
  if (!bvid) return null;
  const owner = asRecord(item.owner) ?? {};
  const stat = asRecord(item.stat) ?? {};
  return {
    bvid,
    aid: Number(item.aid ?? item.id) || 0,
    title: stripHtml(String(item.title ?? "")),
    cover: httpsUrl(String(item.pic ?? item.cover ?? "")),
    duration: Number(item.duration) || 0,
    play: Number(stat.view ?? item.play ?? 0) || 0,
    author: stripHtml(String(owner.name ?? item.author ?? "")),
    mid: Number(owner.mid ?? item.mid) || 0,
    cid: Number(item.cid) || 0,
    progress: Number(item.progress) || undefined,
  };
}

export async function getRecommend(freshIdx = 1): Promise<MobileVideo[]> {
  const data = await signedGet("/x/web-interface/wbi/index/top/feed/rcmd", {
    ps: 20,
    fresh_idx: freshIdx,
    fresh_idx_1h: freshIdx,
  });
  assertOk(data, "推荐加载失败");
  const items = (asRecord(data.data)?.item ?? []) as unknown[];
  return items
    .map((item) => readVideo(asRecord(item) ?? {}))
    .filter((item): item is MobileVideo => item != null);
}

export async function getPopular(page = 1): Promise<MobileVideo[]> {
  const data = await request("api", "/x/web-interface/popular", {
    pn: page,
    ps: 20,
  });
  assertOk(data, "热门加载失败");
  const list = (asRecord(data.data)?.list ?? []) as unknown[];
  return list
    .map((item) => readVideo(asRecord(item) ?? {}))
    .filter((item): item is MobileVideo => item != null);
}

function readLiveCard(row: unknown): MobileLiveCard | null {
  const item = asRecord(row) ?? {};
  const owner = asRecord(item.owner) ?? {};
  const watched = asRecord(item.watched_show) ?? {};
  const roomId = Number(item.roomid ?? item.room_id) || 0;
  if (!roomId) return null;
  return {
    roomId,
    title: stripHtml(String(item.title ?? "")),
    cover: httpsUrl(
      String(item.cover ?? item.user_cover ?? item.keyframe ?? ""),
    ),
    uname: stripHtml(String(item.uname ?? owner.name ?? "")),
    face: httpsUrl(String(item.face ?? item.uface ?? owner.face ?? "")),
    online: Number(item.online ?? watched.num ?? 0) || 0,
    areaName: stripHtml(
      String(item.area_name ?? item.areaName ?? item.parent_area_name ?? ""),
    ),
  };
}

/** 首页「直播」Tab：分区人气优先，失败再个性化推荐 */
export async function getLiveRecommend(
  page = 1,
): Promise<{ rooms: MobileLiveCard[]; hasMore: boolean }> {
  const parentAreas = [9, 2, 3, 1, 10, 5, 11, 6, 14, 15];
  const parent = parentAreas[(Math.max(page, 1) - 1) % parentAreas.length] ?? 9;
  const areaPage = Math.floor((Math.max(page, 1) - 1) / parentAreas.length) + 1;

  try {
    const data = await request(
      "live",
      "/xlive/web-interface/v1/second/getList",
      {
        platform: "web",
        parent_area_id: parent,
        area_id: 0,
        sort_type: "online",
        page: areaPage,
      },
    );
    if (Number(data.code) === 0) {
      const payload = asRecord(data.data) ?? {};
      const list = Array.isArray(payload.list) ? payload.list : [];
      const rooms = list
        .map(readLiveCard)
        .filter((item): item is MobileLiveCard => item != null);
      if (rooms.length > 0) {
        return {
          rooms,
          hasMore:
            payload.has_more === true ||
            Number(payload.has_more) === 1 ||
            rooms.length >= 10,
        };
      }
    }
  } catch {
    // fall through
  }

  const data = await request(
    "live",
    "/xlive/web-interface/v1/second/getUserRecommend",
    {
      platform: "web",
      page,
      page_size: 20,
    },
  );
  assertOk(data, "直播推荐加载失败");
  const payload = asRecord(data.data) ?? {};
  const list = Array.isArray(payload.list)
    ? payload.list
    : Array.isArray(payload.recommend_room_list)
      ? payload.recommend_room_list
      : [];
  const rooms = list
    .map(readLiveCard)
    .filter((item): item is MobileLiveCard => item != null);
  return {
    rooms,
    hasMore:
      payload.has_more === true ||
      Number(payload.has_more) === 1 ||
      rooms.length >= 10,
  };
}

export async function searchVideos(
  keyword: string,
  page = 1,
): Promise<{ videos: MobileVideo[]; total: number }> {
  const data = await signedGet("/x/web-interface/wbi/search/type", {
    search_type: "video",
    keyword: keyword.trim(),
    page,
    page_size: 20,
    order: "totalrank",
    platform: "pc",
  });
  assertOk(data, "搜索失败");
  const payload = asRecord(data.data) ?? {};
  const list = Array.isArray(payload.result) ? payload.result : [];
  return {
    videos: list
      .map((item) => readVideo(asRecord(item) ?? {}))
      .filter((item): item is MobileVideo => item != null),
    total: Number(payload.numResults) || 0,
  };
}

export async function searchUsers(
  keyword: string,
  page = 1,
): Promise<{ users: MobileUser[]; total: number }> {
  const data = await signedGet("/x/web-interface/wbi/search/type", {
    search_type: "bili_user",
    keyword: keyword.trim(),
    page,
    page_size: 20,
    platform: "pc",
  });
  assertOk(data, "搜索用户失败");
  const payload = asRecord(data.data) ?? {};
  const list = Array.isArray(payload.result) ? payload.result : [];
  const users = list
    .map((row) => {
      const item = asRecord(row) ?? {};
      const mid = Number(item.mid);
      if (!mid) return null;
      const roomId = Number(item.room_id);
      return {
        mid,
        name: stripHtml(String(item.uname ?? "")),
        face: httpsUrl(String(item.upic ?? "")),
        sign: stripHtml(String(item.usign ?? "")),
        fans: Number(item.fans) || 0,
        videos: Number(item.videos) || 0,
        isLive: Number(item.is_live) === 1,
        roomId: roomId > 0 ? roomId : undefined,
      } satisfies MobileUser;
    })
    .filter((item): item is MobileUser => item != null);
  return { users, total: Number(payload.numResults) || users.length };
}

export async function getDynamics(
  offset = "",
): Promise<{ items: MobileDynamic[]; offset: string; hasMore: boolean }> {
  const data = await signedGet(
    "/x/polymer/web-dynamic/v1/feed/all",
    {
      type: "all",
      timezone_offset: -480,
      platform: "web",
      web_location: "333.1365",
      features:
        "itemOpusStyle,listOnlyfans,opusBigCover,onlyfansVote,decorationCard,onlyfansAssetsV2,ugcDelete,onlyfansQaCard,htmlOpusStyle",
      ...(offset ? { offset } : {}),
    },
    "https://t.bilibili.com/",
  );
  assertOk(data, "动态加载失败");
  const payload = asRecord(data.data) ?? {};
  const raw = Array.isArray(payload.items) ? payload.items : [];
  const items = raw
    .map((row) => {
      const item = asRecord(row) ?? {};
      const modules = asRecord(item.modules) ?? {};
      const author = asRecord(modules.module_author) ?? {};
      const dynamic = asRecord(modules.module_dynamic) ?? {};
      const major = asRecord(dynamic.major) ?? {};
      const archive =
        asRecord(major.archive) ?? asRecord(major.ugc_season) ?? {};
      const opus = asRecord(major.opus) ?? {};
      const live = asRecord(major.live_rcmd) ?? asRecord(major.live) ?? {};
      const desc = asRecord(dynamic.desc) ?? {};
      const id = String(item.id_str ?? item.id ?? "");
      if (!id) return null;
      const roomId = Number(
        asRecord(live.content)?.live_id ?? live.room_id ?? live.roomid ?? 0,
      );
      return {
        id,
        mid: Number(author.mid) || 0,
        name: stripHtml(String(author.name ?? "")),
        face: httpsUrl(String(author.face ?? "")),
        text: stripHtml(String(desc.text ?? opus.summary ?? "")),
        time: Number(author.pub_ts) || 0,
        bvid: String(archive.bvid ?? "") || undefined,
        cover: (() => {
          const drawItems = asRecord(major.draw)?.items;
          const firstDraw = Array.isArray(drawItems)
            ? asRecord(drawItems[0])
            : null;
          return (
            httpsUrl(String(archive.cover ?? firstDraw?.src ?? "")) || undefined
          );
        })(),
        title: stripHtml(String(archive.title ?? "")) || undefined,
        liveRoomId: roomId > 0 ? roomId : undefined,
      } satisfies MobileDynamic;
    })
    .filter((item): item is MobileDynamic => item != null);

  return {
    items,
    offset: String(payload.offset ?? ""),
    hasMore: Boolean(payload.has_more),
  };
}
