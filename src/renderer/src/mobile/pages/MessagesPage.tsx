import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  getAtNotices,
  getLikeNotices,
  getReplyNotices,
  isLoggedIn,
  type MobileNotice,
} from "../api";
import { formatTime } from "../components/format";
import { PageHeader } from "../components/PageHeader";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "../components/StateBlock";

type Tab = "reply" | "at" | "like";

export function MessagesPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("reply");
  const [items, setItems] = useState<MobileNotice[]>([]);
  const [cursor, setCursor] = useState({ id: 0, time: 0 });
  const [isEnd, setIsEnd] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const fetchTab = (kind: Tab, id = 0, time = 0) => {
    if (kind === "reply") return getReplyNotices(id, time);
    if (kind === "at") return getAtNotices(id, time);
    return getLikeNotices(id, time);
  };

  const load = async (kind: Tab, reset: boolean) => {
    if (!isLoggedIn()) {
      setError("请先登录");
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const result = await fetchTab(
        kind,
        reset ? 0 : cursor.id,
        reset ? 0 : cursor.time,
      );
      setItems((prev) => (reset ? result.items : [...prev, ...result.items]));
      setCursor({ id: result.cursorId, time: result.cursorTime });
      setIsEnd(result.isEnd);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setItems([]);
    setCursor({ id: 0, time: 0 });
    void load(tab, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  return (
    <div>
      <PageHeader title="消息" />
      <div className="flex gap-2 px-3 py-3">
        {(
          [
            ["reply", "回复"],
            ["at", "@我"],
            ["like", "收到的赞"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-full px-3 py-1 text-xs ${
              tab === id
                ? "bg-primary/15 text-primary"
                : "bg-secondary text-muted-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {error && (
        <ErrorBlock
          message={error}
          onRetry={() => {
            if (!isLoggedIn()) navigate("/me");
            else void load(tab, true);
          }}
        />
      )}
      {loading && items.length === 0 && <LoadingBlock />}
      {!loading && items.length === 0 && !error && (
        <EmptyBlock text="暂无通知" />
      )}
      <div className="space-y-2 px-3 pb-4">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              if (item.bvid) navigate(`/video/${item.bvid}`);
            }}
            className="w-full rounded-2xl bg-card px-3 py-3 text-left"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-medium">{item.title}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {formatTime(item.time)}
              </span>
            </div>
            {item.content && (
              <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                {item.content}
              </p>
            )}
          </button>
        ))}
      </div>
      {!isEnd && items.length > 0 && (
        <button
          type="button"
          disabled={loading}
          onClick={() => void load(tab, false)}
          className="mx-3 mb-4 w-[calc(100%-1.5rem)] rounded-full bg-secondary py-2 text-sm"
        >
          {loading ? "加载中..." : "加载更多"}
        </button>
      )}
    </div>
  );
}
