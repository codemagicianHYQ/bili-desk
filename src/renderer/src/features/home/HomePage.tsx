import { useCallback, useEffect, useRef, useState } from "react";
import { formatDisplayedError } from "@/lib/ipc-error";
import { notifyRefreshDone } from "@/lib/page-refresh";
import type {
  HotSearchItem,
  RecommendDislikeReason,
  SearchCategory,
  SearchOrder,
  SearchSuggestItem,
  SearchTypeCounts,
  VideoItem,
} from "@shared/types";
import { useHomeFeedStore } from "@/stores/home-feed-store";
import { useHomeLiveStore } from "@/stores/home-live-store";
import { useHomeSearchStore } from "@/stores/home-search-store";
import { useHomeTabStore } from "@/stores/home-tab-store";
import { useAppStore } from "@/stores/app-store";
import { extra, useExtra } from "@/components/extras/kit";
import { VideoCard } from "@/components/video/VideoCard";
import { LiveCard } from "@/components/live/LiveCard";
import { FollowingLiveList } from "@/components/live/FollowingLiveList";
import { LiveAreaBrowser } from "@/components/live/LiveAreaBrowser";
import { SearchUserPanel } from "@/features/home/SearchUserPanel";
import { SearchArticlePanel } from "@/features/home/SearchArticlePanel";
import { SearchMediaPanel } from "@/features/home/SearchMediaPanel";
import { SearchLivePanel } from "@/features/home/SearchLivePanel";
import { Button } from "@/components/ui/button";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { SlidingTrack } from "@/components/ui/sliding-track";
import {
  Loader2,
  Search as SearchIcon,
  ArrowLeft,
  ArrowUp,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { SEARCH_PAGE_SIZE } from "@/lib/search-page-size";
import { useFollowedMidSet } from "@/lib/use-followed-mids";
import { IS_MOBILE } from "@/lib/platform";
import {
  APP_OVERLAY_ZCLASS,
  OverlayPortal,
} from "@/components/ui/overlay-portal";

const SEARCH_HISTORY_KEY = "bililoft.search.history";

function readSearchHistory(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) || "[]");
    return Array.isArray(raw)
      ? raw.filter((x) => typeof x === "string").slice(0, 12)
      : [];
  } catch {
    return [];
  }
}

function writeSearchHistory(items: string[]) {
  localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(items.slice(0, 12)));
}

const GRID_COLS_CLASS = {
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-4",
  5: "grid-cols-5",
} as const;

const ORDER_OPTIONS: Array<{ value: SearchOrder; label: string }> = [
  { value: "totalrank", label: "综合排序" },
  { value: "click", label: "最多播放" },
  { value: "pubdate", label: "最新发布" },
  { value: "dm", label: "最多弹幕" },
  { value: "stow", label: "最多收藏" },
];

const SEARCH_CATEGORY_TABS: Array<{
  id: SearchCategory;
  label: string;
  countKey?: keyof SearchTypeCounts;
}> = [
  { id: "all", label: "综合" },
  { id: "video", label: "视频", countKey: "video" },
  { id: "bangumi", label: "番剧", countKey: "bangumi" },
  { id: "media", label: "影视", countKey: "media" },
  { id: "live", label: "直播", countKey: "live" },
  { id: "article", label: "专栏", countKey: "article" },
  { id: "user", label: "用户", countKey: "user" },
];

function formatCountBadge(n: number): string {
  if (!n || n <= 0) return "0";
  if (n > 9999) return "9999+";
  return n.toLocaleString();
}

function formatSearchError(err: unknown): string {
  return formatDisplayedError(err, undefined, "搜索失败");
}

/** 前缀匹配高亮（官网 suggest 同款视觉） */
function highlightSuggest(text: string, term: string) {
  const q = term.trim();
  if (!q) return text;
  if (text.toLowerCase().startsWith(q.toLowerCase())) {
    return (
      <>
        <span className="text-primary">{text.slice(0, q.length)}</span>
        {text.slice(q.length)}
      </>
    );
  }
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <span className="text-primary">{text.slice(idx, idx + q.length)}</span>
      {text.slice(idx + q.length)}
    </>
  );
}

export function HomePage() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const liveSentinelRef = useRef<HTMLDivElement>(null);
  const searchLoadSeqRef = useRef(0);
  const searchCountsSeqRef = useRef(0);
  const searchPageCacheRef = useRef(new Map<number, VideoItem[]>());
  const searchNextApiPageRef = useRef(new Map<number, number>());
  const searchStableTotalRef = useRef(0);
  const homeGridColumns = useAppStore((state) => state.homeGridColumns);
  const followedMidSet = useFollowedMidSet();
  const homeTab = useHomeTabStore((state) => state.tab);

  const {
    videos: recommendVideos,
    hasMore: recommendHasMore,
    hydrated,
    loading: recommendLoading,
    loadingMore: recommendLoadingMore,
    refreshing,
    error: recommendError,
    fetchInitial,
    loadMore: loadMoreRecommend,
    dislike: dislikeRecommend,
  } = useHomeFeedStore();
  const [feedTip, setFeedTip] = useState("");
  const feedTipTimerRef = useRef(0);

  const handleDislike = useCallback(
    async (video: VideoItem, reason: RecommendDislikeReason) => {
      const message = await dislikeRecommend(video, reason);
      window.clearTimeout(feedTipTimerRef.current);
      setFeedTip(message);
      feedTipTimerRef.current = window.setTimeout(() => setFeedTip(""), 2400);
    },
    [dislikeRecommend],
  );

  useEffect(() => () => window.clearTimeout(feedTipTimerRef.current), []);

  const {
    rooms: liveRooms,
    following: followingLives,
    followingCount,
    hasMore: liveHasMore,
    hydrated: liveHydrated,
    loading: liveLoading,
    loadingMore: liveLoadingMore,
    refreshing: liveRefreshing,
    error: liveError,
    followingError,
    fetchInitial: fetchLiveInitial,
    loadMore: loadMoreLive,
  } = useHomeLiveStore();

  const [keyword, setKeyword] = useState("");
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<SearchOrder>("totalrank");
  const [searchCategory, setSearchCategory] = useState<SearchCategory>("all");
  const [searchTypeCounts, setSearchTypeCounts] =
    useState<SearchTypeCounts | null>(null);
  const [searchVideos, setSearchVideos] = useState<VideoItem[]>([]);
  const [searchPage, setSearchPage] = useState(1);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [searchTotal, setSearchTotal] = useState(0);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const searchVideosRef = useRef<VideoItem[]>([]);
  searchVideosRef.current = searchVideos;
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [suggests, setSuggests] = useState<SearchSuggestItem[]>([]);
  const [hotItems, setHotItems] = useState<HotSearchItem[]>([]);
  const [hotOpen, setHotOpen] = useState(false);
  const [searchSheet, setSearchSheet] = useState(false);
  const [searchHistory, setSearchHistory] = useState<string[]>(() =>
    IS_MOBILE ? readSearchHistory() : [],
  );
  const [showSuggest, setShowSuggest] = useState(false);
  const [suggestIndex, setSuggestIndex] = useState(-1);
  const suggestSeqRef = useRef(0);
  const suggestBoxRef = useRef<HTMLDivElement>(null);
  const skipSuggestOnceRef = useRef(false);

  const isLiveTab = homeTab === "live";
  const isExternalTab = homeTab === "bangumi" || homeTab === "region";
  const { data: defaultSearch } = useExtra("default-search", () =>
    extra("defaultSearch"),
  );
  const isOffVideo = homeTab !== "video";
  const isSearchMode = !isOffVideo && query.length > 0;
  const isVideoSearchCategory =
    searchCategory === "all" || searchCategory === "video";
  const isUserSearchCategory = searchCategory === "user";
  const isArticleSearchCategory = searchCategory === "article";
  const isBangumiSearchCategory = searchCategory === "bangumi";
  const isMediaSearchCategory = searchCategory === "media";
  const isLiveSearchCategory = searchCategory === "live";

  useEffect(() => {
    void fetchInitial();
  }, [fetchInitial]);

  useEffect(() => {
    if (isLiveTab) void fetchLiveInitial();
  }, [isLiveTab, fetchLiveInitial]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
      setShowBackToTop(false);
    }
  }, [homeTab]);

  // 切到直播或番剧时清空本地搜索输入（TopBar 已 clear store）
  useEffect(() => {
    if (!isOffVideo) return;
    searchLoadSeqRef.current += 1;
    suggestSeqRef.current += 1;
    setKeyword("");
    setQuery("");
    setSearchCategory("all");
    setSearchTypeCounts(null);
    setSearchVideos([]);
    setSearchError("");
    setSearchLoading(false);
    setSuggests([]);
    setShowSuggest(false);
    setSuggestIndex(-1);
    searchPageCacheRef.current.clear();
    searchNextApiPageRef.current.clear();
    searchStableTotalRef.current = 0;
  }, [isOffVideo]);

  useEffect(() => {
    if ((refreshing || liveRefreshing) && scrollRef.current && !isSearchMode) {
      scrollRef.current.scrollTop = 0;
      setShowBackToTop(false);
    }
  }, [refreshing, liveRefreshing, isSearchMode]);

  const loadSearchPage = useCallback(
    async (
      searchQuery: string,
      searchOrder: SearchOrder,
      page: number,
      reset = false,
      pageSize = SEARCH_PAGE_SIZE,
      keepPrevious = false,
    ) => {
      const trimmed = searchQuery.trim();
      if (!trimmed) return;

      const seq = ++searchLoadSeqRef.current;
      const silent = keepPrevious && searchVideosRef.current.length > 0;

      setSearchLoading(true);
      if (reset) {
        setSearchError("");
        if (!silent) {
          setSearchVideos([]);
          setSearchPage(1);
          setSearchHasMore(false);
          setSearchTotal(0);
        }
        searchStableTotalRef.current = silent
          ? searchStableTotalRef.current
          : 0;
        searchPageCacheRef.current.clear();
        searchNextApiPageRef.current.clear();
      }

      const cached = searchPageCacheRef.current.get(page);
      if (!reset && cached) {
        setSearchVideos(cached);
        setSearchPage(page);
        setSearchTotal(searchStableTotalRef.current);
        setSearchLoading(false);
        return;
      }

      try {
        for (let prev = 1; prev < page; prev += 1) {
          if (searchNextApiPageRef.current.has(prev)) continue;

          const prevApiStart =
            prev === 1 ? 1 : searchNextApiPageRef.current.get(prev - 1);
          if (prev > 1 && !prevApiStart) break;

          const prevResult = await window.biliDesk.bili.searchVideos(
            trimmed,
            prev,
            searchOrder,
            prevApiStart ?? 1,
            pageSize,
          );
          if (seq !== searchLoadSeqRef.current) return;

          searchPageCacheRef.current.set(prev, prevResult.videos);
          if (prevResult.nextApiPage) {
            searchNextApiPageRef.current.set(prev, prevResult.nextApiPage);
          }
          if (prevResult.total > 0 && searchStableTotalRef.current === 0) {
            searchStableTotalRef.current = prevResult.total;
          }
        }

        const apiStartPage =
          page === 1 ? 1 : (searchNextApiPageRef.current.get(page - 1) ?? 1);

        const result = await window.biliDesk.bili.searchVideos(
          trimmed,
          page,
          searchOrder,
          apiStartPage,
          pageSize,
        );
        if (seq !== searchLoadSeqRef.current) return;

        if (result.total > 0 && searchStableTotalRef.current === 0) {
          searchStableTotalRef.current = result.total;
        }

        searchPageCacheRef.current.set(page, result.videos);
        if (searchPageCacheRef.current.size > 10) {
          const keys = [...searchPageCacheRef.current.keys()].sort(
            (a, b) => Math.abs(a - page) - Math.abs(b - page),
          );
          const keep = new Set(keys.slice(0, 10));
          for (const key of [...searchPageCacheRef.current.keys()]) {
            if (!keep.has(key)) {
              searchPageCacheRef.current.delete(key);
              searchNextApiPageRef.current.delete(key);
            }
          }
        }
        if (result.nextApiPage) {
          searchNextApiPageRef.current.set(page, result.nextApiPage);
        }

        setSearchVideos(result.videos);
        setSearchPage(result.page);
        setSearchHasMore(result.hasMore);
        setSearchTotal(searchStableTotalRef.current);
      } catch (err) {
        if (seq !== searchLoadSeqRef.current) return;
        if (reset && !silent) setSearchVideos([]);
        setSearchError(formatSearchError(err));
      } finally {
        if (seq === searchLoadSeqRef.current) {
          setSearchLoading(false);
        }
      }
    },
    [],
  );

  const runSearch = useCallback(
    (nextQuery: string, nextOrder: SearchOrder) => {
      const trimmed = nextQuery.trim();
      if (!trimmed) return;
      skipSuggestOnceRef.current = true;
      setShowSuggest(false);
      setSuggests([]);
      setSuggestIndex(-1);
      setQuery(trimmed);
      setKeyword(trimmed);
      setOrder(nextOrder);
      setSearchSheet(false);
      if (IS_MOBILE) {
        setSearchHistory((prev) => {
          const next = [
            trimmed,
            ...prev.filter((item) => item !== trimmed),
          ].slice(0, 12);
          writeSearchHistory(next);
          return next;
        });
      }
      setSearchCategory("all");
      useHomeSearchStore.getState().setSearch(trimmed, nextOrder);
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
      setShowBackToTop(false);
      void loadSearchPage(trimmed, nextOrder, 1, true, SEARCH_PAGE_SIZE);
      const countsSeq = ++searchCountsSeqRef.current;
      void window.biliDesk.bili
        .getSearchTypeCounts(trimmed)
        .then((counts) => {
          if (countsSeq !== searchCountsSeqRef.current) return;
          setSearchTypeCounts(counts);
        })
        .catch(() => {
          if (countsSeq !== searchCountsSeqRef.current) return;
          setSearchTypeCounts(null);
        });
    },
    [loadSearchPage],
  );

  // 搜索联想（官网 / 客户端同款 suggest 接口）
  useEffect(() => {
    if (skipSuggestOnceRef.current) {
      skipSuggestOnceRef.current = false;
      return;
    }
    const term = keyword.trim();
    if (!term) {
      suggestSeqRef.current += 1;
      setSuggests([]);
      setShowSuggest(false);
      setSuggestIndex(-1);
      return;
    }

    const seq = ++suggestSeqRef.current;
    const timer = window.setTimeout(() => {
      void window.biliDesk.bili
        .getSearchSuggest(term)
        .then((items) => {
          if (seq !== suggestSeqRef.current) return;
          setSuggests(items);
          setShowSuggest(items.length > 0);
          setSuggestIndex(-1);
        })
        .catch(() => {
          if (seq !== suggestSeqRef.current) return;
          setSuggests([]);
          setShowSuggest(false);
        });
    }, 180);

    return () => window.clearTimeout(timer);
  }, [keyword]);

  useEffect(() => {
    if (!showSuggest && !hotOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (suggestBoxRef.current?.contains(target)) return;
      setShowSuggest(false);
      setHotOpen(false);
      setSuggestIndex(-1);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [showSuggest, hotOpen]);

  const searchTotalPages = Math.max(
    1,
    Math.ceil(searchTotal / SEARCH_PAGE_SIZE),
  );

  const goToSearchPage = useCallback(
    (page: number) => {
      if (!query || searchLoading) return;
      if (page < 1) return;
      if (page > searchTotalPages && !searchPageCacheRef.current.has(page))
        return;
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
      setShowBackToTop(false);
      void loadSearchPage(query, order, page, false, SEARCH_PAGE_SIZE);
    },
    [query, order, searchLoading, searchTotalPages, loadSearchPage],
  );

  useEffect(() => {
    const onRefreshSearch = (event: Event) => {
      const detail = (
        event as CustomEvent<{ query: string; order: SearchOrder }>
      ).detail;
      if (!detail?.query) return;
      const trimmed = detail.query.trim();
      if (!trimmed) {
        notifyRefreshDone();
        return;
      }
      skipSuggestOnceRef.current = true;
      setShowSuggest(false);
      setSuggests([]);
      setSuggestIndex(-1);
      setQuery(trimmed);
      setKeyword(trimmed);
      setOrder(detail.order);
      useHomeSearchStore.getState().setSearch(trimmed, detail.order);
      const countsSeq = ++searchCountsSeqRef.current;
      void Promise.allSettled([
        loadSearchPage(trimmed, detail.order, 1, true, SEARCH_PAGE_SIZE, true),
        window.biliDesk.bili
          .getSearchTypeCounts(trimmed)
          .then((counts) => {
            if (countsSeq !== searchCountsSeqRef.current) return;
            setSearchTypeCounts(counts);
          })
          .catch(() => {
            if (countsSeq !== searchCountsSeqRef.current) return;
            setSearchTypeCounts(null);
          }),
      ]).finally(notifyRefreshDone);
    };

    window.addEventListener("bilidesk:refresh-search", onRefreshSearch);
    return () =>
      window.removeEventListener("bilidesk:refresh-search", onRefreshSearch);
  }, [runSearch]);

  const clearSearch = useCallback(() => {
    searchLoadSeqRef.current += 1;
    suggestSeqRef.current += 1;
    setKeyword("");
    setQuery("");
    setSearchCategory("all");
    setSearchTypeCounts(null);
    setSearchVideos([]);
    setSearchError("");
    setSearchLoading(false);
    setSuggests([]);
    setShowSuggest(false);
    setSuggestIndex(-1);
    setSearchSheet(false);
    searchPageCacheRef.current.clear();
    searchNextApiPageRef.current.clear();
    searchStableTotalRef.current = 0;
    useHomeSearchStore.getState().clear();
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setShowBackToTop(false);
  }, []);

  useEffect(() => {
    window.addEventListener("bilimobile:clear-search", clearSearch);
    const closeSheet = () => setSearchSheet(false);
    window.addEventListener("bilimobile:close-search", closeSheet);
    return () => {
      window.removeEventListener("bilimobile:clear-search", clearSearch);
      window.removeEventListener("bilimobile:close-search", closeSheet);
    };
  }, [clearSearch]);

  useEffect(() => {
    document.documentElement.classList.toggle("m-search-open", searchSheet);
    return () => document.documentElement.classList.remove("m-search-open");
  }, [searchSheet]);

  const pickSuggest = useCallback(
    (value: string) => {
      runSearch(value, order);
    },
    [runSearch, order],
  );

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (showSuggest && suggestIndex >= 0 && suggests[suggestIndex]) {
      pickSuggest(suggests[suggestIndex].value);
      return;
    }
    if (!keyword.trim() && defaultSearch) {
      setHotOpen(false);
      runSearch(defaultSearch.keyword, order);
      return;
    }
    runSearch(keyword, order);
  };

  const handleSuggestKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (!showSuggest || suggests.length === 0) {
      if (event.key === "Escape") setShowSuggest(false);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setSuggestIndex((prev) => (prev + 1) % suggests.length);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setSuggestIndex((prev) => (prev <= 0 ? suggests.length - 1 : prev - 1));
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setShowSuggest(false);
      setSuggestIndex(-1);
    }
  };

  const handleOrderChange = (nextOrder: SearchOrder) => {
    if (nextOrder === order || !query) {
      setOrder(nextOrder);
      return;
    }
    runSearch(query, nextOrder);
  };

  const handleArticleTotalChange = useCallback((total: number) => {
    setSearchTypeCounts((prev) =>
      prev
        ? { ...prev, article: total }
        : {
            video: 0,
            bangumi: 0,
            media: 0,
            live: 0,
            article: total,
            user: 0,
          },
    );
  }, []);

  const patchSearchCount = useCallback(
    (key: "bangumi" | "media" | "live", total: number) => {
      setSearchTypeCounts((prev) =>
        prev
          ? { ...prev, [key]: total }
          : {
              video: 0,
              bangumi: key === "bangumi" ? total : 0,
              media: key === "media" ? total : 0,
              live: key === "live" ? total : 0,
              article: 0,
              user: 0,
            },
      );
    },
    [],
  );

  const handleCategoryChange = (next: SearchCategory) => {
    if (next === searchCategory) return;
    setSearchCategory(next);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setShowBackToTop(false);
    // 综合 / 视频共用视频结果；切回时若还没数据则补拉
    if (
      (next === "all" || next === "video") &&
      query &&
      searchVideos.length === 0 &&
      !searchLoading
    ) {
      void loadSearchPage(query, order, 1, true, SEARCH_PAGE_SIZE);
    }
  };

  const displayVideos = isSearchMode ? searchVideos : recommendVideos;
  const displayHasMore = isSearchMode ? searchHasMore : recommendHasMore;
  const displayLoading = isSearchMode ? searchLoading : recommendLoading;
  const displayLoadingMore = recommendLoadingMore;
  const displayError = isSearchMode ? searchError : recommendError;

  const scrollToTop = useCallback(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const onScroll = () => {
      setShowBackToTop(el.scrollTop > 400);
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => el.removeEventListener("scroll", onScroll);
  }, [
    displayVideos.length,
    liveRooms.length,
    isSearchMode,
    isLiveTab,
    hydrated,
    liveHydrated,
  ]);

  const handleLoadMore = useCallback(async () => {
    if (isSearchMode || isOffVideo) return;
    await loadMoreRecommend();
  }, [isSearchMode, isOffVideo, loadMoreRecommend]);

  const handleLoadMoreLive = useCallback(async () => {
    if (!isLiveTab) return;
    await loadMoreLive();
  }, [isLiveTab, loadMoreLive]);

  useEffect(() => {
    if (isSearchMode || isOffVideo) return;

    const root = scrollRef.current;
    const target = sentinelRef.current;
    if (!root || !target || !displayHasMore || displayLoading || refreshing)
      return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void handleLoadMore();
      },
      { root, rootMargin: "240px" },
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [
    handleLoadMore,
    displayHasMore,
    displayLoading,
    refreshing,
    isSearchMode,
    isOffVideo,
    displayVideos.length,
  ]);

  useEffect(() => {
    if (!isLiveTab) return;

    const root = scrollRef.current;
    const target = liveSentinelRef.current;
    if (
      !root ||
      !target ||
      !liveHasMore ||
      liveLoading ||
      liveLoadingMore ||
      liveRefreshing
    )
      return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void handleLoadMoreLive();
      },
      { root, rootMargin: "240px" },
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [
    handleLoadMoreLive,
    liveHasMore,
    liveLoading,
    liveLoadingMore,
    liveRefreshing,
    isLiveTab,
    liveRooms.length,
  ]);

  const videoBootLoading =
    !isLiveTab && !isSearchMode && !hydrated && recommendLoading;
  const videoBootError =
    !isLiveTab && !isSearchMode && !hydrated && Boolean(recommendError);

  return (
    <div className={cn("flex h-full flex-col", isExternalTab && "hidden")}>
      {!isLiveTab && (
        <div className="shrink-0 space-y-3 border-b border-border px-6 py-3">
          <form onSubmit={handleSubmit} className="flex gap-2">
            <div ref={suggestBoxRef} className="relative min-w-0 flex-1">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                onFocus={() => {
                  if (IS_MOBILE) {
                    setSearchSheet(true);
                    setSearchHistory(readSearchHistory());
                    if (hotItems.length === 0) {
                      void window.biliDesk.bili
                        .getHotSearch()
                        .then(setHotItems)
                        .catch(() => setHotItems([]));
                    }
                    return;
                  }
                  if (keyword.trim()) {
                    if (suggests.length > 0) setShowSuggest(true);
                    return;
                  }
                  setHotOpen(true);
                  if (hotItems.length > 0) return;
                  void window.biliDesk.bili
                    .getHotSearch()
                    .then(setHotItems)
                    .catch(() => setHotItems([]));
                }}
                onKeyDown={handleSuggestKeyDown}
                placeholder={defaultSearch?.show || "搜索视频、用户..."}
                autoComplete="off"
                role="combobox"
                aria-expanded={showSuggest}
                aria-autocomplete="list"
                className="m-search-input h-9 w-full rounded-lg border border-border bg-secondary/30 pl-9 pr-9 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/20"
              />
              {keyword && (
                <button
                  type="button"
                  onClick={clearSearch}
                  className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                  aria-label="清除搜索"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              {hotOpen &&
                !IS_MOBILE &&
                !keyword.trim() &&
                hotItems.length > 0 && (
                  <ul
                    data-glass-popover=""
                    role="listbox"
                    className="bili-glass absolute left-0 right-0 top-[calc(100%+4px)] z-50 max-h-80 overflow-y-auto rounded-xl border border-border bg-card/40 py-1 shadow-2xl"
                  >
                    <li className="px-3 py-1.5 text-xs text-muted-foreground">
                      热搜
                    </li>
                    {hotItems.map((item, index) => (
                      <li key={item.keyword}>
                        <button
                          type="button"
                          className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-secondary/80"
                          onMouseDown={(event) => {
                            event.preventDefault();
                            setHotOpen(false);
                            pickSuggest(item.keyword);
                          }}
                        >
                          <span className="w-5 text-xs text-muted-foreground">
                            {index + 1}
                          </span>
                          <span className="min-w-0 flex-1 truncate">
                            {item.showName || item.keyword}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              {showSuggest && suggests.length > 0 && (
                <ul
                  data-glass-popover=""
                  role="listbox"
                  className="bili-glass absolute left-0 right-0 top-[calc(100%+4px)] z-50 max-h-72 overflow-y-auto rounded-xl border border-border bg-card/40 py-1 shadow-2xl"
                >
                  {suggests.map((item, index) => (
                    <li
                      key={item.value}
                      role="option"
                      aria-selected={index === suggestIndex}
                    >
                      <button
                        type="button"
                        className={cn(
                          "flex w-full items-center px-3 py-2 text-left text-sm transition-colors",
                          index === suggestIndex
                            ? "bg-primary/15 text-foreground"
                            : "text-foreground hover:bg-secondary/80",
                        )}
                        onMouseEnter={() => setSuggestIndex(index)}
                        onMouseDown={(event) => {
                          // 避免 input blur 抢在 click 前关掉下拉
                          event.preventDefault();
                          pickSuggest(item.value);
                        }}
                      >
                        {highlightSuggest(item.value, keyword)}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Button
              type="submit"
              size="sm"
              className={IS_MOBILE ? "hidden" : undefined}
              disabled={(!keyword.trim() && !defaultSearch) || searchLoading}
            >
              {searchLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  搜索中
                </>
              ) : (
                "搜索"
              )}
            </Button>
          </form>

          {isSearchMode && (
            <div className="space-y-2">
              <SlidingTrack
                activeId={searchCategory}
                indicator="underline"
                className="flex flex-wrap items-center gap-1 border-b border-border"
              >
                {SEARCH_CATEGORY_TABS.map((tab) => {
                  const count =
                    tab.countKey && searchTypeCounts
                      ? searchTypeCounts[tab.countKey]
                      : undefined;
                  const active = searchCategory === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      data-slide-id={tab.id}
                      onClick={() => handleCategoryChange(tab.id)}
                      className={cn(
                        "relative z-[1] px-3 py-2 text-sm transition-colors",
                        active
                          ? "text-primary"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {tab.label}
                        {typeof count === "number" && count > 0 && (
                          <span
                            className={cn(
                              "rounded px-1 text-[10px] leading-4",
                              active
                                ? "bg-primary/15 text-primary"
                                : "bg-secondary text-muted-foreground",
                            )}
                          >
                            {formatCountBadge(count)}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </SlidingTrack>

              {isVideoSearchCategory && (
                <div className="flex flex-wrap items-center gap-2">
                  <SlidingTrack
                    activeId={order}
                    className="flex flex-wrap items-center gap-2"
                  >
                    {ORDER_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        data-slide-id={option.value}
                        onClick={() => handleOrderChange(option.value)}
                        className={cn(
                          "relative z-[1] rounded-full px-3 py-1 text-xs transition-colors",
                          order === option.value
                            ? "text-primary"
                            : "bg-secondary text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </SlidingTrack>
                  {searchTotal > 0 && !searchLoading && (
                    <span className="text-xs text-muted-foreground">
                      约 {searchTotal.toLocaleString()} 条结果
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          className="scrollbar-overlay h-full overflow-y-auto"
        >
          {isLiveTab ? (
            !liveHydrated && liveLoading ? (
              <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                加载直播中...
              </div>
            ) : !liveHydrated && liveError && followingLives.length === 0 ? (
              <p className="py-16 text-center text-sm text-red-400">
                {liveError}
              </p>
            ) : (
              <div className="space-y-6 p-6">
                <FollowingLiveList
                  rooms={followingLives}
                  count={followingCount}
                />
                {followingError && (
                  <p className="text-xs text-muted-foreground">
                    {followingError}
                  </p>
                )}

                <LiveAreaBrowser
                  gridClass={GRID_COLS_CLASS[homeGridColumns]}
                  followedMids={followedMidSet}
                  refreshing={liveRefreshing}
                >
                  <section className="space-y-3">
                    <h2 className="text-sm font-semibold">推荐直播</h2>
                    {liveError && liveRooms.length === 0 ? (
                      <p className="py-8 text-center text-sm text-red-400">
                        {liveError}
                      </p>
                    ) : (
                      <div
                        className={cn(
                          "grid gap-4",
                          GRID_COLS_CLASS[homeGridColumns],
                        )}
                      >
                        {liveRooms.map((room) => (
                          <LiveCard
                            key={room.roomId}
                            room={room}
                            showFollowedBadge={followedMidSet.has(room.uid)}
                          />
                        ))}
                      </div>
                    )}
                  </section>

                  <div
                    ref={liveSentinelRef}
                    className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground"
                  >
                    {liveRefreshing || liveLoadingMore ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {liveRefreshing ? "正在刷新..." : "加载更多..."}
                      </>
                    ) : liveHasMore ? (
                      "继续下滑加载更多"
                    ) : liveRooms.length > 0 ? (
                      "已经到底啦"
                    ) : liveError ? null : (
                      "暂无直播推荐"
                    )}
                  </div>

                  {liveError && liveHydrated && liveRooms.length > 0 && (
                    <p className="pb-2 text-center text-sm text-red-400">
                      {liveError}
                    </p>
                  )}
                </LiveAreaBrowser>
              </div>
            )
          ) : videoBootLoading ? (
            <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              加载推荐中...
            </div>
          ) : videoBootError ? (
            <p className="py-16 text-center text-sm text-red-400">
              {recommendError}
            </p>
          ) : isUserSearchCategory && isSearchMode ? (
            <SearchUserPanel keyword={query} active />
          ) : isArticleSearchCategory && isSearchMode ? (
            <SearchArticlePanel
              keyword={query}
              active
              onTotalChange={handleArticleTotalChange}
            />
          ) : isBangumiSearchCategory && isSearchMode ? (
            <SearchMediaPanel
              keyword={query}
              kind="bangumi"
              active
              onTotalChange={(total) => patchSearchCount("bangumi", total)}
            />
          ) : isMediaSearchCategory && isSearchMode ? (
            <SearchMediaPanel
              keyword={query}
              kind="media"
              active
              onTotalChange={(total) => patchSearchCount("media", total)}
            />
          ) : isLiveSearchCategory && isSearchMode ? (
            <SearchLivePanel
              keyword={query}
              active
              onTotalChange={(total) => patchSearchCount("live", total)}
            />
          ) : isSearchMode &&
            isVideoSearchCategory &&
            searchLoading &&
            searchVideos.length === 0 ? (
            <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              搜索中...
            </div>
          ) : (
            <>
              <div
                className={cn(
                  "grid gap-4 p-6",
                  GRID_COLS_CLASS[homeGridColumns],
                  ((isSearchMode && searchLoading) || refreshing) &&
                    displayVideos.length > 0 &&
                    "opacity-60",
                )}
              >
                {displayVideos.map((video) => (
                  <VideoCard
                    key={video.bvid}
                    video={video}
                    showFollowedBadge={
                      !isSearchMode && followedMidSet.has(video.owner.mid)
                    }
                    onDislike={
                      isSearchMode
                        ? undefined
                        : (reason) => void handleDislike(video, reason)
                    }
                  />
                ))}
              </div>

              {isSearchMode ? (
                searchVideos.length > 0 ? (
                  <PaginationBar
                    page={searchPage}
                    totalPages={searchTotalPages}
                    disabled={searchLoading}
                    disableNext={
                      !searchHasMore && searchPage >= searchTotalPages
                    }
                    onPageChange={goToSearchPage}
                    info={
                      <>
                        约 {searchTotal.toLocaleString()} 条结果 · 本页{" "}
                        {searchVideos.length} 条 · 第 {searchPage} /{" "}
                        {searchTotalPages} 页（每页 {SEARCH_PAGE_SIZE} 条）
                      </>
                    }
                  />
                ) : (
                  !searchLoading && (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                      {searchError || "没有找到相关视频"}
                    </p>
                  )
                )
              ) : (
                <div
                  ref={sentinelRef}
                  className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"
                >
                  {refreshing || displayLoadingMore ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {refreshing ? "正在刷新..." : "加载更多..."}
                    </>
                  ) : displayHasMore ? (
                    "继续下滑加载更多"
                  ) : displayVideos.length > 0 ? (
                    "已经到底啦"
                  ) : (
                    "暂无推荐内容"
                  )}
                </div>
              )}

              {displayError &&
                (hydrated || isSearchMode) &&
                displayVideos.length > 0 && (
                  <p className="pb-6 text-center text-sm text-red-400">
                    {displayError}
                  </p>
                )}
            </>
          )}
        </div>

        {feedTip && (
          <div className="pointer-events-none absolute bottom-6 left-1/2 z-10 -translate-x-1/2 rounded-full bg-black/75 px-4 py-2 text-sm text-white shadow-lg">
            {feedTip}
          </div>
        )}

        {showBackToTop && (
          <Button
            type="button"
            size="icon"
            variant="secondary"
            className="absolute bottom-6 right-6 z-10 h-10 w-10 rounded-full border border-border shadow-lg backdrop-blur-sm"
            onClick={scrollToTop}
            aria-label="回到顶部"
            title="回到顶部"
          >
            <ArrowUp className="h-4 w-4" />
          </Button>
        )}
      </div>
      {IS_MOBILE && searchSheet && (
        <OverlayPortal>
          <div
            className={cn("m-search-sheet fixed inset-0", APP_OVERLAY_ZCLASS)}
          >
            <form
              className="m-search-sheet-bar"
              onSubmit={(event) => {
                handleSubmit(event);
              }}
            >
              <button
                type="button"
                className="m-search-sheet-back"
                aria-label="关闭搜索"
                onClick={() => setSearchSheet(false)}
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div className="relative min-w-0 flex-1">
                <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  autoFocus
                  type="search"
                  value={keyword}
                  onChange={(event) => setKeyword(event.target.value)}
                  placeholder={defaultSearch?.show || "搜索视频、用户..."}
                  className="h-10 w-full rounded-full border-0 bg-secondary/70 pl-9 pr-9 text-sm outline-none"
                />
                {keyword && (
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground"
                    aria-label="清除"
                    onClick={() => setKeyword("")}
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <button type="submit" className="m-search-sheet-go">
                搜索
              </button>
            </form>
            <div className="m-search-sheet-body">
              {keyword.trim() && suggests.length > 0 ? (
                <ul>
                  {suggests.map((item) => (
                    <li key={item.value}>
                      <button
                        type="button"
                        onClick={() => pickSuggest(item.value)}
                      >
                        {highlightSuggest(item.value, keyword)}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <>
                  {searchHistory.length > 0 && (
                    <section>
                      <div className="m-search-sheet-head">
                        <span>搜索历史</span>
                        <button
                          type="button"
                          aria-label="清空搜索历史"
                          onClick={() => {
                            writeSearchHistory([]);
                            setSearchHistory([]);
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="m-search-chips">
                        {searchHistory.map((item) => (
                          <button
                            key={item}
                            type="button"
                            onClick={() => pickSuggest(item)}
                          >
                            {item}
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                  <section>
                    <div className="m-search-sheet-head">
                      <span>bilibili 热搜</span>
                    </div>
                    <ol className="m-search-hot">
                      {hotItems.map((item, index) => (
                        <li key={item.keyword}>
                          <button
                            type="button"
                            onClick={() => pickSuggest(item.keyword)}
                          >
                            <span className={index < 3 ? "hot" : ""}>
                              {index + 1}
                            </span>
                            <span>{item.showName || item.keyword}</span>
                          </button>
                        </li>
                      ))}
                    </ol>
                  </section>
                </>
              )}
            </div>
          </div>
        </OverlayPortal>
      )}
    </div>
  );
}
