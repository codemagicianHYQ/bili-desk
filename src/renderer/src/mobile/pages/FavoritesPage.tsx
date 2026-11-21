import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  getFavFolders,
  getFavResources,
  isLoggedIn,
  type MobileFavFolder,
  type MobileVideo,
} from "../api";
import { PageHeader } from "../components/PageHeader";
import { VideoRow } from "../components/VideoCard";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "../components/StateBlock";

export function FavoritesPage({ tab = false }: { tab?: boolean }) {
  const navigate = useNavigate();
  const [folders, setFolders] = useState<MobileFavFolder[]>([]);
  const [active, setActive] = useState<number | null>(null);
  const [videos, setVideos] = useState<MobileVideo[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isLoggedIn()) {
      setError("请先登录");
      setLoading(false);
      return;
    }
    void getFavFolders()
      .then((list) => {
        setFolders(list);
        if (list[0]) setActive(list[0].id);
      })
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "加载失败"),
      )
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!active) return;
    setLoading(true);
    setError("");
    void getFavResources(active, 1)
      .then((result) => {
        setVideos(result.videos);
        setHasMore(result.hasMore);
        setPage(1);
      })
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "加载失败"),
      )
      .finally(() => setLoading(false));
  }, [active]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {tab ? (
        <header className="shrink-0 border-b border-border/60 px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <h1 className="text-xl font-semibold tracking-tight">收藏</h1>
          <p className="mt-1 text-xs text-muted-foreground">收藏夹与稿件</p>
        </header>
      ) : (
        <PageHeader title="收藏" />
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error && (
          <ErrorBlock
            message={error}
            onRetry={() => {
              if (!isLoggedIn()) navigate("/me");
            }}
          />
        )}
        {loading && folders.length === 0 && <LoadingBlock />}
        <div className="flex gap-2 overflow-x-auto px-3 py-3 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {folders.map((folder) => (
            <button
              key={folder.id}
              type="button"
              onClick={() => setActive(folder.id)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs ${
                active === folder.id
                  ? "bg-primary/15 font-medium text-primary"
                  : "bg-secondary text-muted-foreground"
              }`}
            >
              {folder.title} {folder.count}
            </button>
          ))}
        </div>
        {videos.length === 0 && !loading && !error && (
          <EmptyBlock text="这个收藏夹是空的" />
        )}
        {videos.map((video) => (
          <VideoRow key={video.bvid} video={video} />
        ))}
        {hasMore && (
          <button
            type="button"
            className="mx-3 mb-4 w-[calc(100%-1.5rem)] rounded-2xl bg-secondary py-3 text-sm"
            onClick={() => {
              if (!active) return;
              void getFavResources(active, page + 1).then((result) => {
                setVideos((prev) => [...prev, ...result.videos]);
                setHasMore(result.hasMore);
                setPage(page + 1);
              });
            }}
          >
            加载更多
          </button>
        )}
      </div>
    </div>
  );
}
