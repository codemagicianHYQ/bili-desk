import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { CalendarClock, Gift, Loader2, MessageSquareHeart, Zap } from "lucide-react";
import type { DynamicLotteryKind, SpaceDynamicItem } from "@shared/types";
import { lotteryKindOf } from "@shared/utils/dynamic-lottery";
import { Button } from "@/components/ui/button";
import { formatDisplayedError } from "@/lib/ipc-error";
import { dynamicsTabCache } from "@/lib/session-data-cache";
import { cn, formatPubdate } from "@/lib/utils";
import { useAppStore } from "@/stores/app-store";
import { useDynamicsUpdateStore } from "@/stores/dynamics-update-store";

export type LotteryFilterValue = "all" | DynamicLotteryKind;

const KINDS: Record<
  DynamicLotteryKind,
  { label: string; hint: string; icon: typeof Gift; tone: string }
> = {
  official: {
    label: "互动抽奖",
    hint: "使用 B 站官方抽奖工具，转发参与、系统开奖",
    icon: Gift,
    tone: "bg-rose-500/15 text-rose-500",
  },
  reserve: {
    label: "预约抽奖",
    hint: "预约直播或视频后参与的官方抽奖",
    icon: CalendarClock,
    tone: "bg-sky-500/15 text-sky-500",
  },
  upower: {
    label: "充电抽奖",
    hint: "充电用户专属的官方抽奖",
    icon: Zap,
    tone: "bg-amber-500/15 text-amber-500",
  },
  informal: {
    label: "非官方抽奖",
    hint: "UP 主自行在评论或转发里抽，按正文关键词识别，可能有误判",
    icon: MessageSquareHeart,
    tone: "bg-violet-500/15 text-violet-400",
  },
};

export function LotteryTag({ item }: { item: SpaceDynamicItem }) {
  const kind = lotteryKindOf(item);
  if (!kind) return null;
  const { label, hint, icon: Icon, tone } = KINDS[kind];
  return (
    <span
      title={hint}
      className={cn(
        "inline-flex items-center gap-1 rounded px-1.5 py-px text-[11px] leading-4",
        tone,
      )}
    >
      <Icon className="h-3 w-3" />
      {label}
    </span>
  );
}

export function LotteryFilterBar({
  items,
  value,
  onChange,
}: {
  items: SpaceDynamicItem[];
  value: LotteryFilterValue;
  onChange: (value: LotteryFilterValue) => void;
}) {
  const counts: Record<string, number> = { all: items.length };
  for (const item of items) {
    const kind = lotteryKindOf(item);
    if (kind) counts[kind] = (counts[kind] ?? 0) + 1;
  }
  const options = [
    { id: "all" as const, label: "全部抽奖", hint: "", icon: null },
    ...(Object.keys(KINDS) as DynamicLotteryKind[]).map((id) => ({
      id,
      ...KINDS[id],
    })),
  ];
  return (
    <div
      role="group"
      aria-label="抽奖类型"
      className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border px-6 py-2"
    >
      {options.map(({ id, label, hint, icon: Icon }) => (
        <button
          key={id}
          type="button"
          title={hint || undefined}
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition-colors",
            value === id
              ? "bg-primary/15 font-medium text-primary"
              : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
          )}
        >
          {Icon && <Icon className="h-3.5 w-3.5" />}
          {label}
          <span className="tabular-nums opacity-70">{counts[id] ?? 0}</span>
        </button>
      ))}
      {value !== "all" && (
        <span className="ml-2 text-xs text-muted-foreground">
          {KINDS[value].hint}
        </span>
      )}
    </div>
  );
}

const PAGE_GAP_MS = 400;
/** 提前多少像素开始查找 */
const PRELOAD_PX = 600;
/** 连续这么多页都没有匹配时暂停，避免冷门分类无限请求 */
const MAX_EMPTY_PAGES = 50;
const MAX_ITEMS = 300;

interface ScanState {
  items: SpaceDynamicItem[];
  offset: string;
  hasMore: boolean;
  scanned: number;
  oldest: number;
}

const EMPTY: ScanState = {
  items: [],
  offset: "",
  hasMore: true,
  scanned: 0,
  oldest: 0,
};

export const lotteryCacheKey = (hostMid: number) =>
  hostMid ? `lottery:${hostMid}` : "lottery";

const matches = (item: SpaceDynamicItem, filter: LotteryFilterValue) => {
  const kind = lotteryKindOf(item);
  return Boolean(kind) && (filter === "all" || kind === filter);
};

export function useLotteryScan(
  enabled: boolean,
  hostMid: number,
  filter: LotteryFilterValue,
  active: boolean,
  scrollRef: RefObject<HTMLDivElement | null>,
  sentinelRef: RefObject<HTMLDivElement | null>,
) {
  const [state, setState] = useState<ScanState>(EMPTY);
  const [scanning, setScanning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState("");
  const stateRef = useRef<ScanState>(EMPTY);
  const runRef = useRef(0);
  const busyRef = useRef(false);
  const emptyRef = useRef(0);
  const live = useRef({ filter, active });
  live.current = { filter, active };

  const commit = useCallback(
    (next: ScanState) => {
      stateRef.current = next;
      setState(next);
      if (next.scanned > 0) {
        dynamicsTabCache.set(lotteryCacheKey(hostMid), {
          ...next,
          emptyFilterPages: 0,
        });
      }
    },
    [hostMid],
  );

  const nearEnd = useCallback(() => {
    const root = scrollRef.current;
    const mark = sentinelRef.current;
    if (!live.current.active || !root || !mark || !root.clientHeight) return false;
    return (
      mark.getBoundingClientRect().top - root.getBoundingClientRect().bottom <
      PRELOAD_PX
    );
  }, [scrollRef, sentinelRef]);

  /** 只要列表底部接近视口就继续往后翻 */
  const scan = useCallback(
    async (reset = false) => {
      if (busyRef.current && !reset) return;
      const run = ++runRef.current;
      busyRef.current = true;
      if (reset) {
        dynamicsTabCache.delete(lotteryCacheKey(hostMid));
        commit(EMPTY);
        emptyRef.current = 0;
      }
      setScanning(true);
      setPaused(false);
      setError("");
      try {
        let first = reset;
        while (first || nearEnd()) {
          first = false;
          const prev = stateRef.current;
          if (!prev.hasMore) break;
          if (emptyRef.current >= MAX_EMPTY_PAGES) {
            setPaused(true);
            break;
          }
          const page = await window.biliDesk.bili.getFollowDynamics(
            prev.offset,
            "all",
            hostMid,
          );
          if (run !== runRef.current) return;
          if (!prev.offset && !hostMid) {
            useDynamicsUpdateStore
              .getState()
              .markSeen(page.updateBaseline ?? "");
          }
          const now = stateRef.current;
          const seen = new Set(now.items.map((item) => item.id));
          const myMid = useAppStore.getState().user?.mid;
          const found = page.items.filter(
            (item) =>
              !seen.has(item.id) &&
              // 自己转发的抽奖已经参与过
              !(myMid && item.kind === "forward" && item.authorMid === myMid) &&
              lotteryKindOf(item),
          );
          const items = [...now.items, ...found];
          emptyRef.current = found.some((item) =>
            matches(item, live.current.filter),
          )
            ? 0
            : emptyRef.current + 1;
          commit({
            items,
            offset: page.offset,
            hasMore:
              page.hasMore &&
              Boolean(page.offset) &&
              page.offset !== prev.offset &&
              items.length < MAX_ITEMS,
            scanned: now.scanned + page.items.length,
            oldest: page.items.at(-1)?.pubTime || now.oldest,
          });
          await new Promise((r) => setTimeout(r, PAGE_GAP_MS));
          if (run !== runRef.current) return;
        }
      } catch (err) {
        if (run === runRef.current) {
          setError(formatDisplayedError(err, undefined, "加载失败"));
        }
      } finally {
        if (run === runRef.current) {
          busyRef.current = false;
          setScanning(false);
        }
      }
    },
    [commit, hostMid, nearEnd],
  );

  const resume = useCallback(() => {
    emptyRef.current = 0;
    void scan();
  }, [scan]);

  useEffect(() => {
    if (!enabled) return;
    const cached = dynamicsTabCache.get(lotteryCacheKey(hostMid));
    emptyRef.current = 0;
    setError("");
    setPaused(false);
    setScanning(false);
    if (cached) {
      const restored = {
        ...cached,
        scanned: cached.scanned ?? 0,
        oldest: cached.oldest ?? 0,
      };
      stateRef.current = restored;
      setState(restored);
    } else {
      void scan(true);
    }
    return () => {
      runRef.current += 1;
      busyRef.current = false;
    };
  }, [enabled, hostMid, scan]);

  useEffect(() => {
    emptyRef.current = 0;
    setPaused(false);
  }, [filter]);

  const shown = state.items.filter((item) => matches(item, filter));
  const count = shown.length;

  useEffect(() => {
    if (!enabled || !active || scanning || paused || error || !state.hasMore) return;
    const root = scrollRef.current;
    const mark = sentinelRef.current;
    if (!root || !mark) return;
    const check = () => {
      if (nearEnd()) void scan();
    };
    const observer = new IntersectionObserver(check, {
      root,
      rootMargin: `${PRELOAD_PX}px`,
    });
    observer.observe(mark);
    const resize = new ResizeObserver(check);
    resize.observe(root);
    if (root.firstElementChild) resize.observe(root.firstElementChild);
    root.addEventListener("scroll", check, { passive: true });
    return () => {
      observer.disconnect();
      resize.disconnect();
      root.removeEventListener("scroll", check);
    };
  }, [enabled, active, scanning, paused, error, state.hasMore, count, filter, nearEnd, scan, scrollRef, sentinelRef]);

  const remove = (drop: (item: SpaceDynamicItem) => boolean) =>
    commit({
      ...stateRef.current,
      items: stateRef.current.items.filter((item) => !drop(item)),
    });

  return { ...state, shown, scanning, paused, error, scan, resume, remove };
}

export function LotteryScanStatus({
  scan,
}: {
  scan: ReturnType<typeof useLotteryScan>;
}) {
  const progress = `已查找 ${scan.scanned} 条动态${
    scan.oldest ? `，最早到 ${formatPubdate(scan.oldest)}` : ""
  }`;
  const stopped = Boolean(scan.error) || scan.paused;
  const none = scan.shown.length === 0;
  return (
    <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
      {scan.error ? (
        <p className="text-red-400">{scan.error}</p>
      ) : scan.paused ? (
        <p className="flex items-center gap-2 text-foreground">
          <Gift className="h-4 w-4 text-muted-foreground" />
          最近这一大段动态里没有找到这类抽奖
        </p>
      ) : scan.hasMore ? (
        <p className="flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          正在查找更多抽奖...
        </p>
      ) : (
        <p>{none ? "没有找到这类抽奖" : "已经到底啦"}</p>
      )}
      {scan.scanned > 0 && <p className="text-xs">{progress}</p>}
      {stopped && (
        <Button size="sm" variant="outline" className="mt-1" onClick={scan.resume}>
          {scan.error ? "重试" : "继续往前找"}
        </Button>
      )}
    </div>
  );
}
