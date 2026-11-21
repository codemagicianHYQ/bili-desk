import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getDynamics, isLoggedIn, type MobileDynamic } from "../api";
import { formatTime } from "../components/format";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "../components/StateBlock";

export function DynamicsPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<MobileDynamic[]>([]);
  const [offset, setOffset] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (nextOffset: string, reset: boolean) => {
    if (!isLoggedIn()) {
      setError("登录后查看关注动态");
      setLoading(false);
      setItems([]);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const result = await getDynamics(nextOffset);
      setItems((prev) => (reset ? result.items : [...prev, ...result.items]));
      setOffset(result.offset);
      setHasMore(result.hasMore);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load("", true);
  }, [load]);

  return (
    <section className="h-full overflow-y-auto pb-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <div className="mb-3 px-3">
        <h1 className="text-xl font-semibold tracking-tight">动态</h1>
        <p className="mt-1 text-xs text-muted-foreground">关注 UP 的最新更新</p>
      </div>
      {error && (
        <ErrorBlock
          message={error}
          onRetry={() => {
            if (!isLoggedIn()) navigate("/me");
            else void load("", true);
          }}
        />
      )}
      {!error && items.length === 0 && loading && <LoadingBlock />}
      {!error && items.length === 0 && !loading && (
        <EmptyBlock text="暂无动态" />
      )}
      <div className="space-y-3 px-3">
        {items.map((item) => (
          <article key={item.id} className="rounded-2xl bg-card p-3">
            <button
              type="button"
              className="flex w-full items-center gap-2 text-left"
              onClick={() => navigate(`/up/${item.mid}`)}
            >
              <img
                src={item.face}
                alt=""
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-full object-cover"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  {item.name}
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatTime(item.time)}
                </span>
              </span>
            </button>
            {item.text && (
              <p className="mt-2 whitespace-pre-wrap text-sm leading-5">
                {item.text}
              </p>
            )}
            {item.bvid && (
              <button
                type="button"
                onClick={() => navigate(`/video/${item.bvid}`)}
                className="mt-2 flex w-full gap-2 overflow-hidden rounded-xl bg-secondary/60 text-left"
              >
                {item.cover ? (
                  <img
                    src={item.cover}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-16 w-28 object-cover"
                  />
                ) : null}
                <span className="line-clamp-2 flex-1 px-2 py-2 text-sm">
                  {item.title || "打开视频"}
                </span>
              </button>
            )}
            {item.liveRoomId && (
              <button
                type="button"
                onClick={() => navigate(`/live/${item.liveRoomId}`)}
                className="mt-2 rounded-full bg-[#00aeec]/15 px-3 py-1 text-xs text-[#00aeec]"
              >
                进入直播间
              </button>
            )}
          </article>
        ))}
      </div>
      {hasMore && (
        <button
          type="button"
          disabled={loading}
          onClick={() => void load(offset, false)}
          className="mx-3 mt-4 w-[calc(100%-1.5rem)] rounded-full bg-secondary py-2 text-sm"
        >
          {loading ? "加载中..." : "加载更多"}
        </button>
      )}
    </section>
  );
}
