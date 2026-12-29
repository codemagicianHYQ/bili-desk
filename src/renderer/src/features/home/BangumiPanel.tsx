import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, Loader2, Tv } from "lucide-react";
import type {
  BangumiIndexCondition,
  BangumiIndexPage,
  BangumiTimelineDay,
} from "@shared/types";
import { BangumiRanking } from "@/components/extras/BangumiExtras";
import { BiliImage } from "@/components/ui/bili-image";
import { Button } from "@/components/ui/button";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { SlidingTrack } from "@/components/ui/sliding-track";
import { formatDisplayedError } from "@/lib/ipc-error";
import { usePageRefresh } from "@/lib/page-refresh";
import { cn } from "@/lib/utils";
import { useHomeTabStore } from "@/stores/home-tab-store";

const WEEKDAYS = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const PAGE_SIZE = 24;
const COLLAPSED_FILTERS = 4;

const SEASON_TYPES = [
  { id: 1, label: "番剧" },
  { id: 4, label: "国创" },
  { id: 2, label: "电影" },
  { id: 5, label: "电视剧" },
  { id: 3, label: "纪录片" },
  { id: 7, label: "综艺" },
];

const POSTER_GRID =
  "grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-x-4 gap-y-5";

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs transition-colors",
        active
          ? "bg-primary/15 text-primary"
          : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function Loading() {
  return (
    <p className="flex items-center justify-center py-16 text-sm text-muted-foreground">
      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
      加载中...
    </p>
  );
}

function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="space-y-3 py-16 text-center">
      <p className="text-sm text-red-400">{message}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        重试
      </Button>
    </div>
  );
}

function Poster({ cover, children }: { cover: string; children?: ReactNode }) {
  return (
    <div className="relative aspect-[3/4] overflow-hidden rounded-xl bg-muted">
      {cover ? (
        <BiliImage
          src={cover}
          alt=""
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      ) : (
        <div className="flex h-full items-center justify-center">
          <Tv className="h-6 w-6 text-muted-foreground" />
        </div>
      )}
      {children}
    </div>
  );
}

function Timeline() {
  const [type, setType] = useState<1 | 4>(1);
  const [days, setDays] = useState<BangumiTimelineDay[]>([]);
  const [selected, setSelected] = useState(0);
  const [onlyFollowed, setOnlyFollowed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const seqRef = useRef(0);

  const load = useCallback(async () => {
    const seq = ++seqRef.current;
    setLoading(true);
    setError("");
    try {
      const list = await window.biliDesk.bili.getBangumiTimeline(type);
      if (seq !== seqRef.current) return;
      setDays(list);
      setSelected((prev) =>
        list.some((day) => day.dateTs === prev)
          ? prev
          : ((list.find((day) => day.isToday) ?? list[0])?.dateTs ?? 0),
      );
    } catch (err) {
      if (seq !== seqRef.current) return;
      setError(formatDisplayedError(err, undefined, "加载时间表失败"));
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [type]);

  useEffect(() => {
    setDays([]);
    void load();
  }, [load]);
  usePageRefresh("bilidesk:refresh-bangumi", load);

  const day = days.find((item) => item.dateTs === selected);
  const episodes = (day?.episodes ?? []).filter(
    (ep) => !onlyFollowed || ep.followed,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1">
        <Chip active={type === 1} onClick={() => setType(1)}>
          番剧
        </Chip>
        <Chip active={type === 4} onClick={() => setType(4)}>
          国创
        </Chip>
        <span className="mx-1 h-3 w-px bg-border" />
        <Chip active={onlyFollowed} onClick={() => setOnlyFollowed((v) => !v)}>
          只看已追
        </Chip>
      </div>

      {loading && days.length === 0 ? (
        <Loading />
      ) : error && days.length === 0 ? (
        <LoadError message={error} onRetry={() => void load()} />
      ) : (
        <>
          {error && <p className="text-xs text-red-400">{error}</p>}
          <div className="scrollbar-overlay flex gap-1 overflow-x-auto pb-1">
            {days.map((item) => (
              <button
                key={item.dateTs}
                type="button"
                aria-pressed={item.dateTs === selected}
                onClick={() => setSelected(item.dateTs)}
                className={cn(
                  "flex min-w-14 flex-1 flex-col items-center rounded-xl px-2 py-2 transition-colors",
                  item.dateTs === selected
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
                )}
              >
                <span className="text-sm font-medium">
                  {item.isToday ? "今天" : WEEKDAYS[item.dayOfWeek]}
                </span>
                <span className="text-xs tabular-nums opacity-80">
                  {item.date}
                </span>
              </button>
            ))}
          </div>

          {episodes.length === 0 ? (
            <p className="py-16 text-center text-sm text-muted-foreground">
              {onlyFollowed ? "这一天没有已追的番剧更新" : "这一天没有更新"}
            </p>
          ) : (
            <div className={POSTER_GRID}>
              {episodes.map((ep, index) => (
                <Link
                  key={`${ep.seasonId}-${ep.episodeId}-${index}`}
                  to={
                    ep.published && ep.episodeId
                      ? `/season/bangumi/${ep.episodeId}?by=ep`
                      : `/season/bangumi/${ep.seasonId}`
                  }
                  className="group block min-w-0"
                >
                  <Poster cover={ep.cover}>
                    {ep.pubTime && (
                      <span className="absolute left-1.5 top-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-xs tabular-nums text-white">
                        {ep.pubTime}
                      </span>
                    )}
                    {ep.followed && (
                      <span className="absolute right-1.5 top-1.5 rounded-md bg-primary px-1.5 py-0.5 text-xs text-primary-foreground">
                        已追
                      </span>
                    )}
                  </Poster>
                  <p
                    title={ep.title}
                    className="mt-2 line-clamp-2 text-sm transition-colors group-hover:text-primary"
                  >
                    {ep.title}
                  </p>
                  <p
                    title={ep.delayReason || undefined}
                    className={cn(
                      "mt-0.5 truncate text-xs",
                      ep.delayed
                        ? "text-amber-500"
                        : ep.published
                          ? "text-primary"
                          : "text-muted-foreground",
                    )}
                  >
                    {ep.pubIndex}{" "}
                    {ep.delayed
                      ? ep.delayReason || "停更"
                      : ep.published
                        ? "已更新"
                        : "待更新"}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface IndexQueryState {
  order: string;
  ascend: boolean;
  filters: Record<string, string>;
  page: number;
}

function SeasonIndex({ onPageTurn }: { onPageTurn: () => void }) {
  const [seasonType, setSeasonType] = useState(1);
  const [condition, setCondition] = useState<BangumiIndexCondition | null>(
    null,
  );
  const [query, setQuery] = useState<IndexQueryState | null>(null);
  const [result, setResult] = useState<BangumiIndexPage | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const seqRef = useRef(0);

  const loadCondition = useCallback(async () => {
    const seq = ++seqRef.current;
    setCondition(null);
    setQuery(null);
    setResult(null);
    setLoading(true);
    setError("");
    try {
      const next =
        await window.biliDesk.bili.getBangumiIndexCondition(seasonType);
      if (seq !== seqRef.current) return;
      setCondition(next);
      setQuery({
        order: next.orders[0]?.field ?? "0",
        ascend: false,
        filters: {},
        page: 1,
      });
    } catch (err) {
      if (seq !== seqRef.current) return;
      setError(formatDisplayedError(err, undefined, "加载筛选条件失败"));
      setLoading(false);
    }
  }, [seasonType]);

  const loadResult = useCallback(async () => {
    if (!query) return;
    const seq = ++seqRef.current;
    setLoading(true);
    setError("");
    try {
      const next = await window.biliDesk.bili.getBangumiIndex({
        ...query,
        seasonType,
        pageSize: PAGE_SIZE,
      });
      if (seq === seqRef.current) setResult(next);
    } catch (err) {
      if (seq !== seqRef.current) return;
      setResult(null);
      setError(formatDisplayedError(err, undefined, "加载索引失败"));
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [query, seasonType]);

  useEffect(() => {
    void loadCondition();
  }, [loadCondition]);
  useEffect(() => {
    void loadResult();
  }, [loadResult]);

  const reload = query ? loadResult : loadCondition;
  usePageRefresh("bilidesk:refresh-bangumi", reload);

  const update = (patch: Partial<IndexQueryState>) =>
    setQuery((prev) => (prev ? { ...prev, page: 1, ...patch } : prev));

  const filters = condition?.filters ?? [];
  const shownFilters = expanded
    ? filters
    : filters.filter(
        (filter, index) =>
          index < COLLAPSED_FILTERS || query?.filters[filter.field],
      );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1">
        {SEASON_TYPES.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={seasonType === item.id}
            onClick={() => setSeasonType(item.id)}
            className={cn(
              "rounded-full px-3 py-1 text-sm transition-colors",
              seasonType === item.id
                ? "bg-primary/15 text-primary"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {condition && query && (
        <div className="space-y-1.5 border-y border-border py-3">
          <div className="flex items-start gap-3">
            <span className="w-10 shrink-0 py-1 text-xs text-muted-foreground">
              排序
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {condition.orders.map((order) => {
                const active = query.order === order.field;
                return (
                  <Chip
                    key={order.field}
                    active={active}
                    onClick={() => {
                      if (!active)
                        update({ order: order.field, ascend: false });
                      else if (order.canAscend)
                        update({ ascend: !query.ascend });
                    }}
                  >
                    {order.name}
                    {active &&
                      order.canAscend &&
                      (query.ascend ? (
                        <ArrowUp className="h-3 w-3" />
                      ) : (
                        <ArrowDown className="h-3 w-3" />
                      ))}
                  </Chip>
                );
              })}
              {result && (
                <span className="ml-2 text-xs text-muted-foreground">
                  共 {result.total.toLocaleString()} 部
                </span>
              )}
            </div>
          </div>
          {shownFilters.map((filter) => (
            <div key={filter.field} className="flex items-start gap-3">
              <span className="w-10 shrink-0 py-1 text-xs text-muted-foreground">
                {filter.name}
              </span>
              <div className="flex flex-wrap gap-1">
                {filter.values.map((value) => (
                  <Chip
                    key={value.keyword}
                    active={
                      (query.filters[filter.field] ?? "-1") === value.keyword
                    }
                    onClick={() => {
                      const next = { ...query.filters };
                      if (value.keyword === "-1") delete next[filter.field];
                      else next[filter.field] = value.keyword;
                      update({ filters: next });
                    }}
                  >
                    {value.name}
                  </Chip>
                ))}
              </div>
            </div>
          ))}
          <div className="flex gap-4 pl-[52px] text-xs">
            {filters.length > COLLAPSED_FILTERS && (
              <button
                type="button"
                onClick={() => setExpanded((value) => !value)}
                className="text-primary hover:underline"
              >
                {expanded ? "收起筛选" : "更多筛选"}
              </button>
            )}
            {Object.keys(query.filters).length > 0 && (
              <button
                type="button"
                onClick={() => update({ filters: {} })}
                className="text-muted-foreground hover:text-foreground"
              >
                重置筛选
              </button>
            )}
          </div>
        </div>
      )}

      {error ? (
        <LoadError message={error} onRetry={() => void reload()} />
      ) : !result ? (
        <Loading />
      ) : result.items.length === 0 ? (
        <p className="py-16 text-center text-sm text-muted-foreground">
          没有符合条件的内容
        </p>
      ) : (
        <>
          <div
            className={cn(
              POSTER_GRID,
              "transition-opacity",
              loading && "opacity-60",
            )}
          >
            {result.items.map((item) => (
              <Link
                key={item.seasonId}
                to={`/season/bangumi/${item.seasonId}`}
                className="group block min-w-0"
              >
                <Poster cover={item.cover}>
                  {item.badge && (
                    <span
                      className="absolute right-1.5 top-1.5 rounded-md px-1.5 py-0.5 text-[11px] text-white"
                      style={{ backgroundColor: item.badgeColor || "#FB7299" }}
                    >
                      {item.badge}
                    </span>
                  )}
                  <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-1 bg-gradient-to-t from-black/75 to-transparent px-2 pb-1.5 pt-6 text-[11px] text-white">
                    <span className="truncate">{item.indexShow}</span>
                    {item.score && (
                      <span className="shrink-0 text-sm font-semibold text-orange-400">
                        {item.score}
                      </span>
                    )}
                  </div>
                </Poster>
                <p
                  title={item.title}
                  className="mt-2 truncate text-sm transition-colors group-hover:text-primary"
                >
                  {item.title}
                </p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {item.orderText || item.subTitle}
                </p>
              </Link>
            ))}
          </div>
          {query && (
            <PaginationBar
              page={query.page}
              totalPages={Math.max(1, Math.ceil(result.total / PAGE_SIZE))}
              disabled={loading}
              disableNext={!result.hasMore}
              onPageChange={(page) => {
                update({ page });
                onPageTurn();
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

export function BangumiPanel() {
  const active = useHomeTabStore((state) => state.tab === "bangumi");
  const [visited, setVisited] = useState(active);
  useEffect(() => {
    if (active) setVisited(true);
  }, [active]);
  if (!visited && !active) return null;
  return (
    <div className={cn("h-full", !active && "hidden")}>
      <BangumiContent />
    </div>
  );
}

function BangumiContent() {
  const [view, setView] = useState<"timeline" | "index" | "rank">("timeline");
  const scrollRef = useRef<HTMLDivElement>(null);
  const toTop = useCallback(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, []);

  return (
    <div ref={scrollRef} className="scrollbar-overlay h-full overflow-y-auto">
      <div className="space-y-4 p-6">
        <SlidingTrack
          activeId={view}
          indicator="underline"
          className="flex items-center gap-1 border-b border-border"
        >
          {(
            [
              { id: "timeline", label: "新番时间表" },
              { id: "index", label: "索引" },
              { id: "rank", label: "排行榜" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-slide-id={tab.id}
              onClick={() => setView(tab.id)}
              className={cn(
                "relative z-[1] px-3 py-2 text-sm transition-colors",
                view === tab.id
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          ))}
        </SlidingTrack>
        {view === "timeline" ? (
          <Timeline />
        ) : view === "rank" ? (
          <BangumiRanking types={SEASON_TYPES} />
        ) : (
          <SeasonIndex onPageTurn={toTop} />
        )}
      </div>
    </div>
  );
}
