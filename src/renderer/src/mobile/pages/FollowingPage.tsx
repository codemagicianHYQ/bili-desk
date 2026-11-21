import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  getFollowings,
  isLoggedIn,
  type MobileUpProfile,
} from "../api";
import { PageHeader } from "../components/PageHeader";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "../components/StateBlock";

export function FollowingPage() {
  const navigate = useNavigate();
  const [users, setUsers] = useState<MobileUpProfile[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = async (next: number, reset: boolean) => {
    if (!isLoggedIn()) {
      setError("请先登录");
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const result = await getFollowings(next);
      setUsers((prev) => (reset ? result.users : [...prev, ...result.users]));
      setHasMore(result.hasMore);
      setPage(next);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(1, true);
  }, []);

  return (
    <div>
      <PageHeader title="关注" />
      {error && (
        <ErrorBlock
          message={error}
          onRetry={() => {
            if (!isLoggedIn()) navigate("/me");
            else void load(1, true);
          }}
        />
      )}
      {loading && users.length === 0 && <LoadingBlock />}
      {!loading && users.length === 0 && !error && (
        <EmptyBlock text="还没有关注" />
      )}
      <div className="space-y-2 px-3 py-2">
        {users.map((user) => (
          <button
            key={user.mid}
            type="button"
            onClick={() => navigate(`/up/${user.mid}`)}
            className="flex w-full items-center gap-3 rounded-xl bg-card px-3 py-3 text-left"
          >
            <img
              src={user.face}
              alt=""
              referrerPolicy="no-referrer"
              className="h-12 w-12 rounded-full object-cover"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">
                {user.name}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {user.sign || "这个人很懒，什么都没有写"}
              </span>
            </span>
          </button>
        ))}
      </div>
      {hasMore && (
        <button
          type="button"
          disabled={loading}
          onClick={() => void load(page + 1, false)}
          className="mx-3 mb-4 w-[calc(100%-1.5rem)] rounded-full bg-secondary py-2 text-sm"
        >
          {loading ? "加载中..." : "加载更多"}
        </button>
      )}
    </div>
  );
}
