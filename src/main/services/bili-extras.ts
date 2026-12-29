import axios, { type AxiosInstance, type AxiosRequestConfig } from "axios";
import { randomBytes } from "node:crypto";
import type {
  ArchiveNoteSegment,
  CommentItem,
  FollowingUp,
  SeasonEpisode,
  VideoItem,
} from "@shared/types";
import type {
  BiliExtrasApi,
  ChargeRankItem,
  DynamicExtras,
  DynamicReserveCard,
  EmotePackageItem,
  ExtraPage,
  ExtraUser,
  LiveRankItem,
  LotteryDetail,
  LyricLine,
  MedalBadge,
  NoteSummary,
  SeasonExtras,
  UpAudio,
} from "@shared/types/extras";
import { getCookieString, isLoggedIn } from "../store/app-store";
import { defaultHeaders, getCsrf } from "./wbi";

// 上游接口字段繁多，只在这一层用宽松类型
type Raw = any;

export interface ExtrasDeps {
  client: AxiosInstance;
  liveClient: AxiosInstance;
  memberClient: AxiosInstance;
  formatError: (data: Raw, fallback: string) => string;
  image: (url: string) => string;
  cover: (url: string) => string;
  poster: (url: unknown) => string;
  hex: (color: number) => string;
  decode: (text: string) => string;
  video: (item: Raw) => VideoItem;
  following: (item: Raw) => FollowingUp;
  comment: (item: Raw) => CommentItem | null;
  emotes: (value: unknown) => Record<string, string> | undefined;
  noteSegments: (content: unknown) => ArchiveNoteSegment[];
  myMid: () => number;
  follow: (mid: number) => Promise<void>;
  repost: (id: string, mentions: Array<{ mid: number; name: string }>) => Promise<void>;
}

const AUDIO_BASE = "https://www.bilibili.com/audio/music-service-c/web";
const DM_GROUPS: Record<string, string> = {
  普: "普通",
  航: "大航海",
  活: "活动",
  粉: "粉丝团",
  月: "月费老爷",
  年: "年费老爷",
};

const AUDIO_ROLES: Record<number, string> = {
  1: "歌手",
  2: "作词",
  3: "作曲",
  4: "编曲",
  5: "后期/混音",
  7: "封面制作",
  8: "音源",
  9: "调音",
  10: "演奏",
  11: "乐器",
  127: "UP主",
};

const CREATOR_METRICS: Array<[string, string, number]> = [
  ["click", "播放", 1],
  ["fans", "粉丝", 0],
  ["like", "点赞", 8],
  ["coin", "投币", 5],
  ["fav", "收藏", 6],
  ["share", "分享", 4],
  ["reply", "评论", 3],
  ["dm", "弹幕", 2],
];

const num = (v: unknown) => Number(v) || 0;
const str = (v: unknown) => (v == null ? "" : String(v).trim());
const arr = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter(Boolean) : []);

function paged<T>(
  items: T[],
  page: number,
  size: number,
  total: number,
): ExtraPage<T> {
  return {
    items,
    total,
    cursor: items.length > 0 && page * size < total ? String(page + 1) : "",
  };
}

function requireCsrf(): string {
  const csrf = getCsrf();
  if (!csrf) throw new Error("请先登录后再操作");
  return csrf;
}

function parseLrc(source: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const row of source.split(/\r?\n/)) {
    const stamps = [...row.matchAll(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g)];
    if (stamps.length === 0) continue;
    const text = row.replace(/\[[^\]]*\]/g, "").trim();
    if (!text) continue;
    for (const m of stamps) {
      lines.push({
        time: num(m[1]) * 60 + num(m[2].replace(":", ".")),
        text,
      });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

const httpUrl = (v: unknown) => {
  const s = str(v);
  if (s.startsWith("//")) return `https:${s}`;
  return /^https?:\/\//i.test(s) ? s.replace(/^http:/i, "https:") : "";
};
const textOf = (v: Raw) => str(v && typeof v === "object" ? v.text : v);

function parseReserve(r: Raw): DynamicReserveCard | undefined {
  const title = str(r?.title);
  if (!title || num(r.state) !== 0) return undefined;
  const b = r.button ?? {};
  const status = num(b.status);
  const mode = num(b.type) === 2 ? "toggle" : num(b.type) === 1 ? "jump" : "none";
  const current = status === 2 ? b.check : b.uncheck;
  return {
    rid: num(r.rid),
    title,
    when: [str(r.badge_text), textOf(r.desc1)].filter(Boolean).join(" · "),
    countText: r.desc2?.visible === false ? "" : textOf(r.desc2),
    total: num(r.reserve_total),
    status,
    mode: mode === "toggle" && (!num(r.rid) || !status) ? "none" : mode,
    // interactive 需要二次确认，多为 UP 主撤销自己的预约，这里不提供
    disabled: num(current?.disable) === 1 || Boolean(current?.interactive),
    checkText: str(b.check?.text) || "已预约",
    uncheckText: str(mode === "jump" ? b.jump_style?.text : b.uncheck?.text) || (mode === "jump" ? "去看看" : "预约"),
    jumpUrl: httpUrl(b.jump_url) || httpUrl(r.jump_url),
  };
}

/** 动态里的话题、普通预约和关联卡片 */
export function parseDynamicExtras(
  moduleDynamic: Raw,
  hasLottery: boolean,
): DynamicExtras | undefined {
  const out: DynamicExtras = {};
  const topicId = num(moduleDynamic?.topic?.id);
  const topicName = str(moduleDynamic?.topic?.name);
  if (topicId && topicName) out.topic = { id: topicId, name: topicName };
  const a = moduleDynamic?.additional;
  if (a && !hasLottery) {
    if (a.reserve) out.reserve = parseReserve(a.reserve);
    const c = a.ugc ?? a.common;
    const jumpUrl = httpUrl(c?.jump_url) || httpUrl(c?.button?.jump_url);
    if (c && str(c.title) && jumpUrl) {
      out.link = {
        kind: a.ugc ? "video" : "common",
        head: str(c.head_text),
        title: str(c.title),
        desc: [textOf(c.desc1), textOf(c.desc2 ?? c.desc_second)].filter(Boolean).join(" · "),
        cover: httpUrl(c.cover),
        duration: str(c.duration),
        jumpUrl,
        buttonText: a.ugc ? "" : str(c.button?.jump_style?.text) || "查看",
      };
    }
  }
  return out.topic || out.reserve || out.link ? out : undefined;
}

export function parseSeasonExtras(r: Raw): SeasonExtras {
  const episode = (ep: Raw): SeasonEpisode => ({
    epId: num(ep.id ?? ep.ep_id),
    aid: num(ep.aid),
    cid: num(ep.cid),
    bvid: str(ep.bvid),
    title: str(ep.show_title || ep.long_title || ep.title) || "花絮",
    cover: httpUrl(ep.cover),
    duration: Math.round(num(ep.duration) / 1000),
    badge: str(ep.badge),
  });
  return {
    tags: [
      ...arr(r.areas).map((a) => str(a.name)),
      str(r.publish?.pub_time_show),
      ...arr(r.styles).map((s) => str(s?.name ?? s)),
    ].filter(Boolean),
    actors: str(r.actors),
    staff: str(r.staff),
    series: arr(r.seasons)
      .filter((s) => num(s.season_id))
      .map((s) => ({ seasonId: num(s.season_id), title: str(s.season_title) || "未命名" })),
    sections: arr(r.section)
      .map((s, i) => ({
        id: num(s.id) || i + 1,
        title: str(s.title) || "花絮",
        episodes: arr(s.episodes).map(episode).filter((e) => e.epId && e.cid),
      }))
      .filter((s) => s.episodes.length > 0),
  };
}

export function createBiliExtras(d: ExtrasDeps): BiliExtrasApi {
  const img = (v: unknown) => (v ? d.image(String(v)) : "");
  const user = (mid: unknown, name: unknown, face: unknown): ExtraUser => ({
    mid: num(mid),
    name: str(name) || "未知用户",
    face: img(face),
  });
  const medal = (m: Raw): MedalBadge | undefined => {
    if (!m?.name) return undefined;
    const v2 = str(m.v2_medal_color_start).slice(0, 7);
    return {
      name: str(m.name),
      level: num(m.level),
      color: /^#[0-9a-f]{6}$/i.test(v2)
        ? v2
        : d.hex(num(m.color_start) || 0x5c968e),
    };
  };

  const raw = async (
    config: AxiosRequestConfig,
    client = d.client,
  ): Promise<Raw> => {
    const res = await client.request({ ...config, validateStatus: () => true });
    const body = res.data;
    if (res.status === 412 || body?.code === -412) {
      throw new Error("请求被 B 站安全策略拦截，请稍后重试");
    }
    if (!body || typeof body !== "object") {
      throw new Error(`请求失败（${res.status}）`);
    }
    return body;
  };
  const unwrap = (body: Raw, fallback: string): Raw => {
    if (Number(body.code) !== 0) {
      throw new Error(
        d.formatError(
          { code: body.code, message: body.message ?? body.msg },
          fallback,
        ),
      );
    }
    return body.data ?? body.result ?? {};
  };
  const get = async (
    url: string,
    params: Record<string, unknown>,
    fallback: string,
    client = d.client,
  ) => unwrap(await raw({ url, params }, client), fallback);
  const post = async (
    url: string,
    form: Record<string, unknown>,
    fallback: string,
  ) => {
    const body = new URLSearchParams({ csrf: requireCsrf() });
    for (const [k, v] of Object.entries(form)) body.set(k, String(v));
    return unwrap(
      await raw({
        url,
        method: "POST",
        data: body,
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Referer: "https://www.bilibili.com/",
          Origin: "https://www.bilibili.com",
        },
      }),
      fallback,
    );
  };
  const direct = (
    url: string,
    data: unknown,
    headers: Record<string, string>,
    cookie = "",
  ) =>
    raw(
      {
        url,
        method: "POST",
        data,
        timeout: 15000,
        headers: {
          ...defaultHeaders(),
          Referer: "https://www.bilibili.com/",
          Origin: "https://www.bilibili.com",
          ...headers,
          Cookie: getCookieString() + cookie,
        },
      },
      axios,
    );

  const note = (n: Raw, aid = 0): NoteSummary => ({
    id: str(aid ? n.cvid : n.note_id_str),
    title: str(n.title) || "未命名笔记",
    summary: str(n.summary),
    time: str(n.message || n.pubtime),
    likes: num(n.likes),
    aid: aid || num(n.arc?.oid),
    bvid: str(n.arc?.bvid),
    cover: n.arc?.pic ? d.cover(String(n.arc.pic)) : "",
    author: n.author
      ? user(n.author.mid, n.author.name, n.author.face)
      : undefined,
  });

  const emotePkg = (p: Raw): EmotePackageItem => ({
    id: num(p.id),
    name: str(p.text),
    icon: img(p.url),
    tag:
      str(p.label?.text) ||
      (p.type === 2 ? "大会员" : p.type === 3 ? "装扮" : ""),
    fixed: (num(p.attr) & 4) === 0,
  });

  const postJson = async (url: string, data: unknown, fallback: string) =>
    unwrap(
      await raw({
        url,
        method: "POST",
        params: { csrf: requireCsrf() },
        data,
        headers: {
          "Content-Type": "application/json",
          Referer: "https://t.bilibili.com/",
          Origin: "https://t.bilibili.com",
        },
      }),
      fallback,
    );

  const reserveInfo = async (id: string): Promise<Raw> => {
    const data = await get(
      "/x/activity/up/reserve/relation/info",
      { ids: id },
      "预约信息加载失败",
    );
    return data.list?.[id];
  };

  const setReserve = (info: Raw, on: boolean) =>
    postJson(
      "/x/dynamic/feed/reserve/click",
      {
        card_type: "reserve",
        reserve_id: num(info.sid),
        dynamic_id_str: str(info.dynamicId),
        cur_btn_status: on ? 1 : 2,
        reserve_total: num(info.total),
      },
      on ? "预约失败" : "取消预约失败",
    );

  const loadLottery = async (
    id: string,
    type: number,
  ): Promise<LotteryDetail | null> => {
    const body = await raw({
      url: "https://api.vc.bilibili.com/lottery_svr/v1/lottery_svr/lottery_notice",
      params: { business_id: id, business_type: type },
    });
    const data = body.data;
    if (Number(body.code) !== 0 || !data?.lottery_id) return null;
    const tiers = [
      ["first", "一等奖"],
      ["second", "二等奖"],
      ["third", "三等奖"],
    ];
    const code = num(data.status);
    const senderMid = num(data.sender_uid);
    const needFollow = num(data.lottery_feed_limit) === 1;
    const followed = Boolean(data.followed);
    const reposted = Boolean(data.reposted);
    const reserve =
      type === 10 ? await reserveInfo(id).catch(() => null) : null;
    const level = data.exclusive_level;
    return {
      status:
        code === 0
          ? "open"
          : code === 1
            ? "drawing"
            : code === 2
              ? "drawn"
              : "invalid",
      drawn: code === 2,
      senderMid,
      own: senderMid > 0 && senderMid === d.myMid(),
      needFollow,
      followed,
      reposted,
      charged: Boolean(data.has_charge_right),
      chargeLevel: str(level?.upower_level_str || level?.upower_title),
      chargeUrl:
        str(level?.upower_open_url) ||
        `https://www.bilibili.com/h5/upower/index?mid=${senderMid}&lotteryId=${num(data.lottery_id)}&businessId=${id}&prePage=lotteryDetail`,
      reserveTitle: str(reserve?.name),
      drawTime: num(data.lottery_time),
      participants: num(data.participants),
      // participated 只对充电抽奖有效
      participated:
        type === 12
          ? Boolean(data.participated)
          : type === 10
            ? num(reserve?.isFollow) > 0
            : reposted && (!needFollow || followed),
      atCount: num(data.lottery_at_num),
      prizes: tiers
        .filter(([k]) => num(data[`${k}_prize`]) > 0)
        .map(([k, label]) => ({
          label,
          name: str(data[`${k}_prize_cmt`]) || "奖品",
          count: num(data[`${k}_prize`]),
          image: img(data[`${k}_prize_pic`]),
          winners: arr(data.lottery_result?.[`${k}_prize_result`]).map((w) =>
            user(w.uid, w.name, w.face),
          ),
        })),
    };
  };

  const requireLottery = async (id: string, type: number) => {
    requireCsrf();
    if (!/^\d+$/.test(id)) throw new Error("抽奖 ID 无效");
    const detail = await loadLottery(id, type);
    if (!detail) throw new Error("抽奖不存在或已失效");
    return detail;
  };

  const optional = (url: string, params: Record<string, unknown>) =>
    get(url, params, "").catch(() => null);

  const upAudios = async (mid: number, page: number): Promise<ExtraPage<UpAudio>> => {
    const data = await get(
      "/audio/music-service/web/song/upper",
      { uid: mid, pn: page, ps: 12, order: 2 },
      "音频列表加载失败",
    );
    const items = arr(data.data).map((s) => ({
      sid: num(s.id),
      title: str(s.title),
      author: str(s.author || s.uname),
      cover: img(s.cover),
      duration: num(s.duration),
      play: num(s.statistic?.play),
    }));
    return {
      items,
      total: num(data.totalSize),
      cursor: items.length && page < num(data.pageCount) ? String(page + 1) : "",
    };
  };

  return {
    async dynamicInteractions(id, kind, cursor) {
      const forward = kind === "forward";
      const data = await get(
        `/x/polymer/web-dynamic/v1/detail/${forward ? "forward" : "reaction"}`,
        { id, offset: cursor },
        "互动列表加载失败",
      );
      return {
        total: num(data.total),
        cursor: data.has_more ? str(data.offset) : "",
        items: arr(data.items)
          .filter((it) => forward || !str(it.action).includes("转发"))
          .map((it) =>
            forward
              ? {
                  ...user(it.user?.mid, it.user?.name, it.user?.face),
                  key: str(it.id_str),
                  dynamicId: str(it.id_str),
                  text: str(it.desc?.text) || "转发动态",
                  time: str(it.pub_time),
                  emotes: d.emotes(it.desc),
                }
              : {
                  ...user(it.mid, it.name, it.face),
                  key: `${it.mid}-${it.action}`,
                  text: str(it.action) || "赞了",
                  time: "",
                },
          ),
      };
    },

    lotteryDetail: (id, businessType = 1) => loadLottery(id, businessType),

    async joinLottery(id, businessType, mentions = []) {
      const detail = await requireLottery(id, businessType);
      if (detail.participated) return detail;
      if (detail.own) throw new Error("不能参加自己发起的抽奖");
      if (detail.status !== "open" || detail.drawTime * 1000 <= Date.now()) {
        throw new Error("抽奖已截止");
      }
      const done = { ...detail, participated: true };
      if (businessType === 10) {
        const info = await reserveInfo(id);
        if (!info) throw new Error("预约不存在或已结束");
        if (!num(info.isFollow)) await setReserve(info, true);
        return done;
      }
      if (businessType === 12) {
        if (!detail.charged) throw new Error("需要先开通对应档位的充电");
        if (!detail.followed) await d.follow(detail.senderMid);
        await postJson(
          "/x/dynamic/feed/attach/click",
          { cur_btn_status: 1, dynamic_id_str: id, attach_card_type: 20 },
          "参与抽奖失败",
        );
        return { ...done, followed: true };
      }
      if (businessType !== 1) throw new Error("暂不支持这类抽奖");
      const picked = [...new Map(mentions.map((m) => [m.mid, m])).values()];
      if (!detail.reposted && picked.length < detail.atCount) {
        throw new Error(`需要 @ ${detail.atCount} 位好友`);
      }
      if (detail.needFollow && !detail.followed) {
        await d.follow(detail.senderMid);
        done.followed = true;
      }
      if (!detail.reposted) await d.repost(id, picked);
      return { ...done, reposted: true };
    },

    async cancelLotteryReserve(id) {
      const detail = await requireLottery(id, 10);
      const info = await reserveInfo(id);
      if (!info) throw new Error("预约不存在或已结束");
      if (num(info.isFollow)) await setReserve(info, false);
      return { ...detail, participated: false };
    },

    async toggleReserve(rid, dynamicId, status, total) {
      if (!(rid > 0) || !/^\d+$/.test(dynamicId) || (status !== 1 && status !== 2)) {
        throw new Error("预约信息无效");
      }
      const data = await postJson(
        "/x/dynamic/feed/reserve/click",
        {
          reserve_id: rid,
          cur_btn_status: status,
          dynamic_id_str: dynamicId,
          reserve_total: total,
          spmid: "",
        },
        status === 1 ? "预约失败" : "取消预约失败",
      );
      return {
        status: num(data.final_btn_status) || (status === 1 ? 2 : 1),
        total: num(data.reserve_update),
        countText: str(data.desc_update),
      };
    },

    async relations(mid, mode, keyword, page) {
      const size = 24;
      const path = {
        same: "/x/relation/same/followings",
        friends: "/x/relation/friends",
        search: "/x/relation/followings/search",
      }[mode];
      const params =
        mode === "friends"
          ? {}
          : {
              vmid: mid,
              pn: page,
              ps: size,
              ...(mode === "search" ? { name: keyword } : {}),
            };
      const body = await raw({
        url: path,
        params,
        headers: { Referer: `https://space.bilibili.com/${mid}/fans/follow` },
      });
      if (
        body.code === 22115 ||
        body.code === 22116 ||
        /隐私|不可见|隐藏/.test(str(body.message))
      ) {
        return {
          users: [],
          page,
          total: 0,
          hasMore: false,
          privacyBlocked: true,
          message: "由于该用户隐私设置，关注列表不可见",
        };
      }
      const data = unwrap(body, "关注列表加载失败");
      const users = arr(data.list).map((u) =>
        d.following(mode === "friends" ? { ...u, attribute: 6 } : u),
      );
      const total = num(data.total) || users.length;
      return {
        users,
        page,
        total,
        hasMore: mode !== "friends" && users.length > 0 && page * size < total,
      };
    },

    async bangumiRank(seasonType) {
      const data = await get(
        "/pgc/web/rank/list",
        { day: 3, season_type: seasonType },
        "排行榜加载失败",
      );
      return arr(data.list).map((it, i) => ({
        seasonId: num(it.season_id),
        rank: num(it.rank) || i + 1,
        title: str(it.title),
        cover: d.poster(it.cover),
        wideCover: d.cover(
          str(it.ss_horizontal_cover || it.new_ep?.cover || it.cover),
        ),
        badge: str(it.badge_info?.text || it.badge),
        badgeColor: str(it.badge_info?.bg_color),
        rating: str(it.rating).replace(/分$/, ""),
        indexShow: str(it.new_ep?.index_show),
        play: num(it.stat?.view),
        follow: num(it.stat?.follow),
      }));
    },

    async bangumiReviews(mediaId, latest, cursor) {
      const data = await get(
        "/pgc/review/short/list",
        {
          media_id: mediaId,
          ps: 20,
          sort: latest ? 1 : 0,
          ...(cursor ? { cursor } : {}),
        },
        "短评加载失败",
      );
      const list = arr(data.list);
      const next = str(data.next);
      return {
        total: num(data.total),
        cursor: list.length >= 10 && next !== cursor ? next : "",
        items: list.map((it) => ({
          id: num(it.review_id),
          author: user(
            it.author?.mid ?? it.mid,
            it.author?.uname,
            it.author?.avatar,
          ),
          content: str(it.content),
          score: num(it.score),
          time: str(it.push_time_str),
          progress: str(it.progress),
          likes: num(it.stat?.likes),
        })),
      };
    },

    async bangumiLongReviews(mediaId, latest, cursor) {
      const data = await get(
        "/pgc/review/long/list",
        {
          media_id: mediaId,
          ps: 10,
          sort: latest ? 1 : 0,
          ...(cursor ? { cursor } : {}),
        },
        "长评加载失败",
      );
      const list = arr(data.list);
      const next = str(data.next);
      return {
        total: num(data.total ?? data.count),
        cursor: list.length >= 5 && next !== cursor ? next : "",
        items: list.map((it) => ({
          id: num(it.review_id),
          author: user(it.author?.mid ?? it.mid, it.author?.uname, it.author?.avatar),
          content: str(it.content),
          score: num(it.score),
          time: str(it.push_time_str),
          progress: str(it.progress),
          likes: num(it.stat?.likes),
          title: str(it.title),
          articleId: num(it.article_id),
          spoiler: num(it.is_spoiler) === 1,
        })),
      };
    },

    async bangumiRelated(seasonId) {
      const data = await get(
        "/pgc/season/web/related/recommend",
        { season_id: seasonId },
        "相关推荐加载失败",
      );
      return arr(data.season)
        .filter((it) => num(it.season_id) && num(it.season_id) !== seasonId)
        .map((it) => ({
          seasonId: num(it.season_id),
          title: str(it.title),
          cover: d.poster(it.cover),
          badge: str(it.badge_info?.text || it.badge),
          badgeColor: str(it.badge_info?.bg_color),
          rating: num(it.rating?.score) ? num(it.rating.score).toFixed(1) : "",
          desc: str(it.new_ep?.index_show || it.subtitle),
        }));
    },

    async regionFeed(regionId, page) {
      const body = await raw({
        url: "/x/web-interface/region/feed/rcmd",
        params: {
          display_id: page,
          request_cnt: 20,
          from_region: regionId,
          device: "web",
          plat: 30,
        },
      });
      if (body.code === 62013) return [];
      return arr(unwrap(body, "分区内容加载失败").archives)
        .filter((a) => a.bvid)
        .map((a) =>
          d.video({ ...a, id: a.aid, pic: a.cover, owner: a.author ?? {} }),
        );
    },

    async liveRank(kind, roomId, uid, page) {
      const size = 20;
      if (kind === "online") {
        // 这个榜单不分页，一次返回全部
        const data = await get(
          "/xlive/general-interface/v1/rank/queryContributionRank",
          {
            ruid: uid,
            room_id: roomId,
            page: 1,
            page_size: 100,
            type: "online_rank",
            switch: "contribution_rank",
            platform: "web",
          },
          "在线榜加载失败",
          d.liveClient,
        );
        const items: LiveRankItem[] = arr(data.item).map((r) => ({
          ...user(r.is_mystery ? 0 : r.uid, r.name, r.face),
          rank: num(r.rank),
          guardLevel: num(r.guard_level),
          medal: medal(r.uinfo?.medal),
          value: num(r.score) ? `${num(r.score)} 贡献值` : "",
        }));
        return { items, total: num(data.count), cursor: "" };
      }
      if (kind === "guard") {
        const data = await get(
          "/xlive/app-room/v2/guardTab/topListNew",
          { ruid: uid, roomid: roomId, page, page_size: size },
          "大航海榜加载失败",
          d.liveClient,
        );
        const rows = [...(page === 1 ? arr(data.top3) : []), ...arr(data.list)];
        const items: LiveRankItem[] = rows.map((r) => ({
          ...user(r.uinfo?.uid, r.uinfo?.base?.name, r.uinfo?.base?.face),
          rank: num(r.rank),
          guardLevel: num(r.uinfo?.guard?.level),
          medal: medal(r.uinfo?.medal),
          value: r.accompany ? `陪伴 ${r.accompany} 天` : "",
        }));
        return {
          items,
          total: num(data.info?.num),
          cursor: page < num(data.info?.page) ? String(page + 1) : "",
        };
      }
      const data = await get(
        "/xlive/general-interface/v1/rank/getFansMembersRank",
        { ruid: uid, page, page_size: size },
        "粉丝团榜加载失败",
        d.liveClient,
      );
      const items: LiveRankItem[] = arr(data.item).map((r) => ({
        ...user(r.uid, r.name, r.face),
        rank: num(r.user_rank),
        guardLevel: num(r.guard_level),
        medal: medal(
          r.uinfo_medal ?? {
            name: r.medal_name,
            level: r.level,
            color_start: r.medal_color_start,
          },
        ),
        value: `${num(r.score) >= 1e4 ? `${(num(r.score) / 1e4).toFixed(1)}万` : num(r.score)} 亲密度`,
      }));
      return paged(items, page, size, num(data.num));
    },

    async liveDanmuColors(roomId) {
      const data = await get(
        "/xlive/web-room/v1/dM/GetDMConfigByGroup",
        { room_id: roomId },
        "弹幕颜色加载失败",
        d.liveClient,
      );
      return arr(data.group).flatMap((g) =>
        arr(g.color).map((c) => ({
          value: num(c.color),
          hex: d.hex(num(c.color)),
          name: str(c.name),
          group: DM_GROUPS[str(g.name)] ?? str(g.name),
          available: num(c.status) === 1,
        })),
      );
    },

    async myNotes(page) {
      const data = await get(
        "/x/note/list",
        { pn: page, ps: 12 },
        "笔记加载失败",
      );
      return paged(
        arr(data.list).map((n) => note(n)),
        page,
        12,
        num(data.page?.total),
      );
    },

    async publicNotes(aid, page) {
      const body = await raw({
        url: "/x/note/publish/list/archive",
        params: { oid: aid, oid_type: 0, pn: page, ps: 10 },
      });
      if (Number(body.code) !== 0) return { items: [], cursor: "", total: 0 };
      const data = body.data ?? {};
      return paged(
        arr(data.list).map((n) => note(n, aid)),
        page,
        10,
        num(data.page?.total),
      );
    },

    async noteDetail(aid, id, isPublic) {
      const data = isPublic
        ? await get("/x/note/publish/info", { cvid: id }, "读取笔记失败")
        : await get(
            "/x/note/info",
            { oid: aid, oid_type: 0, note_id: id },
            "读取笔记失败",
          );
      return {
        id,
        title: str(data.title) || "未命名笔记",
        summary: str(data.summary),
        segments: d.noteSegments(data.content),
      };
    },

    async copyFavResources(src, target, aids) {
      requireCsrf();
      if (src === target) throw new Error("目标收藏夹不能与当前收藏夹相同");
      const mid = /DedeUserID=(\d+)/.exec(getCookieString())?.[1] ?? "";
      const resources =
        aids === null
          ? arr(
              await get(
                "/x/v3/fav/resource/ids",
                { media_id: src, platform: "web" },
                "读取收藏夹内容失败",
              ),
            ).map((r) => `${r.id}:${r.type}`)
          : [...new Set(aids.filter((a) => a > 0))].map((a) => `${a}:2`);
      if (resources.length === 0) throw new Error("没有可复制的内容");
      for (let i = 0; i < resources.length; i += 40) {
        if (i > 0) await new Promise((r) => setTimeout(r, 800));
        try {
          await post(
            "/x/v3/fav/resource/copy",
            {
              src_media_id: src,
              tar_media_id: target,
              mid,
              resources: resources.slice(i, i + 40).join(","),
              platform: "web",
            },
            "复制收藏失败",
          );
        } catch (e) {
          if (i === 0) throw e;
          throw new Error(`已复制 ${i} 个，后续失败：${(e as Error).message}`);
        }
      }
      return resources.length;
    },

    async appealReasons() {
      const list = arr(
        await get(
          "/x/web-interface/archive/appeal/tags",
          {},
          "举报原因加载失败",
        ),
      );
      const usable = list.filter((t) => num(t.state) === 1 && !t.controls);
      const current = usable.filter((t) => num(t.weight) >= 9988);
      return (current.length ? current : usable.filter((t) => num(t.tid) <= 7))
        .sort((a, b) => num(b.weight) - num(a.weight))
        .map((t) => ({
          id: num(t.tid),
          name: str(t.name),
          hint: str(t.remark),
        }));
    },

    async submitAppeal(aid, reason, desc) {
      const form = new FormData();
      form.set("csrf", requireCsrf());
      form.set("aid", String(aid));
      form.set("tid", String(reason));
      form.set("desc", desc.trim());
      const buid = randomBytes(16).toString("hex").toUpperCase();
      unwrap(
        await direct(
          "https://api.bilibili.com/x/web-interface/appeal/v2/submit",
          form,
          { buid },
          `; Buid=${buid}`,
        ),
        "举报提交失败",
      );
    },

    async danmakuLikes(cid, ids) {
      const out: Record<string, { likes: number; liked: boolean }> = {};
      const valid = ids.filter((id) => /^\d+$/.test(id));
      if (!valid.length) return out;
      const body = await raw({
        url: "/x/v2/dm/thumbup/stats",
        params: { oid: cid, ids: valid.join(",") },
      });
      if (Number(body.code) !== 0) return out;
      for (const [id, v] of Object.entries<Raw>(body.data ?? {})) {
        out[id] = { likes: num(v?.likes), liked: num(v?.user_like) === 1 };
      }
      return out;
    },

    async commentDialog(type, oid, root, dialog, cursor) {
      const data = await get(
        "/x/v2/reply/dialog/cursor",
        { type, oid, root, dialog, size: 20, min_floor: cursor || 1 },
        "对话加载失败",
      );
      const items = arr(data.replies)
        .map(d.comment)
        .filter((c): c is CommentItem => c !== null);
      const max = num(data.cursor?.max_floor);
      const end =
        data.cursor?.is_end ||
        !items.length ||
        max >= num(data.dialog?.max_floor);
      return { items, total: 0, cursor: end ? "" : String(max + 1) };
    },

    async defaultSearch() {
      const body = await raw({ url: "/x/web-interface/search/default" });
      const show = str(body.data?.show_name);
      const keyword = str(body.data?.name) || show;
      return show && Number(body.code) === 0 ? { show, keyword } : null;
    },

    async articleCollection(id) {
      const data = await get(
        "/x/article/list/web/articles",
        { id },
        "文集加载失败",
      );
      return {
        name: str(data.list?.name) || "文集",
        summary: str(data.list?.summary),
        read: num(data.list?.read),
        articles: arr(data.articles).map((a) => ({
          id: num(a.id),
          title: str(a.title),
          view: num(a.stats?.view),
        })),
      };
    },

    async lyrics(sid) {
      const body = await raw({
        url: `${AUDIO_BASE}/song/lyric`,
        params: { sid },
      });
      return typeof body.data === "string" ? parseLrc(d.decode(body.data)) : [];
    },

    async audioPlaylists() {
      if (!isLoggedIn()) return [];
      const data = await get(
        `${AUDIO_BASE}/collections/list`,
        { pn: 1, ps: 50 },
        "歌单加载失败",
      );
      return arr(data.data).map((p) => ({
        id: num(p.id),
        title: str(p.title) || "未命名歌单",
        cover: img(p.cover),
        desc: str(p.desc),
        count: num(p.song),
        sids: arr(p.sids).map(num),
      }));
    },

    async audioBriefs(sids) {
      const out = [];
      for (let i = 0; i < sids.length; i += 5) {
        const batch = await Promise.all(
          sids.slice(i, i + 5).map(async (sid) => {
            const body = await raw({
              url: `${AUDIO_BASE}/song/info`,
              params: { sid },
            }).catch(() => null);
            const s = body?.data;
            return s
              ? {
                  sid,
                  title: str(s.title),
                  author: str(s.author || s.uname),
                  cover: img(s.cover),
                  duration: num(s.duration),
                }
              : null;
          }),
        );
        for (const b of batch) if (b) out.push(b);
      }
      return out;
    },

    async emotePackages() {
      const data = await get(
        "/x/emote/setting/panel",
        { business: "reply" },
        "表情包加载失败",
      );
      const added = arr(data.user_panel_packages).filter((p) => p.type !== 13);
      const ids = new Set(added.map((p) => p.id));
      return {
        added: added.map(emotePkg),
        available: arr(data.all_packages)
          .filter((p) => !p.flags?.no_access && !ids.has(p.id))
          .map(emotePkg),
      };
    },

    async setEmotePackage(id, add) {
      await post(
        `/x/emote/package/${add ? "add" : "remove"}`,
        { package_id: id, business: "reply" },
        add ? "添加表情包失败" : "移除表情包失败",
      );
    },

    async accountAssets() {
      requireCsrf();
      const now = Date.now();
      const [wallet, vip] = await Promise.all([
        direct(
          "https://pay.bilibili.com/paywallet/wallet/getUserWallet",
          { platformType: 3, timestamp: now, traceId: now, version: "1.0" },
          { "Content-Type": "application/json" },
        )
          .then((b) => b.data ?? null)
          .catch(() => null),
        get("/x/vip_point/homepage/combine", {}, "")
          .then((v) => v.point_info ?? null)
          .catch(() => null),
      ]);
      return {
        bcoin: wallet ? num(wallet.totalBp) : null,
        coupon: num(wallet?.couponBalance),
        vipPoint: vip ? num(vip.point) : null,
        expirePoint: num(vip?.expire_point),
      };
    },

    async vipPointLog(page) {
      const data = await get(
        "/x/vip_point/list",
        { pn: page, ps: 20 },
        "积分明细加载失败",
      );
      const items = arr(data.big_point_list).map((r) => ({
        point: num(r.point),
        time: num(r.change_time),
        remark: str(r.remark),
      }));
      return paged(items, page, 20, num(data.total));
    },

    async medalWall(mid) {
      const data = await get(
        "/xlive/web-ucenter/user/MedalWall",
        { target_id: mid },
        "勋章墙加载失败",
        d.liveClient,
      );
      return arr(data.list).map((r) => {
        const m = r.medal_info ?? {};
        return {
          id: num(m.medal_id),
          anchor: user(m.target_id, r.target_name, r.target_icon),
          medal: medal(r.uinfo_medal) ?? {
            name: str(m.medal_name),
            level: num(m.level),
            color: d.hex(num(m.medal_color_start)),
          },
          wearing: num(m.wearing_status) === 1,
          lit: r.uinfo_medal ? num(r.uinfo_medal.is_light) === 1 : true,
          intimacy: num(m.intimacy),
          nextIntimacy: num(m.next_intimacy),
        };
      });
    },

    async chargeRank(mid, level, page) {
      if (level < 0) {
        const data = await get(
          "/x/ugcpay-rank/elec/month/up",
          { up_mid: mid },
          "充电榜加载失败",
        );
        return {
          items: arr(data.list).map((r, i) => ({
            ...user(r.pay_mid, r.uname, r.avatar),
            rank: num(r.rank) || i + 1,
            days: 0,
          })),
          total: num(data.count),
          cursor: "",
          level: -1,
          levels: [],
        };
      }
      const size = 20;
      const data = await get(
        "/x/upower/up/member/rank/v2",
        { up_mid: mid, ps: size, pn: page, ...(level ? { privilege_type: level } : {}) },
        "充电榜加载失败",
      );
      const row = (r: Raw): ChargeRankItem => ({
        ...user(r.mid, r.nickname, r.avatar),
        rank: num(r.rank),
        days: num(r.day),
      });
      const current = num(data.privilege_type);
      const levels = arr(data.level_info).map((l) => ({
        id: num(l.privilege_type),
        name: str(l.name) || "包月充电",
        price: num(l.price) / 100,
        total: num(l.member_total),
      }));
      const total = levels.find((l) => l.id === current)?.total || num(data.member_total);
      const items = arr(data.rank_info).map(row);
      return {
        items,
        total,
        // 榜单最多公开前 100 名
        cursor: items.length >= size && page * size < Math.min(total, 100) ? String(page + 1) : "",
        level: current,
        levels,
        mine: num(data.user_info?.rank) > 0 ? row(data.user_info) : undefined,
      };
    },

    async creatorStats() {
      requireCsrf();
      const data = await get("/x/web/index/stat", {}, "创作数据加载失败", d.memberClient);
      return CREATOR_METRICS.map(([key, label, trend]) => ({
        key,
        label,
        trend,
        total: num(data[`total_${key}`]),
        inc: num(data[`incr_${key}`] ?? data[`inc_${key}`]),
      }));
    },

    async creatorTrend(type) {
      requireCsrf();
      const data = await get("/x/web/data/pandect", { type }, "趋势加载失败", d.memberClient);
      return arr(data)
        .map((r) => ({ date: num(r.date_key), value: num(r.total_inc) }))
        .sort((a, b) => a.date - b.date);
    },

    async loginLog() {
      requireCsrf();
      const data = await get(
        "/x/member/web/login/log",
        { jsonp: "jsonp", web_location: "333.33" },
        "登录记录加载失败",
      );
      return arr(data.list)
        .map((r) => ({ ip: str(r.ip), time: num(r.time), geo: str(r.geo) || "未知地点" }))
        .sort((a, b) => b.time - a.time);
    },

    async upMedia(mid) {
      const [lists, audios] = await Promise.all([
        optional("/x/article/up/lists", { mid, sort: 0 }),
        upAudios(mid, 1).catch(() => ({ items: [], cursor: "", total: 0 })),
      ]);
      return {
        collections: arr(lists?.lists).map((l) => ({
          id: num(l.id),
          name: str(l.name) || "文集",
          cover: l.image_url ? d.cover(String(l.image_url)) : "",
          count: num(l.articles_count),
          read: num(l.read),
        })),
        audios,
      };
    },

    upAudios,

    async audioMeta(sid) {
      const [stat, tags, members] = await Promise.all(
        ["stat", "tag", "member"].map((k) => optional(`${AUDIO_BASE}/${k}/song`, { sid })),
      );
      return {
        play: num(stat?.play),
        collect: num(stat?.collect),
        comment: num(stat?.comment),
        tags: [...new Set(arr(tags).map((t) => str(t.info)).filter(Boolean))],
        members: arr(members)
          .map((g) => ({
            role: AUDIO_ROLES[num(g.type)] ?? "",
            names: arr(g.list).map((m) => str(m.name)).filter(Boolean).join("、"),
          }))
          .filter((g) => g.role && g.names),
      };
    },
  };
}
