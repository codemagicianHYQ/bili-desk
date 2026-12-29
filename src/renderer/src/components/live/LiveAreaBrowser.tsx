import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Loader2 } from "lucide-react";
import type { LiveArea, LiveRoomItem } from "@shared/types";
import { LiveCard } from "@/components/live/LiveCard";
import { Button } from "@/components/ui/button";
import { formatDisplayedError } from "@/lib/ipc-error";
import { cn } from "@/lib/utils";

const COLLAPSED_CHILDREN = 16;
const MAX_ROOMS = 300;

let areasCache: LiveArea[] = [];
let lastSelection = { parentId: 0, areaId: 0 };

function Chip({
  active,
  small,
  onClick,
  children,
}: {
  active: boolean;
  small?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-full transition-colors",
        small ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm",
        active
          ? "bg-primary/15 text-primary"
          : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

/** 直播分区浏览；选中「推荐」时渲染 children */
export function LiveAreaBrowser({
  gridClass,
  followedMids,
  refreshing,
  children,
}: {
  gridClass: string;
  followedMids: Set<number>;
  refreshing: boolean;
  children: ReactNode;
}) {
  const [areas, setAreas] = useState<LiveArea[]>(areasCache);
  const [selection, setSelection] = useState(lastSelection);
  const [expanded, setExpanded] = useState(false);
  const [rooms, setRooms] = useState<LiveRoomItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const seqRef = useRef(0);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const { parentId, areaId } = selection;

  const loadAreas = useCallback(() => {
    window.biliDesk.bili
      .getLiveAreas()
      .then((list) => {
        areasCache = list;
        setAreas(list);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (areasCache.length === 0) loadAreas();
  }, [loadAreas]);

  const load = useCallback(
    async (nextPage: number) => {
      const seq = ++seqRef.current;
      if (!parentId) return;
      setLoading(true);
      setError("");
      if (nextPage === 1) {
        setRooms([]);
        setHasMore(false);
      }
      try {
        const result = await window.biliDesk.bili.getLiveAreaRooms(
          parentId,
          areaId,
          nextPage,
        );
        if (seq !== seqRef.current) return;
        setPage(nextPage);
        setHasMore(result.hasMore && nextPage * 30 < MAX_ROOMS);
        setRooms((prev) => {
          if (nextPage === 1) return result.rooms;
          const seen = new Set(prev.map((room) => room.roomId));
          return [...prev, ...result.rooms.filter((r) => !seen.has(r.roomId))];
        });
      } catch (err) {
        if (seq !== seqRef.current) return;
        setError(formatDisplayedError(err, undefined, "加载分区直播失败"));
      } finally {
        if (seq === seqRef.current) setLoading(false);
      }
    },
    [parentId, areaId],
  );

  useEffect(() => {
    void load(1);
    return () => {
      seqRef.current += 1;
    };
  }, [load]);

  const wasRefreshing = useRef(refreshing);
  useEffect(() => {
    if (refreshing && !wasRefreshing.current) {
      if (areasCache.length === 0) loadAreas();
      void load(1);
    }
    wasRefreshing.current = refreshing;
  }, [refreshing, load, loadAreas]);

  useEffect(() => {
    const target = sentinelRef.current;
    if (!target || !hasMore || loading || error) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void load(page + 1);
      },
      { rootMargin: "240px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, loading, error, load, page]);

  const select = (nextParent: number, nextArea: number) => {
    if (nextParent !== parentId) setExpanded(false);
    lastSelection = { parentId: nextParent, areaId: nextArea };
    setSelection(lastSelection);
  };

  const parent = areas.find((area) => area.id === parentId);
  const subs = parent?.children ?? [];
  const visibleSubs = expanded
    ? subs
    : subs.filter(
        (sub, index) => index < COLLAPSED_CHILDREN || sub.id === areaId,
      );

  return (
    <div className="space-y-4">
      {areas.length > 0 && (
        <div className="space-y-2">
          <div
            className="flex flex-wrap gap-1"
            role="group"
            aria-label="直播分区"
          >
            <Chip active={!parentId} onClick={() => select(0, 0)}>
              推荐
            </Chip>
            {areas.map((area) => (
              <Chip
                key={area.id}
                active={parentId === area.id}
                onClick={() => select(area.id, 0)}
              >
                {area.name}
              </Chip>
            ))}
          </div>
          {subs.length > 0 && (
            <div
              className="flex flex-wrap gap-1 border-t border-border pt-2"
              role="group"
              aria-label="子分区"
            >
              <Chip small active={!areaId} onClick={() => select(parentId, 0)}>
                全部
              </Chip>
              {visibleSubs.map((sub) => (
                <Chip
                  key={sub.id}
                  small
                  active={areaId === sub.id}
                  onClick={() => select(parentId, sub.id)}
                >
                  {sub.name}
                </Chip>
              ))}
              {subs.length > COLLAPSED_CHILDREN && (
                <button
                  type="button"
                  onClick={() => setExpanded((value) => !value)}
                  className="px-2.5 py-1 text-xs text-primary hover:underline"
                >
                  {expanded ? "收起" : `更多（${subs.length}）`}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {!parentId ? (
        children
      ) : (
        <>
          {rooms.length > 0 && (
            <div className={cn("grid gap-4", gridClass)}>
              {rooms.map((room) => (
                <LiveCard
                  key={room.roomId}
                  room={room}
                  showFollowedBadge={followedMids.has(room.uid)}
                />
              ))}
            </div>
          )}
          <div
            ref={sentinelRef}
            className="flex flex-col items-center gap-3 py-6 text-sm text-muted-foreground"
          >
            {loading ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                加载直播中...
              </span>
            ) : error ? (
              <>
                <p className="text-red-400">{error}</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void load(rooms.length > 0 ? page + 1 : 1)}
                >
                  重试
                </Button>
              </>
            ) : hasMore ? (
              "继续下滑加载更多"
            ) : rooms.length > 0 ? (
              "已经到底啦"
            ) : (
              "这个分区暂时没有人开播"
            )}
          </div>
        </>
      )}
    </div>
  );
}
