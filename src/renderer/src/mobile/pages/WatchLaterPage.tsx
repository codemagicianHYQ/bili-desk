import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  getWatchLater,
  isLoggedIn,
  removeWatchLater,
  type MobileVideo,
} from "../api";
import { PageHeader } from "../components/PageHeader";
import { VideoRow } from "../components/VideoCard";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "../components/StateBlock";

export function WatchLaterPage() {
  const navigate = useNavigate();
  const [videos, setVideos] = useState<MobileVideo[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = () => {
    if (!isLoggedIn()) {
      setError("请先登录");
      setLoading(false);
      return;
    }
    setLoading(true);
    void getWatchLater()
      .then(setVideos)
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "加载失败"),
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div>
      <PageHeader title="稍后再看" />
      {error && (
        <ErrorBlock
          message={error}
          onRetry={() => {
            if (!isLoggedIn()) navigate("/me");
            else load();
          }}
        />
      )}
      {loading && <LoadingBlock />}
      {!loading && videos.length === 0 && !error && (
        <EmptyBlock text="稍后再看是空的" />
      )}
      {videos.map((video) => (
        <div key={video.bvid} className="flex items-center">
          <div className="min-w-0 flex-1">
            <VideoRow video={video} />
          </div>
          <button
            type="button"
            className="mr-3 shrink-0 text-xs text-muted-foreground"
            onClick={() => {
              void removeWatchLater(video.aid)
                .then(() =>
                  setVideos((prev) =>
                    prev.filter((item) => item.bvid !== video.bvid),
                  ),
                )
                .catch((err: unknown) =>
                  setError(err instanceof Error ? err.message : "移除失败"),
                );
            }}
          >
            移除
          </button>
        </div>
      ))}
    </div>
  );
}
