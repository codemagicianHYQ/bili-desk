import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getHistory, isLoggedIn, type MobileVideo } from "../api";
import { PageHeader } from "../components/PageHeader";
import { VideoRow } from "../components/VideoCard";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "../components/StateBlock";

export function HistoryPage() {
  const navigate = useNavigate();
  const [videos, setVideos] = useState<MobileVideo[]>([]);
  const [cursor, setCursor] = useState({ max: 0, viewAt: 0 });
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = async (reset: boolean) => {
    if (!isLoggedIn()) {
      setError("请先登录");
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const result = await getHistory(
        reset ? 0 : cursor.max,
        reset ? 0 : cursor.viewAt,
      );
      setVideos((prev) => (reset ? result.videos : [...prev, ...result.videos]));
      setCursor(result.cursor);
      setHasMore(result.hasMore);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <PageHeader title="历史记录" />
      {error && (
        <ErrorBlock
          message={error}
          onRetry={() => {
            if (!isLoggedIn()) navigate("/me");
            else void load(true);
          }}
        />
      )}
      {loading && videos.length === 0 && <LoadingBlock />}
      {!loading && videos.length === 0 && !error && (
        <EmptyBlock text="暂无历史记录" />
      )}
      {videos.map((video) => (
        <VideoRow key={`${video.bvid}-${video.progress}`} video={video} />
      ))}
      {hasMore && (
        <button
          type="button"
          disabled={loading}
          onClick={() => void load(false)}
          className="mx-3 mb-4 w-[calc(100%-1.5rem)] rounded-full bg-secondary py-2 text-sm"
        >
          {loading ? "加载中..." : "加载更多"}
        </button>
      )}
    </div>
  );
}
