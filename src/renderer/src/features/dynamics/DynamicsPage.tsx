import { useCallback, useEffect, useRef, useState } from "react";
import { formatDisplayedError } from "@/lib/ipc-error";
import { Link, useLocation } from "react-router-dom";
import type {
  DynamicFeedType,
  DynamicUpItem,
  LiveRoomItem,
  SpaceDynamicItem,
} from "@shared/types";
import { DynamicFeedCard } from "@/components/dynamic/DynamicFeedCard";
import { DynamicsUpBar } from "@/components/dynamic/DynamicsUpBar";
import { useDynamicsUpdateStore } from "@/stores/dynamics-update-store";
import { PublishDynamicDialog } from "@/components/dynamic/PublishDynamicDialog";
import { FollowingLiveList } from "@/components/live/FollowingLiveList";
import { Button } from "@/components/ui/button";
import { SlidingTrack } from "@/components/ui/sliding-track";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/stores/app-store";
import {
  dynamicsLiveCache,
  dynamicsTabCache,
  type DynamicsTabCache,
} from "@/lib/session-data-cache";
import { ArrowUp, Columns2, Gift, Loader2, Square } from "lucide-react";
import { lotteryKindOf } from "@shared/utils/dynamic-lottery";
import {
  LotteryFilterBar,
  LotteryScanStatus,
  useLotteryScan,
  type LotteryFilterValue,
} from "@/components/dynamic/LotteryFilter";
import { notifyRefreshDone } from "@/lib/page-refresh";

type UiTab = "all" | "video" | "live" | "text" | "lottery";

/** 过滤 Tab 连续空页上限，避免 IntersectionObserver 死循环狂拉 */
const MAX_EMPTY_FILTER_PAGES = 8;
const MAX_DYNAMIC_ITEMS = 300;
const DYNAMICS_COLUMNS_KEY = "bilidesk-dynamics-columns";

function readDynamicsColumns(): 1 | 2 {
  return localStorage.getItem(DYNAMICS_COLUMNS_KEY) === "2" ? 2 : 1;
}

const TABS: Array<{ id: UiTab; label: string }> = [
  { id: "all", label: "全部" },
  { id: "video", label: "视频" },
  { id: "live", label: "直播" },
  { id: "text", label: "图文" },
  { id: "lottery", label: "抽奖" },
];

function formatError(err: unknown): string {
  return formatDisplayedError(err, undefined, "加载失败");
}

function matchesTab(item: SpaceDynamicItem, tab: UiTab): boolean {
  if (tab === "all") return true;
  if (tab === "video") return item.kind === "video";
  if (tab === "live") return item.kind === "live";
  return (
    item.kind === "text" ||
    item.kind === "draw" ||
    item.kind === "opus" ||
    item.kind === "forward" ||
    item.kind === "article" ||
    item.kind === "upower"
  );
}

function apiTypeForTab(tab: UiTab): DynamicFeedType {
  if (tab === "video") return "video";
  return "all";
}

function cacheKeyFor(tab: UiTab, hostMid: number): string {
  return hostMid ? `${tab}:${hostMid}` : tab;
}

function rewriteDynamicsCache(
  mutate: (items: SpaceDynamicItem[]) => SpaceDynamicItem[],
) {
  for (const key of dynamicsTabCache.keys()) {
    const cached = dynamicsTabCache.get(key);
    if (!cached) continue;
    dynamicsTabCache.set(key, {
      ...cached,
      items: mutate(cached.items),
    });
  }
}

export function DynamicsPage() {
  const user = useAppStore((state) => state.user);
  const location = useLocation();
  const isActive = location.pathname === "/dynamics";
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const offsetRef = useRef("");
  const emptyFilterPagesRef = useRef(0);
  const tabRef = useRef<UiTab>("all");
  const wasActiveRef = useRef(isActive);
  const [tab, setTab] = useState<UiTab>("all");
  const [columns, setColumns] = useState<1 | 2>(readDynamicsColumns);
  const [publishOpen, setPublishOpen] = useState(false);

  const changeColumns = (next: 1 | 2) => {
    setColumns(next);
    localStorage.setItem(DYNAMICS_COLUMNS_KEY, String(next));
  };
  const [items, setItems] = useState<SpaceDynamicItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  tabRef.current = tab;

  const [ups, setUps] = useState<DynamicUpItem[]>([]);
  const [hostMid, setHostMid] = useState(0);
  const hostMidRef = useRef(0);
  hostMidRef.current = hostMid;
  const updateCount = useDynamicsUpdateStore((state) => state.count);

  const loadUps = useCallback(async () => {
    if (!user?.isLogin) {
      setUps([]);
      setHostMid(0);
      return;
    }
    try {
      setUps(await window.biliDesk.bili.getDynamicsUpList());
    } catch {
      // 常看栏失败不影响动态流
    }
  }, [user?.isLogin]);

  useEffect(() => {
    void loadUps();
  }, [loadUps]);

  // 直播 Tab：与首页一致，展示关注 UP 当前开播状态（非动态流）
  const [liveRooms, setLiveRooms] = useState<LiveRoomItem[]>([]);
  const [liveCount, setLiveCount] = useState(0);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState("");

  const loadLives = useCallback(async () => {
    if (!user?.isLogin) {
      setLiveRooms([]);
      setLiveCount(0);
      setLiveLoading(false);
      setLiveError("");
      return;
    }

    setLiveLoading(true);
    setLiveError("");
    try {
      const result = await window.biliDesk.bili.getFollowingLives();
      setLiveRooms(result.rooms);
      setLiveCount(result.count);
      dynamicsLiveCache.set("following", {
        rooms: result.rooms,
        count: result.count,
      });
    } catch (err) {
      setLiveError(formatError(err));
      setLiveRooms((prev) => (prev.length > 0 ? prev : []));
      setLiveCount((prev) => (prev > 0 ? prev : 0));
    } finally {
      setLiveLoading(false);
    }
  }, [user?.isLogin]);

  const itemsRef = useRef(items);
  itemsRef.current = items;

  const isLottery = tab === "lottery";
  const [lotteryFilter, setLotteryFilter] =
    useState<LotteryFilterValue>("all");
  const lottery = useLotteryScan(isLottery && Boolean(user?.isLogin), hostMid);
  const scanLottery = lottery.scan;
  const shown =
    !isLottery
      ? items
      : lotteryFilter === "all"
        ? lottery.items
        : lottery.items.filter((item) => lotteryKindOf(item) === lotteryFilter);

  const load = useCallback(
    async (nextTab: UiTab, append: boolean) => {
      if (nextTab === "live" || nextTab === "lottery") return;

      if (!user?.isLogin) {
        setItems([]);
        setHasMore(false);
        setLoading(false);
        setError("");
        return;
      }

      const isCurrent = () =>
        tabRef.current === nextTab && hostMidRef.current === hostMid;
      const cacheKey = cacheKeyFor(nextTab, hostMid);
      const cached = dynamicsTabCache.get(cacheKey);
      const offset = append ? cached?.offset || offsetRef.current : "";

      if (isCurrent()) {
        if (append) setLoadingMore(true);
        else {
          setLoading(true);
          setError("");
          emptyFilterPagesRef.current = 0;
        }
      }

      try {
        const result = await window.biliDesk.bili.getFollowDynamics(
          offset,
          apiTypeForTab(nextTab),
          hostMid,
        );

        if (!append && !hostMid && apiTypeForTab(nextTab) === "all") {
          useDynamicsUpdateStore
            .getState()
            .markSeen(result.updateBaseline ?? "");
        }
        if (!append && hostMid) {
          setUps((prev) =>
            prev.map((up) =>
              up.mid === hostMid ? { ...up, hasUpdate: false } : up,
            ),
          );
        }

        const filtered = result.items.filter((item) =>
          matchesTab(item, nextTab),
        );
        const prevItems = append
          ? (cached?.items ?? (isCurrent() ? itemsRef.current : []))
          : [];
        const merged = (append ? [...prevItems, ...filtered] : filtered).slice(
          0,
          MAX_DYNAMIC_ITEMS,
        );
        const emptyPages =
          filtered.length === 0
            ? append
              ? (cached?.emptyFilterPages ?? 0) + 1
              : 1
            : 0;
        const nextHasMore =
          result.hasMore &&
          merged.length < MAX_DYNAMIC_ITEMS &&
          emptyPages < MAX_EMPTY_FILTER_PAGES;

        const nextCache: DynamicsTabCache = {
          items: merged,
          offset: result.offset,
          hasMore: nextHasMore,
          emptyFilterPages: emptyPages,
        };

        if (merged.length > 0) dynamicsTabCache.set(cacheKey, nextCache);
        else dynamicsTabCache.delete(cacheKey);

        if (!isCurrent()) return;

        offsetRef.current = result.offset;
        emptyFilterPagesRef.current = emptyPages;
        setItems(merged);
        setHasMore(nextHasMore);
        setError("");
      } catch (err) {
        if (!isCurrent()) return;
        setError(formatError(err));
        if (!append) setItems((prev) => (prev.length > 0 ? prev : []));
        setHasMore(false);
      } finally {
        if (isCurrent()) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [user?.isLogin, hostMid],
  );

  useEffect(() => {
    if (tab === "lottery") {
      setLoading(false);
      setLoadingMore(false);
      return;
    }
    if (tab === "live") {
      const liveCached = dynamicsLiveCache.get("following");
      if (liveCached) {
        setLiveRooms(liveCached.rooms);
        setLiveCount(liveCached.count);
        setLiveLoading(false);
        setLiveError("");
        return;
      }
      void loadLives();
      return;
    }
    const cached = dynamicsTabCache.get(cacheKeyFor(tab, hostMid));
    if (cached && cached.items.length > 0) {
      offsetRef.current = cached.offset;
      emptyFilterPagesRef.current = cached.emptyFilterPages;
      setItems(cached.items);
      setHasMore(cached.hasMore);
      setLoading(false);
      setLoadingMore(false);
      setError("");
      return;
    }
    offsetRef.current = "";
    emptyFilterPagesRef.current = 0;
    void load(tab, false);
  }, [load, loadLives, tab, hostMid]);

  useEffect(() => {
    const becameVisible = !wasActiveRef.current && isActive;
    wasActiveRef.current = isActive;
    if (!becameVisible || tab === "live" || !user?.isLogin) return;
    const hasNew = !hostMid && useDynamicsUpdateStore.getState().count > 0;
    if (tab === "lottery") {
      if (hasNew) {
        for (const option of TABS) dynamicsTabCache.delete(option.id);
        scrollRef.current?.scrollTo({ top: 0 });
        void loadUps();
        void scanLottery(true);
      }
      return;
    }
    if (itemsRef.current.length > 0 && !hasNew) return;
    dynamicsTabCache.delete(cacheKeyFor(tab, hostMid));
    if (hasNew) {
      dynamicsTabCache.delete("all");
      dynamicsTabCache.delete("text");
      dynamicsTabCache.delete("lottery");
      scrollRef.current?.scrollTo({ top: 0 });
      void loadUps();
    }
    offsetRef.current = "";
    emptyFilterPagesRef.current = 0;
    void load(tab, false);
  }, [isActive, load, loadUps, scanLottery, tab, hostMid, user?.isLogin]);

  useEffect(() => {
    const onRefresh = () => {
      scrollRef.current?.scrollTo({ top: 0 });
      if (tab === "live") {
        dynamicsLiveCache.delete("following");
        void loadLives().finally(notifyRefreshDone);
        return;
      }
      if (tab === "lottery") {
        void Promise.all([scanLottery(true), loadUps()]).finally(
          notifyRefreshDone,
        );
        return;
      }
      dynamicsTabCache.delete(cacheKeyFor(tab, hostMid));
      offsetRef.current = "";
      emptyFilterPagesRef.current = 0;
      void Promise.all([load(tab, false), loadUps()]).finally(
        notifyRefreshDone,
      );
    };
    window.addEventListener("bilidesk:refresh-dynamics", onRefresh);
    return () =>
      window.removeEventListener("bilidesk:refresh-dynamics", onRefresh);
  }, [load, loadLives, loadUps, scanLottery, tab, hostMid]);

  const selectHost = (mid: number) => {
    if (mid === hostMid) return;
    if (mid && ups.find((up) => up.mid === mid)?.hasUpdate) {
      for (const option of TABS) {
        dynamicsTabCache.delete(cacheKeyFor(option.id, mid));
      }
    }
    setItems([]);
    setHasMore(false);
    setLoading(true);
    setHostMid(mid);
  };

  const showNewDynamics = () => {
    for (const option of TABS) dynamicsTabCache.delete(option.id);
    scrollRef.current?.scrollTo({ top: 0 });
    void loadUps();
    if (tab === "lottery") {
      if (hostMid) setHostMid(0);
      else void scanLottery(true);
      return;
    }
    const nextTab = tab === "text" ? "text" : "all";
    if (nextTab === tab && !hostMid) {
      offsetRef.current = "";
      void load(tab, false);
      return;
    }
    setItems([]);
    setHasMore(false);
    setLoading(true);
    setHostMid(0);
    setTab(nextTab);
  };

  const selectedUp = ups.find((up) => up.mid === hostMid);

  useEffect(() => {
    if (tab === "live" || tab === "lottery") return;
    const root = scrollRef.current;
    const target = sentinelRef.current;
    if (!root || !target || !hasMore || loading || loadingMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void load(tab, true);
      },
      { root, rootMargin: "240px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, load, loading, loadingMore, tab]);

  if (!user?.isLogin) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm text-muted-foreground">
          登录后可查看关注的 UP 主动态更新
        </p>
        <Button asChild>
          <Link to="/login">去登录</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-6 py-3">
        <SlidingTrack activeId={tab} className="flex items-center gap-2">
          {TABS.map((option) => (
            <button
              key={option.id}
              type="button"
              data-slide-id={option.id}
              onClick={() => setTab(option.id)}
              className={cn(
                "relative z-[1] rounded-full px-3 py-1.5 text-sm transition-colors",
                tab === option.id
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option.id === "lottery" && (
                <Gift className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />
              )}
              {option.label}
            </button>
          ))}
        </SlidingTrack>
        <div className="ml-auto flex items-center gap-2">
          {updateCount > 0 && !loading && (
            <button
              type="button"
              onClick={showNewDynamics}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              {updateCount} 条新动态
            </button>
          )}
          {tab !== "live" && (
            <div
              className="flex items-center rounded-full border border-border p-0.5"
              role="group"
              aria-label="动态列数"
            >
              <button
                type="button"
                title="单列"
                aria-label="单列显示"
                aria-pressed={columns === 1}
                onClick={() => changeColumns(1)}
                className={cn(
                  "inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors",
                  columns === 1
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Square className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="双列"
                aria-label="双列显示"
                aria-pressed={columns === 2}
                onClick={() => changeColumns(2)}
                className={cn(
                  "inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors",
                  columns === 2
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Columns2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <button
            type="button"
            className="rounded-full bg-primary/15 px-3 py-1.5 text-sm text-primary"
            onClick={() => setPublishOpen(true)}
          >
            发动态
          </button>
        </div>
        <PublishDynamicDialog
          open={publishOpen}
          onClose={() => setPublishOpen(false)}
          onPublished={() => void load(tab, false)}
        />
      </div>

      {isLottery && (
        <LotteryFilterBar
          items={lottery.items}
          value={lotteryFilter}
          onChange={(next) => {
            setLotteryFilter(next);
            scrollRef.current?.scrollTo({ top: 0 });
          }}
        />
      )}

      <div ref={scrollRef} className="scrollbar-overlay flex-1 overflow-y-auto">
        {tab === "live" ? (
          <div className="mx-auto max-w-3xl p-6">
            {liveLoading && liveRooms.length === 0 ? (
              <p className="flex items-center justify-center py-16 text-sm text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                加载关注直播...
              </p>
            ) : liveError && liveRooms.length === 0 ? (
              <div className="space-y-3 py-16 text-center">
                <p className="text-sm text-red-400">{liveError}</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void loadLives()}
                >
                  重试
                </Button>
              </div>
            ) : liveRooms.length === 0 ? (
              <p className="py-16 text-center text-sm text-muted-foreground">
                关注的 UP 暂无开播
              </p>
            ) : (
              <FollowingLiveList rooms={liveRooms} count={liveCount} />
            )}
          </div>
        ) : (
          <div
            className={cn(
              "mx-auto p-6",
              columns === 2 ? "max-w-6xl" : "max-w-2xl",
            )}
          >
            {ups.length > 0 && (
              <DynamicsUpBar
                ups={ups}
                selectedMid={hostMid}
                onSelect={selectHost}
              />
            )}
            {selectedUp && (
              <div className="mb-3 flex items-center justify-between text-sm">
                <span className="font-medium">{selectedUp.name} 的动态</span>
                <Link
                  to={`/up/${selectedUp.mid}`}
                  className="text-xs text-muted-foreground hover:text-primary"
                >
                  进入空间
                </Link>
              </div>
            )}
            {isLottery && shown.length === 0 ? (
              <LotteryScanStatus scan={lottery} empty />
            ) : !isLottery && loading && items.length === 0 ? (
              <p className="flex items-center justify-center py-16 text-sm text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                加载动态...
              </p>
            ) : !isLottery && error && items.length === 0 ? (
              <div className="space-y-3 py-16 text-center">
                <p className="text-sm text-red-400">{error}</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void load(tab, false)}
                >
                  重试
                </Button>
              </div>
            ) : shown.length === 0 ? (
              <p className="py-16 text-center text-sm text-muted-foreground">
                暂无相关动态
              </p>
            ) : (
              <>
                <div
                  className={cn(
                    columns === 2
                      ? "grid grid-cols-2 items-start gap-4"
                      : "space-y-4",
                  )}
                >
                  {(columns === 2
                    ? [
                        shown.filter((_, index) => index % 2 === 0),
                        shown.filter((_, index) => index % 2 === 1),
                      ]
                    : [shown]
                  ).map((columnItems, columnIndex) => (
                    <div
                      key={columnIndex}
                      className={cn(
                        columns === 2 && "flex min-w-0 flex-col gap-4",
                      )}
                    >
                      {columnItems.map((item) => (
                        <DynamicFeedCard
                          key={item.id}
                          item={item}
                          showLotteryTag={isLottery}
                          onRemoved={(id) => {
                            if (isLottery) lottery.remove((e) => e.id === id);
                            setItems((prev) =>
                              prev.filter((entry) => entry.id !== id),
                            );
                            rewriteDynamicsCache((list) =>
                              list.filter((entry) => entry.id !== id),
                            );
                          }}
                          onUnfollowed={(mid) => {
                            if (isLottery) {
                              lottery.remove((e) => e.authorMid === mid);
                            }
                            setUps((prev) =>
                              prev.filter((up) => up.mid !== mid),
                            );
                            if (mid === hostMid) selectHost(0);
                            setItems((prev) =>
                              prev.filter((entry) => entry.authorMid !== mid),
                            );
                            rewriteDynamicsCache((list) =>
                              list.filter((entry) => entry.authorMid !== mid),
                            );
                          }}
                        />
                      ))}
                    </div>
                  ))}
                </div>
                {isLottery ? (
                  <LotteryScanStatus scan={lottery} empty={false} />
                ) : (
                <div
                  ref={sentinelRef}
                  className="py-4 text-center text-sm text-muted-foreground"
                >
                  {loadingMore
                    ? "加载更多..."
                    : hasMore
                      ? "继续下滑加载更多"
                      : "已经到底啦"}
                </div>
                )}
                {!isLottery && error && <p className="text-sm text-red-400">{error}</p>}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
