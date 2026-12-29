import type {
  ArchiveNote,
  CommentItem,
  UserRelationListPage,
  VideoItem,
} from "./index";

/** cursor 为空表示没有下一页 */
export interface ExtraPage<T> {
  items: T[];
  cursor: string;
  total: number;
}

export interface ExtraUser {
  mid: number;
  name: string;
  face: string;
}

export interface DynamicInteraction extends ExtraUser {
  key: string;
  text: string;
  time: string;
  emotes?: Record<string, string>;
  dynamicId?: string;
}

export interface LotteryDetail {
  status: "open" | "drawing" | "drawn" | "invalid";
  drawn: boolean;
  senderMid: number;
  /** 我发起的抽奖 */
  own: boolean;
  needFollow: boolean;
  followed: boolean;
  reposted: boolean;
  /** 充电抽奖：已开通对应档位 */
  charged: boolean;
  chargeLevel: string;
  chargeUrl: string;
  /** 预约抽奖的预约标题 */
  reserveTitle: string;
  drawTime: number;
  participants: number;
  participated: boolean;
  atCount: number;
  prizes: Array<{
    label: string;
    name: string;
    count: number;
    image: string;
    winners: ExtraUser[];
  }>;
}

export interface BangumiRankItem {
  seasonId: number;
  rank: number;
  title: string;
  cover: string;
  wideCover: string;
  badge: string;
  badgeColor: string;
  rating: string;
  indexShow: string;
  play: number;
  follow: number;
}

export interface BangumiReview {
  id: number;
  author: ExtraUser;
  content: string;
  score: number;
  time: string;
  progress: string;
  likes: number;
}

export interface MedalBadge {
  name: string;
  level: number;
  color: string;
}

export interface LiveRankItem extends ExtraUser {
  rank: number;
  guardLevel: number;
  medal?: MedalBadge;
  value: string;
}

export interface LiveDanmuColor {
  value: number;
  hex: string;
  name: string;
  group: string;
  available: boolean;
}

export interface NoteSummary {
  id: string;
  title: string;
  summary: string;
  time: string;
  likes: number;
  aid: number;
  bvid: string;
  cover: string;
  author?: ExtraUser;
}

export interface AppealReason {
  id: number;
  name: string;
  hint: string;
}

export interface ArticleCollection {
  name: string;
  summary: string;
  read: number;
  articles: Array<{ id: number; title: string; view: number }>;
}

export interface LyricLine {
  time: number;
  text: string;
}

export interface AudioPlaylist {
  id: number;
  title: string;
  cover: string;
  desc: string;
  count: number;
  sids: number[];
}

export interface AudioBrief {
  sid: number;
  title: string;
  author: string;
  cover: string;
  duration: number;
}

export interface EmotePackageItem {
  id: number;
  name: string;
  icon: string;
  tag: string;
  fixed: boolean;
}

export interface AccountAssets {
  bcoin: number | null;
  coupon: number;
  vipPoint: number | null;
  expirePoint: number;
}

export interface MedalWallItem {
  id: number;
  anchor: ExtraUser;
  medal: MedalBadge;
  wearing: boolean;
  lit: boolean;
  intimacy: number;
  nextIntimacy: number;
}

export interface BiliExtrasApi {
  dynamicInteractions(
    id: string,
    kind: "forward" | "like",
    cursor: string,
  ): Promise<ExtraPage<DynamicInteraction>>;
  lotteryDetail(id: string, businessType?: number): Promise<LotteryDetail | null>;
  /** 按抽奖类型完成关注、转发、预约或报名，返回最新状态 */
  joinLottery(
    id: string,
    businessType: number,
    mentions?: Array<{ mid: number; name: string }>,
  ): Promise<LotteryDetail>;
  cancelLotteryReserve(id: string): Promise<LotteryDetail>;
  relations(
    mid: number,
    mode: "same" | "friends" | "search",
    keyword: string,
    page: number,
  ): Promise<UserRelationListPage>;
  bangumiRank(seasonType: number): Promise<BangumiRankItem[]>;
  bangumiReviews(
    mediaId: number,
    latest: boolean,
    cursor: string,
  ): Promise<ExtraPage<BangumiReview>>;
  regionFeed(regionId: number, page: number): Promise<VideoItem[]>;
  liveRank(
    kind: "guard" | "fans",
    roomId: number,
    uid: number,
    page: number,
  ): Promise<ExtraPage<LiveRankItem>>;
  liveDanmuColors(roomId: number): Promise<LiveDanmuColor[]>;
  myNotes(page: number): Promise<ExtraPage<NoteSummary>>;
  publicNotes(aid: number, page: number): Promise<ExtraPage<NoteSummary>>;
  noteDetail(aid: number, id: string, isPublic: boolean): Promise<ArchiveNote>;
  /** aids 为 null 时复制整个收藏夹 */
  copyFavResources(
    src: number,
    target: number,
    aids: number[] | null,
  ): Promise<number>;
  appealReasons(): Promise<AppealReason[]>;
  submitAppeal(aid: number, reason: number, desc: string): Promise<void>;
  danmakuLikes(
    cid: number,
    ids: string[],
  ): Promise<Record<string, { likes: number; liked: boolean }>>;
  commentDialog(
    type: number,
    oid: string,
    root: string,
    dialog: string,
    cursor: string,
  ): Promise<ExtraPage<CommentItem>>;
  defaultSearch(): Promise<{ show: string; keyword: string } | null>;
  articleCollection(id: number): Promise<ArticleCollection>;
  lyrics(sid: number): Promise<LyricLine[]>;
  audioPlaylists(): Promise<AudioPlaylist[]>;
  audioBriefs(sids: number[]): Promise<AudioBrief[]>;
  emotePackages(): Promise<{
    added: EmotePackageItem[];
    available: EmotePackageItem[];
  }>;
  setEmotePackage(id: number, add: boolean): Promise<void>;
  accountAssets(): Promise<AccountAssets>;
  vipPointLog(
    page: number,
  ): Promise<ExtraPage<{ point: number; time: number; remark: string }>>;
  medalWall(mid: number): Promise<MedalWallItem[]>;
}

export type BiliExtraCall = <K extends keyof BiliExtrasApi>(
  method: K,
  ...args: Parameters<BiliExtrasApi[K]>
) => ReturnType<BiliExtrasApi[K]>;
