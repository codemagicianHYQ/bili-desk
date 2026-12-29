import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarClock, Gift, Loader2, MessageSquareHeart, Zap } from "lucide-react";
import type { DynamicLotteryKind, SpaceDynamicItem } from "@shared/types";
import { lotteryKindOf } from "@shared/utils/dynamic-lottery";
import { Button } from "@/components/ui/button";
import { formatDisplayedError } from "@/lib/ipc-error";
import { dynamicsTabCache } from "@/lib/session-data-cache";
import { cn, formatPubdate } from "@/lib/utils";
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

/** 每轮最多翻的页数，之后由用户决定是否继续 */
const PAGES_PER_ROUND = 10;
const PAGE_GAP_MS = 400;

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

export function useLotteryScan(enabled: boolean, hostMid: number) {
  const [state, setState] = useState<ScanState>(EMPTY);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const stateRef = useRef<ScanState>(EMPTY);
  const runRef = useRef(0);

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

  const scan = useCallback(
    async (reset = false) => {
      const run = ++runRef.current;
      if (reset) {
        dynamicsTabCache.delete(lotteryCacheKey(hostMid));
        commit(EMPTY);
      }
      setScanning(true);
      setError("");
      try {
        for (let i = 0; i < PAGES_PER_ROUND; i++) {
          const prev = stateRef.current;
          if (!prev.hasMore) break;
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
          const found = page.items.filter(
            (item) => !seen.has(item.id) && lotteryKindOf(item),
          );
          commit({
            items: [...now.items, ...found],
            offset: page.offset,
            hasMore: page.hasMore && Boolean(page.offset),
            scanned: now.scanned + page.items.length,
            oldest: page.items.at(-1)?.pubTime || now.oldest,
          });
          if (i < PAGES_PER_ROUND - 1 && page.hasMore) {
            await new Promise((r) => setTimeout(r, PAGE_GAP_MS));
            if (run !== runRef.current) return;
          }
        }
      } catch (err) {
        if (run === runRef.current) {
          setError(formatDisplayedError(err, undefined, "加载失败"));
        }
      } finally {
        if (run === runRef.current) setScanning(false);
      }
    },
    [commit, hostMid],
  );

  const stop = useCallback(() => {
    runRef.current += 1;
    setScanning(false);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const cached = dynamicsTabCache.get(lotteryCacheKey(hostMid));
    setError("");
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
    };
  }, [enabled, hostMid, scan]);

  const remove = (drop: (item: SpaceDynamicItem) => boolean) =>
    commit({
      ...stateRef.current,
      items: stateRef.current.items.filter((item) => !drop(item)),
    });

  return { ...state, scanning, error, scan, stop, remove };
}

export function LotteryScanStatus({
  scan,
  empty,
}: {
  scan: ReturnType<typeof useLotteryScan>;
  empty: boolean;
}) {
  const progress = `已查找 ${scan.scanned} 条动态${
    scan.oldest ? `，最早到 ${formatPubdate(scan.oldest)}` : ""
  }`;
  return (
    <div className="flex flex-col items-center gap-3 py-8 text-center text-sm text-muted-foreground">
      {scan.scanning ? (
        <p className="flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          正在查找抽奖，{progress}
        </p>
      ) : (
        <>
          {empty && !scan.error && (
            <p className="flex items-center gap-2 text-foreground">
              <Gift className="h-4 w-4 text-muted-foreground" />
              这段时间里没有找到这类抽奖
            </p>
          )}
          {scan.error && <p className="text-red-400">{scan.error}</p>}
          <p className="text-xs">
            {progress}
            {!scan.hasMore && "，已经到底啦"}
          </p>
        </>
      )}
      {scan.scanning ? (
        <Button size="sm" variant="ghost" onClick={scan.stop}>
          停止
        </Button>
      ) : (
        scan.hasMore && (
          <Button size="sm" variant="outline" onClick={() => void scan.scan()}>
            {scan.error ? "重试" : "继续往前找"}
          </Button>
        )
      )}
    </div>
  );
}
