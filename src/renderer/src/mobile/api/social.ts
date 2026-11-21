import {
  assertOk,
  asRecord,
  currentUserId,
  httpsUrl,
  isLoggedIn,
  postForm,
  request,
  signedGet,
  stripHtml,
} from "./http";
import type {
  MobileFavFolder,
  MobileLiveRoom,
  MobileUpProfile,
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
    play: Number(stat.view ?? item.play ?? item.view) || 0,
    author: stripHtml(String(owner.name ?? item.author ?? "")),
    mid: Number(owner.mid ?? item.mid) || 0,
    cid: Number(item.cid) || 0,
    progress: Number(item.progress) || undefined,
  };
}

export async function getUpProfile(mid: number): Promise<MobileUpProfile> {
  const [cardRes, liveRes, relationRes] = await Promise.all([
    request("api", "/x/web-interface/card", { mid, photo: "true" }),
    request("live", "/room/v1/Room/getRoomInfoOld", { mid }),
    isLoggedIn()
      ? request("api", "/x/relation", { fid: mid })
      : Promise.resolve({ code: 0, data: {} }),
  ]);
  assertOk(cardRes, "UP 主信息获取失败");
  const payload = asRecord(cardRes.data) ?? {};
  const card = asRecord(payload.card) ?? {};
  const live = asRecord(liveRes.data) ?? {};
  const relation =
    asRecord(asRecord(relationRes.data)?.relation) ??
    asRecord(relationRes.data) ??
    {};
  const roomId = Number(live.roomid ?? live.room_id) || 0;
  return {
    mid,
    name: stripHtml(String(card.name ?? "")),
    face: httpsUrl(String(card.face ?? "")),
    sign: stripHtml(String(card.sign ?? "")),
    fans:
      Number(card.fans ?? asRecord(payload.follower)?.follower) ||
      Number(payload.follower) ||
      0,
    following: Number(card.attention ?? card.friend) || 0,
    videos: Number(asRecord(payload.archive_count)?.count ?? card.Archive) || 0,
    isLive: Number(live.liveStatus ?? live.live_status) === 1,
    roomId: roomId > 0 ? roomId : undefined,
    followed: [1, 2, 6].includes(Number(relation.attribute)),
  };
}

export async function followUser(mid: number, follow: boolean): Promise<void> {
  const data = await postForm(
    "/x/relation/modify",
    { fid: mid, act: follow ? 1 : 2, re_src: 11 },
    `https://space.bilibili.com/${mid}`,
  );
  assertOk(data, follow ? "关注失败" : "取消关注失败");
}

export async function getUpVideos(
  mid: number,
  page = 1,
): Promise<{ videos: MobileVideo[]; hasMore: boolean }> {
  const data = await signedGet(
    "/x/space/wbi/arc/search",
    {
      mid,
      pn: page,
      ps: 30,
      order: "pubdate",
      platform: "web",
      web_location: "333.1387",
    },
    `https://space.bilibili.com/${mid}`,
  );
  assertOk(data, "投稿加载失败");
  const list = (asRecord(asRecord(data.data)?.list)?.vlist as unknown[]) ?? [];
  const videos = list
    .map((row) => {
      const item = asRecord(row) ?? {};
      const bvid = String(item.bvid ?? "");
      if (!bvid) return null;
      const length = String(item.length ?? "");
      let duration = 0;
      if (length.includes(":")) {
        const parts = length.split(":").map(Number);
        if (parts.length === 2) duration = parts[0] * 60 + parts[1];
        if (parts.length === 3)
          duration = parts[0] * 3600 + parts[1] * 60 + parts[2];
      }
      return {
        bvid,
        aid: Number(item.aid) || 0,
        title: stripHtml(String(item.title ?? "")),
        cover: httpsUrl(String(item.pic ?? "")),
        duration,
        play: Number(item.play) || 0,
        author: stripHtml(String(item.author ?? "")),
        mid,
        cid: 0,
      } satisfies MobileVideo;
    })
    .filter((item): item is MobileVideo => item != null);
  const count = Number(asRecord(asRecord(data.data)?.page)?.count) || 0;
  return { videos, hasMore: page * 30 < count };
}

export async function getFollowings(
  page = 1,
): Promise<{ users: MobileUpProfile[]; hasMore: boolean }> {
  const mid = Number(currentUserId() || 0);
  if (!mid) throw new Error("请先登录");
  const data = await request("api", "/x/relation/followings", {
    vmid: mid,
    pn: page,
    ps: 50,
    order: "desc",
  });
  assertOk(data, "关注列表加载失败");
  const list = (asRecord(data.data)?.list as unknown[]) ?? [];
  const users = list
    .map((row) => {
      const item = asRecord(row) ?? {};
      const id = Number(item.mid);
      if (!id) return null;
      return {
        mid: id,
        name: stripHtml(String(item.uname ?? "")),
        face: httpsUrl(String(item.face ?? "")),
        sign: stripHtml(String(item.sign ?? "")),
        fans: 0,
        following: 0,
        videos: 0,
        isLive: false,
        followed: true,
      } satisfies MobileUpProfile;
    })
    .filter((item): item is MobileUpProfile => item != null);
  const total = Number(asRecord(data.data)?.total) || users.length;
  return { users, hasMore: page * 50 < total };
}

export async function getHistory(
  max = 0,
  viewAt = 0,
): Promise<{
  videos: MobileVideo[];
  cursor: { max: number; viewAt: number };
  hasMore: boolean;
}> {
  const data = await request("api", "/x/web-interface/history/cursor", {
    max,
    view_at: viewAt,
    business: "archive",
    ps: 20,
  });
  assertOk(data, "历史记录加载失败");
  const payload = asRecord(data.data) ?? {};
  const list = Array.isArray(payload.list) ? payload.list : [];
  const videos = list
    .map((row) => {
      const item = asRecord(row) ?? {};
      const history = asRecord(item.history) ?? {};
      const bvid = String(history.bvid ?? item.bvid ?? "");
      if (!bvid) return null;
      return {
        bvid,
        aid: Number(history.oid ?? item.kid) || 0,
        title: stripHtml(String(item.title ?? "")),
        cover: httpsUrl(String(item.cover ?? "")),
        duration: Number(item.duration) || 0,
        play: 0,
        author: stripHtml(String(item.author_name ?? "")),
        mid: Number(item.author_mid) || 0,
        cid: Number(history.cid) || 0,
        progress: Number(item.progress) || 0,
      } satisfies MobileVideo;
    })
    .filter((item): item is MobileVideo => item != null);
  const cursor = asRecord(payload.cursor) ?? {};
  return {
    videos,
    cursor: {
      max: Number(cursor.max) || 0,
      viewAt: Number(cursor.view_at) || 0,
    },
    hasMore: videos.length > 0,
  };
}

export async function getWatchLater(): Promise<MobileVideo[]> {
  const data = await request("api", "/x/v2/history/toview");
  assertOk(data, "稍后再看加载失败");
  const list = (asRecord(data.data)?.list as unknown[]) ?? [];
  return list
    .map((row) => readVideo(asRecord(row) ?? {}))
    .filter((item): item is MobileVideo => item != null);
}

export async function getFavFolders(): Promise<MobileFavFolder[]> {
  const mid = Number(currentUserId() || 0);
  if (!mid) throw new Error("请先登录");
  const data = await request("api", "/x/v3/fav/folder/created/list-all", {
    up_mid: mid,
  });
  assertOk(data, "收藏夹加载失败");
  const list = (asRecord(data.data)?.list as unknown[]) ?? [];
  return list
    .map((row) => {
      const item = asRecord(row) ?? {};
      const id = Number(item.id);
      if (!id) return null;
      return {
        id,
        title: stripHtml(String(item.title ?? "")),
        count: Number(item.media_count) || 0,
        cover: httpsUrl(String(item.cover ?? "")),
      } satisfies MobileFavFolder;
    })
    .filter((item): item is MobileFavFolder => item != null);
}

export async function getFavResources(
  mediaId: number,
  page = 1,
): Promise<{ videos: MobileVideo[]; hasMore: boolean }> {
  const data = await request("api", "/x/v3/fav/resource/list", {
    media_id: mediaId,
    pn: page,
    ps: 20,
    platform: "web",
  });
  assertOk(data, "收藏内容加载失败");
  const medias = (asRecord(data.data)?.medias as unknown[]) ?? [];
  const videos = medias
    .map((row) => {
      const item = asRecord(row) ?? {};
      const bvid = String(item.bvid ?? "");
      if (!bvid) return null;
      const upper = asRecord(item.upper) ?? {};
      return {
        bvid,
        aid: Number(item.id) || 0,
        title: stripHtml(String(item.title ?? "")),
        cover: httpsUrl(String(item.cover ?? "")),
        duration: Number(item.duration) || 0,
        play: Number(asRecord(item.cnt_info)?.play) || 0,
        author: stripHtml(String(upper.name ?? "")),
        mid: Number(upper.mid) || 0,
        cid: 0,
      } satisfies MobileVideo;
    })
    .filter((item): item is MobileVideo => item != null);
  const hasMore = Boolean(asRecord(data.data)?.has_more);
  return { videos, hasMore };
}

export async function getLiveRoom(roomId: number): Promise<MobileLiveRoom> {
  const info = await request("live", "/xlive/web-room/v1/index/getInfoByRoom", {
    room_id: roomId,
  });
  assertOk(info, "直播间信息获取失败");
  const data = asRecord(info.data) ?? {};
  const room = asRecord(data.room_info) ?? {};
  const anchor = asRecord(asRecord(data.anchor_info)?.base_info) ?? {};

  const play = await request(
    "live",
    "/xlive/web-room/v2/index/getRoomPlayInfo",
    {
      room_id: roomId,
      no_playurl: 0,
      mask: 1,
      protocol: "0,1",
      format: "0,1,2",
      codec: "0,1,2",
      qn: 0,
      platform: "web",
      ptype: 8,
      dolby: 5,
      panorama: 1,
    },
  );
  assertOk(play, "直播流获取失败");
  const playData = asRecord(play.data) ?? {};
  const playurl = asRecord(asRecord(playData.playurl_info)?.playurl) ?? {};
  const streams = Array.isArray(playurl.stream) ? playurl.stream : [];
  let url = "";
  for (const stream of streams) {
    const formats = Array.isArray(asRecord(stream)?.format)
      ? (asRecord(stream)?.format as unknown[])
      : [];
    for (const format of formats) {
      const codecs = Array.isArray(asRecord(format)?.codec)
        ? (asRecord(format)?.codec as unknown[])
        : [];
      for (const codec of codecs) {
        const item = asRecord(codec) ?? {};
        const base = String(item.base_url ?? "");
        const hosts = Array.isArray(item.url_info) ? item.url_info : [];
        const host = asRecord(hosts[0]) ?? {};
        const hostUrl = String(host.host ?? "");
        const extra = String(host.extra ?? "");
        if (base && hostUrl) {
          url = `${hostUrl}${base}${extra}`;
          break;
        }
      }
      if (url) break;
    }
    if (url) break;
  }
  if (!url) throw new Error("未找到可用的直播流地址");

  return {
    roomId: Number(room.room_id ?? roomId),
    title: stripHtml(String(room.title ?? "")),
    cover: httpsUrl(String(room.cover ?? room.keyframe ?? "")),
    uname: stripHtml(String(anchor.uname ?? "")),
    online: Number(room.online) || 0,
    liveStatus: Number(room.live_status) || 0,
    url,
  };
}
