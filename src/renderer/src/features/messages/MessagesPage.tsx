import { AppDateField } from "@/components/ui/app-date-field";
import { isPhoneWidth } from "@/lib/platform";
import { formatDisplayedError } from "@/lib/ipc-error";
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  AtSign,
  Bell,
  BellOff,
  Eye,
  Heart,
  History,
  ImageIcon,
  Loader2,
  MapPin,
  MessageCircle,
  MessageSquare,
  MessageSquareText,
  Pin,
  RefreshCw,
  Reply,
  Search,
  Send,
  Share2,
  Settings2,
  Subtitles,
  Trash2,
  UserPlus,
} from "lucide-react";
import type {
  ChatEmote,
  ChatMessage,
  ChatShareCard,
  FootprintItem,
  FootprintKind,
  FootprintSyncProgress,
  MessageFeedItem,
  MessageFeedKind,
  MessageSession,
  MessageSessionFilter,
  MessageSettings,
  MessageUnread,
  NewFan,
  SystemNotice,
} from "@shared/types";
import { parseBiliAppPath } from "@shared/utils/bili-app-link";
import { BiliEmoteText } from "@/components/comment/BiliEmoteText";
import { EmotePickerButton } from "@/components/comment/EmotePickerButton";
import { BiliImage } from "@/components/ui/bili-image";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import { FollowActionButton } from "@/components/video/FollowActionButton";
import { useReplyEmotes } from "@/hooks/use-reply-emotes";
import { normalizeBiliImage } from "@/lib/bili-image";
import { openBiliHref } from "@/lib/open-bili-href";
import { usePageRefresh } from "@/lib/page-refresh";
import { SlidingTrack } from "@/components/ui/sliding-track";
import { cn, formatCount, formatDuration } from "@/lib/utils";
import { useAppStore } from "@/stores/app-store";

const REFRESH_EVENT = "bilidesk:refresh-messages";

type MessageTab =
  | "chat"
  | MessageFeedKind
  | "sent"
  | "myComments"
  | "myDanmaku"
  | "fans"
  | "sys"
  | "settings";

const TABS: Array<{
  id: MessageTab;
  label: string;
  icon: typeof MessageCircle;
  hint: string;
}> = [
  {
    id: "chat",
    label: "私信",
    icon: MessageCircle,
    hint: "会话、应援团与小助手",
  },
  { id: "reply", label: "回复我的", icon: Reply, hint: "别人回复你的评论" },
  {
    id: "sent",
    label: "我回复的",
    icon: MessageSquare,
    hint: "别人回复过的、你发出的评论",
  },
  {
    id: "myComments",
    label: "我的评论",
    icon: MessageSquareText,
    hint: "尽量收录的过往评论（含手机端）",
  },
  {
    id: "myDanmaku",
    label: "我的弹幕",
    icon: Subtitles,
    hint: "尽量收录的过往弹幕（含手机端）",
  },
  { id: "at", label: "@ 我的", icon: AtSign, hint: "评论与动态里的提及" },
  { id: "like", label: "收到的赞", icon: Heart, hint: "赞过你的人" },
  { id: "fans", label: "新增粉丝", icon: UserPlus, hint: "最近关注你的人" },
  { id: "sys", label: "系统通知", icon: Bell, hint: "官方通知" },
  {
    id: "settings",
    label: "消息设置",
    icon: Settings2,
    hint: "提醒、折叠与屏蔽词",
  },
];

const FILTERS: Array<{ id: MessageSessionFilter; label: string }> = [
  { id: "all", label: "全部" },
  { id: "followed", label: "已关注" },
  { id: "unfollowed", label: "未关注" },
  { id: "group", label: "应援团" },
  { id: "intercepted", label: "已拦截" },
];

const EMPTY_UNREAD: MessageUnread = {
  reply: 0,
  at: 0,
  like: 0,
  sys: 0,
  chat: 0,
  group: 0,
  dustbin: 0,
  fans: 0,
};

function tidyError(error: unknown): string {
  return formatDisplayedError(error, undefined, "操作失败");
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function formatMessageTime(seconds: number, fallback = ""): string {
  if (!seconds) return fallback;
  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) return fallback;
  const now = new Date();
  const hm = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  if (date.toDateString() === now.toDateString()) return hm;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return `昨天 ${hm}`;
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日 ${hm}`;
  }
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatChatStamp(seconds: number): string {
  if (!seconds) return "";
  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatNotifyDay(seconds: number): string {
  if (!seconds) return "";
  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return "今天";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "昨天";
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

function formatNotifyClock(seconds: number): string {
  if (!seconds) return "";
  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) return "";
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatNotifyStamp(seconds: number, previous?: ChatMessage): string {
  if (!seconds) return "";
  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) return "";
  const clock = formatNotifyClock(seconds);
  const sameDay =
    previous &&
    new Date(previous.time * 1000).toDateString() === date.toDateString();
  if (sameDay) return clock;
  if (date.toDateString() === new Date().toDateString()) return clock;
  if (date.getFullYear() === new Date().getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日 ${clock}`;
  }
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${clock}`;
}

function isMediaNotify(message: ChatMessage): boolean {
  return Boolean(message.cover || message.authorName || message.views);
}

function needsChatStamp(
  previous: ChatMessage | undefined,
  current: ChatMessage,
): boolean {
  if (!previous) return true;
  if (current.time - previous.time >= 5 * 60) return true;
  const prevDate = new Date(previous.time * 1000);
  const nextDate = new Date(current.time * 1000);
  return prevDate.toDateString() !== nextDate.toDateString();
}

function needsNotifyDay(
  previous: ChatMessage | undefined,
  current: ChatMessage,
): boolean {
  if (!previous) return true;
  return (
    new Date(previous.time * 1000).toDateString() !==
    new Date(current.time * 1000).toDateString()
  );
}

function unreadOf(tab: MessageTab, unread: MessageUnread): number {
  if (tab === "chat") return unread.chat + unread.group + unread.dustbin;
  if (tab === "reply") return unread.reply;
  if (tab === "at") return unread.at;
  if (tab === "like") return unread.like;
  if (tab === "sys") return unread.sys;
  if (tab === "fans") return unread.fans;
  return 0;
}

function aidToBvid(aid: number): string {
  const xor = 23442827791579n;
  const maxAid = 1n << 51n;
  const alphabet = "FcwAPNKTMug3GV5Lj7EJnHpWsx4tb8haYeviqBz6rkCy12mUSDQX9RdoZf";
  const bytes = ["B", "V", "1", "0", "0", "0", "0", "0", "0", "0", "0", "0"];
  let index = bytes.length - 1;
  let tmp = (maxAid | BigInt(aid)) ^ xor;
  while (tmp > 0n) {
    bytes[index] = alphabet[Number(tmp % 58n)];
    tmp /= 58n;
    index -= 1;
  }
  [bytes[3], bytes[9]] = [bytes[9], bytes[3]];
  [bytes[4], bytes[7]] = [bytes[7], bytes[4]];
  return bytes.join("");
}

function schemeToHttps(uri: string): string | null {
  const video = uri.match(/^bilibili:\/\/video\/(\d+)/);
  if (video) return `https://www.bilibili.com/video/av${video[1]}`;
  const space = uri.match(/^bilibili:\/\/space\/(\d+)/);
  if (space) return `https://space.bilibili.com/${space[1]}`;
  const live = uri.match(/^bilibili:\/\/live\/(\d+)/);
  if (live) return `https://live.bilibili.com/${live[1]}`;
  const article = uri.match(/^bilibili:\/\/article\/(\d+)/);
  if (article) return `https://www.bilibili.com/read/cv${article[1]}`;
  const opus = uri.match(
    /^bilibili:\/\/(?:opus\/detail|following\/detail)\/(\d+)/,
  );
  if (opus) return `https://www.bilibili.com/opus/${opus[1]}`;
  return null;
}

function includesTerm(text: string, keyword: string): boolean {
  const term = keyword.trim().toLowerCase();
  if (!term) return true;
  return text.toLowerCase().includes(term);
}

function canLocate(item: MessageFeedItem): boolean {
  return item.subjectId > 0 && (item.sourceId > 0 || item.rootId > 0);
}

function locateComment(
  item: MessageFeedItem,
  navigate: (path: string) => void,
): void {
  const rpid = item.sourceId || item.rootId;
  const root = item.rootId || rpid;
  const type = item.businessId || 1;
  const oid = item.subjectId;
  if (!rpid || !oid) {
    void openTarget(item.uri, navigate);
    return;
  }
  const query = `?rpid=${rpid}&root=${root}`;
  const bv = item.uri.match(/\/video\/(BV[0-9A-Za-z]+)/);
  if (bv) {
    navigate(`/video/${bv[1]}${query}`);
    return;
  }
  if (type === 1) {
    navigate(`/video/${aidToBvid(oid)}${query}`);
    return;
  }
  if (type === 12) {
    navigate(`/article/${oid}${query}`);
    return;
  }
  if (type === 11 || type === 17) {
    navigate(`/dynamic/${oid}${query}`);
    return;
  }
  void openTarget(item.uri, navigate);
}

async function openTarget(
  uri: string,
  navigate: (path: string) => void,
): Promise<void> {
  const raw = uri.trim();
  if (!raw) return;
  const href = raw.startsWith("bilibili://")
    ? (schemeToHttps(raw) ?? raw)
    : raw;
  const av = href.match(/\/video\/av(\d+)/i);
  if (av) {
    navigate(`/video/${aidToBvid(Number(av[1]))}`);
    return;
  }
  const direct = parseBiliAppPath(href);
  if (direct) {
    navigate(direct);
    return;
  }
  await openBiliHref(href, navigate);
}

function refreshUnread(): void {
  window.dispatchEvent(new Event("bilidesk:msg-unread"));
}

const LOCAL_SENT_KEY = "bilidesk:my-sent-replies";

function readLocalSent(): MessageFeedItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_SENT_KEY);
    const parsed = raw ? (JSON.parse(raw) as MessageFeedItem[]) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 40) : [];
  } catch {
    return [];
  }
}

function rememberLocalSent(item: MessageFeedItem): void {
  const next = [
    item,
    ...readLocalSent().filter((row) => row.id !== item.id),
  ].slice(0, 40);
  localStorage.setItem(LOCAL_SENT_KEY, JSON.stringify(next));
}

function withSelfAvatar(item: MessageFeedItem): MessageFeedItem {
  const self = useAppStore.getState().user;
  if (!self) return item;
  const face = self.face || "";
  const name = self.name || "我";
  const users = item.users.length
    ? item.users.map((user, index) =>
        index === 0
          ? {
              mid: user.mid || self.mid || 0,
              name: user.name === "我" || !user.name ? name : user.name,
              face: user.face || face,
            }
          : user,
      )
    : [{ mid: self.mid || 0, name, face }];
  return { ...item, users };
}

function sourceNote(source: number): string {
  if (source >= 8 && source <= 11) return "自动回复";
  return "";
}

/** 系统提示正文是一段 JSON，界面上只显示里面的 text */
function systemHintText(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith("[")) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const parts: string[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object" || !("text" in item)) return null;
      const value = (item as { text?: unknown }).text;
      if (typeof value !== "string") return null;
      parts.push(value);
    }
    return parts.join("") || null;
  } catch {
    return null;
  }
}

function isSystemHint(message: ChatMessage): boolean {
  return message.source === 18 || systemHintText(message.text) !== null;
}

function RichText({ text, emotes }: { text: string; emotes: ChatEmote[] }) {
  const extra = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of emotes) map[item.text] = item.url;
    return map;
  }, [emotes]);
  return <BiliEmoteText text={text} emotes={extra} />;
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="flex h-full min-h-[240px] flex-col items-center justify-center px-8 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <MessageCircle className="h-5 w-5" />
      </div>
      <p className="text-sm font-medium">{title}</p>
      <p className="mt-1 max-w-xs text-xs leading-5 text-muted-foreground">
        {detail}
      </p>
    </div>
  );
}

export function MessagesPage() {
  const user = useAppStore((state) => state.user);
  const loggedIn = Boolean(user?.isLogin && (user.mid ?? 0) > 0);
  const [tab, setTab] = useState<MessageTab>("chat");
  const [keyword, setKeyword] = useState("");
  const [unread, setUnread] = useState<MessageUnread>(EMPTY_UNREAD);

  const loadUnread = useCallback(async () => {
    try {
      setUnread(await window.biliDesk.bili.getMessageUnread());
    } catch {
      // 侧边栏会继续轮询
    }
  }, []);

  useEffect(() => {
    if (!loggedIn) return;
    void loadUnread();
    const onRefresh = () => void loadUnread();
    window.addEventListener("bilidesk:msg-unread", onRefresh);
    window.addEventListener(REFRESH_EVENT, onRefresh);
    return () => {
      window.removeEventListener("bilidesk:msg-unread", onRefresh);
      window.removeEventListener(REFRESH_EVENT, onRefresh);
    };
  }, [loggedIn, loadUnread]);

  if (!loggedIn) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-card/40">
          <MessageCircle className="h-7 w-7 text-primary" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">消息</h2>
          <p className="text-sm text-muted-foreground">
            登录后可查看私信、回复、@、赞和系统通知
          </p>
        </div>
        <Button asChild>
          <Link to="/login">去登录</Link>
        </Button>
      </div>
    );
  }

  const current = TABS.find((item) => item.id === tab) ?? TABS[0];

  return (
    <div className="m-stack m-messages flex h-full min-h-0 overflow-hidden">
      <aside className="m-hstrip flex w-[212px] shrink-0 flex-col border-r border-border/70 bg-card/20">
        <div className="m-hide px-4 pb-3 pt-5">
          <h2 className="text-base font-semibold tracking-tight">消息</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            与官网消息中心同步
          </p>
        </div>
        <SlidingTrack
          activeId={tab}
          className="m-row flex flex-col gap-1 px-2"
        >
          {TABS.map((item) => {
            const Icon = item.icon;
            const count = unreadOf(item.id, unread);
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-slide-id={item.id}
                onClick={() => setTab(item.id)}
                className={cn(
                  "relative z-[1] flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm transition-colors",
                  active
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {count > 0 && (
                  <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-medium leading-none text-primary-foreground">
                    {count > 99 ? "99+" : count}
                  </span>
                )}
              </button>
            );
          })}
        </SlidingTrack>
      </aside>
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="m-msg-head flex shrink-0 items-center justify-between gap-4 border-b border-border/60 px-5 py-3.5">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">{current.label}</h3>
            <p className="text-xs text-muted-foreground">{current.hint}</p>
          </div>
          {tab !== "settings" && (
            <label className="relative w-64 shrink-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="搜索当前列表"
                className="h-9 w-full rounded-full border border-border bg-background/70 pl-9 pr-3 text-sm outline-none ring-primary/30 placeholder:text-muted-foreground focus:ring-2"
              />
            </label>
          )}
        </header>
        <div className="min-h-0 flex-1">
          {tab === "chat" && (
            <ChatDesk keyword={keyword} onChanged={refreshUnread} />
          )}
          {(tab === "reply" ||
            tab === "at" ||
            tab === "like" ||
            tab === "sent") && (
            <FeedList kind={tab} keyword={keyword} onChanged={refreshUnread} />
          )}
          {(tab === "myComments" || tab === "myDanmaku") && (
            <FootprintList
              kind={tab === "myComments" ? "comment" : "danmaku"}
              keyword={keyword}
            />
          )}
          {tab === "fans" && <FansList keyword={keyword} />}
          {tab === "sys" && (
            <NoticeList keyword={keyword} onChanged={refreshUnread} />
          )}
          {tab === "settings" && <SettingsPanel />}
        </div>
      </section>
    </div>
  );
}

type FootprintRange = "all" | "7" | "30" | "90" | "custom";

function rangeToTs(
  range: FootprintRange,
  customFrom: string,
  customTo: string,
) {
  const now = Math.floor(Date.now() / 1000);
  if (range === "all") return { fromTs: undefined, toTs: undefined };
  if (range === "custom") {
    const from = customFrom
      ? Math.floor(new Date(`${customFrom}T00:00:00`).getTime() / 1000)
      : undefined;
    const to = customTo
      ? Math.floor(new Date(`${customTo}T23:59:59`).getTime() / 1000)
      : undefined;
    return {
      fromTs: Number.isFinite(from) ? from : undefined,
      toTs: Number.isFinite(to) ? to : undefined,
    };
  }
  const days = Number(range);
  return { fromTs: now - days * 86400, toTs: now };
}

function footprintTargetLabel(item: FootprintItem): string {
  if (item.bvid) return item.bvid;
  if (item.kind === "danmaku" && item.oid > 0) return `av${item.oid}`;
  if (item.type === 12) return `专栏 cv${item.oid}`;
  if (item.type === 11 || item.type === 17) return `动态 ${item.oid}`;
  if (item.oid > 0) return `av${item.oid}`;
  return "未知来源";
}

function openFootprintItem(
  item: FootprintItem,
  navigate: (path: string) => void,
): void {
  if (item.kind === "danmaku") {
    const bvid = item.bvid || (item.oid > 0 ? aidToBvid(item.oid) : "");
    if (!bvid) return;
    const t =
      item.progressMs != null
        ? Math.max(0, Math.floor(item.progressMs / 1000))
        : 0;
    navigate(t > 0 ? `/video/${bvid}?t=${t}` : `/video/${bvid}`);
    return;
  }
  const rpid = Number(item.rpid) || 0;
  const query = rpid > 0 ? `?rpid=${rpid}&root=${rpid}` : "";
  if (item.type === 12 && item.oid > 0) {
    navigate(`/article/${item.oid}${query}`);
    return;
  }
  if ((item.type === 11 || item.type === 17) && item.oid > 0) {
    navigate(`/dynamic/${item.oid}${query}`);
    return;
  }
  if (item.oid > 0) {
    navigate(`/video/${aidToBvid(item.oid)}${query}`);
  }
}

function FootprintList({
  kind,
  keyword,
}: {
  kind: FootprintKind;
  keyword: string;
}) {
  const navigate = useNavigate();
  const [items, setItems] = useState<FootprintItem[]>([]);
  const [total, setTotal] = useState(0);
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [range, setRange] = useState<FootprintRange>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [progress, setProgress] = useState<FootprintSyncProgress>({
    running: false,
    phase: "idle",
    fetched: 0,
    totalHint: 0,
    message: "",
  });
  const debouncedKeyword = useDebounced(keyword, 280);

  const load = useCallback(
    async (offset: number, append: boolean) => {
      setLoading(true);
      setError("");
      try {
        const { fromTs, toTs } = rangeToTs(range, customFrom, customTo);
        const page = await window.biliDesk.bili.listFootprint({
          kind,
          keyword: debouncedKeyword,
          fromTs,
          toTs,
          offset,
          limit: 40,
        });
        setItems((prev) => (append ? [...prev, ...page.items] : page.items));
        setTotal(page.total);
        setSyncedAt(page.syncedAt);
        setHasMore(page.hasMore);
      } catch (err) {
        setError(formatDisplayedError(err, undefined, "操作失败"));
      } finally {
        setLoading(false);
      }
    },
    [kind, debouncedKeyword, range, customFrom, customTo],
  );

  useEffect(() => {
    void load(0, false);
  }, [load]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = (delay: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void load(0, false);
      }, delay);
    };
    void window.biliDesk.bili.getFootprintSyncStatus().then(setProgress);
    const stop = window.biliDesk.bili.onFootprintProgress((next) => {
      setProgress(next);
      const finished =
        !next.running &&
        (next.phase === "done" ||
          next.phase === "idle" ||
          next.phase === "error");
      if (finished) refresh(0);
      else if (next.phase === "recent") refresh(600);
    });
    return () => {
      if (timer) clearTimeout(timer);
      stop();
    };
  }, [load]);

  const sync = async (reset = false) => {
    setError("");
    try {
      const status = await window.biliDesk.bili.syncFootprint(kind, { reset });
      if (status.phase === "error" && status.message) {
        setError(status.message);
      }
      await load(0, false);
    } catch (err) {
      setError(formatDisplayedError(err, undefined, "操作失败"));
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border/50 px-5 py-2.5">
        <SlidingTrack activeId={range} className="flex flex-wrap items-center gap-2">
          {(
            [
              ["all", "全部"],
              ["7", "近 7 天"],
              ["30", "近 30 天"],
              ["90", "近 90 天"],
              ["custom", "自定义"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-slide-id={id}
              onClick={() => setRange(id)}
              className={cn(
                "relative z-[1] rounded-full px-2.5 py-1 text-xs transition-colors",
                range === id
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </SlidingTrack>
        {range === "custom" && (
          <div className="flex items-center gap-1.5 text-xs">
            <AppDateField
              value={customFrom}
              aria-label="开始日期"
              onChange={setCustomFrom}
              className="h-7 rounded-md border border-border bg-background/70 px-2"
            />
            <span className="text-muted-foreground">至</span>
            <AppDateField
              value={customTo}
              aria-label="结束日期"
              onChange={setCustomTo}
              className="h-7 rounded-md border border-border bg-background/70 px-2"
            />
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
          {progress.running ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => void window.biliDesk.bili.abortFootprintSync()}
            >
              停止
            </Button>
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void sync(false)}
              >
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                同步历史
              </Button>
              <Button
                size="sm"
                variant="ghost"
                title="清空游标后全量重拉"
                onClick={() => void sync(true)}
              >
                <History className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
        </div>
      </div>
      <div className="shrink-0 space-y-2 border-b border-border/40 px-5 py-2.5 text-[11px] text-muted-foreground">
        <p>
          共 {total} 条
          {syncedAt
            ? ` · 最近同步 ${formatMessageTime(Math.floor(syncedAt / 1000))}`
            : " · 尚未同步"}
          {!progress.running && progress.message && progress.phase !== "idle"
            ? ` · ${progress.message}`
            : ""}
        </p>
        {(progress.running ||
          progress.phase === "challenge" ||
          progress.phase === "error") && (
          <div
            className={cn(
              "rounded-xl border px-3 py-2.5",
              progress.phase === "error"
                ? "border-destructive/30 bg-destructive/10"
                : progress.phase === "challenge"
                  ? "border-amber-500/30 bg-amber-500/10"
                  : "border-primary/25 bg-primary/10",
            )}
          >
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p
                className={cn(
                  "text-xs font-medium",
                  progress.phase === "error"
                    ? "text-destructive"
                    : progress.phase === "challenge"
                      ? "text-amber-200"
                      : "text-foreground",
                )}
              >
                {progress.phase === "challenge"
                  ? "人机验证"
                  : progress.phase === "comment"
                    ? "同步评论中"
                    : progress.phase === "danmaku"
                      ? "同步弹幕中"
                      : progress.phase === "verify"
                        ? "核对已删除"
                        : progress.phase === "recent"
                          ? "补近期发言"
                          : progress.phase === "error"
                            ? "同步失败"
                            : "同步中"}
                {progress.phase !== "verify" &&
                progress.phase !== "recent" &&
                progress.page
                  ? ` · 第 ${progress.page} 页`
                  : ""}
              </p>
              <span className="tabular-nums text-[11px] text-muted-foreground">
                {progress.totalHint > 0
                  ? `${Math.min(progress.fetched, progress.totalHint)} / ${progress.totalHint}`
                  : progress.fetched > 0
                    ? `已拉取 ${progress.fetched}`
                    : progress.running
                      ? "准备中"
                      : ""}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-secondary/80">
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-300",
                  progress.phase === "error"
                    ? "bg-destructive"
                    : progress.phase === "challenge"
                      ? "bg-amber-400"
                      : "bg-primary",
                )}
                style={{
                  width: `${
                    progress.phase === "challenge"
                      ? 12
                      : progress.totalHint > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (progress.fetched / progress.totalHint) * 100,
                            ),
                          )
                        : progress.running
                          ? Math.min(90, 8 + progress.fetched / 5)
                          : 0
                  }%`,
                }}
              />
            </div>
            {progress.message && (
              <p className="mt-1.5 text-[11px] leading-5 text-muted-foreground">
                {progress.message}
              </p>
            )}
          </div>
        )}
        <p>
          AICU 是别人按自己的进度爬的库，不是实时接口。你这个号在他们库里最新到
          10 月 6
          日，所以索引再同步也还是那天。同步还会把「我回复的」，以及这条日期之后你看过的视频评论区（含楼中楼）尽量补进来。没看过的视频、或楼中楼埋得特别深的，这里仍然可能没有。在本应用里新发的会马上记上。
        </p>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3">
        {error && (
          <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}
        {items.map((item) => (
          <article
            key={item.id}
            className="rounded-2xl border border-border/60 bg-card/30 px-4 py-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="whitespace-pre-wrap break-words text-sm leading-6">
                  <BiliEmoteText text={item.text || "（无内容）"} />
                </p>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <span>{formatMessageTime(item.time)}</span>
                  <span>·</span>
                  <span>{footprintTargetLabel(item)}</span>
                  {item.kind === "danmaku" && item.progressMs != null && (
                    <>
                      <span>·</span>
                      <span>
                        {Math.floor(item.progressMs / 1000 / 60)}:
                        {String(
                          Math.floor((item.progressMs / 1000) % 60),
                        ).padStart(2, "0")}
                      </span>
                    </>
                  )}
                  <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                    {item.source === "local"
                      ? "本机"
                      : item.source === "bili"
                        ? "官方"
                        : "索引"}
                  </Badge>
                </div>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!(item.bvid || item.oid > 0)}
                  onClick={() => openFootprintItem(item, navigate)}
                >
                  <Eye className="mr-1 h-3.5 w-3.5" />
                  查看
                </Button>
                {item.kind === "comment" && item.rpid && item.oid > 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => openFootprintItem(item, navigate)}
                  >
                    <MapPin className="mr-1 h-3.5 w-3.5" />
                    定位
                  </Button>
                )}
              </div>
            </div>
          </article>
        ))}
        {!loading && items.length === 0 && !error && (
          <EmptyState
            title={kind === "comment" ? "还没有评论足迹" : "还没有弹幕足迹"}
            detail="点右上角「同步历史」拉取过往记录，并对照 B 站去掉已经删除的评论；之后在本应用里发的会自动记入。"
          />
        )}
        {hasMore && (
          <Button
            variant="ghost"
            disabled={loading}
            onClick={() => void load(items.length, true)}
          >
            {loading ? "加载中" : "加载更多"}
          </Button>
        )}
        {loading && items.length === 0 && (
          <p className="py-10 text-center text-xs text-muted-foreground">
            正在加载…
          </p>
        )}
      </div>
    </div>
  );
}

function useDebounced(value: string, delay: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function ChatDesk({
  keyword,
  onChanged,
}: {
  keyword: string;
  onChanged: () => void;
}) {
  const [filter, setFilter] = useState<MessageSessionFilter>("all");
  const [sessions, setSessions] = useState<MessageSession[]>([]);
  const [endTs, setEndTs] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    session: MessageSession;
  } | null>(null);
  const [removeTarget, setRemoveTarget] = useState<MessageSession | null>(null);

  const load = useCallback(
    async (append: boolean, cursor: number) => {
      setLoading(true);
      setError("");
      try {
        const page = await window.biliDesk.bili.getMessageSessions(
          filter,
          cursor,
        );
        setSessions((current) => {
          const merged = append ? [...current, ...page.items] : page.items;
          const seen = new Set<string>();
          return merged.filter((item) => {
            const key = `${item.sessionType}:${item.talkerId}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
        });
        setEndTs(page.endTs);
        setHasMore(page.hasMore);
        if (!append) {
          setSelectedId((current) => {
            if (
              current &&
              page.items.some(
                (item) => `${item.sessionType}:${item.talkerId}` === current,
              )
            ) {
              return current;
            }
            if (isPhoneWidth()) return "";
            const first = page.items[0];
            return first ? `${first.sessionType}:${first.talkerId}` : "";
          });
        }
      } catch (err) {
        setError(tidyError(err));
      } finally {
        setLoading(false);
      }
    },
    [filter],
  );

  useEffect(() => {
    void load(false, 0);
  }, [load]);

  usePageRefresh(REFRESH_EVENT, () => load(false, 0));

  const listRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const loadingRef = useRef(false);
  loadingRef.current = loading;

  useEffect(() => {
    const root = listRef.current;
    const target = sentinelRef.current;
    if (!root || !target || !hasMore || error) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !loadingRef.current) {
          void load(true, endTs);
        }
      },
      { root, rootMargin: "200px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, endTs, error, load]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [menu]);

  const dropSession = (session: MessageSession) => {
    const key = `${session.sessionType}:${session.talkerId}`;
    setSessions((current) => {
      const next = current.filter(
        (item) => `${item.sessionType}:${item.talkerId}` !== key,
      );
      setSelectedId((currentId) => {
        if (currentId !== key) return currentId;
        if (isPhoneWidth()) return "";
        const fallback = next[0];
        return fallback ? `${fallback.sessionType}:${fallback.talkerId}` : "";
      });
      return next;
    });
  };

  const runSessionAction = async (
    session: MessageSession,
    action: "pin" | "mute",
  ) => {
    setMenu(null);
    try {
      if (action === "pin") {
        const next = !session.pinned;
        await window.biliDesk.bili.setChatPinned(
          session.talkerId,
          session.sessionType,
          next,
        );
        patchSession(session.talkerId, session.sessionType, { pinned: next });
      } else {
        const next = !session.muted;
        await window.biliDesk.bili.setChatMuted(
          session.talkerId,
          session.sessionType,
          next,
        );
        patchSession(session.talkerId, session.sessionType, { muted: next });
      }
    } catch (err) {
      setError(tidyError(err));
    }
  };

  const visibleSessions = sessions
    .filter((item) => includesTerm(`${item.name} ${item.preview}`, keyword))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  const selected =
    sessions.find(
      (item) => `${item.sessionType}:${item.talkerId}` === selectedId,
    ) ?? null;

  const patchSession = (
    talkerId: string,
    sessionType: number,
    patch: Partial<MessageSession>,
  ) => {
    setSessions((current) =>
      current.map((item) =>
        item.talkerId === talkerId && item.sessionType === sessionType
          ? { ...item, ...patch }
          : item,
      ),
    );
  };

  return (
    <div className={cn("m-chat flex h-full min-h-0", selected && "m-chat-open")}>
      {selected && isPhoneWidth() && (
        <button type="button" data-mobile-back className="m-chat-back" onClick={() => setSelectedId("")}>
          <span className="m-chat-back-icon">‹</span>
          <span className="m-chat-back-title">{selected.name || "会话"}</span>
          <span className="m-chat-back-icon" />
        </button>
      )}
      <div className="m-chat-list flex w-[320px] shrink-0 flex-col border-r border-border/60">
        <div className="flex gap-1 overflow-x-auto px-3 py-3">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={cn(
                "shrink-0 rounded-full px-2.5 py-1 text-xs transition-colors",
                filter === item.id
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div
          ref={listRef}
          className="scrollbar-overlay min-h-0 flex-1 overflow-y-auto"
        >
          {error && (
            <p className="px-4 py-6 text-center text-xs text-destructive">
              {error}
            </p>
          )}
          {!error && sessions.length === 0 && !loading && (
            <EmptyState title="没有会话" detail="这个分类下还没有消息。" />
          )}
          {!error &&
            sessions.length > 0 &&
            visibleSessions.length === 0 &&
            !loading && (
              <EmptyState
                title="没有匹配的会话"
                detail="换个关键词，或先加载更早的会话。"
              />
            )}
          {visibleSessions.map((item) => {
            const key = `${item.sessionType}:${item.talkerId}`;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedId(key)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  if (!isPhoneWidth()) setSelectedId(key);
                  setMenu({
                    x: event.clientX,
                    y: event.clientY,
                    session: item,
                  });
                }}
                className={cn(
                  "flex w-full items-start gap-3 px-3 py-3 text-left transition-colors",
                  key === selectedId
                    ? "bg-primary/10"
                    : "hover:bg-secondary/70",
                )}
              >
                <Avatar name={item.name} face={item.face} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "min-w-0 truncate text-sm font-medium",
                        item.special && "text-pink-400",
                      )}
                    >
                      {item.name || "用户"}
                    </span>
                    {item.special && <SpecialFollowTag />}
                    {item.pinned && (
                      <Pin className="h-3 w-3 shrink-0 text-primary" />
                    )}
                    {item.muted && (
                      <BellOff className="h-3 w-3 shrink-0 text-muted-foreground" />
                    )}
                    <span className="ml-auto shrink-0 text-[10px] text-muted-foreground">
                      {formatMessageTime(item.time)}
                    </span>
                  </span>
                  <span className="mt-1 flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                      {item.preview || "暂无消息"}
                    </span>
                    {item.unread > 0 && (
                      <span className="rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">
                        {item.unread > 99 ? "99+" : item.unread}
                      </span>
                    )}
                  </span>
                </span>
              </button>
            );
          })}
          {hasMore && (
            <div ref={sentinelRef} className="p-3">
              <Button
                variant="ghost"
                size="sm"
                className="w-full gap-1.5"
                disabled={loading}
                onClick={() => void load(true, endTs)}
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {loading ? "正在加载更早的会话" : "更早的会话"}
              </Button>
            </div>
          )}
          {!hasMore && sessions.length > 20 && !loading && (
            <p className="py-4 text-center text-[11px] text-muted-foreground">
              没有更早的会话了
            </p>
          )}
          {loading && sessions.length === 0 && (
            <p className="px-4 py-8 text-center text-xs text-muted-foreground">
              正在同步会话…
            </p>
          )}
        </div>
      </div>
      <ChatPane
        session={selected}
        keyword={keyword}
        onChanged={onChanged}
        onPatch={patchSession}
        onRemoved={(talkerId, sessionType) => {
          const target = sessions.find(
            (item) =>
              item.talkerId === talkerId && item.sessionType === sessionType,
          );
          if (target) dropSession(target);
          else setSelectedId("");
        }}
      />
      {menu &&
        createPortal(
          <SessionContextMenu
            x={menu.x}
            y={menu.y}
            session={menu.session}
            onClose={() => setMenu(null)}
            onPin={() => void runSessionAction(menu.session, "pin")}
            onMute={() => void runSessionAction(menu.session, "mute")}
            onRemove={() => {
              setRemoveTarget(menu.session);
              setMenu(null);
            }}
          />,
          document.body,
        )}
      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="移除这个会话？"
        description="只从列表里拿掉，聊天记录还在。之后有新消息会再出现。"
        confirmLabel="移除"
        destructive
        onCancel={() => setRemoveTarget(null)}
        onConfirm={() => {
          const target = removeTarget;
          setRemoveTarget(null);
          if (!target) return;
          void window.biliDesk.bili
            .removeChatSession(target.talkerId, target.sessionType)
            .then(() => dropSession(target))
            .catch((err) => setError(tidyError(err)));
        }}
      />
    </div>
  );
}

function SessionContextMenu({
  x,
  y,
  session,
  onClose,
  onPin,
  onMute,
  onRemove,
}: {
  x: number;
  y: number;
  session: MessageSession;
  onClose: () => void;
  onPin: () => void;
  onMute: () => void;
  onRemove: () => void;
}) {
  const width = 168;
  const left = Math.max(8, Math.min(x, window.innerWidth - width - 8));
  const top = Math.max(8, Math.min(y, window.innerHeight - 140));
  const itemClass =
    "flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-secondary";
  return (
    <>
      <button
        type="button"
        className="fixed inset-0 z-[20000] cursor-default"
        aria-label="关闭菜单"
        onClick={onClose}
        onContextMenu={(event) => {
          event.preventDefault();
          onClose();
        }}
      />
      <div
        data-glass-popover=""
        role="menu"
        className="bili-glass fixed z-[20001] w-[168px] overflow-hidden rounded-xl border border-border bg-card py-1 shadow-2xl"
        style={{ left, top }}
        onContextMenu={(event) => event.preventDefault()}
      >
        <button type="button" className={itemClass} onClick={onPin}>
          <Pin className="h-4 w-4 text-muted-foreground" />
          {session.pinned ? "取消置顶" : "置顶"}
        </button>
        <button type="button" className={itemClass} onClick={onMute}>
          <BellOff className="h-4 w-4 text-muted-foreground" />
          {session.muted ? "取消免打扰" : "免打扰"}
        </button>
        <div className="my-1 border-t border-border/70" />
        <button
          type="button"
          className={cn(itemClass, "text-destructive")}
          onClick={onRemove}
        >
          <Trash2 className="h-4 w-4" />
          移除会话
        </button>
      </div>
    </>
  );
}

function SpecialFollowTag() {
  return (
    <span className="shrink-0 rounded border border-pink-400/60 px-1 text-[10px] leading-4 text-pink-400">
      特别关注
    </span>
  );
}

function Avatar({ name, face }: { name: string; face: string }) {
  if (face) {
    return (
      <BiliImage
        src={face}
        alt=""
        className="h-10 w-10 shrink-0 rounded-full object-cover"
      />
    );
  }
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-medium">
      {(name || "消").slice(0, 1)}
    </span>
  );
}

function editorText(root: HTMLElement): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.textContent ?? "");
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    if (node.dataset.emote) {
      parts.push(node.dataset.emote);
      return;
    }
    if (node.tagName === "BR") {
      parts.push("\n");
      return;
    }
    const block = node.tagName === "DIV" || node.tagName === "P";
    if (block && parts.length > 0 && !parts[parts.length - 1]?.endsWith("\n")) {
      parts.push("\n");
    }
    node.childNodes.forEach(walk);
  };
  root.childNodes.forEach(walk);
  const text = parts.join("").replace(/\u00a0/g, " ");
  return text === "\n" ? "" : text;
}

function placeCaretAtEnd(root: HTMLElement) {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(root);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
}

function insertAtCaret(root: HTMLElement, node: Node) {
  root.focus();
  const selection = window.getSelection();
  const range =
    selection && selection.rangeCount > 0 && root.contains(selection.anchorNode)
      ? selection.getRangeAt(0)
      : null;
  if (!range) {
    root.appendChild(node);
    placeCaretAtEnd(root);
    return;
  }
  range.deleteContents();
  range.insertNode(node);
  range.setStartAfter(node);
  range.collapse(true);
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function sharePreview(kind: ChatShareCard["kind"]): string {
  if (kind === "article") return "[专栏]";
  if (kind === "dynamic") return "[动态]";
  if (kind === "live") return "[直播]";
  return "[视频]";
}

async function shareCardFromInput(raw: string): Promise<ChatShareCard | null> {
  const text = raw.trim();
  const video = text.match(/(?:bilibili\.com\/video\/)?(BV[0-9A-Za-z]+)/i);
  if (video && /BV/i.test(text) && !/live\.bilibili\.com/i.test(text)) {
    const detail = await window.biliDesk.bili.getVideo(video[1]);
    return {
      kind: "video",
      title: detail.title,
      cover: detail.cover,
      bvid: detail.bvid,
      aid: detail.aid,
      views: detail.stat?.view,
    };
  }
  const article = text.match(/(?:read\/cv|cv)(\d+)/i);
  if (article && /cv/i.test(text)) {
    const detail = await window.biliDesk.bili.getArticle(Number(article[1]));
    return {
      kind: "article",
      title: detail.title,
      cover: detail.banner || detail.images?.[0],
      cvid: detail.id,
      views: detail.view,
    };
  }
  const dynamic = text.match(/(?:opus\/|t\.bilibili\.com\/)(\d+)/i);
  if (dynamic) {
    const detail = await window.biliDesk.bili.getDynamicDetail(dynamic[1]);
    return {
      kind: "dynamic",
      title: detail.text.slice(0, 80) || "动态",
      cover: detail.cover || detail.images?.[0],
      dynId: detail.id || dynamic[1],
    };
  }
  const live = text.match(/live\.bilibili\.com\/(\d+)/i);
  if (live) {
    const room = await window.biliDesk.bili.getLiveRoom(Number(live[1]));
    return {
      kind: "live",
      title: room.title,
      cover: room.cover,
      roomId: room.roomId,
    };
  }
  return null;
}

async function sendShareIfLink(
  talkerId: string,
  sessionType: number,
  text: string,
): Promise<string | null> {
  const whole =
    /^(?:https?:\/\/)?(?:www\.)?(?:bilibili\.com\/(?:video\/BV|read\/cv|opus\/)|t\.bilibili\.com\/|live\.bilibili\.com\/)/i.test(
      text.trim(),
    ) || /^BV[0-9A-Za-z]+$/i.test(text.trim());
  if (!whole) return null;
  const card = await shareCardFromInput(text);
  if (!card) return null;
  await window.biliDesk.bili.sendChatShare(talkerId, sessionType, card);
  return sharePreview(card.kind);
}

function ChatComposer({
  sending,
  onSend,
  onSendImage,
  onSendShare,
}: {
  sending: boolean;
  onSend: (text: string) => Promise<boolean>;
  onSendImage: (file: File | undefined) => void;
  onSendShare: (raw: string) => Promise<boolean>;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const snapshot = useRef("");
  const [draft, setDraft] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [shareRaw, setShareRaw] = useState("");
  const emoteMap = useReplyEmotes();

  const commit = () => {
    const root = editorRef.current;
    if (!root) return;
    const text = editorText(root);
    if (text.length > 500) {
      root.innerHTML = snapshot.current;
      placeCaretAtEnd(root);
      return;
    }
    snapshot.current = root.innerHTML;
    setDraft(text);
  };

  const insertEmote = (token: string, imageUrl?: string) => {
    const root = editorRef.current;
    if (!root || sending) return;
    const url = imageUrl || emoteMap[token];
    if (url) {
      const image = document.createElement("img");
      image.src = normalizeBiliImage(url);
      image.alt = token;
      image.dataset.emote = token;
      image.draggable = false;
      image.contentEditable = "false";
      image.className = "mx-0.5 inline-block h-5 w-5 align-text-bottom";
      insertAtCaret(root, image);
    } else {
      insertAtCaret(root, document.createTextNode(token));
    }
    commit();
  };

  const submit = async () => {
    const text = editorRef.current
      ? editorText(editorRef.current).trim()
      : draft.trim();
    if (!text || sending) return;
    const ok = await onSend(text);
    if (!ok || !editorRef.current) return;
    editorRef.current.innerHTML = "";
    snapshot.current = "";
    setDraft("");
  };

  return (
    <form
      className="border-t border-border/60 px-4 py-2"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="flex items-center gap-1">
        <input
          ref={imageInputRef}
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            onSendImage(file);
          }}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground"
          title="分享卡片"
          disabled={sending}
          onClick={() => setShareOpen((open) => !open)}
        >
          <Share2 className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground"
          title="发送图片"
          disabled={sending}
          onClick={() => imageInputRef.current?.click()}
        >
          <ImageIcon className="h-4 w-4" />
        </Button>
        <EmotePickerButton
          variant="popover"
          onPick={(emote, imageUrl) => insertEmote(emote, imageUrl)}
        />
      </div>
      {shareOpen && (
        <div className="mb-2 flex items-center gap-2">
          <input
            value={shareRaw}
            disabled={sending}
            placeholder="粘贴视频 BV、专栏 cv、动态或直播链接"
            className="h-8 min-w-0 flex-1 rounded-md border border-border/60 bg-transparent px-2 text-sm outline-none"
            onChange={(event) => setShareRaw(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              const raw = shareRaw.trim();
              if (!raw || sending) return;
              void onSendShare(raw).then((ok) => {
                if (!ok) return;
                setShareRaw("");
                setShareOpen(false);
              });
            }}
          />
          <Button
            type="button"
            size="sm"
            disabled={sending || !shareRaw.trim()}
            onClick={() => {
              void onSendShare(shareRaw.trim()).then((ok) => {
                if (!ok) return;
                setShareRaw("");
                setShareOpen(false);
              });
            }}
          >
            发送
          </Button>
        </div>
      )}
      <div className="relative">
        {draft.length === 0 && (
          <span className="pointer-events-none absolute left-1 top-1 text-sm text-muted-foreground">
            请输入消息内容
          </span>
        )}
        <div
          ref={editorRef}
          contentEditable={!sending}
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          spellCheck={false}
          className="min-h-[52px] w-full whitespace-pre-wrap break-words px-1 py-1 text-sm outline-none"
          onInput={commit}
          onPaste={(event) => {
            event.preventDefault();
            const root = editorRef.current;
            const text = event.clipboardData.getData("text/plain");
            if (!root || !text) return;
            insertAtCaret(root, document.createTextNode(text));
            commit();
          }}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              void submit();
            }
          }}
        />
      </div>
      <div className="flex items-center justify-end gap-3 pb-1">
        <span className="text-[11px] text-muted-foreground">
          {draft.length}/500
        </span>
        <Button type="submit" disabled={sending || !draft.trim()}>
          {sending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          发送
        </Button>
      </div>
    </form>
  );
}

function ChatPane({
  session,
  keyword,
  onChanged,
  onPatch,
  onRemoved,
}: {
  session: MessageSession | null;
  keyword: string;
  onChanged: () => void;
  onPatch: (
    talkerId: string,
    sessionType: number,
    patch: Partial<MessageSession>,
  ) => void;
  onRemoved: (talkerId: string, sessionType: number) => void;
}) {
  const navigate = useNavigate();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [emotes, setEmotes] = useState<ChatEmote[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [minSeqno, setMinSeqno] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [preview, setPreview] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const onChangedRef = useRef(onChanged);
  const onPatchRef = useRef(onPatch);
  onChangedRef.current = onChanged;
  onPatchRef.current = onPatch;
  const talkerId = session?.talkerId ?? "";
  const sessionType = session?.sessionType ?? 0;
  const pageVisible = useLocation().pathname === "/messages";

  const mergeEmotes = (incoming: ChatEmote[]) => {
    setEmotes((current) => {
      const map = new Map(current.map((item) => [item.text, item]));
      for (const item of incoming) map.set(item.text, item);
      return [...map.values()];
    });
  };

  const loadLatest = useCallback(async () => {
    if (!talkerId) return;
    setLoading(true);
    setError("");
    try {
      const page = await window.biliDesk.bili.getChatMessages(
        talkerId,
        sessionType,
      );
      setMessages(page.messages);
      if (session?.systemType) {
        void enrichNotifyMessages(page.messages).then(setMessages);
      }
      mergeEmotes(page.emotes);
      setHasMore(page.hasMore);
      setMinSeqno(page.minSeqno);
      stickToBottom.current = true;
      if (page.maxSeqno) {
        await window.biliDesk.bili.markChatRead(
          talkerId,
          sessionType,
          page.maxSeqno,
        );
        onPatchRef.current(talkerId, sessionType, { unread: 0 });
        onChangedRef.current();
      }
    } catch (err) {
      setError(tidyError(err));
    } finally {
      setLoading(false);
    }
  }, [session?.systemType, sessionType, talkerId]);

  useEffect(() => {
    setMessages([]);
    setEmotes([]);
    setError("");
    if (!talkerId) return;
    void loadLatest();
  }, [loadLatest, talkerId]);

  useEffect(() => {
    if (!talkerId || !pageVisible) return;
    const timer = window.setInterval(() => {
      void window.biliDesk.bili
        .getChatMessages(talkerId, sessionType)
        .then(async (page) => {
          const incoming = session?.systemType
            ? await enrichNotifyMessages(page.messages)
            : page.messages;
          setMessages((current) => {
            const map = new Map(current.map((item) => [item.seqno, item]));
            for (const item of incoming) map.set(item.seqno, item);
            return [...map.values()].sort(
              (a, b) => a.time - b.time || a.seqno.localeCompare(b.seqno),
            );
          });
          mergeEmotes(page.emotes);
        })
        .catch(() => undefined);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [pageVisible, session?.systemType, sessionType, talkerId]);

  useEffect(() => {
    const node = scroller.current;
    if (!node || !stickToBottom.current) return;
    node.scrollTop = node.scrollHeight;
  }, [messages]);

  const loadOlder = async () => {
    if (!session || !minSeqno || !hasMore) return;
    const node = scroller.current;
    const previous = node?.scrollHeight ?? 0;
    stickToBottom.current = false;
    try {
      const page = await window.biliDesk.bili.getChatMessages(
        session.talkerId,
        session.sessionType,
        minSeqno,
      );
      const incoming = session.systemType
        ? await enrichNotifyMessages(page.messages)
        : page.messages;
      setMessages((current) => {
        const map = new Map(incoming.map((item) => [item.seqno, item]));
        for (const item of current) map.set(item.seqno, item);
        return [...map.values()].sort((a, b) => a.time - b.time);
      });
      mergeEmotes(page.emotes);
      setHasMore(page.hasMore);
      setMinSeqno(page.minSeqno);
      requestAnimationFrame(() => {
        if (!node) return;
        node.scrollTop = node.scrollHeight - previous;
      });
    } catch (err) {
      setError(tidyError(err));
    }
  };

  const send = async (text: string): Promise<boolean> => {
    if (!session || sending) return false;
    const content = text.trim();
    if (!content) return false;
    setSending(true);
    setError("");
    try {
      const shared = await sendShareIfLink(
        session.talkerId,
        session.sessionType,
        content,
      );
      if (!shared) {
        await window.biliDesk.bili.sendChatMessage(
          session.talkerId,
          session.sessionType,
          content,
        );
      }
      onPatch(session.talkerId, session.sessionType, {
        preview: shared || content,
        time: Math.floor(Date.now() / 1000),
      });
      await loadLatest();
      return true;
    } catch (err) {
      setError(tidyError(err));
      return false;
    } finally {
      setSending(false);
    }
  };

  const sendImage = async (file: File | undefined) => {
    if (!session || !file || sending) return;
    if (!file.type.startsWith("image/")) {
      setError("只能发送图片");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError("图片不能超过 20MB");
      return;
    }
    setSending(true);
    setError("");
    try {
      const data = new Uint8Array(await file.arrayBuffer());
      await window.biliDesk.bili.sendChatImage(
        session.talkerId,
        session.sessionType,
        { name: file.name, mime: file.type, data },
      );
      onPatch(session.talkerId, session.sessionType, {
        preview: "[图片]",
        time: Math.floor(Date.now() / 1000),
      });
      await loadLatest();
    } catch (err) {
      setError(tidyError(err));
    } finally {
      setSending(false);
    }
  };

  if (!session) {
    return (
      <EmptyState
        title="选择一个会话"
        detail="左侧是全部、已关注、未关注、应援团和被拦截的消息。"
      />
    );
  }

  const canSend = session.systemType === 0;

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="m-chat-head flex items-center gap-3 border-b border-border/60 px-4 py-3">
        <Avatar name={session.name} face={session.face} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              className={cn(
                "min-w-0 truncate text-sm font-semibold hover:text-primary",
                session.special && "text-pink-400",
              )}
              onClick={() => {
                if (session.sessionType === 1 && session.systemType === 0) {
                  navigate(`/up/${session.talkerId}`);
                }
              }}
            >
              {session.name || "用户"}
            </button>
            {session.systemType ? null : session.special ? (
              <span className="shrink-0">
                <SpecialFollowTag />
              </span>
            ) : (
              session.followed && (
                <Badge className="shrink-0">已关注</Badge>
              )
            )}
            {session.live && (
              <Badge variant="ai" className="shrink-0">
                直播中
              </Badge>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {session.sessionType === 2
              ? "应援团"
              : session.systemType
                ? "官方会话"
                : "私信"}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          title={session.pinned ? "取消置顶" : "置顶"}
          onClick={() => {
            const next = !session.pinned;
            void window.biliDesk.bili
              .setChatPinned(session.talkerId, session.sessionType, next)
              .then(() =>
                onPatch(session.talkerId, session.sessionType, {
                  pinned: next,
                }),
              )
              .catch((err) => setError(tidyError(err)));
          }}
        >
          <Pin className={cn("h-4 w-4", session.pinned && "text-primary")} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          title={session.muted ? "取消免打扰" : "免打扰"}
          onClick={() => {
            const next = !session.muted;
            void window.biliDesk.bili
              .setChatMuted(session.talkerId, session.sessionType, next)
              .then(() =>
                onPatch(session.talkerId, session.sessionType, { muted: next }),
              )
              .catch((err) => setError(tidyError(err)));
          }}
        >
          <BellOff className={cn("h-4 w-4", session.muted && "text-primary")} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          title="移除会话"
          onClick={() => setConfirmRemove(true)}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      <div
        ref={scroller}
        className={cn(
          "scrollbar-overlay min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4",
          session.systemType !== 0 && "m-notify-thread",
        )}
        onScroll={(event) => {
          const node = event.currentTarget;
          stickToBottom.current =
            node.scrollHeight - node.scrollTop - node.clientHeight < 80;
          if (node.scrollTop < 24 && hasMore && !loading) void loadOlder();
        }}
      >
        {hasMore && (
          <p className="text-center text-[11px] text-muted-foreground">
            上滑加载更早的消息
          </p>
        )}
        {messages
          .filter((item) =>
            includesTerm(
              `${systemHintText(item.text) ?? item.text} ${item.title}`,
              keyword,
            ),
          )
          .map((item, index, list) => {
            const hint = systemHintText(item.text);
            const text = hint ?? item.text;
            return (
              <Fragment key={item.seqno || item.msgKey}>
                {session.systemType !== 0
                  ? isMediaNotify(item)
                    ? needsNotifyDay(list[index - 1], item) && (
                        <p className="m-notify-day px-1 pt-2 text-[13px] font-medium text-muted-foreground">
                          {formatNotifyDay(item.time)}
                        </p>
                      )
                    : (
                        <p className="m-notify-stamp py-1 text-center text-[12px] text-muted-foreground">
                          {formatNotifyStamp(item.time, list[index - 1])}
                        </p>
                      )
                  : needsChatStamp(list[index - 1], item) && (
                      <p className="py-2 text-center text-xs text-muted-foreground">
                        {formatChatStamp(item.time)}
                      </p>
                    )}
                {isSystemHint(item) ? (
                  <p className="px-10 py-1 text-center text-xs leading-5 text-muted-foreground">
                    {text || "系统提示"}
                  </p>
                ) : session.systemType !== 0 ? (
                  <NotifyCard
                    message={{ ...item, text }}
                    media={isMediaNotify(item)}
                    onOpen={(url) => void openTarget(url, navigate)}
                    onPreview={setPreview}
                  />
                ) : (
                  <Bubble
                    message={{ ...item, text }}
                    emotes={emotes}
                    onOpen={(url) => void openTarget(url, navigate)}
                    onPreview={setPreview}
                    onRecall={() => {
                      void window.biliDesk.bili
                        .recallChatMessage(
                          session.talkerId,
                          session.sessionType,
                          item.msgKey,
                        )
                        .then(() => loadLatest())
                        .catch((err) => setError(tidyError(err)));
                    }}
                  />
                )}
              </Fragment>
            );
          })}
        {!loading && messages.length === 0 && !error && (
          <EmptyState title="还没有消息" detail="发一条消息开始聊天。" />
        )}
      </div>
      {error && <p className="px-4 pb-1 text-xs text-destructive">{error}</p>}
      {canSend ? (
        <ChatComposer
          key={`${session.talkerId}:${session.sessionType}`}
          sending={sending}
          onSend={send}
          onSendImage={(file) => void sendImage(file)}
          onSendShare={async (raw) => {
            if (!session || sending) return false;
            setSending(true);
            setError("");
            try {
              const card = await shareCardFromInput(raw);
              if (!card) {
                setError("请粘贴视频、专栏、动态或直播链接");
                return false;
              }
              await window.biliDesk.bili.sendChatShare(
                session.talkerId,
                session.sessionType,
                card,
              );
              onPatch(session.talkerId, session.sessionType, {
                preview: sharePreview(card.kind),
                time: Math.floor(Date.now() / 1000),
              });
              await loadLatest();
              return true;
            } catch (err) {
              setError(tidyError(err));
              return false;
            } finally {
              setSending(false);
            }
          }}
        />
      ) : (
        <p className="border-t border-border/60 px-4 py-3 text-center text-xs text-muted-foreground">
          官方会话只接收通知，不能回复
        </p>
      )}
      <ConfirmDialog
        open={confirmRemove}
        title="移除这个会话？"
        description="只从列表里拿掉，聊天记录还在。之后有新消息会再出现。"
        confirmLabel="移除"
        destructive
        onCancel={() => setConfirmRemove(false)}
        onConfirm={() => {
          void window.biliDesk.bili
            .removeChatSession(session.talkerId, session.sessionType)
            .then(() => {
              setConfirmRemove(false);
              onRemoved(session.talkerId, session.sessionType);
            })
            .catch((err) => {
              setConfirmRemove(false);
              setError(tidyError(err));
            });
        }}
      />
      <ImageLightbox
        images={preview ? [preview] : []}
        index={0}
        open={Boolean(preview)}
        onClose={() => setPreview("")}
      />
    </div>
  );
}

const notifyMediaCache = new Map<string, Partial<ChatMessage>>();

async function enrichNotifyMessages(
  messages: ChatMessage[],
): Promise<ChatMessage[]> {
  return Promise.all(
    messages.map(async (message) => {
      const jump = message.jumpUrl || "";
      if (!jump) return message;
      const cached = notifyMediaCache.get(jump);
      if (cached) return { ...message, ...cached };
      try {
        const bvid = jump.match(/BV[0-9A-Za-z]+/i)?.[0];
        if (bvid) {
          const detail = await window.biliDesk.bili.getVideo(bvid);
          const patch: Partial<ChatMessage> = {
            cover: message.cover || detail.cover,
            views: message.views || detail.stat.view,
            comments: message.comments || detail.stat.reply,
            authorName: message.authorName || detail.owner.name,
            authorFace: message.authorFace || detail.owner.face,
            duration: message.duration || detail.duration,
          };
          notifyMediaCache.set(jump, patch);
          return { ...message, ...patch };
        }
        const roomId = jump.match(/live\.bilibili\.com\/(\d+)/i)?.[1];
        if (roomId) {
          const room = await window.biliDesk.bili.getLiveRoom(Number(roomId));
          const patch: Partial<ChatMessage> = {
            cover: message.cover || room.cover,
            authorName: message.authorName || room.uname,
            authorFace: message.authorFace || room.face,
            statusText:
              message.statusText ||
              (room.liveStatus === 1 ? "直播中" : "直播已结束"),
          };
          notifyMediaCache.set(jump, patch);
          return { ...message, ...patch };
        }
      } catch {
        // 封面补全失败时仍展示通知正文
      }
      return message;
    }),
  );
}

function NotifyCard({
  message,
  media,
  onOpen,
  onPreview,
}: {
  message: ChatMessage;
  media?: boolean;
  onOpen: (url: string) => void;
  onPreview: (url: string) => void;
}) {
  const showMedia = Boolean(media && message.cover);
  const fields = (message.fields ?? []).filter(
    (field) =>
      field.value !== message.title &&
      field.label !== "视频主题" &&
      field.label !== "预约主题" &&
      !(media && (field.label === "UP主" || field.label === "开播时间")),
  );
  return (
    <article
      className="m-notify-card overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-border/50"
      onClick={() => {
        if (media && message.jumpUrl) onOpen(message.jumpUrl);
      }}
    >
      {(message.authorName || message.authorFace || (media && message.time)) && (
        <div className="flex items-center gap-2 px-3.5 pt-3">
          {message.authorFace ? (
            <BiliImage
              src={message.authorFace}
              alt=""
              className="h-7 w-7 rounded-full object-cover"
            />
          ) : null}
          <span className="min-w-0 truncate text-xs text-muted-foreground">
            {message.authorName}
          </span>
          <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
            {message.pubDate || formatNotifyClock(message.time)}
          </span>
        </div>
      )}
      <div className={cn("flex gap-3 px-3.5 py-3", showMedia && "items-start")}>
        <div className="min-w-0 flex-1">
          {message.title ? (
            <h3 className="text-[15px] font-semibold leading-snug">
              {message.title}
            </h3>
          ) : null}
          {message.text ? (
            <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-foreground/90">
              {message.text}
            </p>
          ) : null}
          {fields.length > 0 && (
            <dl className="mt-2 space-y-1.5">
              {fields.map((field) => (
                <div key={`${field.label}-${field.value}`} className="flex gap-3 text-sm">
                  <dt className="w-[4.5rem] shrink-0 text-muted-foreground">
                    {field.label}
                  </dt>
                  <dd className="min-w-0 flex-1 leading-6">{field.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {(message.statusText || message.views > 0 || (message.comments ?? 0) > 0) && (
            <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
              {message.statusText ? <span>{message.statusText}</span> : null}
              {message.views > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Eye className="h-3 w-3" />
                  {formatCount(message.views)}
                </span>
              )}
              {(message.comments ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1">
                  <MessageSquare className="h-3 w-3" />
                  {formatCount(message.comments ?? 0)}
                </span>
              )}
            </div>
          )}
        </div>
        {showMedia ? (
          <button
            type="button"
            className="relative h-[72px] w-[120px] shrink-0 overflow-hidden rounded-lg"
            onClick={() =>
              message.jumpUrl ? onOpen(message.jumpUrl) : onPreview(message.cover)
            }
          >
            <BiliImage
              src={message.cover}
              alt=""
              className="h-full w-full object-cover"
            />
            {message.duration ? (
              <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[10px] text-white">
                {formatDuration(message.duration)}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>
      {message.jumpUrl && !media ? (
        <button
          type="button"
          className="flex w-full items-center justify-between border-t border-border/60 px-3.5 py-2.5 text-sm text-foreground"
          onClick={() => onOpen(message.jumpUrl)}
        >
          <span>{message.jumpLabel || "查看详情"}</span>
          <span className="text-muted-foreground">›</span>
        </button>
      ) : message.jumpUrl && media ? (
        <button
          type="button"
          className="flex w-full items-center justify-between border-t border-border/40 px-3.5 py-2 text-xs text-muted-foreground"
          onClick={() => onOpen(message.jumpUrl)}
        >
          <span>{message.jumpLabel || "查看详情"}</span>
          <span>›</span>
        </button>
      ) : null}
    </article>
  );
}

function Bubble({
  message,
  emotes,
  onOpen,
  onPreview,
  onRecall,
}: {
  message: ChatMessage;
  emotes: ChatEmote[];
  onOpen: (url: string) => void;
  onPreview: (url: string) => void;
  onRecall: () => void;
}) {
  const recalled = message.status === 1 || message.msgType === 5;
  const note = sourceNote(message.source);
  const canRecall =
    message.mine &&
    !recalled &&
    Boolean(message.msgKey) &&
    Date.now() / 1000 - message.time < 120;
  const picture = message.msgType === 2 || message.msgType === 6;
  const card =
    !recalled &&
    !picture &&
    message.msgType !== 1 &&
    Boolean(message.title || message.jumpUrl || message.cover);
  return (
    <div className={cn("flex", message.mine ? "justify-end" : "justify-start")}>
      <div className={cn("max-w-[78%]", card && "max-w-[320px]")}>
        <div
          className={cn(
            "text-sm leading-6",
            card
              ? "rounded-xl bg-card p-1 text-foreground shadow-sm ring-1 ring-border/60"
              : "rounded-2xl px-3 py-2",
            !card &&
              (recalled
                ? "bg-secondary/60 text-muted-foreground"
                : message.mine
                  ? "bg-primary/15 text-foreground"
                  : "bg-card text-foreground shadow-sm ring-1 ring-border/60"),
          )}
        >
          {recalled ? (
            message.text
          ) : (
            <>
              {message.imageUrl && picture && (
                <button
                  type="button"
                  onClick={() => onPreview(message.imageUrl)}
                >
                  <BiliImage
                    src={message.imageUrl}
                    alt=""
                    className="max-h-52 rounded-lg object-cover"
                  />
                </button>
              )}
              {card ? (
                <button
                  type="button"
                  className="flex w-full gap-2.5 rounded-lg p-2 text-left transition-colors hover:bg-secondary/70"
                  onClick={() => message.jumpUrl && onOpen(message.jumpUrl)}
                >
                  {message.cover ? (
                    <BiliImage
                      src={message.cover}
                      alt=""
                      className="h-16 w-[108px] shrink-0 rounded-md object-cover"
                    />
                  ) : (
                    message.text && (
                      <span className="line-clamp-3 h-16 w-[108px] shrink-0 overflow-hidden rounded-md bg-secondary/80 p-1.5 text-[10px] leading-4 text-muted-foreground">
                        {message.text}
                      </span>
                    )
                  )}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="line-clamp-2 text-sm font-medium leading-5">
                      {message.title || "打开内容"}
                    </span>
                    <span className="mt-auto flex items-center gap-3 pt-1 text-[11px] text-muted-foreground">
                      {message.pubDate && <span>{message.pubDate}</span>}
                      {message.views > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <Eye className="h-3 w-3" />
                          {formatCount(message.views)}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              ) : (
                message.text && <RichText text={message.text} emotes={emotes} />
              )}
            </>
          )}
        </div>
        {(note || canRecall) && (
          <div
            className={cn(
              "mt-1 flex items-center gap-2 text-[10px] text-muted-foreground",
              message.mine && "justify-end",
            )}
          >
            {note && <span>{note}</span>}
            {canRecall && (
              <button
                type="button"
                className="hover:text-foreground"
                onClick={onRecall}
              >
                撤回
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function FeedList({
  kind,
  keyword,
  onChanged,
}: {
  kind: MessageFeedKind | "sent";
  keyword: string;
  onChanged: () => void;
}) {
  const navigate = useNavigate();
  const [items, setItems] = useState<MessageFeedItem[]>([]);
  const [cursorId, setCursorId] = useState(0);
  const [cursorTime, setCursorTime] = useState(0);
  const [isEnd, setIsEnd] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [replyId, setReplyId] = useState("");
  const [replyText, setReplyText] = useState("");
  const [replying, setReplying] = useState(false);
  const [serverKeyword, setServerKeyword] = useState(keyword.trim());

  useEffect(() => {
    if (kind !== "sent") return;
    const timer = window.setTimeout(
      () => setServerKeyword(keyword.trim()),
      280,
    );
    return () => window.clearTimeout(timer);
  }, [keyword, kind]);

  const load = useCallback(
    async (append: boolean, id: number, time: number) => {
      setLoading(true);
      setError("");
      try {
        const page =
          kind === "sent"
            ? await window.biliDesk.bili.getMyReplies(
                append ? id : 0,
                append ? time : 0,
                serverKeyword,
              )
            : await window.biliDesk.bili.getMessageFeed(kind, id, time);
        setItems((current) => {
          const mapped =
            kind === "sent" ? page.items.map(withSelfAvatar) : page.items;
          if (append) return [...current, ...mapped];
          if (kind !== "sent") return mapped;
          const local = readLocalSent()
            .map(withSelfAvatar)
            .filter((row) => !mapped.some((item) => item.id === row.id));
          return [...local, ...mapped];
        });
        setCursorId(page.cursorId);
        setCursorTime(page.cursorTime);
        setIsEnd(page.isEnd || (kind !== "sent" && page.items.length === 0));
        if (!append) onChanged();
      } catch (err) {
        setError(tidyError(err));
      } finally {
        setLoading(false);
      }
    },
    [kind, onChanged, serverKeyword],
  );

  useEffect(() => {
    setItems([]);
    void load(false, 0, 0);
  }, [load]);

  usePageRefresh(REFRESH_EVENT, () => load(false, 0, 0));

  const headline = (item: MessageFeedItem) => {
    const names = item.users
      .slice(0, 2)
      .map((user) => user.name)
      .filter(Boolean);
    const who = names.join("、") || "有人";
    const extra =
      item.counts > Math.max(1, names.length) ? ` 等 ${item.counts} 人` : "";
    if (kind === "sent") {
      const selfName = item.users[0]?.name;
      return selfName && selfName !== "我" ? `${selfName} 回复了` : "我回复了";
    }
    if (kind === "like") return `${who}${extra} 赞了你`;
    if (kind === "at") return `${who}${extra} @ 了你`;
    return `${who}${extra} 回复了你`;
  };

  const term = keyword.trim();
  const shown = items.filter((item) =>
    includesTerm(
      [
        item.content,
        item.quote,
        item.title,
        item.business,
        ...item.users.map((user) => user.name),
      ].join(" "),
      term,
    ),
  );

  return (
    <div className="scrollbar-overlay h-full overflow-y-auto px-5 py-4">
      {error && <p className="mb-3 text-sm text-destructive">{error}</p>}
      <div className="mx-auto flex max-w-3xl flex-col gap-3">
        {term && !isEnd && (
          <p className="text-center text-[11px] text-muted-foreground">
            {kind === "sent"
              ? "按关键词向服务器查询，未加载完时可继续翻页"
              : "当前只搜索已加载的内容，需要的话先加载更多"}
          </p>
        )}
        {shown.map((item) => (
          <article
            key={item.id}
            className="rounded-2xl border border-border/70 bg-card/40 p-4"
          >
            <div className="flex items-start gap-3">
              <div className="flex shrink-0 flex-col items-center gap-1">
                <div className="flex -space-x-2">
                  {(item.users.slice(0, 3).length
                    ? item.users.slice(0, 3)
                    : [{ mid: 0, name: "用户", face: "" }]
                  ).map((user) => (
                    <button
                      key={`${user.mid}-${user.name}`}
                      type="button"
                      onClick={() => user.mid && navigate(`/up/${user.mid}`)}
                      title={user.name}
                    >
                      <Avatar name={user.name} face={user.face} />
                    </button>
                  ))}
                </div>
                {kind === "reply" && item.users[0]?.name && (
                  <button
                    type="button"
                    className="max-w-[4.5rem] truncate text-[11px] text-muted-foreground hover:text-primary"
                    onClick={() =>
                      item.users[0]?.mid && navigate(`/up/${item.users[0].mid}`)
                    }
                  >
                    {item.users[0].name}
                  </button>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="min-w-0 flex-1 truncate text-sm font-medium">
                    {headline(item)}
                  </p>
                  {item.business && (
                    <Badge variant="secondary">{item.business}</Badge>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {formatMessageTime(item.time)}
                </p>
                {item.content && (
                  <p className="mt-2 text-sm leading-6">{item.content}</p>
                )}
                {item.quote && (
                  <p className="mt-2 rounded-xl bg-secondary/70 px-3 py-2 text-xs leading-5 text-muted-foreground">
                    {item.quote}
                  </p>
                )}
                {(item.title || item.cover) && (
                  <button
                    type="button"
                    className="mt-3 flex w-full items-center gap-3 rounded-xl bg-secondary/50 p-2 text-left"
                    onClick={() => void openTarget(item.uri, navigate)}
                  >
                    {item.cover && (
                      <BiliImage
                        src={item.cover}
                        alt=""
                        className="h-12 w-20 shrink-0 rounded-lg object-cover"
                      />
                    )}
                    <span className="line-clamp-2 text-xs">
                      {item.title || "查看原内容"}
                    </span>
                  </button>
                )}
                <div className="mt-3 flex gap-2">
                  {item.uri && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void openTarget(item.uri, navigate)}
                    >
                      查看
                    </Button>
                  )}
                  {canLocate(item) && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => locateComment(item, navigate)}
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      定位
                    </Button>
                  )}
                  {kind === "reply" &&
                    item.subjectId > 0 &&
                    item.businessId > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setReplyId(item.id);
                          setReplyText("");
                        }}
                      >
                        回复
                      </Button>
                    )}
                  {kind !== "sent" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        void window.biliDesk.bili
                          .deleteMessageFeed(kind, item.id)
                          .then(() => {
                            setItems((current) =>
                              current.filter((row) => row.id !== item.id),
                            );
                            onChanged();
                          })
                          .catch((err) => setError(tidyError(err)));
                      }}
                    >
                      删除
                    </Button>
                  )}
                </div>
                {replyId === item.id && (
                  <form
                    className="mt-3 flex gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const text = replyText.trim();
                      if (!text || replying) return;
                      setReplying(true);
                      void window.biliDesk.bili
                        .addTargetComment(
                          String(item.subjectId),
                          item.businessId,
                          text,
                          item.rootId || item.sourceId,
                          item.sourceId || item.rootId,
                        )
                        .then((created) => {
                          const rpid = created?.rpid ?? 0;
                          const self = useAppStore.getState().user;
                          rememberLocalSent({
                            id: rpid ? String(rpid) : `local-${Date.now()}`,
                            time: Math.floor(Date.now() / 1000),
                            users: [
                              {
                                mid: self?.mid || 0,
                                name: self?.name || "我",
                                face: self?.face || "",
                              },
                            ],
                            counts: 1,
                            business: item.business,
                            title: item.title,
                            content: text,
                            quote: item.content
                              ? item.users[0]?.name
                                ? `回复 @${item.users[0].name}：${item.content}`
                                : item.content
                              : "",
                            cover: item.cover,
                            uri: item.uri,
                            subjectId: item.subjectId,
                            businessId: item.businessId,
                            rootId: item.rootId || item.sourceId || rpid,
                            sourceId: rpid || item.sourceId || item.rootId,
                          });
                          setReplyId("");
                          setReplyText("");
                        })
                        .catch((err) => setError(tidyError(err)))
                        .finally(() => setReplying(false));
                    }}
                  >
                    <input
                      value={replyText}
                      onChange={(event) => setReplyText(event.target.value)}
                      placeholder="回复这条评论"
                      className="h-9 flex-1 rounded-lg border border-border bg-background/70 px-3 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={replying || !replyText.trim()}
                    >
                      发送
                    </Button>
                  </form>
                )}
              </div>
            </div>
          </article>
        ))}
        {!loading && items.length === 0 && !error && (
          <EmptyState
            title={kind === "sent" ? "还没有可显示的回复" : "这里是空的"}
            detail={
              kind === "sent"
                ? "这里列出别人回复过的、你发出的评论。你在「回复我的」里新写的回复也会出现在这里。"
                : "新的互动会出现在这个列表里。"
            }
          />
        )}
        {!loading && items.length > 0 && shown.length === 0 && !error && (
          <EmptyState
            title="没有匹配的内容"
            detail="换个关键词，或先加载更多再搜。"
          />
        )}
        {!isEnd && items.length > 0 && (
          <Button
            variant="ghost"
            disabled={loading}
            onClick={() => void load(true, cursorId, cursorTime)}
          >
            {loading ? "加载中" : "加载更多"}
          </Button>
        )}
        {loading && items.length === 0 && (
          <p className="py-10 text-center text-xs text-muted-foreground">
            正在加载…
          </p>
        )}
      </div>
    </div>
  );
}

function FansList({ keyword }: { keyword: string }) {
  const navigate = useNavigate();
  const [items, setItems] = useState<NewFan[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (nextPage: number) => {
    setLoading(true);
    setError("");
    try {
      const result = await window.biliDesk.bili.getNewFans(nextPage);
      setItems((current) => {
        const merged =
          nextPage > 1 ? [...current, ...result.items] : result.items;
        const seen = new Set<number>();
        return merged.filter((item) => {
          if (seen.has(item.mid)) return false;
          seen.add(item.mid);
          return true;
        });
      });
      setPage(result.page);
      setHasMore(result.hasMore);
      setTotal(result.total);
    } catch (err) {
      setError(tidyError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(1);
  }, [load]);

  usePageRefresh(REFRESH_EVENT, () => load(1));

  const setMutual = (mid: number, mutual: boolean) => {
    setItems((current) =>
      current.map((item) => (item.mid === mid ? { ...item, mutual } : item)),
    );
  };

  const term = keyword.trim();
  const shown = items.filter((item) =>
    includesTerm(`${item.name} ${item.sign}`, term),
  );

  return (
    <div className="scrollbar-overlay h-full overflow-y-auto px-5 py-4">
      {error && <p className="mb-3 text-sm text-destructive">{error}</p>}
      <div className="mx-auto flex max-w-3xl flex-col gap-2">
        {total > 0 && (
          <p className="text-[11px] text-muted-foreground">
            共 {formatCount(total)} 位粉丝，按关注时间从新到旧
          </p>
        )}
        {shown.map((item) => (
          <article
            key={item.mid}
            className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card/40 px-4 py-3"
          >
            <button
              type="button"
              className="shrink-0"
              onClick={() => navigate(`/up/${item.mid}`)}
            >
              <Avatar name={item.name} face={item.face} />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="truncate text-sm font-medium hover:text-primary"
                  onClick={() => navigate(`/up/${item.mid}`)}
                >
                  {item.name || `用户 ${item.mid}`}
                </button>
                {item.mutual && <Badge variant="secondary">已互粉</Badge>}
              </div>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {item.officialTitle || item.sign || "这个人很懒，什么都没写"}
              </p>
            </div>
            <span className="shrink-0 text-[11px] text-muted-foreground">
              {formatMessageTime(item.time)} 关注了你
            </span>
            <FollowActionButton
              mid={item.mid}
              uname={item.name}
              face={item.face}
              isFollowing={item.mutual}
              onFollowingChange={(following) => setMutual(item.mid, following)}
              onError={setError}
            />
          </article>
        ))}
        {loading && items.length === 0 && (
          <p className="flex items-center justify-center py-8 text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            加载粉丝…
          </p>
        )}
        {!loading && items.length === 0 && !error && (
          <EmptyState title="还没有粉丝" detail="有人关注你后会显示在这里。" />
        )}
        {!loading && items.length > 0 && shown.length === 0 && !error && (
          <EmptyState
            title="没有匹配的粉丝"
            detail="换个关键词，或先加载更多再搜。"
          />
        )}
        {hasMore && items.length > 0 && (
          <Button
            variant="ghost"
            disabled={loading}
            onClick={() => void load(page + 1)}
          >
            {loading ? "加载中" : "加载更多"}
          </Button>
        )}
      </div>
    </div>
  );
}

function NoticeList({
  keyword,
  onChanged,
}: {
  keyword: string;
  onChanged: () => void;
}) {
  const navigate = useNavigate();
  const [items, setItems] = useState<SystemNotice[]>([]);
  const [cursor, setCursor] = useState("");
  const [isEnd, setIsEnd] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(
    async (append: boolean, nextCursor: string) => {
      setLoading(true);
      setError("");
      try {
        const page = await window.biliDesk.bili.getSystemNotices(nextCursor);
        setItems((current) =>
          append ? [...current, ...page.items] : page.items,
        );
        setCursor(page.cursor);
        setIsEnd(page.isEnd);
        if (!append) onChanged();
      } catch (err) {
        setError(tidyError(err));
      } finally {
        setLoading(false);
      }
    },
    [onChanged],
  );

  useEffect(() => {
    void load(false, "");
  }, [load]);

  usePageRefresh(REFRESH_EVENT, () => load(false, ""));

  const term = keyword.trim();
  const shown = items.filter((item) =>
    includesTerm(`${item.title} ${item.content} ${item.sourceName}`, term),
  );

  return (
    <div className="scrollbar-overlay h-full overflow-y-auto px-5 py-4">
      {error && <p className="mb-3 text-sm text-destructive">{error}</p>}
      <div className="mx-auto flex max-w-3xl flex-col gap-3">
        {term && !isEnd && (
          <p className="text-center text-[11px] text-muted-foreground">
            当前只搜索已加载的通知，需要的话先加载更多
          </p>
        )}
        {shown.map((item) => (
          <article
            key={item.id || item.cursor || item.title}
            className="m-notify-card overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-border/50"
          >
            <p className="px-4 pt-3 text-center text-[11px] text-muted-foreground">
              {item.timeText || formatMessageTime(item.time)}
            </p>
            <div className="px-4 py-3">
              <h4 className="text-[15px] font-semibold">{item.title}</h4>
              {item.sourceName ? (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {item.sourceName}
                </p>
              ) : null}
              {item.content && (
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-foreground/90">
                  {item.content}
                </p>
              )}
            </div>
            {item.uri && (
              <button
                type="button"
                className="flex w-full items-center justify-between border-t border-border/60 px-4 py-2.5 text-sm"
                onClick={() => void openTarget(item.uri, navigate)}
              >
                <span>查看详情</span>
                <span className="text-muted-foreground">›</span>
              </button>
            )}
          </article>
        ))}
        {!loading && items.length === 0 && !error && (
          <EmptyState
            title="没有系统通知"
            detail="审核、活动和其他官方通知会显示在这里。"
          />
        )}
        {!loading && items.length > 0 && shown.length === 0 && !error && (
          <EmptyState
            title="没有匹配的通知"
            detail="换个关键词，或先加载更多再搜。"
          />
        )}
        {!isEnd && items.length > 0 && (
          <Button
            variant="ghost"
            disabled={loading}
            onClick={() => void load(true, cursor)}
          >
            {loading ? "加载中" : "加载更多"}
          </Button>
        )}
      </div>
    </div>
  );
}

function SettingsPanel() {
  const [settings, setSettings] = useState<MessageSettings | null>(null);
  const [error, setError] = useState("");
  const [word, setWord] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      setSettings(await window.biliDesk.bili.getMessageSettings());
    } catch (err) {
      setError(tidyError(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  usePageRefresh(REFRESH_EVENT, load);

  const toggle = (
    key: "msgNotify" | "showUnfollowed" | "foldUnfollowed" | "foldGroup",
  ) => {
    if (!settings || saving) return;
    const next = !settings[key];
    setSaving(true);
    setSettings({ ...settings, [key]: next });
    void window.biliDesk.bili
      .setMessageSettings({ [key]: next })
      .then(setSettings)
      .catch((err) => {
        setError(tidyError(err));
        void load();
      })
      .finally(() => setSaving(false));
  };

  if (!settings && !error) {
    return (
      <p className="px-6 py-10 text-sm text-muted-foreground">正在读取设置…</p>
    );
  }

  const rows: Array<{
    key: "msgNotify" | "showUnfollowed" | "foldUnfollowed" | "foldGroup";
    title: string;
    detail: string;
  }> = [
    {
      key: "msgNotify",
      title: "消息提醒",
      detail: "关闭后，新私信不再推送提醒。",
    },
    {
      key: "showUnfollowed",
      title: "接收未关注人消息",
      detail: "关闭后，未关注的人不能再给你发私信。",
    },
    {
      key: "foldUnfollowed",
      title: "折叠未关注人消息",
      detail: "未关注人的会话收进单独分组，不打乱主列表。",
    },
    {
      key: "foldGroup",
      title: "折叠应援团消息",
      detail: "应援团会话折叠显示，避免刷屏。",
    },
  ];

  return (
    <div className="scrollbar-overlay h-full overflow-y-auto px-5 py-5">
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        {error && <p className="text-sm text-destructive">{error}</p>}
        {settings &&
          rows.map((row) => (
            <button
              key={row.key}
              type="button"
              onClick={() => toggle(row.key)}
              className="flex items-center gap-4 rounded-2xl border border-border/70 bg-card/40 px-4 py-4 text-left"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{row.title}</span>
                <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                  {row.detail}
                </span>
              </span>
              <span
                className={cn(
                  "relative h-6 w-11 shrink-0 rounded-full transition-colors",
                  settings[row.key] ? "bg-primary" : "bg-secondary",
                )}
              >
                <span
                  className={cn(
                    "absolute top-0.5 h-5 w-5 rounded-full bg-white transition-transform",
                    settings[row.key] ? "translate-x-5" : "translate-x-0.5",
                  )}
                />
              </span>
            </button>
          ))}
        {settings && (
          <section className="rounded-2xl border border-border/70 bg-card/40 p-4">
            <h4 className="text-sm font-medium">屏蔽词</h4>
            <p className="mt-1 text-xs text-muted-foreground">
              命中这些词的私信会被拦截。每个词最多 20 个字。
            </p>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const next = word.trim();
                if (!next) return;
                setSaving(true);
                void window.biliDesk.bili
                  .addMessageBlockWord(next)
                  .then((words) => {
                    setWord("");
                    setSettings((current) =>
                      current ? { ...current, blockWords: words } : current,
                    );
                  })
                  .catch((err) => setError(tidyError(err)))
                  .finally(() => setSaving(false));
              }}
            >
              <input
                value={word}
                maxLength={20}
                onChange={(event) => setWord(event.target.value)}
                placeholder="添加屏蔽词"
                className="h-9 flex-1 rounded-lg border border-border bg-background/70 px-3 text-sm outline-none focus:ring-2 focus:ring-primary/30"
              />
              <Button type="submit" size="sm" disabled={saving || !word.trim()}>
                添加
              </Button>
            </form>
            <div className="mt-3 flex flex-wrap gap-2">
              {settings.blockWords.length === 0 && (
                <span className="text-xs text-muted-foreground">
                  还没有屏蔽词
                </span>
              )}
              {settings.blockWords.map((item) => (
                <button
                  key={item}
                  type="button"
                  className="rounded-full bg-secondary px-2.5 py-1 text-xs hover:bg-destructive/15"
                  onClick={() => {
                    void window.biliDesk.bili
                      .removeMessageBlockWord(item)
                      .then((words) =>
                        setSettings((current) =>
                          current ? { ...current, blockWords: words } : current,
                        ),
                      )
                      .catch((err) => setError(tidyError(err)));
                  }}
                >
                  {item} ×
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
