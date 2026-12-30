import { MobilePaneToggle } from "@/mobile/MobilePaneToggle";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import type {
  FavFolder,
  FavResource,
  LocalCategorySelection,
} from "@shared/types";
import { useAppStore } from "@/stores/app-store";
import {
  useFavoritesStore,
  type FolderListCache,
} from "@/stores/favorites-store";
import {
  assignmentToFavResource,
  countUncategorizedAssignments,
  enrichTreeWithCounts,
  filterAssignmentsByCategory,
  treeForLocalSidebar,
} from "@shared/utils/local-category";
import { CategoryTree } from "@/components/taxonomy/CategoryTree";
import { CreateFavFolderControl } from "@/components/favorites/CreateFavFolderControl";
import { EditFavFolderDialog } from "@/components/favorites/EditFavFolderDialog";
import { FavFolderGroupedNav } from "@/components/favorites/FavFolderGroupedNav";
import { extra } from "@/components/extras/kit";
import { FavMoveDialog } from "@/components/favorites/FavMoveDialog";
import {
  LocalCategoryAssignDialog,
  type LocalCategoryPick,
} from "@/components/favorites/LocalCategoryAssignDialog";
import { Badge } from "@/components/ui/badge";
import { BiliImage } from "@/components/ui/bili-image";
import {
  ChargeCoverBadge,
  useChargeOnlyFilter,
  useCoverChargeBadge,
} from "@/components/video/charge-badge";
import { Button } from "@/components/ui/button";
import { SlidingTrack } from "@/components/ui/sliding-track";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { isPhoneWidth } from "@/lib/platform";
import { Link } from "react-router-dom";
import { extractIpcErrorMessage, formatDisplayedError } from "@/lib/ipc-error";
import { useFollowedMidSet } from "@/lib/use-followed-mids";
import { cn, formatDuration } from "@/lib/utils";
import {
  moveFavFolderIntoGroup,
  reorderGroupedFavFolders,
  isDumpFolderTitle,
  listDuplicateGeneratedFolderPairs,
  type FavFolderGroupOverrides,
} from "@shared/utils/fav-folder-groups";
import {
  loadFavFolderGroupOverrides,
  saveFavFolderGroupOverrides,
} from "@/lib/fav-folder-group-overrides";
import {
  Check,
  Eraser,
  FolderInput,
  Loader2,
  Pencil,
  Search,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";

function matchesFavKeyword(item: FavResource, keyword: string): boolean {
  const kw = keyword.trim().toLowerCase();
  if (!kw) return true;
  return (
    item.title.toLowerCase().includes(kw) ||
    item.upper.name.toLowerCase().includes(kw) ||
    item.bvid.toLowerCase().includes(kw)
  );
}

function pickDefaultFavFolder(list: FavFolder[]): FavFolder | null {
  return (
    list.find((folder) => folder.isDefault) ??
    list.find((folder) => folder.title === "默认收藏夹") ??
    list.find((folder) => folder.title.toLowerCase() === "default") ??
    null
  );
}

const LOCAL_PAGE_SIZE = 40;
const DEFAULT_ORGANIZE_THRESHOLD = 100;
const AUTO_ORGANIZE_CONTINUE_MS = 180_000;

type SidebarMode = "bilibili" | "local";

function formatFolderError(err: unknown, mediaCount = 0): string {
  const message = extractIpcErrorMessage(err) || "加载失败";
  if (message.includes("412") || message.includes("安全策略")) {
    if (mediaCount > 0) {
      return `这个夹有 ${mediaCount} 条，列表被风控拦了所以是 0。请等 2～3 分钟再点重新加载，不要连点`;
    }
    return "请求太密，被 B 站风控拦了。请等 1～2 分钟再打开这个收藏夹";
  }
  return message;
}

const FAV_GRID_COLS_CLASS = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-4",
} as const;

function FavVideoCard({
  item,
  editing,
  selected,
  removing,
  showFollowedBadge = false,
  roomy = false,
  onToggleSelect,
  onRemove,
  removeTitle = "从当前收藏夹移除",
}: {
  item: FavResource;
  editing: boolean;
  selected: boolean;
  removing: boolean;
  showFollowedBadge?: boolean;
  roomy?: boolean;
  onToggleSelect: () => void;
  onRemove: () => void;
  removeTitle?: string;
}) {
  const coverSize = roomy ? "h-24 w-[10.5rem]" : "h-16 w-28";
  const chargeBadge = useCoverChargeBadge(item.bvid);
  const body = (
    <>
      {item.cover ? (
        <div className={cn(coverSize, "relative shrink-0")}>
          <BiliImage
            src={item.cover}
            alt=""
            className="h-full w-full rounded-lg object-cover"
          />
          <ChargeCoverBadge
            label={chargeBadge}
            className="right-1 top-1 px-1 py-px text-[10px]"
          />
          {item.duration > 0 && (
            <span className="m-fav-dur absolute bottom-1 right-1 rounded bg-black/70 px-1 py-px text-[10px] text-white">
              {formatDuration(item.duration)}
            </span>
          )}
        </div>
      ) : (
        <div
          className={cn(
            coverSize,
            "flex shrink-0 items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground",
          )}
        >
          无封面
        </div>
      )}
      <div className="min-w-0 flex-1 pr-6">
        <p className="line-clamp-2 text-sm font-medium">{item.title}</p>
        {item.upper.name && (
          <p className="mt-1 flex min-w-0 items-center gap-1 overflow-hidden text-xs text-muted-foreground">
            <span
              className={cn(
                "min-w-0 flex-1 truncate",
                showFollowedBadge && "font-medium text-primary",
              )}
              title={showFollowedBadge ? `${item.upper.name} · 已关注` : item.upper.name}
            >
              {item.upper.name}
            </span>
            {showFollowedBadge && !isPhoneWidth() && (
              <Badge
                variant="default"
                className="shrink-0 px-1.5 py-0 text-[10px] leading-4"
              >
                已关注
              </Badge>
            )}
          </p>
        )}
        {item.duration > 0 && (
          <p className="m-fav-dur-line text-xs text-muted-foreground">
            {formatDuration(item.duration)}
          </p>
        )}
      </div>
    </>
  );

  return (
    <div
      className={cn(
        "group relative rounded-xl border border-border bg-card transition-colors",
        editing &&
          selected &&
          "ring-2 ring-primary ring-offset-2 ring-offset-background",
        editing ? "hover:bg-secondary/40" : "hover:bg-secondary/50",
      )}
    >
      {editing ? (
        <button
          type="button"
          className="flex w-full gap-3 p-3 text-left"
          onClick={onToggleSelect}
        >
          {body}
        </button>
      ) : (
        <Link
          to={item.bvid ? `/video/${item.bvid}` : "#"}
          className="flex gap-3 p-3"
        >
          {body}
        </Link>
      )}

      {editing ? (
        <button
          type="button"
          title={selected ? "取消选择" : "选择"}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onToggleSelect();
          }}
          className={cn(
            "absolute left-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full border-2 transition-colors",
            selected
              ? "border-primary bg-primary text-primary-foreground"
              : "border-white/80 bg-black/55 text-white hover:bg-black/75",
          )}
        >
          {selected && <Check className="h-3.5 w-3.5" />}
        </button>
      ) : (
        <button
          type="button"
          title={removeTitle}
          disabled={removing}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onRemove();
          }}
          className={cn(
            "absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full",
            "bg-black/55 text-white opacity-0 transition-opacity hover:bg-red-500/90",
            "group-hover:opacity-100 focus-visible:opacity-100 disabled:opacity-60",
          )}
        >
          {removing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Trash2 className="h-3.5 w-3.5" />
          )}
        </button>
      )}
    </div>
  );
}

export function FavoritesPage() {
  const followedMidSet = useFollowedMidSet();
  const favGridColumns = useAppStore((state) => state.favGridColumns);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const folderLoadSeqRef = useRef(0);
  const classifyPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const classifyProgressRef = useRef(0);

  const tree = useFavoritesStore((state) => state.tree);
  const assignments = useFavoritesStore((state) => state.assignments);
  const folders = useFavoritesStore((state) => state.folders);
  const foldersReady = useFavoritesStore((state) => state.foldersReady);
  const taxonomyReady = useFavoritesStore((state) => state.taxonomyReady);
  const ensureTaxonomy = useFavoritesStore((state) => state.ensureTaxonomy);
  const ensureFolders = useFavoritesStore((state) => state.ensureFolders);
  const enrichCoversOnce = useFavoritesStore((state) => state.enrichCoversOnce);
  const invalidateTaxonomy = useFavoritesStore(
    (state) => state.invalidateTaxonomy,
  );
  const invalidateFolders = useFavoritesStore(
    (state) => state.invalidateFolders,
  );
  const setFolders = useFavoritesStore((state) => state.setFolders);
  const patchFolderCounts = useFavoritesStore(
    (state) => state.patchFolderCounts,
  );
  const clearFolderList = useFavoritesStore((state) => state.clearFolderList);
  const refreshVersion = useFavoritesStore((state) => state.refreshVersion);
  const foldersRef = useRef(folders);
  foldersRef.current = folders;

  const [sidebarMode, setSidebarMode] = useState<SidebarMode>("bilibili");
  const [resources, setResources] = useState<FavResource[]>([]);
  const [folderPage, setFolderPage] = useState(1);
  const [folderHasMore, setFolderHasMore] = useState(false);
  const [folderLoading, setFolderLoading] = useState(false);
  const [folderLoadingMore, setFolderLoadingMore] = useState(false);
  const [listReady, setListReady] = useState(false);
  const [folderError, setFolderError] = useState("");
  const [selectedFolder, setSelectedFolder] = useState<number | null>(null);
  const [localSelection, setLocalSelection] = useState<LocalCategorySelection>({
    level: "all",
    id: null,
  });
  const [localVisibleCount, setLocalVisibleCount] = useState(LOCAL_PAGE_SIZE);
  const [classifying, setClassifying] = useState(false);
  const [classifyMessage, setClassifyMessage] = useState<string | null>(null);
  const [classifyProgress, setClassifyProgress] = useState(0);

  const [renameTarget, setRenameTarget] = useState<{
    level: "l1" | "l2" | "l3";
    id: number;
    name: string;
  } | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [editing, setEditing] = useState(false);
  const [onlyCharge, setOnlyCharge] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [keyword, setKeyword] = useState("");
  const keywordRef = useRef(keyword);
  keywordRef.current = keyword;
  const [folderPool, setFolderPool] = useState<FavResource[] | null>(null);
  const [folderPoolLoading, setFolderPoolLoading] = useState(false);
  const [folderPoolError, setFolderPoolError] = useState("");
  const [folderPoolMeta, setFolderPoolMeta] = useState<{
    mediaCount: number;
    complete: boolean;
    blocked: boolean;
    message?: string;
  } | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [batchRemoving, setBatchRemoving] = useState(false);
  const [batchMoving, setBatchMoving] = useState(false);
  const [batchConfirmOpen, setBatchConfirmOpen] = useState(false);
  const [organizeConfirmOpen, setOrganizeConfirmOpen] = useState(false);
  const [draggingFolderId, setDraggingFolderId] = useState<number | null>(null);
  const [dropFolderId, setDropFolderId] = useState<number | null>(null);
  const [dropEdge, setDropEdge] = useState<"before" | "after">("after");
  const [dropGroupName, setDropGroupName] = useState<string | null>(null);
  const [groupOverrides, setGroupOverrides] = useState<FavFolderGroupOverrides>(
    () => loadFavFolderGroupOverrides(),
  );
  const [sortError, setSortError] = useState("");
  const dragFolderIdRef = useRef<number | null>(null);
  const folderDraggedRef = useRef(false);
  const folderDragClickLockTimerRef = useRef<number | null>(null);
  const autoOrganizeTimerRef = useRef<number | null>(null);
  const mergeDumpKickRef = useRef(false);
  const mergeDupKickRef = useRef(false);
  const classifyingRef = useRef(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [localAssignOpen, setLocalAssignOpen] = useState(false);
  const [actionError, setActionError] = useState("");
  const [moveError, setMoveError] = useState("");
  const [localAssignError, setLocalAssignError] = useState("");
  const [editFolder, setEditFolder] = useState<FavFolder | null>(null);
  const [cleanFolder, setCleanFolder] = useState<FavFolder | null>(null);
  const [cleanLoading, setCleanLoading] = useState(false);
  const [deleteFolder, setDeleteFolder] = useState<FavFolder | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [folderNotice, setFolderNotice] = useState("");

  const isLocalMode = sidebarMode === "local";
  classifyingRef.current = classifying;

  const reloadTaxonomy = useCallback(async () => {
    await ensureTaxonomy({ force: true });
  }, [ensureTaxonomy]);

  useEffect(() => {
    void (async () => {
      await ensureTaxonomy();
      void enrichCoversOnce();
      const list = await ensureFolders();
      setSelectedFolder((prev) => prev ?? list[0]?.id ?? null);
    })();
  }, [ensureTaxonomy, ensureFolders, enrichCoversOnce]);

  useEffect(() => {
    return () => {
      if (classifyPollRef.current) {
        clearInterval(classifyPollRef.current);
        classifyPollRef.current = null;
      }
      if (folderDragClickLockTimerRef.current != null) {
        window.clearTimeout(folderDragClickLockTimerRef.current);
        folderDragClickLockTimerRef.current = null;
      }
      if (autoOrganizeTimerRef.current != null) {
        window.clearTimeout(autoOrganizeTimerRef.current);
        autoOrganizeTimerRef.current = null;
      }
    };
  }, []);

  const applyFolderListCache = (list: FolderListCache) => {
    folderLoadSeqRef.current += 1;
    const expected =
      foldersRef.current.find((folder) => folder.id === selectedFolder)
        ?.mediaCount ?? 0;
    // 旧缓存可能把「19 条且 hasMore=false」存死，导致夹里还有稿却不能下滑
    const hasMore =
      list.hasMore ||
      (expected > 0 &&
        list.resources.length > 0 &&
        list.resources.length < expected);
    setResources(list.resources);
    setFolderPage(list.page);
    setFolderHasMore(hasMore);
    setFolderError("");
    setFolderLoading(false);
    setFolderLoadingMore(false);
    setListReady(true);
  };

  const loadFolderPage = useCallback(
    async (mediaId: number, page: number, append: boolean, silent = false) => {
      const seq = ++folderLoadSeqRef.current;

      if (append) {
        setFolderLoadingMore(true);
      } else {
        setFolderLoading(true);
        setFolderError("");
        if (!silent) {
          setListReady(false);
          setResources([]);
          setFolderPage(1);
          setFolderHasMore(false);
        }
      }

      const expected =
        foldersRef.current.find((folder) => folder.id === mediaId)
          ?.mediaCount ?? 0;
      if (!append && expected === 0) {
        if (seq !== folderLoadSeqRef.current) return;
        setResources([]);
        setFolderPage(1);
        setFolderHasMore(false);
        setFolderError("");
        setFolderLoading(false);
        setFolderLoadingMore(false);
        setListReady(true);
        return;
      }

      try {
        const searchKw = keywordRef.current.trim();
        let result = await window.biliDesk.bili.getFavResources(
          mediaId,
          page,
          "long",
          expected,
          searchKw,
        );
        if (seq !== folderLoadSeqRef.current) return;

        const latestExpected =
          foldersRef.current.find((folder) => folder.id === mediaId)
            ?.mediaCount ?? expected;
        if (
          !append &&
          !searchKw &&
          result.resources.length === 0 &&
          latestExpected > 0
        ) {
          useFavoritesStore.getState().clearFolderList(mediaId);
          setResources([]);
          setFolderPage(1);
          setFolderHasMore(false);
          setFolderError(
            `这个夹有 ${latestExpected} 条，列表没返回内容，多半是风控。请等 2～3 分钟再点重新加载，不要连点`,
          );
          return;
        }

        let mergedCount = 0;
        setResources((prev) => {
          const merged = append
            ? [...prev, ...result.resources]
            : result.resources;
          const seen = new Set<number>();
          const next: FavResource[] = [];
          for (const item of merged) {
            if (!item.id || seen.has(item.id)) continue;
            seen.add(item.id);
            next.push(item);
          }
          mergedCount = next.length;
          // 本页不足 20、或 has_more 不可靠时，用官方 media_count 判断是否还有
          const stillMore =
            result.resources.length > 0 &&
            (result.hasMore ||
              (latestExpected > 0 && next.length < latestExpected));
          // 搜索结果不写缓存；空列表且夹里有稿也不写，避免误显示「0 条」
          if (!searchKw && !(next.length === 0 && latestExpected > 0)) {
            useFavoritesStore.getState().putFolderList(mediaId, {
              resources: next,
              page: result.page,
              hasMore: stillMore,
            });
          }
          return next;
        });
        setFolderPage(result.page);
        const stillMore =
          result.resources.length > 0 &&
          (result.hasMore ||
            (latestExpected > 0 && mergedCount < latestExpected));
        setFolderHasMore(stillMore);
      } catch (err) {
        if (seq !== folderLoadSeqRef.current) return;
        if (!append && !silent) setResources([]);
        const countNow =
          foldersRef.current.find((folder) => folder.id === mediaId)
            ?.mediaCount ?? 0;
        if (countNow === 0) {
          setFolderError("");
        } else {
          setFolderError(formatFolderError(err, countNow));
        }
      } finally {
        if (seq === folderLoadSeqRef.current) {
          setFolderLoading(false);
          setFolderLoadingMore(false);
          setListReady(true);
        }
      }
    },
    [],
  );

  useEffect(() => {
    setEditing(false);
    setSelectedIds(new Set());
    setActionError("");
    setMoveError("");
    setMoveOpen(false);
    setBatchConfirmOpen(false);
  }, [sidebarMode, selectedFolder, localSelection]);

  useEffect(() => {
    if (sidebarMode !== "bilibili" || !selectedFolder) return;
    const searchKw = keyword.trim();
    if (searchKw) {
      void loadFolderPage(selectedFolder, 1, false);
      return;
    }
    const expected =
      foldersRef.current.find((folder) => folder.id === selectedFolder)
        ?.mediaCount ?? 0;
    const cached = useFavoritesStore.getState().getFolderList(selectedFolder);
    if (cached) {
      if (cached.resources.length === 0 && expected > 0) {
        useFavoritesStore.getState().clearFolderList(selectedFolder);
        void loadFolderPage(selectedFolder, 1, false);
        return;
      }
      applyFolderListCache(cached);
      return;
    }
    void loadFolderPage(selectedFolder, 1, false);
  }, [selectedFolder, sidebarMode, loadFolderPage, keyword]);

  // 「仅充电」：接上已加载列表继续拉，慢节流；412 软停不装成「扫完没有」
  useEffect(() => {
    if (!onlyCharge || isLocalMode || !selectedFolder) {
      setFolderPool(null);
      setFolderPoolLoading(false);
      setFolderPoolError("");
      setFolderPoolMeta(null);
      return;
    }
    let cancelled = false;
    setFolderPoolLoading(true);
    setFolderPoolError("");
    const expected =
      foldersRef.current.find((folder) => folder.id === selectedFolder)
        ?.mediaCount ?? 0;
    const seed = !keyword.trim() && resources.length > 0 ? [...resources] : [];
    void window.biliDesk.bili
      .pullFavFolderResources(selectedFolder, {
        keyword,
        expectedCount: expected,
        soft: true,
        seed,
      })
      .then((result) => {
        if (cancelled) return;
        setFolderPool(result.resources);
        setFolderPoolMeta({
          mediaCount: result.mediaCount || expected,
          complete: result.complete,
          blocked: result.blocked,
          message: result.message,
        });
        setFolderPoolLoading(false);
        if (result.blocked) {
          setFolderPoolError(
            result.message || "请求被 B 站安全策略拦截，请等 2～3 分钟再试",
          );
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setFolderPool([]);
        setFolderPoolMeta(null);
        setFolderPoolLoading(false);
        setFolderPoolError(
          extractIpcErrorMessage(err) || "整夹拉取失败，请稍后再试",
        );
      });
    return () => {
      cancelled = true;
    };
    // resources 只作启动时的 seed，不跟列表滚动反复重扫
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlyCharge, isLocalMode, selectedFolder, keyword]);

  useEffect(() => {
    if (refreshVersion === 0) return;
    if (sidebarMode === "bilibili" && selectedFolder != null) {
      void loadFolderPage(selectedFolder, 1, false, true);
    }
    if (sidebarMode === "local") {
      setLocalVisibleCount(LOCAL_PAGE_SIZE);
    }
  }, [refreshVersion, sidebarMode, selectedFolder, loadFolderPage]);

  useEffect(() => {
    setLocalVisibleCount(LOCAL_PAGE_SIZE);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [localSelection, sidebarMode]);

  const resetListFilters = () => {
    setSearchInput("");
    setKeyword("");
    setOnlyCharge(false);
    setFolderPool(null);
    setFolderPoolError("");
    setFolderPoolMeta(null);
    setFolderPoolLoading(false);
  };

  const handleSidebarModeChange = (mode: SidebarMode) => {
    resetListFilters();
    setSidebarMode(mode);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  };

  const handleSelectFolder = (folderId: number) => {
    setFolderError("");
    if (scrollRef.current) scrollRef.current.scrollTop = 0;

    if (folderId === selectedFolder) {
      useFavoritesStore.getState().clearFolderList(folderId);
      void loadFolderPage(folderId, 1, false);
      return;
    }

    resetListFilters();
    const expected =
      foldersRef.current.find((folder) => folder.id === folderId)?.mediaCount ??
      0;
    const cached = useFavoritesStore.getState().getFolderList(folderId);
    if (cached && !(cached.resources.length === 0 && expected > 0)) {
      applyFolderListCache(cached);
    } else {
      if (cached) useFavoritesStore.getState().clearFolderList(folderId);
      setListReady(false);
    }
    setSelectedFolder(folderId);
  };

  const treeWithCounts = useMemo(
    () => enrichTreeWithCounts(tree, assignments),
    [tree, assignments],
  );
  const localSidebarTree = useMemo(
    () => treeForLocalSidebar(treeWithCounts),
    [treeWithCounts],
  );
  const localUncategorizedCount = useMemo(
    () => countUncategorizedAssignments(assignments, tree),
    [assignments, tree],
  );

  const localCategoryItems = useMemo(() => {
    if (!isLocalMode) return [];
    return filterAssignmentsByCategory(assignments, localSelection, tree).map(
      assignmentToFavResource,
    );
  }, [assignments, isLocalMode, localSelection, tree]);

  const localMatchedItems = useMemo(
    () => localCategoryItems.filter((item) => matchesFavKeyword(item, keyword)),
    [localCategoryItems, keyword],
  );

  // 仅充电时用整夹/整分类；普通浏览仍分页
  const chargePoolItems = useMemo(() => {
    if (!onlyCharge) return [] as FavResource[];
    if (isLocalMode) return localMatchedItems;
    return folderPool ?? [];
  }, [onlyCharge, isLocalMode, localMatchedItems, folderPool]);

  const baseDisplayItems = useMemo(() => {
    if (onlyCharge) return chargePoolItems;
    if (isLocalMode) return localMatchedItems.slice(0, localVisibleCount);
    return resources;
  }, [
    onlyCharge,
    chargePoolItems,
    isLocalMode,
    localMatchedItems,
    localVisibleCount,
    resources,
  ]);

  const chargeFilterBvids = useMemo(
    () => chargePoolItems.map((item) => item.bvid),
    [chargePoolItems],
  );
  const {
    chargeIds,
    scanning: chargeScanning,
    checked: chargeChecked,
    total: chargeTotal,
  } = useChargeOnlyFilter(
    chargeFilterBvids,
    onlyCharge && !folderPoolLoading && chargePoolItems.length > 0,
  );
  const displayItems = useMemo(() => {
    if (!onlyCharge) return baseDisplayItems;
    return baseDisplayItems.filter(
      (item) => Boolean(item.chargeBadge) || chargeIds.has(item.bvid),
    );
  }, [onlyCharge, baseDisplayItems, chargeIds]);

  const applySearch = () => {
    setKeyword(searchInput.trim());
  };

  const loadMoreFolder = useCallback(async () => {
    if (
      !selectedFolder ||
      !folderHasMore ||
      folderLoadingMore ||
      folderLoading ||
      isLocalMode ||
      onlyCharge
    )
      return;
    await loadFolderPage(selectedFolder, folderPage + 1, true);
  }, [
    selectedFolder,
    folderHasMore,
    folderLoadingMore,
    folderLoading,
    isLocalMode,
    onlyCharge,
    loadFolderPage,
    folderPage,
  ]);

  const loadMoreLocal = useCallback(() => {
    if (onlyCharge) return;
    if (localVisibleCount >= localMatchedItems.length) return;
    setLocalVisibleCount((prev) =>
      Math.min(prev + LOCAL_PAGE_SIZE, localMatchedItems.length),
    );
  }, [onlyCharge, localVisibleCount, localMatchedItems.length]);

  const hasMore =
    onlyCharge || folderPoolLoading
      ? false
      : isLocalMode
        ? localVisibleCount < localMatchedItems.length
        : folderHasMore;
  const loadingMore = isLocalMode ? false : folderLoadingMore;

  useEffect(() => {
    const root = scrollRef.current;
    const target = sentinelRef.current;
    if (!root || !target || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        if (isLocalMode) loadMoreLocal();
        else void loadMoreFolder();
      },
      { root, rootMargin: "200px" },
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [
    hasMore,
    isLocalMode,
    loadMoreFolder,
    loadMoreLocal,
    displayItems.length,
  ]);

  const refreshFolderMeta = useCallback(
    async (optimistic?: Record<number, number>) => {
      if (optimistic) patchFolderCounts(optimistic);
      // 官方 media_count 偶发延迟，稍后强制拉取一次校准
      window.setTimeout(() => {
        void ensureFolders({ force: true }).catch(() => undefined);
      }, 800);
    },
    [ensureFolders, patchFolderCounts],
  );

  const removeFromFolder = useCallback(
    async (aids: number[]) => {
      if (!selectedFolder || aids.length === 0) return;
      await window.biliDesk.bili.removeFavResources(selectedFolder, aids);
      const removed = new Set(aids);
      setResources((prev) => prev.filter((item) => !removed.has(item.id)));
      useFavoritesStore
        .getState()
        .removeItemsFromFolderList(selectedFolder, aids);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of aids) next.delete(id);
        return next;
      });
      await refreshFolderMeta({ [selectedFolder]: -aids.length });
    },
    [refreshFolderMeta, selectedFolder],
  );

  const removeFromLocalAndBili = useCallback(async (items: FavResource[]) => {
    if (items.length === 0) return;
    const aids = items.map((item) => item.id).filter((id) => id > 0);
    // 先本地消失，体感对齐 B 站收藏夹删除；后台再同步官方
    useFavoritesStore.getState().removeAssignmentsByMediaIds(aids);

    const folderDelta: Record<number, number> = {};
    await Promise.all(
      aids.map(async (aid) => {
        const folders = await window.biliDesk.bili.getVideoFavFolders(aid);
        const delIds = folders
          .filter((folder) => folder.collected)
          .map((folder) => folder.id);
        if (delIds.length === 0) return;
        await window.biliDesk.bili.setVideoFavFolders(aid, [], delIds);
        for (const folderId of delIds) {
          folderDelta[folderId] = (folderDelta[folderId] ?? 0) - 1;
          useFavoritesStore
            .getState()
            .removeItemsFromFolderList(folderId, [aid]);
        }
      }),
    );
    await window.biliDesk.taxonomy.removeFavoriteAssignments(aids);
    if (Object.keys(folderDelta).length > 0) {
      useFavoritesStore.getState().patchFolderCounts(folderDelta);
    }
  }, []);

  const handleQuickRemove = useCallback(
    async (item: FavResource) => {
      setActionError("");
      if (isLocalMode) {
        // 乐观删除已在 removeFromLocalAndBili 里完成，不挡 UI
        void removeFromLocalAndBili([item]).catch((err) => {
          setActionError(formatFolderError(err));
        });
        return;
      }
      if (!selectedFolder) return;
      setRemovingId(item.id);
      try {
        await removeFromFolder([item.id]);
      } catch (err) {
        setActionError(formatFolderError(err));
      } finally {
        setRemovingId(null);
      }
    },
    [isLocalMode, removeFromFolder, removeFromLocalAndBili, selectedFolder],
  );

  const handleBatchRemove = useCallback(async () => {
    if (selectedIds.size === 0) return;
    setBatchRemoving(true);
    setActionError("");
    try {
      if (isLocalMode) {
        const items = localMatchedItems.filter((item) =>
          selectedIds.has(item.id),
        );
        await removeFromLocalAndBili(items);
      } else {
        if (!selectedFolder) return;
        await removeFromFolder([...selectedIds]);
      }
      setSelectedIds(new Set());
      setBatchConfirmOpen(false);
      setEditing(false);
    } catch (err) {
      setActionError(formatFolderError(err));
    } finally {
      setBatchRemoving(false);
    }
  }, [
    isLocalMode,
    localMatchedItems,
    removeFromFolder,
    removeFromLocalAndBili,
    selectedFolder,
    selectedIds,
  ]);

  const handleLocalBatchAssign = useCallback(
    async (pick: LocalCategoryPick) => {
      if (selectedIds.size === 0 || pick.categoryL1Id <= 0) return;
      setBatchMoving(true);
      setLocalAssignError("");
      setActionError("");
      try {
        const ids = [...selectedIds];
        useFavoritesStore.getState().patchAssignmentsCategories(ids, {
          categoryL1Id: pick.categoryL1Id,
          categoryL2Id: pick.categoryL2Id,
          categoryL3Id: pick.categoryL3Id,
        });
        await window.biliDesk.taxonomy.reassignFavoriteCategories(ids, {
          categoryL1Id: pick.categoryL1Id,
          categoryL2Id: pick.categoryL2Id,
          categoryL3Id: pick.categoryL3Id,
        });
        setSelectedIds(new Set());
        setLocalAssignOpen(false);
        setEditing(false);
        setFolderNotice(`已改本地分类为「${pick.label}」（未改 B 站官方夹）`);
      } catch (err) {
        setLocalAssignError(formatFolderError(err));
        await ensureTaxonomy({ force: true });
      } finally {
        setBatchMoving(false);
      }
    },
    [ensureTaxonomy, selectedIds],
  );

  const handleBatchMove = useCallback(
    async (targetFolderId: number) => {
      if (!selectedFolder || selectedIds.size === 0) return;
      setBatchMoving(true);
      setMoveError("");
      setActionError("");
      try {
        const aids = [...selectedIds];
        await window.biliDesk.bili.moveFavResources(
          selectedFolder,
          targetFolderId,
          aids,
        );
        const moved = new Set(aids);
        setResources((prev) => prev.filter((item) => !moved.has(item.id)));
        useFavoritesStore
          .getState()
          .removeItemsFromFolderList(selectedFolder, aids);
        useFavoritesStore.getState().clearFolderList(targetFolderId);
        setSelectedIds(new Set());
        setMoveOpen(false);
        await refreshFolderMeta({
          [selectedFolder]: -aids.length,
          [targetFolderId]: aids.length,
        });
      } catch (err) {
        setMoveError(formatFolderError(err));
      } finally {
        setBatchMoving(false);
      }
    },
    [refreshFolderMeta, selectedFolder, selectedIds],
  );

  const handleBatchCopy = async (targetFolderId: number, whole: boolean) => {
    if (!selectedFolder) return;
    setBatchMoving(true);
    setMoveError("");
    setActionError("");
    setFolderNotice("");
    try {
      const count = await extra(
        "copyFavResources",
        selectedFolder,
        targetFolderId,
        whole ? null : [...selectedIds],
      );
      const target = folders.find((f) => f.id === targetFolderId)?.title;
      setFolderNotice(`已复制 ${count} 个内容到「${target ?? "目标收藏夹"}」`);
      setSelectedIds(new Set());
      setMoveOpen(false);
    } catch (err) {
      setMoveError(formatFolderError(err));
    } finally {
      useFavoritesStore.getState().clearFolderList(targetFolderId);
      void refreshFolderMeta();
      setBatchMoving(false);
    }
  };

  const batchBusy = batchRemoving || batchMoving;

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllLoaded = () => {
    const pool = isLocalMode ? localMatchedItems : resources;
    setSelectedIds(new Set(pool.map((item) => item.id)));
  };

  const clearSelection = () => setSelectedIds(new Set());

  const waitForFavTask = (taskId: number) =>
    new Promise<string>((resolve, reject) => {
      if (classifyPollRef.current) clearInterval(classifyPollRef.current);
      let settled = false;
      const tick = async () => {
        if (settled) return;
        try {
          const task = await window.biliDesk.taxonomy.getFavTaskStatus(taskId);
          if (!task || settled) return;

          setClassifyMessage(task.message);
          setClassifyProgress(task.progress);
          classifyProgressRef.current = task.progress;

          if (task.status === "done" || task.status === "failed") {
            settled = true;
            if (classifyPollRef.current) {
              clearInterval(classifyPollRef.current);
              classifyPollRef.current = null;
            }
            if (task.status === "failed") {
              reject(new Error(task.message));
            } else {
              resolve(task.message ?? "");
            }
          }
        } catch (err) {
          settled = true;
          if (classifyPollRef.current) {
            clearInterval(classifyPollRef.current);
            classifyPollRef.current = null;
          }
          reject(err);
        }
      };
      void tick();
      const poll = setInterval(() => {
        void tick();
      }, 500);
      classifyPollRef.current = poll;
    });

  const runLocalClassifyTask = async (
    start: () => Promise<number>,
    options: { resumeHint?: string; intervalMs?: number } = {},
  ) => {
    if (classifyingRef.current) return;
    classifyingRef.current = true;
    setClassifying(true);
    setClassifyMessage(options.resumeHint ?? "正在启动分类任务...");
    setClassifyProgress(0);

    // 进度只在分完一个收藏夹时前进；没前进就不重拉，避免后台分类时列表反复重渲染
    let reloadedAtProgress = classifyProgressRef.current;
    const treeTimer = window.setInterval(() => {
      if (classifyProgressRef.current === reloadedAtProgress) return;
      reloadedAtProgress = classifyProgressRef.current;
      invalidateTaxonomy();
      void reloadTaxonomy();
    }, options.intervalMs ?? 20_000);
    try {
      const taskId = await start();
      await waitForFavTask(taskId);
      invalidateTaxonomy();
      await reloadTaxonomy();
      void enrichCoversOnce();
    } catch (err) {
      const message = formatDisplayedError(
        err,
        undefined,
        "分类失败，请确认已登录",
      );
      setClassifyMessage(
        message.startsWith("[412]")
          ? "请求被 B 站安全策略拦截，请等 3～5 分钟再点，会接着上次继续"
          : message,
      );
      // 中途失败也已经分好了一部分，刷新出来
      invalidateTaxonomy();
      void reloadTaxonomy();
    } finally {
      window.clearInterval(treeTimer);
      classifyingRef.current = false;
      setClassifying(false);
    }
  };

  const handleClassifyAll = async (
    options: { attachTaskId?: number; resumeHint?: string } = {},
  ) => {
    await runLocalClassifyTask(
      async () =>
        options.attachTaskId ??
        (await window.biliDesk.taxonomy.classifyAllFavorites()).taskId,
      { resumeHint: options.resumeHint },
    );
  };

  const handleClassifyUngrouped = async () => {
    await runLocalClassifyTask(
      async () =>
        (await window.biliDesk.taxonomy.classifyUngroupedFavorites()).taskId,
      {
        resumeHint: "正在分类未分组...",
        // 本地重判很快，中途别反复整树重载抢主进程
        intervalMs: 60_000,
      },
    );
  };

  const classifyResumeCheckedRef = useRef(false);
  useEffect(() => {
    if (classifyResumeCheckedRef.current) return;
    classifyResumeCheckedRef.current = true;
    void window.biliDesk.taxonomy
      .getFavClassifyResume()
      .then((info) => {
        if (info.runningTaskId != null) {
          void handleClassifyAll({
            attachTaskId: info.runningTaskId,
            resumeHint: "分类还在后台进行...",
          });
          return;
        }
        if (info.pending) {
          void handleClassifyAll({
            resumeHint: `上次分到第 ${info.doneFolders} 个收藏夹（已分 ${info.classified} 条），自动接着继续...`,
          });
        }
      })
      .catch(() => undefined);
  }, []);

  const handleOrganizeBiliFolders = async (auto = false) => {
    if (classifyingRef.current && !auto) return;
    if (classifyingRef.current && auto) return;
    setOrganizeConfirmOpen(false);
    setClassifying(true);
    setClassifyMessage(
      auto ? "default 已满 100 条，正在自动整理..." : "正在启动整理任务...",
    );
    setClassifyProgress(0);

    try {
      const { taskId } =
        await window.biliDesk.taxonomy.organizeBiliFavorites(groupOverrides);
      const message = await waitForFavTask(taskId);
      invalidateFolders();
      const list = await ensureFolders({ force: true });
      if (selectedFolder != null) {
        await loadFolderPage(selectedFolder, 1, false);
      }

      const def = pickDefaultFavFolder(list);
      const defaultLeft = def?.mediaCount ?? 0;
      const movedNothing =
        /已整理 0 |没有可整理|暂时没有能搬走|看过 \d+ 条/.test(message);
      const windControl = /风控|412|请求太密|安全策略/.test(message);
      if (autoOrganizeTimerRef.current != null) {
        window.clearTimeout(autoOrganizeTimerRef.current);
        autoOrganizeTimerRef.current = null;
      }
      if (
        !movedNothing &&
        !windControl &&
        defaultLeft >= DEFAULT_ORGANIZE_THRESHOLD
      ) {
        setClassifyMessage(`${message} 约 3 分钟后自动继续整理 default`);
        autoOrganizeTimerRef.current = window.setTimeout(() => {
          autoOrganizeTimerRef.current = null;
          void handleOrganizeBiliFolders(true);
        }, AUTO_ORGANIZE_CONTINUE_MS);
      }
    } catch (err) {
      setClassifyMessage(
        formatDisplayedError(err, undefined, "整理失败，请确认已登录"),
      );
    } finally {
      setClassifying(false);
    }
  };

  const organizeBiliRef = useRef(handleOrganizeBiliFolders);
  organizeBiliRef.current = handleOrganizeBiliFolders;

  const handleMergeDumpIntoDefault = async () => {
    if (classifyingRef.current) return;
    setClassifying(true);
    setClassifyMessage("正在把「其他」搬进 default，随后删除该夹...");
    setClassifyProgress(0);

    try {
      const { taskId } =
        await window.biliDesk.taxonomy.mergeDumpFavIntoDefault();
      await waitForFavTask(taskId);
      invalidateFolders();
      await ensureFolders({ force: true });
      if (selectedFolder != null) {
        await loadFolderPage(selectedFolder, 1, false);
      }
    } catch (err) {
      mergeDumpKickRef.current = false;
      setClassifyMessage(
        formatDisplayedError(err, undefined, "把「其他」并入 default 失败"),
      );
    } finally {
      setClassifying(false);
    }
  };

  const mergeDumpRef = useRef(handleMergeDumpIntoDefault);
  mergeDumpRef.current = handleMergeDumpIntoDefault;

  const handleMergeDuplicateTopics = async () => {
    if (classifyingRef.current) return;
    setClassifying(true);
    setClassifyMessage("正在把「计算机-算法」这类重复夹并入已有夹...");
    setClassifyProgress(0);

    try {
      const { taskId } =
        await window.biliDesk.taxonomy.mergeDuplicateTopicFolders();
      await waitForFavTask(taskId);
      invalidateFolders();
      await ensureFolders({ force: true });
      if (selectedFolder != null) {
        await loadFolderPage(selectedFolder, 1, false);
      }
    } catch (err) {
      mergeDupKickRef.current = false;
      setClassifyMessage(
        formatDisplayedError(err, undefined, "合并同主题收藏夹失败"),
      );
    } finally {
      setClassifying(false);
    }
  };

  const mergeDupRef = useRef(handleMergeDuplicateTopics);
  mergeDupRef.current = handleMergeDuplicateTopics;

  useEffect(() => {
    if (isLocalMode || !foldersReady || classifyingRef.current) return;
    const dumps = folders.filter(
      (folder) => isDumpFolderTitle(folder.title) && !folder.isDefault,
    );
    if (dumps.length > 0) {
      if (mergeDumpKickRef.current) return;
      mergeDumpKickRef.current = true;
      void mergeDumpRef.current();
      return;
    }
    if (listDuplicateGeneratedFolderPairs(folders).length > 0) {
      if (mergeDupKickRef.current) return;
      mergeDupKickRef.current = true;
      void mergeDupRef.current();
    }
  }, [folders, foldersReady, isLocalMode]);

  const persistFolderOrder = async (ordered: typeof folders) => {
    setFolders(ordered);
    setSortError("");
    try {
      await window.biliDesk.bili.sortFavFolders(
        ordered.map((folder) => folder.id),
      );
    } catch (err) {
      await ensureFolders({ force: true });
      const message = extractIpcErrorMessage(err) || "排序失败";
      setSortError(
        message.includes("412") || message.includes("安全策略")
          ? "请求太密，请稍后再拖动排序"
          : message,
      );
    }
  };

  const unlockFolderClicksSoon = () => {
    if (folderDragClickLockTimerRef.current != null) {
      window.clearTimeout(folderDragClickLockTimerRef.current);
    }
    folderDragClickLockTimerRef.current = window.setTimeout(() => {
      folderDraggedRef.current = false;
      folderDragClickLockTimerRef.current = null;
    }, 80);
  };

  const handleFolderDragStart = (folderId: number) => {
    if (folderDragClickLockTimerRef.current != null) {
      window.clearTimeout(folderDragClickLockTimerRef.current);
      folderDragClickLockTimerRef.current = null;
    }
    dragFolderIdRef.current = folderId;
    folderDraggedRef.current = false;
    setDraggingFolderId(folderId);
  };

  const persistGroupOverrides = (next: FavFolderGroupOverrides) => {
    setGroupOverrides(next);
    saveFavFolderGroupOverrides(next);
  };

  const handleFolderDragOver = (
    event: DragEvent<HTMLDivElement>,
    folderId: number,
  ) => {
    event.preventDefault();
    if (
      dragFolderIdRef.current == null ||
      dragFolderIdRef.current === folderId
    ) {
      return;
    }
    folderDraggedRef.current = true;
    setDropGroupName(null);
    setDropFolderId(folderId);
    const rect = event.currentTarget.getBoundingClientRect();
    const edge =
      event.clientY >= rect.top + rect.height / 2 ? "after" : "before";
    setDropEdge(edge);
  };

  const handleGroupDragOver = (
    event: DragEvent<HTMLElement>,
    groupName: string,
  ) => {
    event.preventDefault();
    if (dragFolderIdRef.current == null) return;
    folderDraggedRef.current = true;
    setDropFolderId(null);
    setDropGroupName(groupName);
  };

  const handleFolderDrop = (
    event: DragEvent<HTMLDivElement>,
    folderId: number,
  ) => {
    const fromId = dragFolderIdRef.current;
    const rect = event.currentTarget.getBoundingClientRect();
    const after = event.clientY >= rect.top + rect.height / 2;
    dragFolderIdRef.current = null;
    setDraggingFolderId(null);
    setDropFolderId(null);
    setDropGroupName(null);
    unlockFolderClicksSoon();
    if (fromId == null || fromId === folderId) return;

    const next = reorderGroupedFavFolders(
      folders,
      fromId,
      folderId,
      groupOverrides,
      { after },
    );
    if (!next) return;
    persistGroupOverrides(next.overrides);
    void persistFolderOrder(next.folders);
  };

  const handleGroupDrop = (groupName: string) => {
    const fromId = dragFolderIdRef.current;
    dragFolderIdRef.current = null;
    setDraggingFolderId(null);
    setDropFolderId(null);
    setDropGroupName(null);
    unlockFolderClicksSoon();
    if (fromId == null) return;

    const next = moveFavFolderIntoGroup(
      folders,
      fromId,
      groupName,
      groupOverrides,
    );
    if (!next) return;
    persistGroupOverrides(next.overrides);
    void persistFolderOrder(next.folders);
  };

  const handleFolderDragEnd = () => {
    dragFolderIdRef.current = null;
    setDraggingFolderId(null);
    setDropFolderId(null);
    setDropGroupName(null);
    unlockFolderClicksSoon();
  };

  const handleCleanInvalid = async () => {
    if (!cleanFolder) return;
    setCleanLoading(true);
    setActionError("");
    try {
      const result = await window.biliDesk.bili.cleanFavResources(
        cleanFolder.id,
      );
      clearFolderList(cleanFolder.id);
      await ensureFolders({ force: true });
      if (selectedFolder === cleanFolder.id) {
        void loadFolderPage(cleanFolder.id, 1, false);
      }
      setFolderNotice(
        result.cleaned != null && result.cleaned > 0
          ? `已清除 ${result.cleaned} 条失效内容`
          : "已清除失效内容（若没有失效稿件则数量不变）",
      );
      setCleanFolder(null);
    } catch (err) {
      setActionError(formatFolderError(err));
    } finally {
      setCleanLoading(false);
    }
  };

  const handleDeleteFolder = async () => {
    if (!deleteFolder || deleteFolder.isDefault) return;
    setDeleteLoading(true);
    setActionError("");
    try {
      await window.biliDesk.bili.deleteFavFolder(deleteFolder.id);
      clearFolderList(deleteFolder.id);
      const nextOverrides = { ...groupOverrides };
      delete nextOverrides[String(deleteFolder.id)];
      persistGroupOverrides(nextOverrides);
      invalidateFolders();
      const list = await ensureFolders({ force: true });
      if (selectedFolder === deleteFolder.id) {
        const nextId = list[0]?.id ?? null;
        if (nextId != null) handleSelectFolder(nextId);
        else setSelectedFolder(null);
      }
      setFolderNotice(`已删除收藏夹「${deleteFolder.title}」`);
      setDeleteFolder(null);
    } catch (err) {
      setActionError(formatFolderError(err));
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleRename = async (
    level: "l1" | "l2" | "l3",
    id: number,
    currentName: string,
  ) => {
    setRenameTarget({ level, id, name: currentName });
    setRenameValue(currentName);
  };

  const submitRename = async () => {
    if (!renameTarget) return;
    const next = renameValue.trim();
    if (!next) return;
    if (next === renameTarget.name) {
      setRenameTarget(null);
      return;
    }
    await window.biliDesk.taxonomy.updateCategoryName(
      renameTarget.level,
      renameTarget.id,
      next,
    );
    setRenameTarget(null);
    await reloadTaxonomy();
  };

  const selectedFolderInfo = folders.find((f) => f.id === selectedFolder);
  const folderMediaCount = selectedFolderInfo?.mediaCount ?? 0;

  const showListLoading = isLocalMode
    ? !taxonomyReady
    : selectedFolder == null ||
      (!foldersReady && resources.length === 0) ||
      (!listReady && resources.length === 0) ||
      (folderLoading && resources.length === 0);

  return (
    <div className="m-stack m-split flex h-full">
      <MobilePaneToggle label="收藏夹目录" />
      <div className="m-pane flex w-60 shrink-0 flex-col border-r border-border">
        <div className="space-y-3 border-b border-border p-3">
          <p className="text-sm font-medium">收藏夹</p>
          <CreateFavFolderControl
            className="w-full justify-center"
            onCreated={(folder) => {
              setSidebarMode("bilibili");
              setFolderError("");
              setListReady(false);
              if (scrollRef.current) scrollRef.current.scrollTop = 0;
              setSelectedFolder(folder.id);
            }}
          />
          <SlidingTrack
            activeId={sidebarMode}
            indicator="segment"
            className="flex rounded-lg bg-secondary p-1"
            pillClassName="!rounded-md"
          >
            <button
              type="button"
              data-slide-id="bilibili"
              onClick={() => handleSidebarModeChange("bilibili")}
              className={cn(
                "relative z-[1] flex-1 rounded-md py-1.5 text-xs font-medium transition-colors",
                sidebarMode === "bilibili"
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              B 站收藏夹
            </button>
            <button
              type="button"
              data-slide-id="local"
              onClick={() => handleSidebarModeChange("local")}
              className={cn(
                "relative z-[1] flex-1 rounded-md py-1.5 text-xs font-medium transition-colors",
                sidebarMode === "local"
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              本地分类
            </button>
          </SlidingTrack>
        </div>

        <div className="space-y-2 border-b border-border p-3">
          <p className="text-xs text-muted-foreground">
            {isLocalMode
              ? "先按标题归类，规则分不出的再交给 AI。只在本地记录、不改 B 站收藏夹。「仅未分组」只重判未分组；「全部」会拉齐官方收藏并重判。"
              : "一条一条看标题就搬走，不再攒一批。本轮最多约 40 条，中间会停几秒。请不要连点。官方「其他」夹仍会并进 default 后删除。"}
          </p>
          {isLocalMode ? (
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="gap-1.5"
                disabled={classifying || localUncategorizedCount === 0}
                title={
                  localUncategorizedCount === 0
                    ? "没有未分组视频"
                    : `重判 ${localUncategorizedCount} 条未分组`
                }
                onClick={() => void handleClassifyUngrouped()}
              >
                {classifying ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                仅未分组
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="gap-1.5"
                disabled={classifying}
                onClick={() => void handleClassifyAll()}
              >
                {classifying ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                全部收藏
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="w-full gap-1.5"
              disabled={classifying}
              onClick={() => setOrganizeConfirmOpen(true)}
            >
              {classifying ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              智能整理（一条一条搬）
            </Button>
          )}
          {classifyMessage && (
            <p className="whitespace-pre-line text-xs text-muted-foreground first-line:font-medium first-line:text-foreground">
              {classifyMessage}
            </p>
          )}
          {classifying && (
            <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${classifyProgress}%` }}
              />
            </div>
          )}
        </div>

        <div className="scrollbar-none flex-1 overflow-y-auto p-2">
          {sidebarMode === "bilibili" ? (
            <div className="space-y-0.5">
              {sortError && (
                <p className="px-1 pb-1 text-[11px] text-red-400">
                  {sortError}
                </p>
              )}
              <FavFolderGroupedNav
                folders={folders}
                groupOverrides={groupOverrides}
                selectedFolder={selectedFolder}
                draggingFolderId={draggingFolderId}
                dropFolderId={dropFolderId}
                dropEdge={dropEdge}
                dropGroupName={dropGroupName}
                onSelect={handleSelectFolder}
                onDragStart={(event, folder) => {
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", String(folder.id));
                  handleFolderDragStart(folder.id);
                }}
                onDragOver={(event, folderId) => {
                  event.dataTransfer.dropEffect = "move";
                  handleFolderDragOver(event, folderId);
                }}
                onDrop={(event, folderId) => {
                  handleFolderDrop(event, folderId);
                }}
                onDragOverGroup={(event, groupName) => {
                  event.dataTransfer.dropEffect = "move";
                  handleGroupDragOver(event, groupName);
                }}
                onDropOnGroup={(_event, groupName) => {
                  handleGroupDrop(groupName);
                }}
                onDragEnd={handleFolderDragEnd}
                onEdit={(folder) => {
                  setEditFolder(folder);
                  setFolderNotice("");
                }}
                onCleanInvalid={(folder) => {
                  setCleanFolder(folder);
                  setFolderNotice("");
                }}
                onDelete={(folder) => {
                  setDeleteFolder(folder);
                  setFolderNotice("");
                }}
                shouldIgnoreClick={() => {
                  if (folderDraggedRef.current) {
                    folderDraggedRef.current = false;
                    return true;
                  }
                  return false;
                }}
              />
              {folders.length === 0 && (
                <p className="px-2 py-4 text-center text-xs text-muted-foreground">
                  登录后可同步 B 站收藏夹
                </p>
              )}
            </div>
          ) : (
            <CategoryTree
              tree={localSidebarTree}
              selection={localSelection}
              onSelect={setLocalSelection}
              onRename={(level, id, name) => void handleRename(level, id, name)}
              allCount={assignments.length}
              uncategorizedCount={localUncategorizedCount}
              showCollapseAll
            />
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="space-y-2 border-b border-border px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-md border border-border bg-background px-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") applySearch();
                }}
                placeholder={
                  isLocalMode
                    ? "搜索本地分类标题 / UP / BV"
                    : "搜索本收藏夹标题 / UP"
                }
                className="h-8 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
              {searchInput ? (
                <button
                  type="button"
                  className="shrink-0 text-xs text-muted-foreground"
                  onClick={() => {
                    setSearchInput("");
                    setKeyword("");
                  }}
                >
                  清除
                </button>
              ) : null}
            </div>
            <Button size="sm" variant="secondary" onClick={applySearch}>
              搜索
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {isLocalMode ? (
                <>
                  本地分类
                  {localSelection.level !== "all" && " · 已筛选"}
                  {keyword.trim() && " · 已搜索"}
                  {onlyCharge && " · 仅充电"}
                  ：共 {localMatchedItems.length} 个视频
                  {localMatchedItems.length > 0 &&
                    `，已显示 ${displayItems.length} 个`}
                </>
              ) : (
                <>
                  B 站收藏夹「{selectedFolderInfo?.title ?? "..."}」
                  {keyword.trim() ? " · 搜索中" : ""}
                  {onlyCharge ? (
                    folderPoolLoading ? (
                      <>：正在拉取整夹（接续已加载，稍慢防风控）…</>
                    ) : (
                      <>
                        ：列表 {folderPool?.length ?? 0}
                        {folderPoolMeta?.mediaCount
                          ? ` / 官方 ${folderPoolMeta.mediaCount}`
                          : selectedFolderInfo
                            ? ` / 官方 ${selectedFolderInfo.mediaCount}`
                            : ""}{" "}
                        · 充电 {displayItems.length}
                        {folderPoolMeta?.blocked
                          ? " · 被风控打断"
                          : folderPoolMeta && !folderPoolMeta.complete
                            ? " · 可能未拉全"
                            : ""}
                        {chargeScanning
                          ? `（识别 ${chargeChecked}/${chargeTotal}）`
                          : ""}
                      </>
                    )
                  ) : (
                    <>
                      ：已加载 {resources.length}
                      {selectedFolderInfo
                        ? ` / ${selectedFolderInfo.mediaCount}`
                        : ""}{" "}
                      个视频
                    </>
                  )}
                </>
              )}
            </p>

            <div className="flex flex-wrap items-center gap-1.5">
              {(isLocalMode
                ? localCategoryItems.length > 0
                : (selectedFolderInfo?.mediaCount ?? 0) > 0 ||
                  resources.length > 0) && (
                <Button
                  size="sm"
                  variant={onlyCharge ? "secondary" : "outline"}
                  className="gap-1"
                  disabled={folderPoolLoading}
                  title="扫描整个收藏夹/分类，筛出充电专属"
                  onClick={() => setOnlyCharge((prev) => !prev)}
                >
                  <Zap className="h-3.5 w-3.5" />
                  {onlyCharge
                    ? folderPoolLoading
                      ? "拉取整夹…"
                      : chargeScanning
                        ? `识别 ${chargeChecked}/${chargeTotal}`
                        : `仅充电 ${displayItems.length}`
                    : "仅充电"}
                </Button>
              )}
              {!isLocalMode && selectedFolderInfo && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1"
                    disabled={batchBusy || cleanLoading || editing}
                    onClick={() => {
                      setFolderNotice("");
                      setEditFolder(selectedFolderInfo);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    编辑信息
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1"
                    disabled={batchBusy || cleanLoading || editing}
                    onClick={() => {
                      setFolderNotice("");
                      setCleanFolder(selectedFolderInfo);
                    }}
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    清除已失效
                  </Button>
                </>
              )}
              {(isLocalMode
                ? localMatchedItems.length > 0
                : resources.length > 0) &&
                (editing ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={batchBusy}
                      onClick={selectAllLoaded}
                    >
                      {isLocalMode ? "全选当前分类" : "全选已加载"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={batchBusy || selectedIds.size === 0}
                      onClick={clearSelection}
                    >
                      取消选择
                    </Button>
                    {isLocalMode ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1"
                        disabled={batchBusy || selectedIds.size === 0}
                        onClick={() => {
                          setLocalAssignError("");
                          setLocalAssignOpen(true);
                        }}
                      >
                        {batchMoving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FolderInput className="h-3.5 w-3.5" />
                        )}
                        改本地分类
                        {selectedIds.size > 0 ? ` (${selectedIds.size})` : ""}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1"
                        disabled={batchBusy}
                        onClick={() => {
                          setMoveError("");
                          setMoveOpen(true);
                        }}
                      >
                        {batchMoving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FolderInput className="h-3.5 w-3.5" />
                        )}
                        {selectedIds.size > 0
                          ? `移动 / 复制 (${selectedIds.size})`
                          : "复制全部"}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1 border-red-500/30 text-red-400 hover:bg-red-500/15"
                      disabled={batchBusy || selectedIds.size === 0}
                      onClick={() => setBatchConfirmOpen(true)}
                    >
                      {batchRemoving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      {isLocalMode ? "取消收藏" : "移除"}
                      {selectedIds.size > 0 ? ` (${selectedIds.size})` : ""}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={batchBusy}
                      onClick={() => {
                        setEditing(false);
                        clearSelection();
                      }}
                    >
                      完成
                    </Button>
                  </>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditing(true);
                      setActionError("");
                    }}
                  >
                    批量管理
                  </Button>
                ))}
            </div>
          </div>
        </div>

        {folderNotice && !actionError && (
          <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
            {folderNotice}
          </p>
        )}

        {actionError && (
          <p className="border-b border-border px-4 py-2 text-xs text-red-400">
            {actionError}
          </p>
        )}

        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          {showListLoading ? (
            <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              加载收藏中...
            </div>
          ) : (
            <div
              className={cn(
                "grid gap-3 p-4",
                FAV_GRID_COLS_CLASS[favGridColumns],
                folderLoading && resources.length > 0 && "opacity-60",
              )}
            >
              {displayItems.map((item) => (
                <FavVideoCard
                  roomy={favGridColumns <= 2}
                  key={`${item.id}-${item.bvid}`}
                  item={item}
                  editing={editing}
                  selected={selectedIds.has(item.id)}
                  removing={removingId === item.id}
                  showFollowedBadge={
                    item.upper.mid > 0 && followedMidSet.has(item.upper.mid)
                  }
                  onToggleSelect={() => toggleSelect(item.id)}
                  onRemove={() => void handleQuickRemove(item)}
                  removeTitle={
                    isLocalMode ? "取消收藏（同步 B 站）" : "从当前收藏夹移除"
                  }
                />
              ))}

              {folderPoolLoading && (
                <p className="col-span-full flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  正在拉取整夹以便筛充电
                  {selectedFolderInfo
                    ? `（约 ${selectedFolderInfo.mediaCount} 个）`
                    : ""}
                  …
                </p>
              )}
              {folderPoolError && (
                <p className="col-span-full py-4 text-center text-sm text-red-400">
                  {folderPoolError}
                </p>
              )}
              {!folderPoolLoading &&
                !folderPoolError &&
                folderPoolMeta?.message &&
                onlyCharge && (
                  <p className="col-span-full py-2 text-center text-xs text-muted-foreground">
                    {folderPoolMeta.message}
                  </p>
                )}
              {!folderPoolLoading &&
                displayItems.length === 0 &&
                (onlyCharge && (baseDisplayItems.length > 0 || folderPool) ? (
                  <p className="col-span-full py-8 text-center text-sm text-muted-foreground">
                    {folderPoolMeta?.blocked
                      ? "整夹未拉完（风控），无法确认有没有充电视频。请等 2～3 分钟再点「仅充电」"
                      : chargeScanning
                        ? "正在识别充电视频…"
                        : "整夹扫描完成，没有充电视频"}
                  </p>
                ) : isLocalMode ? (
                  <p className="col-span-full py-8 text-center text-sm text-muted-foreground">
                    {assignments.length === 0
                      ? "暂无本地分类数据，请先点击「智能分类全部收藏」"
                      : localSelection.level === "uncategorized"
                        ? "没有未分组视频，都已经归进具体分类了"
                        : "该分类下暂无视频"}
                  </p>
                ) : folderMediaCount === 0 ? (
                  <p className="col-span-full py-8 text-center text-sm text-muted-foreground">
                    该收藏夹暂无视频
                  </p>
                ) : folderError || folderMediaCount > 0 ? (
                  <div className="col-span-full flex flex-col items-center gap-3 py-8 text-center">
                    <p className="text-sm text-muted-foreground">
                      {folderError ||
                        "收藏夹有视频但列表没返回，请稍后再重新加载"}
                    </p>
                    {selectedFolder != null && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          useFavoritesStore
                            .getState()
                            .clearFolderList(selectedFolder);
                          void loadFolderPage(selectedFolder, 1, false);
                        }}
                      >
                        重新加载
                      </Button>
                    )}
                  </div>
                ) : (
                  <p className="col-span-full py-8 text-center text-sm text-muted-foreground">
                    该收藏夹暂无视频
                  </p>
                ))}
            </div>
          )}

          {(hasMore || loadingMore) && displayItems.length > 0 && (
            <div
              ref={sentinelRef}
              className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground"
            >
              {loadingMore ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  加载更多...
                </>
              ) : (
                "继续下滑加载更多"
              )}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={batchConfirmOpen}
        title={
          isLocalMode
            ? `取消收藏 ${selectedIds.size} 个视频？`
            : `移除 ${selectedIds.size} 个视频？`
        }
        description={
          isLocalMode
            ? "会从 B 站全部相关收藏夹取消收藏，并删掉本地分类记录。稿件本身不会删。"
            : "将从当前 B 站收藏夹中移除所选视频，不会删除稿件本身。此操作与官方账号同步。"
        }
        confirmLabel={isLocalMode ? "确认取消收藏" : "确认移除"}
        destructive
        loading={batchRemoving}
        onConfirm={() => void handleBatchRemove()}
        onCancel={() => {
          if (!batchRemoving) setBatchConfirmOpen(false);
        }}
      />

      <ConfirmDialog
        open={organizeConfirmOpen}
        title="整理一批收藏？"
        description="按标题当场分类、当场搬走，不再先抓简介/热评再成批移动。本轮最多约 40 条，每条间隔几秒，降低风控。先整理 default，再整理未分组。此操作会同步到官方账号。"
        confirmLabel="整理这一批"
        loading={classifying}
        onConfirm={() => void handleOrganizeBiliFolders()}
        onCancel={() => {
          if (!classifying) setOrganizeConfirmOpen(false);
        }}
      />

      <ConfirmDialog
        open={cleanFolder != null}
        title={`清除「${cleanFolder?.title ?? ""}」里的失效内容？`}
        description="会把这个收藏夹里已被 UP 删除或下架的稿件清掉，和官网「一键清除已失效」一样，会同步到官方账号。"
        confirmLabel="清除失效"
        destructive
        loading={cleanLoading}
        onConfirm={() => void handleCleanInvalid()}
        onCancel={() => {
          if (!cleanLoading) setCleanFolder(null);
        }}
      />

      <ConfirmDialog
        open={renameTarget != null}
        title="编辑分类名称"
        confirmLabel="保存"
        onConfirm={() => void submitRename()}
        onCancel={() => setRenameTarget(null)}
        body={
          <input
            value={renameValue}
            onChange={(event) => setRenameValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void submitRename();
              }
            }}
            className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary/50"
            autoFocus
          />
        }
      />

      <ConfirmDialog
        open={deleteFolder != null}
        title={`删除收藏夹「${deleteFolder?.title ?? ""}」？`}
        description={
          (deleteFolder?.mediaCount ?? 0) > 0
            ? `这个夹里还有 ${deleteFolder?.mediaCount} 条。稿件本身不会删，只是从这个夹里拿掉，和官网删除收藏夹一样，会同步到官方账号。`
            : "这个夹是空的。删除后会从账号里去掉，和官网同步。"
        }
        confirmLabel="删除收藏夹"
        destructive
        loading={deleteLoading}
        onConfirm={() => void handleDeleteFolder()}
        onCancel={() => {
          if (!deleteLoading) setDeleteFolder(null);
        }}
      />

      <EditFavFolderDialog
        folder={editFolder}
        onClose={() => setEditFolder(null)}
      />

      {selectedFolder != null && !isLocalMode && (
        <FavMoveDialog
          open={moveOpen}
          folders={folders}
          sourceFolderId={selectedFolder}
          selectedCount={selectedIds.size}
          loading={batchMoving}
          error={moveError}
          onConfirm={(targetId, copy, whole) =>
            void (copy
              ? handleBatchCopy(targetId, whole)
              : handleBatchMove(targetId))
          }
          onClose={() => {
            if (!batchMoving) setMoveOpen(false);
          }}
        />
      )}

      <LocalCategoryAssignDialog
        open={localAssignOpen}
        tree={treeWithCounts}
        selectedCount={selectedIds.size}
        loading={batchMoving}
        error={localAssignError}
        onConfirm={(pick) => void handleLocalBatchAssign(pick)}
        onClose={() => {
          if (!batchMoving) setLocalAssignOpen(false);
        }}
      />
    </div>
  );
}
