import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Search, X } from "lucide-react";
import { extra, Segmented } from "@/components/extras/kit";
import { useAppStore } from "@/stores/app-store";
import type { FollowingUp, UserRelationListType } from "@shared/types";
import { BiliImage } from "@/components/ui/bili-image";
import { Button } from "@/components/ui/button";
import { APP_OVERLAY_ZCLASS } from "@/components/ui/overlay-portal";
import { FollowButton } from "@/components/video/FollowButton";
import { extractIpcErrorMessage } from "@/lib/ipc-error";
import { cn } from "@/lib/utils";

interface UpRelationListPanelProps {
  mid: number;
  type: UserRelationListType;
  ownerName: string;
  onClose: () => void;
  onPrivacyBlocked: (message: string) => void;
  initialMode?: RelationMode;
}

type RelationMode = "all" | "same" | "friends";

function formatListError(err: unknown): string {
  return extractIpcErrorMessage(err) || "列表加载失败";
}

export function UpRelationListPanel({
  mid,
  type,
  ownerName,
  onClose,
  onPrivacyBlocked,
  initialMode = "all",
}: UpRelationListPanelProps) {
  const myMid = useAppStore((s) => s.user?.mid ?? 0);
  const enhanced = type === "followings" && myMid > 0;
  const [mode, setMode] = useState<RelationMode>(initialMode);
  const [draft, setDraft] = useState("");
  const [keyword, setKeyword] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setKeyword(draft.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [draft]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const loadSeqRef = useRef(0);
  const onCloseRef = useRef(onClose);
  const onPrivacyBlockedRef = useRef(onPrivacyBlocked);
  const [users, setUsers] = useState<FollowingUp[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [followPendingMid, setFollowPendingMid] = useState<number | null>(null);

  onCloseRef.current = onClose;
  onPrivacyBlockedRef.current = onPrivacyBlocked;

  const title =
    type === "followers" ? `${ownerName} 的粉丝` : `${ownerName} 的关注`;

  const loadPage = useCallback(
    async (nextPage: number, append: boolean) => {
      const seq = ++loadSeqRef.current;
      if (append) setLoadingMore(true);
      else {
        setLoading(true);
        setError("");
      }

      try {
        const custom = mode !== "all" || keyword !== "";
        const result = custom
          ? await extra(
              "relations",
              mid,
              mode === "all" ? "search" : mode,
              keyword,
              nextPage,
            )
          : await window.biliDesk.bili.getUserRelationList(mid, type, nextPage);
        if (seq !== loadSeqRef.current) return;

        if (result.privacyBlocked && custom) {
          throw new Error(result.message || "列表不可见");
        }
        if (result.privacyBlocked) {
          onPrivacyBlockedRef.current(
            result.message ||
              (type === "followers"
                ? "由于该用户隐私设置，粉丝列表不可见"
                : "由于该用户隐私设置，关注列表不可见"),
          );
          onCloseRef.current();
          return;
        }

        setUsers((prev) =>
          append ? [...prev, ...result.users] : result.users,
        );
        setPage(result.page);
        setTotal(result.total);
        setHasMore(result.hasMore);
        setError("");
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        const message = formatListError(err);
        if (message.includes("隐私") && mode === "all" && !keyword) {
          onPrivacyBlockedRef.current(message);
          onCloseRef.current();
          return;
        }
        setError(message);
        if (!append) setUsers([]);
      } finally {
        if (seq === loadSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [mid, type, mode, keyword],
  );

  useEffect(() => {
    setUsers([]);
    setHasMore(false);
    scrollRef.current?.scrollTo(0, 0);
    void loadPage(1, false);
  }, [loadPage]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el || loading || loadingMore || !hasMore) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) {
      void loadPage(page + 1, true);
    }
  };

  const handleFollowToggle = async (user: FollowingUp) => {
    const nextFollow = !(user.isFollowing || user.mutual);
    setFollowPendingMid(user.mid);
    try {
      await window.biliDesk.bili.modifyFollow(user.mid, nextFollow);
      setUsers((prev) =>
        prev.map((item) =>
          item.mid === user.mid
            ? {
                ...item,
                isFollowing: nextFollow,
                mutual: nextFollow ? item.mutual : false,
              }
            : item,
        ),
      );
    } catch (err) {
      setError(formatListError(err));
    } finally {
      setFollowPendingMid(null);
    }
  };

  return createPortal(
    <div
      className={`fixed inset-0 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center ${APP_OVERLAY_ZCLASS}`}
      data-glass-scrim
      onClick={() => onCloseRef.current()}
    >
      <div
        data-glass-panel
        className={cn(enhanced && "h-[640px]", "bili-glass flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card/40 shadow-2xl")}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-semibold">{title}</h2>
            {total > 0 && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                共 {total.toLocaleString()} 人
              </p>
            )}
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 w-8 p-0"
            onClick={() => onCloseRef.current()}
            aria-label="关闭"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {enhanced && (
          <div className="flex flex-wrap items-center gap-3 px-5 pt-4">
            <Segmented
              value={mode}
              onChange={(next) => {
                setMode(next);
                setDraft("");
                setKeyword("");
              }}
              options={[
                { id: "all", label: "全部关注" },
                myMid === mid
                  ? { id: "friends", label: "互相关注" }
                  : { id: "same", label: "共同关注" },
              ]}
            />
            {mode === "all" && (
              <label className="flex h-9 min-w-40 flex-1 items-center gap-2 rounded-xl border border-border bg-background/50 px-3 transition-colors focus-within:border-primary/60">
                <Search className="h-3.5 w-3.5 text-muted-foreground" />
                <input
                  value={draft}
                  autoFocus={initialMode === "all" && myMid === mid}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && setKeyword(draft.trim())}
                  placeholder="搜索关注的用户"
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                />
              </label>
            )}
          </div>
        )}

        <div
          ref={scrollRef}
          className="min-h-0 flex-1 overflow-y-auto px-4 py-3"
          onScroll={handleScroll}
        >
          {loading && users.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              加载中...
            </p>
          ) : error && users.length === 0 ? (
            <div className="space-y-3 py-10 text-center">
              <p className="text-sm text-red-400">{error}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void loadPage(1, false)}
              >
                重新加载
              </Button>
            </div>
          ) : users.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {keyword
                ? `没有找到「${keyword}」`
                : mode === "same"
                  ? "你们还没有共同关注的人"
                  : mode === "friends"
                    ? "还没有互相关注的人"
                    : "暂无数据"}
            </p>
          ) : (
            <ul className="space-y-2">
              {users.map((user) => (
                <li
                  key={user.mid}
                  className="flex items-start gap-3 rounded-xl border border-border/70 bg-secondary/20 px-3 py-3 transition-colors hover:border-primary/30 hover:bg-secondary/40"
                >
                  <Link
                    to={`/up/${user.mid}`}
                    className="shrink-0"
                    onClick={() => onCloseRef.current()}
                  >
                    <BiliImage
                      src={user.face}
                      alt=""
                      className="h-11 w-11 rounded-full object-cover"
                    />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/up/${user.mid}`}
                      className="truncate font-medium hover:text-primary"
                      onClick={() => onCloseRef.current()}
                    >
                      {user.uname}
                    </Link>
                    {user.official?.title ? (
                      <p className="mt-0.5 truncate text-xs text-primary">
                        {user.official.title}
                      </p>
                    ) : null}
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                      {user.sign || "暂无签名"}
                    </p>
                  </div>
                  <FollowButton
                    size="sm"
                    isFollowing={Boolean(user.isFollowing || user.mutual)}
                    loading={followPendingMid === user.mid}
                    onClick={() => void handleFollowToggle(user)}
                    className="shrink-0"
                  />
                </li>
              ))}
            </ul>
          )}

          {loadingMore && (
            <p className="py-3 text-center text-xs text-muted-foreground">
              加载更多...
            </p>
          )}
          {!hasMore && users.length > 0 && !loadingMore && (
            <p className="py-3 text-center text-xs text-muted-foreground">
              已经到底啦
            </p>
          )}
          {error && users.length > 0 && (
            <p className={cn("py-2 text-center text-xs text-red-400")}>
              {error}
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
