import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BinaryImageFile, CommentItem } from "@shared/types";
import { CommentAiPortraitPanel } from "@/components/comment/CommentAiPortraitPanel";
import { CommentThread } from "@/components/comment/CommentThread";
import { useFocusComment } from "@/components/comment/focus-comment";
import { commentRpid, stripComment } from "@/components/comment/comment-tree";
import { EmotePickerButton } from "@/components/comment/EmotePickerButton";
import { CommentImagePicker } from "@/components/comment/CommentImagePicker";
import { imageFilesToPayload } from "@/components/comment/comment-images";
import { Button } from "@/components/ui/button";
import { SlidingTrack } from "@/components/ui/sliding-track";
import { useReplyEmotes } from "@/hooks/use-reply-emotes";
import { cn } from "@/lib/utils";
import {
  extractIpcErrorMessage,
  formatCommentLoadError,
} from "@/lib/ipc-error";
import { useAppStore } from "@/stores/app-store";
import { Loader2 } from "lucide-react";

type CommentSort = 0 | 2;

interface DynamicCommentSectionProps {
  oid: string;
  type: number;
  title?: string;
  replyCount?: number;
  ownerMid?: number;
  focusRpid?: number;
  focusRoot?: number;
}

function closestScrollRoot(start: HTMLElement | null): Element | null {
  let node: HTMLElement | null = start?.parentElement ?? null;
  while (node && node !== document.documentElement) {
    const { overflowY } = getComputedStyle(node);
    if (/(auto|scroll|overlay)/.test(overflowY)) return node;
    node = node.parentElement;
  }
  return null;
}

export function DynamicCommentSection({
  oid,
  type,
  title,
  replyCount = 0,
  ownerMid,
  focusRpid = 0,
  focusRoot = 0,
}: DynamicCommentSectionProps) {
  const selfMid = useAppStore((state) => state.user?.mid);
  const [sort, setSort] = useState<CommentSort>(0);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(replyCount);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftFiles, setDraftFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [closed, setClosed] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const loadingMoreRef = useRef(false);
  const commentsRef = useRef<CommentItem[]>([]);
  const nextOffsetRef = useRef("");
  const pendingRef = useRef<CommentItem | null>(null);

  commentsRef.current = comments;
  useReplyEmotes();

  const hasMoreRef = useRef(hasMore);
  const pageRef = useRef(page);
  const sortRef = useRef(sort);
  const sentinelRef = useRef<HTMLDivElement>(null);
  hasMoreRef.current = hasMore;
  pageRef.current = page;
  sortRef.current = sort;

  const handlers = useMemo(
    () => ({
      like: (item: CommentItem, next: boolean) =>
        window.biliDesk.bili.likeTargetComment(oid, type, item.rpid, next),
      hate: (item: CommentItem, next: boolean) =>
        window.biliDesk.bili.hateComment(oid, type, commentRpid(item), next),
      delete: (item: CommentItem) =>
        window.biliDesk.bili.deleteComment(oid, type, commentRpid(item)),
      report: (item: CommentItem, reason: number) =>
        window.biliDesk.bili.reportComment(
          oid,
          type,
          commentRpid(item),
          reason,
        ),
      pin: (item: CommentItem, pin: boolean) =>
        window.biliDesk.bili.pinComment(oid, type, item.rpid, pin),
      reply: async (
        item: CommentItem,
        text: string,
        images?: BinaryImageFile[],
      ) => {
        const root = item.root > 0 ? item.root : item.rpid;
        await window.biliDesk.bili.addTargetComment(
          oid,
          type,
          text,
          root,
          item.rpid,
          images,
        );
      },
      loadMoreReplies: (item: CommentItem, pageNo: number) =>
        window.biliDesk.bili.getTargetCommentReplies(
          oid,
          type,
          item.rpid,
          pageNo,
        ),
    }),
    [oid, type],
  );

  const loadComments = useCallback(
    async (
      nextPage: number,
      nextSort: CommentSort,
      reset: boolean,
      keepVisible = false,
    ) => {
      if (!oid || !type) {
        setLoading(false);
        setComments([]);
        return;
      }
      if (reset) {
        if (!keepVisible) {
          setLoading(true);
          setComments([]);
          setHasMore(false);
        }
        nextOffsetRef.current = "";
      } else {
        if (loadingMoreRef.current) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
      }
      setError("");
      setClosed(false);
      try {
        const result = await window.biliDesk.bili.getTargetComments(
          oid,
          type,
          nextPage,
          nextSort,
          reset ? "" : nextOffsetRef.current,
          reset ? focusRpid : 0,
        );
        const pending = pendingRef.current;
        let mergedLength = 0;
        setComments((prev) => {
          const base = reset ? result.comments : prev;
          const seen = new Set(base.map((item) => item.rpid));
          const merged = reset ? [...result.comments] : [...prev];
          if (!reset) {
            for (const item of result.comments) {
              if (seen.has(item.rpid)) continue;
              seen.add(item.rpid);
              merged.push(item);
            }
          }
          if (pending && !merged.some((item) => item.rpid === pending.rpid)) {
            merged.unshift(pending);
          }
          commentsRef.current = merged;
          mergedLength = merged.length;
          return merged;
        });
        nextOffsetRef.current = result.nextOffset ?? "";
        setPage(result.page);
        setHasMore(result.hasMore && result.comments.length > 0);
        setTotal(
          Math.max(
            result.acount || 0,
            result.count || 0,
            mergedLength,
            replyCount,
          ),
        );
      } catch (err) {
        const formatted = formatCommentLoadError(err);
        if (formatted.closed) {
          setClosed(true);
          setError("");
          if (reset) {
            setComments([]);
            setHasMore(false);
          }
        } else {
          setError(formatted.message);
          if (!reset) setHasMore(false);
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
        loadingMoreRef.current = false;
      }
    },
    [focusRpid, oid, type, replyCount],
  );

  const loadFocusedReplies = useCallback(
    async (root: number) => {
      const collected: CommentItem[] = [];
      const seen = new Set<number>();
      let pageNo = 1;
      let hasMore = true;
      while (hasMore && pageNo <= 15) {
        const page = await window.biliDesk.bili.getTargetCommentReplies(
          oid,
          type,
          root,
          pageNo,
        );
        for (const item of page.comments) {
          if (seen.has(item.rpid)) continue;
          seen.add(item.rpid);
          collected.push(item);
        }
        hasMore = page.hasMore && page.comments.length > 0;
        if (
          collected.some(
            (item) =>
              item.rpid === focusRpid ||
              item.replies?.some((reply) => reply.rpid === focusRpid),
          ) &&
          pageNo >= 2
        ) {
          break;
        }
        pageNo += 1;
      }
      return collected;
    },
    [focusRpid, oid, type],
  );
  useFocusComment({
    comments,
    setComments,
    focusRpid,
    focusRoot,
    loadReplies: loadFocusedReplies,
  });

  useEffect(() => {
    nextOffsetRef.current = "";
    void loadComments(1, sort, true);
  }, [oid, type, sort, reloadToken, loadComments]);

  const handleLoadMore = useCallback(() => {
    if (loading || loadingMoreRef.current || !hasMoreRef.current) return;
    void loadComments(pageRef.current + 1, sortRef.current, false);
  }, [loading, loadComments]);

  useEffect(() => {
    const target = sentinelRef.current;
    if (!target || loading || !hasMore) return;
    const root = closestScrollRoot(target);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) handleLoadMore();
      },
      { root, rootMargin: "400px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, loading, comments.length, handleLoadMore]);

  const handleDeleted = useCallback((rpid: number) => {
    if (pendingRef.current?.rpid === rpid) pendingRef.current = null;
    const stripped = stripComment(commentsRef.current, rpid);
    commentsRef.current = stripped.list;
    setComments(stripped.list);
    setTotal((count) => Math.max(0, count - Math.max(stripped.removed, 1)));
  }, []);

  const handleSend = async () => {
    const text = draft.trim();
    if ((!text && draftFiles.length === 0) || !oid || !type) return;
    setSending(true);
    setError("");
    try {
      const images = await imageFilesToPayload(draftFiles);
      const created = await window.biliDesk.bili.addTargetComment(
        oid,
        type,
        text,
        0,
        0,
        images,
      );
      setDraft("");
      setDraftFiles([]);
      if (created) {
        pendingRef.current = created;
        setComments((prev) =>
          prev.some((item) => item.rpid === created.rpid)
            ? prev
            : [created, ...prev],
        );
        setTotal((count) => count + 1);
        setLoading(false);
      }
      await loadComments(1, sort, true, true);
      pendingRef.current = null;
    } catch (err) {
      const formatted = formatCommentLoadError(err);
      if (formatted.closed) {
        setClosed(true);
        setError("");
      } else {
        setError(extractIpcErrorMessage(err) || "发表评论失败");
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">
          评论 {total > 0 ? total : ""}
        </h2>
        {!closed && (
          <SlidingTrack activeId={String(sort)} className="flex gap-2 text-sm">
            <button
              type="button"
              data-slide-id="0"
              className={cn(
                "relative z-[1] rounded-full px-3 py-1 transition-colors",
                sort === 0
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
              onClick={() => setSort(0)}
            >
              最热
            </button>
            <button
              type="button"
              data-slide-id="2"
              className={cn(
                "relative z-[1] rounded-full px-3 py-1 transition-colors",
                sort === 2
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
              onClick={() => setSort(2)}
            >
              最新
            </button>
          </SlidingTrack>
        )}
      </div>

      {!closed && (
        <CommentAiPortraitPanel oid={oid} type={type} title={title} />
      )}

      {!closed && (
        <div className="flex gap-3">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={2}
            placeholder="发一条友善的评论吧"
            className="min-h-[64px] flex-1 resize-none rounded-xl border border-border bg-secondary/30 px-3 py-2 text-sm outline-none focus:border-primary/50"
          />
          <div className="flex flex-col gap-2">
            <EmotePickerButton
              onPick={(emote) => setDraft((prev) => prev + emote)}
            />
            <CommentImagePicker
              files={draftFiles}
              onChange={setDraftFiles}
              disabled={sending}
            />
            <Button
              size="sm"
              disabled={sending || (!draft.trim() && draftFiles.length === 0)}
              onClick={() => void handleSend()}
            >
              {sending ? "发送中" : "发表"}
            </Button>
          </div>
        </div>
      )}

      {error && <p className="text-sm text-red-400">{error}</p>}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          加载评论中...
        </div>
      ) : closed ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          UP主已关闭评论区
        </p>
      ) : comments.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          还没有评论，来抢沙发吧
        </p>
      ) : (
        <div className="space-y-1">
          {comments.map((item) => (
            <CommentThread
              key={item.rpid}
              item={item}
              ownerMid={ownerMid}
              selfMid={selfMid}
              subjectType={type}
              handlers={handlers}
              highlightRpid={focusRpid}
              onChanged={() => setReloadToken((token) => token + 1)}
              onDeleted={handleDeleted}
            />
          ))}
          <div
            ref={sentinelRef}
            className="flex items-center justify-center gap-2 py-3 text-sm text-muted-foreground"
          >
            {loadingMore ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                加载更多评论...
              </>
            ) : hasMore ? (
              "继续下滑加载更多"
            ) : (
              "已经到底啦"
            )}
          </div>
        </div>
      )}
    </section>
  );
}
