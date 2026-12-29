import { useEffect, useMemo, useState } from "react";
import { formatDisplayedError } from "@/lib/ipc-error";
import { Link, useParams, useSearchParams } from "react-router-dom";
import type { SpaceDynamicItem } from "@shared/types";
import {
  ForwardedOrigEmbed,
  ExclusiveTag,
  UpowerExclusiveCard,
  DynamicMetaLine,
} from "@/components/dynamic/DynamicFeedCard";
import { DynamicCommentSection } from "@/features/dynamics/DynamicCommentSection";
import { DynamicAttachCards } from "@/components/dynamic/DynamicAttachCards";
import {
  DynamicInteractionTabs,
  LotteryDetailCard,
} from "@/components/extras/DynamicExtras";
import { RepostDialog } from "@/components/dynamic/RepostDialog";
import { BiliImage } from "@/components/ui/bili-image";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import { PageBackHeader } from "@/components/layout/PageBackHeader";
import { ContentUnavailable } from "@/components/ui/content-unavailable";
import { BiliEmoteText } from "@/components/comment/BiliEmoteText";
import { cn, formatCount } from "@/lib/utils";
import { Loader2, MessageCircle, Share2, Star, ThumbsUp } from "lucide-react";

function formatPubTime(ts: number, label?: string): string {
  if (label) return label;
  if (!ts) return "";
  const date = new Date(ts * 1000);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${y}年${m}月${d}日 ${hh}:${mm}`;
}

export function DynamicDetailPage() {
  const { id = "" } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const focusRpid = Number(searchParams.get("rpid")) || 0;
  const focusRoot = Number(searchParams.get("root")) || 0;
  const [item, setItem] = useState<SpaceDynamicItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [liking, setLiking] = useState(false);
  const [favorited, setFavorited] = useState(false);
  const [favCount, setFavCount] = useState(0);
  const [favoriting, setFavoriting] = useState(false);
  const [repostOpen, setRepostOpen] = useState(false);
  const [tip, setTip] = useState("");
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    setItem(null);
    void window.biliDesk.bili
      .getDynamicDetail(id)
      .then((detail) => {
        if (cancelled) return;
        setItem(detail);
        setLiked(Boolean(detail.liked));
        setLikeCount(detail.stats?.like ?? 0);
        setFavorited(Boolean(detail.favorited));
        setFavCount(detail.stats?.favorite ?? 0);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(formatDisplayedError(err, undefined, "加载动态失败"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const images = useMemo(() => {
    if (!item) return [];
    if (item.images?.length) return item.images;
    if (item.cover) return [item.cover];
    return [];
  }, [item]);

  const showTip = (message: string) => {
    setTip(message);
    window.setTimeout(() => setTip(""), 1800);
  };

  const handleLike = async () => {
    if (!item || liking) return;
    const next = !liked;
    setLiking(true);
    try {
      await window.biliDesk.bili.likeDynamic(item.id, next);
      setLiked(next);
      setLikeCount((prev) => Math.max(0, prev + (next ? 1 : -1)));
    } catch (err) {
      showTip(formatDisplayedError(err, undefined, "点赞失败"));
    } finally {
      setLiking(false);
    }
  };

  const handleFavorite = async () => {
    if (!item || favoriting) return;
    const next = !favorited;
    setFavoriting(true);
    try {
      await window.biliDesk.bili.favoriteDynamic(item.id, next);
      setFavorited(next);
      setFavCount((prev) => Math.max(0, prev + (next ? 1 : -1)));
      showTip(next ? "已收藏" : "已取消收藏");
    } catch (err) {
      showTip(formatDisplayedError(err, undefined, "收藏失败"));
    } finally {
      setFavoriting(false);
    }
  };

  const handleShare = () => {
    if (!item) return;
    setRepostOpen(true);
  };

  const commentOid = item?.commentId || item?.id || "";
  const commentType = item?.commentType || 17;

  return (
    <div className="flex h-full flex-col">
      <PageBackHeader fallback="/dynamics" label="返回动态" />
      <div className="scrollbar-overlay min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            加载动态中...
          </div>
        ) : error ? (
          <ContentUnavailable kind="dynamic" error={error} />
        ) : !item ? (
          <p className="px-6 py-16 text-center text-sm text-muted-foreground">
            动态不存在
          </p>
        ) : (
          <div className="mx-auto flex max-w-3xl gap-6 px-6 py-6">
            <div className="min-w-0 flex-1 space-y-5">
              {item.title && (
                <h1 className="text-2xl font-semibold leading-snug">
                  {item.title}
                </h1>
              )}

              <div className="flex items-center gap-3">
                {item.authorFace ? (
                  <BiliImage
                    src={item.authorFace}
                    alt={item.authorName || ""}
                    className="h-11 w-11 rounded-full object-cover"
                  />
                ) : (
                  <div className="h-11 w-11 rounded-full bg-secondary" />
                )}
                <div className="min-w-0">
                  {item.authorMid ? (
                    <Link
                      to={`/up/${item.authorMid}`}
                      className="truncate text-[15px] font-medium text-sky-400 hover:underline"
                    >
                      {item.authorName || "用户"}
                    </Link>
                  ) : (
                    <p className="truncate text-[15px] font-medium">
                      {item.authorName || "用户"}
                    </p>
                  )}
                  <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <span>
                      {formatPubTime(item.pubTime, item.pubTimeLabel)}
                      {!item.exclusiveTag && item.pubAction
                        ? ` · ${item.pubAction}`
                        : ""}
                    </span>
                    {item.ipLocation ? (
                      <span> · IP属地：{item.ipLocation}</span>
                    ) : null}
                    {item.cvId ? (
                      <>
                        <span> · </span>
                        <Link
                          to={`/article/${item.cvId}`}
                          className="hover:text-[#00AEEC] hover:underline"
                        >
                          cv{item.cvId}
                        </Link>
                      </>
                    ) : null}
                    {item.exclusiveTag && (
                      <ExclusiveTag text={item.exclusiveTag} />
                    )}
                  </p>
                </div>
              </div>

              {item.kind === "upower" ? (
                <UpowerExclusiveCard item={item} />
              ) : (
                item.text && (
                  <p className="text-[15px] leading-relaxed">
                    <BiliEmoteText
                      text={item.text}
                      mentions={item.mentions}
                      emotes={item.emotes}
                    />
                  </p>
                )
              )}

              {item.kind === "forward" && item.orig && (
                <ForwardedOrigEmbed item={item.orig} />
              )}
              {item.kind === "forward" && !item.orig && (
                <p className="text-sm text-muted-foreground">源动态已删除</p>
              )}

              {images.length > 0 && (
                <div className="space-y-2">
                  <button
                    type="button"
                    className="block w-full overflow-hidden rounded-xl bg-secondary/30"
                    onClick={() => setPreviewIndex(0)}
                  >
                    <BiliImage
                      src={images[0]}
                      alt={item.title || ""}
                      className="max-h-[520px] w-full object-contain"
                    />
                  </button>
                  {images.length > 1 && (
                    <div className="grid grid-cols-3 gap-2">
                      {images.slice(1).map((src, index) => (
                        <button
                          key={`${src}-${index}`}
                          type="button"
                          onClick={() => setPreviewIndex(index + 1)}
                          className="overflow-hidden rounded-lg"
                        >
                          <BiliImage
                            src={src}
                            alt=""
                            className="aspect-[4/3] w-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {item.hasLottery ? (
                <LotteryDetailCard id={item.id} />
              ) : item.lottery?.businessId ? (
                <LotteryDetailCard
                  id={item.lottery.businessId}
                  type={item.lottery.businessType}
                />
              ) : null}
              <DynamicAttachCards item={item} voteMode="detail" />

              <DynamicMetaLine item={item} />

              <div className="border-t border-border pt-5">
                <DynamicInteractionTabs
                  key={item.id}
                  id={item.id}
                  reply={item.stats?.reply ?? 0}
                  forward={item.stats?.forward ?? 0}
                  like={likeCount}
                >
                <DynamicCommentSection
                  oid={commentOid}
                  type={commentType}
                  replyCount={item.stats?.reply ?? 0}
                  ownerMid={item.authorMid}
                  focusRpid={focusRpid}
                  focusRoot={focusRoot}
                />
                </DynamicInteractionTabs>
              </div>
            </div>

            <aside className="sticky top-4 hidden h-fit w-14 shrink-0 flex-col items-center gap-4 self-start rounded-full border border-border/70 bg-card/90 px-2 py-4 shadow-sm lg:flex">
              {tip && (
                <span className="absolute -left-24 top-2 rounded-full bg-black/80 px-2 py-1 text-[11px] text-white">
                  {tip}
                </span>
              )}
              <button
                type="button"
                onClick={() => void handleLike()}
                disabled={liking}
                className={cn(
                  "flex flex-col items-center gap-1 text-xs transition-colors",
                  liked
                    ? "text-pink-400"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary/60">
                  <ThumbsUp
                    className={cn("h-4 w-4", liked && "fill-current")}
                  />
                </span>
                {formatCount(likeCount)}
              </button>
              <button
                type="button"
                onClick={() => void handleShare()}
                className="flex flex-col items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary/60">
                  <Share2 className="h-4 w-4" />
                </span>
                {formatCount(item.stats?.forward ?? 0)}
              </button>
              <RepostDialog
                open={repostOpen}
                dynId={item.id}
                preview={item.text}
                onClose={() => setRepostOpen(false)}
              />
              <button
                type="button"
                onClick={() => void handleFavorite()}
                disabled={favoriting}
                className={cn(
                  "flex flex-col items-center gap-1 text-xs transition-colors",
                  favorited
                    ? "text-amber-400"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary/60">
                  <Star
                    className={cn("h-4 w-4", favorited && "fill-current")}
                  />
                </span>
                {formatCount(favCount)}
              </button>
              <div className="flex flex-col items-center gap-1 text-xs text-muted-foreground">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary/60">
                  <MessageCircle className="h-4 w-4" />
                </span>
                {formatCount(item.stats?.reply ?? 0)}
              </div>
            </aside>
          </div>
        )}
      </div>

      {item && (
        <ImageLightbox
          images={images}
          index={previewIndex ?? 0}
          open={previewIndex != null}
          onClose={() => setPreviewIndex(null)}
          onIndexChange={setPreviewIndex}
        />
      )}
    </div>
  );
}
