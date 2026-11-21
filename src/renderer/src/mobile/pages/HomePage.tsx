import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Mail, Search } from "lucide-react";
import {
  getLiveRecommend,
  getNavFace,
  getPopular,
  getRecommend,
  getUnreadCounts,
  isLoggedIn,
  searchUsers,
  searchVideos,
  type MobileLiveCard,
  type MobileUser,
  type MobileVideo,
} from "../api";
import { formatCount } from "../components/format";
import { VideoCard } from "../components/VideoCard";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "../components/StateBlock";

type FeedTab = "recommend" | "live" | "hot";

const FEED_TABS: { id: FeedTab; label: string }[] = [
  { id: "recommend", label: "推荐" },
  { id: "live", label: "直播" },
  { id: "hot", label: "热门" },
];

export function HomePage() {
  const navigate = useNavigate();
  const [feedTab, setFeedTab] = useState<FeedTab>("recommend");
  const [face, setFace] = useState("");
  const [unread, setUnread] = useState(0);

  const [videos, setVideos] = useState<MobileVideo[]>([]);
  const [lives, setLives] = useState<MobileLiveCard[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchOpen, setSearchOpen] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [searchTab, setSearchTab] = useState<"video" | "user">("video");
  const [searchVideosList, setSearchVideosList] = useState<MobileVideo[]>([]);
  const [searchUsersList, setSearchUsersList] = useState<MobileUser[]>([]);
  const [searchPage, setSearchPage] = useState(1);
  const [searchTotal, setSearchTotal] = useState(0);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    if (!isLoggedIn()) {
      setFace("");
      setUnread(0);
      return;
    }
    void getNavFace()
      .then(setFace)
      .catch(() => setFace(""));
    void getUnreadCounts()
      .then((counts) => setUnread(counts.reply + counts.at + counts.like))
      .catch(() => setUnread(0));
  }, []);

  const loadFeed = useCallback(
    async (tab: FeedTab, next: number, reset: boolean) => {
      setLoading(true);
      setError("");
      try {
        if (tab === "live") {
          const result = await getLiveRecommend(next);
          setLives((prev) =>
            reset ? result.rooms : [...prev, ...result.rooms],
          );
          setHasMore(result.hasMore);
          setVideos([]);
        } else {
          const list =
            tab === "hot" ? await getPopular(next) : await getRecommend(next);
          setVideos((prev) => (reset ? list : [...prev, ...list]));
          setHasMore(list.length > 0);
          setLives([]);
        }
        setPage(next);
      } catch (err) {
        setError(err instanceof Error ? err.message : "加载失败");
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (searchOpen) return;
    void loadFeed(feedTab, 1, true);
  }, [feedTab, loadFeed, searchOpen]);

  const runSearch = async (nextPage: number) => {
    const term = keyword.trim();
    if (!term) return;
    setSearched(true);
    setSearchLoading(true);
    setSearchError("");
    try {
      if (searchTab === "video") {
        const result = await searchVideos(term, nextPage);
        setSearchVideosList((prev) =>
          nextPage === 1 ? result.videos : [...prev, ...result.videos],
        );
        setSearchTotal(result.total);
      } else {
        const result = await searchUsers(term, nextPage);
        setSearchUsersList((prev) =>
          nextPage === 1 ? result.users : [...prev, ...result.users],
        );
        setSearchTotal(result.total);
      }
      setSearchPage(nextPage);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : "搜索失败");
    } finally {
      setSearchLoading(false);
    }
  };

  const closeSearch = () => {
    setSearchOpen(false);
    setKeyword("");
    setSearched(false);
    setSearchVideosList([]);
    setSearchUsersList([]);
    setSearchError("");
  };

  return (
    <section className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 border-b border-border/60 bg-background/95 px-3 pb-0 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur">
        <div className="flex items-center gap-2.5 py-2">
          <button
            type="button"
            onClick={() => navigate("/me")}
            className="shrink-0"
            aria-label="我的"
          >
            {face ? (
              <img
                src={face}
                alt=""
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-full object-cover ring-1 ring-white/10"
              />
            ) : (
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-xs text-muted-foreground">
                登录
              </span>
            )}
          </button>

          {searchOpen ? (
            <form
              className="flex min-w-0 flex-1 items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void runSearch(1);
              }}
            >
              <div className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full bg-secondary px-3">
                <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
                <input
                  autoFocus
                  value={keyword}
                  onChange={(event) => setKeyword(event.target.value)}
                  placeholder="搜索视频、用户"
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                />
              </div>
              <button
                type="button"
                onClick={closeSearch}
                className="shrink-0 px-1 text-sm text-muted-foreground"
              >
                取消
              </button>
            </form>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full bg-secondary px-3 text-left"
              >
                <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="truncate text-sm text-muted-foreground">
                  搜索视频、UP 主
                </span>
              </button>
              <button
                type="button"
                onClick={() => navigate("/messages")}
                className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                aria-label="消息"
              >
                <Mail className="h-5 w-5" />
                {unread > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 min-w-[1rem] rounded-full bg-[#fb7299] px-1 text-center text-[10px] leading-4 text-white">
                    {unread > 99 ? "99+" : unread}
                  </span>
                )}
              </button>
            </>
          )}
        </div>

        {!searchOpen && (
          <div className="flex items-end gap-1 overflow-x-auto pb-0 pt-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {FEED_TABS.map((tab) => {
              const active = feedTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFeedTab(tab.id)}
                  className={`relative shrink-0 px-3 pb-2.5 pt-1 text-[15px] transition ${
                    active
                      ? "font-semibold text-foreground"
                      : "font-medium text-muted-foreground"
                  }`}
                >
                  {tab.label}
                  {active && (
                    <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-foreground" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {searchOpen && (
          <div className="flex gap-2 pb-2 pt-1">
            {(["video", "user"] as const).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setSearchTab(id);
                  if (searched) {
                    window.setTimeout(() => void runSearch(1), 0);
                  }
                }}
                className={`rounded-full px-3 py-1 text-xs ${
                  searchTab === id
                    ? "bg-primary/15 text-primary"
                    : "bg-secondary text-muted-foreground"
                }`}
              >
                {id === "video" ? "视频" : "用户"}
              </button>
            ))}
          </div>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-3">
        {searchOpen ? (
          <>
            {searchError && <ErrorBlock message={searchError} />}
            {!searched && !searchLoading && (
              <EmptyBlock text="输入关键词搜索视频或用户" />
            )}
            {searchLoading &&
              searchVideosList.length === 0 &&
              searchUsersList.length === 0 && <LoadingBlock />}
            {searched && searchTab === "video" && (
              <>
                {searchTotal > 0 && (
                  <p className="mb-2 text-xs text-muted-foreground">
                    约 {searchTotal.toLocaleString()} 条结果
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2.5">
                  {searchVideosList.map((video) => (
                    <VideoCard key={video.bvid} video={video} />
                  ))}
                </div>
                {searchVideosList.length === 0 &&
                  !searchLoading &&
                  !searchError && <EmptyBlock text="没有找到相关视频" />}
                {searchVideosList.length > 0 && (
                  <button
                    type="button"
                    disabled={searchLoading}
                    onClick={() => void runSearch(searchPage + 1)}
                    className="mt-4 w-full rounded-2xl bg-secondary py-3 text-sm"
                  >
                    {searchLoading ? "加载中..." : "下一页"}
                  </button>
                )}
              </>
            )}
            {searched && searchTab === "user" && (
              <div className="space-y-2">
                {searchUsersList.map((user) => (
                  <button
                    key={user.mid}
                    type="button"
                    onClick={() =>
                      user.isLive && user.roomId
                        ? navigate(`/live/${user.roomId}`)
                        : navigate(`/up/${user.mid}`)
                    }
                    className="flex w-full items-center gap-3 rounded-2xl bg-card px-3 py-3 text-left"
                  >
                    <span className="relative">
                      <img
                        src={user.face}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-12 w-12 rounded-full object-cover"
                      />
                      {user.isLive && (
                        <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-[#00aeec] px-1 text-[10px] text-white">
                          直播
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {user.name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {formatCount(user.fans)}粉丝 · {user.videos}投稿
                      </span>
                    </span>
                  </button>
                ))}
                {searchUsersList.length === 0 &&
                  !searchLoading &&
                  !searchError && <EmptyBlock text="没有找到相关用户" />}
              </div>
            )}
          </>
        ) : (
          <>
            {error && (
              <ErrorBlock
                message={error}
                onRetry={() => void loadFeed(feedTab, 1, true)}
              />
            )}
            {!error && loading && videos.length === 0 && lives.length === 0 && (
              <LoadingBlock />
            )}
            {!error &&
              !loading &&
              videos.length === 0 &&
              lives.length === 0 && (
                <EmptyBlock
                  text={
                    feedTab === "live"
                      ? "暂无直播"
                      : feedTab === "hot"
                        ? "暂无热门"
                        : "暂无推荐"
                  }
                />
              )}

            {feedTab === "live" ? (
              <div className="grid grid-cols-2 gap-2.5">
                {lives.map((room) => (
                  <button
                    key={room.roomId}
                    type="button"
                    onClick={() => navigate(`/live/${room.roomId}`)}
                    className="overflow-hidden rounded-xl bg-card text-left active:scale-[0.98]"
                  >
                    <span className="relative block aspect-video bg-secondary">
                      {room.cover ? (
                        <img
                          src={room.cover}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : null}
                      <span className="absolute left-1.5 top-1.5 rounded bg-[#fb7299] px-1.5 py-0.5 text-[10px] font-medium text-white">
                        直播中
                      </span>
                      <span className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/70 to-transparent px-1.5 pb-1.5 pt-5 text-[10px] text-white">
                        <span className="truncate">
                          {room.areaName || "直播"}
                        </span>
                        <span>{formatCount(room.online)}</span>
                      </span>
                    </span>
                    <span className="block px-2 py-2">
                      <span className="line-clamp-1 text-[13px] font-medium leading-5">
                        {room.title}
                      </span>
                      <span className="mt-1 block truncate text-[11px] text-muted-foreground">
                        {room.uname || "主播"}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {videos.map((video) => (
                  <VideoCard key={`${video.bvid}-${video.aid}`} video={video} />
                ))}
              </div>
            )}

            {(videos.length > 0 || lives.length > 0) && hasMore && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadFeed(feedTab, page + 1, false)}
                className="mt-4 w-full rounded-2xl bg-secondary py-3 text-sm"
              >
                {loading ? "加载中..." : "加载更多"}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
