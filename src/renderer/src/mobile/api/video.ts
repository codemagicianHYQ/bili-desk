import { signWbiParams } from "@shared/wbi-sign";
import {
  assertOk,
  asRecord,
  httpsUrl,
  postForm,
  request,
  stripHtml,
  wbiKeysNow,
} from "./http";
import type {
  MobileComment,
  MobilePlay,
  MobileRelation,
  MobileVideo,
} from "./types";

export async function getPlay(bvid: string): Promise<MobilePlay> {
  const view = await request("api", "/x/web-interface/view", { bvid });
  assertOk(view, "视频加载失败");
  const data = asRecord(view.data) ?? {};
  const pages = Array.isArray(data.pages) ? data.pages : [];
  const first = asRecord(pages[0]) ?? {};
  const cid = Number(data.cid ?? first.cid);
  const aid = Number(data.aid) || 0;
  if (!cid) throw new Error("没有可播放的分集");
  const owner = asRecord(data.owner) ?? {};
  const stat = asRecord(data.stat) ?? {};
  const keys = await wbiKeysNow();
  const play = await request(
    "api",
    "/x/player/wbi/playurl",
    signWbiParams(
      {
        bvid,
        cid,
        qn: 80,
        fnval: 1,
        fnver: 0,
        fourk: 1,
        platform: "html5",
        high_quality: 1,
      },
      keys.imgKey,
      keys.subKey,
    ),
  );
  assertOk(play, "播放地址获取失败");
  const playData = asRecord(play.data) ?? {};
  const durl = Array.isArray(playData.durl) ? playData.durl : [];
  const url = String(asRecord(durl[0])?.url ?? "");
  if (!url) throw new Error("这个视频没有可用的 MP4 地址");

  const exclusive =
    data.is_upower_exclusive === true || Number(data.is_upower_exclusive) === 1;
  const preview =
    data.is_upower_preview === true || Number(data.is_upower_preview) === 1;
  const unlocked =
    data.is_upower_play === true || Number(data.is_upower_play) === 1;

  return {
    bvid,
    aid,
    cid,
    title: stripHtml(String(data.title ?? "")),
    desc: stripHtml(String(data.desc ?? "")),
    author: stripHtml(String(owner.name ?? "")),
    mid: Number(owner.mid) || 0,
    face: httpsUrl(String(owner.face ?? "")),
    cover: httpsUrl(String(data.pic ?? "")),
    url,
    quality: Number(playData.quality) || 0,
    like: Number(stat.like) || 0,
    coin: Number(stat.coin) || 0,
    favorite: Number(stat.favorite) || 0,
    reply: Number(stat.reply) || 0,
    duration: Number(data.duration) || 0,
    chargeExclusive: exclusive,
    chargePreview: exclusive && preview && !unlocked,
    chargeSubtitle: unlocked
      ? "你已是充电会员，该视频可完整观看"
      : exclusive
        ? "试看中 · 开通对应充电档位即可完整观看"
        : "",
  };
}

export async function getRelated(bvid: string): Promise<MobileVideo[]> {
  const data = await request("api", "/x/web-interface/archive/related", {
    bvid,
  });
  assertOk(data, "相关视频加载失败");
  const list = Array.isArray(data.data) ? data.data : [];
  return list
    .map((row) => {
      const item = asRecord(row) ?? {};
      const owner = asRecord(item.owner) ?? {};
      const stat = asRecord(item.stat) ?? {};
      const id = String(item.bvid ?? "");
      if (!id) return null;
      return {
        bvid: id,
        aid: Number(item.aid) || 0,
        title: stripHtml(String(item.title ?? "")),
        cover: httpsUrl(String(item.pic ?? "")),
        duration: Number(item.duration) || 0,
        play: Number(stat.view) || 0,
        author: stripHtml(String(owner.name ?? "")),
        mid: Number(owner.mid) || 0,
        cid: Number(item.cid) || 0,
      } satisfies MobileVideo;
    })
    .filter((item): item is MobileVideo => item != null);
}

export async function getVideoRelation(
  bvid: string,
  aid: number,
): Promise<MobileRelation> {
  const data = await request("api", "/x/web-interface/archive/relation", {
    bvid,
    aid,
  });
  assertOk(data, "互动状态获取失败");
  const payload = asRecord(data.data) ?? {};
  return {
    liked: Number(payload.like) === 1,
    coined: Number(payload.coin) > 0,
    favorited: Number(payload.favorite) === 1,
    coins: Number(payload.coin) || 0,
  };
}

export async function likeVideo(aid: number, like: boolean): Promise<void> {
  const data = await postForm("/x/web-interface/archive/like", {
    aid,
    like: like ? 1 : 2,
  });
  assertOk(data, like ? "点赞失败" : "取消点赞失败");
}

export async function coinVideo(
  aid: number,
  multiply: 1 | 2 = 1,
): Promise<void> {
  const data = await postForm("/x/web-interface/coin/add", {
    aid,
    multiply,
    select_like: 0,
  });
  assertOk(data, "投币失败");
}

export async function tripleVideo(aid: number, bvid: string): Promise<void> {
  const data = await postForm("/x/web-interface/archive/like/triple", {
    aid,
    bvid,
  });
  assertOk(data, "一键三连失败");
}

export async function favVideo(
  aid: number,
  addIds: number[],
  delIds: number[] = [],
): Promise<void> {
  const data = await postForm("/x/v3/fav/resource/deal", {
    rid: aid,
    type: 2,
    add_media_ids: addIds.join(","),
    del_media_ids: delIds.join(","),
  });
  assertOk(data, "收藏失败");
}

export async function getComments(
  aid: number,
  page = 1,
): Promise<{ comments: MobileComment[]; hasMore: boolean }> {
  const data = await request("api", "/x/v2/reply", {
    type: 1,
    oid: aid,
    pn: page,
    ps: 20,
    sort: 2,
  });
  assertOk(data, "评论加载失败");
  const payload = asRecord(data.data) ?? {};
  const replies = Array.isArray(payload.replies) ? payload.replies : [];
  const comments = replies
    .map((row) => {
      const item = asRecord(row) ?? {};
      const member = asRecord(item.member) ?? {};
      const content = asRecord(item.content) ?? {};
      const rpid = Number(item.rpid);
      if (!rpid) return null;
      return {
        rpid,
        mid: Number(member.mid) || 0,
        name: stripHtml(String(member.uname ?? "")),
        face: httpsUrl(String(member.avatar ?? "")),
        content: stripHtml(String(content.message ?? "")),
        like: Number(item.like) || 0,
        ctime: Number(item.ctime) || 0,
        replies:
          Number(asRecord(item.reply_control)?.sub_reply_entry_text ? 1 : 0) ||
          (Array.isArray(item.replies) ? item.replies.length : 0),
      } satisfies MobileComment;
    })
    .filter((item): item is MobileComment => item != null);
  const pageInfo = asRecord(payload.page) ?? {};
  const count = Number(pageInfo.count) || comments.length;
  return { comments, hasMore: page * 20 < count };
}

export async function addComment(
  aid: number,
  message: string,
  root = 0,
  parent = 0,
): Promise<void> {
  const data = await postForm("/x/v2/reply/add", {
    type: 1,
    oid: aid,
    message,
    root,
    parent,
    plat: 1,
  });
  assertOk(data, "发送评论失败");
}

export async function addWatchLater(aid: number): Promise<void> {
  const data = await postForm("/x/v2/history/toview/add", { aid });
  assertOk(data, "加入稍后再看失败");
}

export async function removeWatchLater(aid: number): Promise<void> {
  const data = await postForm("/x/v2/history/toview/del", { aid });
  assertOk(data, "移除稍后再看失败");
}
