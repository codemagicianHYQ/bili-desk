import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { formatDisplayedError } from "@/lib/ipc-error";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import type { ArticleDetail } from "@shared/types";
import { DynamicCommentSection } from "@/features/dynamics/DynamicCommentSection";
import { BiliImage } from "@/components/ui/bili-image";
import { ArticleCollectionCard } from "@/components/extras/MediaExtras";
import { PageBackHeader } from "@/components/layout/PageBackHeader";
import { ErrorState } from "@/components/ui/content-unavailable";
import { sanitizeArticleHtml } from "@/lib/sanitize-article-html";
import { openBiliHref } from "@/lib/open-bili-href";
import { cn, formatCount, formatPubdate } from "@/lib/utils";
import { Coins, Loader2, MessageCircle, Share2, Star, ThumbsUp } from "lucide-react";

const ARTICLE_COMMENT_TYPE = 12;

function formatPubTime(ts: number): string {
  if (!ts) return "";
  return formatPubdate(ts);
}

export function ArticleDetailPage() {
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const focusRpid = Number(searchParams.get("rpid")) || 0;
  const focusRoot = Number(searchParams.get("root")) || 0;
  const cvid = Number(id);
  const [article, setArticle] = useState<ArticleDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [liking, setLiking] = useState(false);
  const [coined, setCoined] = useState(false);
  const [coinCount, setCoinCount] = useState(0);
  const [coining, setCoining] = useState(false);
  const [favorited, setFavorited] = useState(false);
  const [favCount, setFavCount] = useState(0);
  const [favoriting, setFavoriting] = useState(false);
  const [tip, setTip] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    setArticle(null);

    if (!Number.isFinite(cvid) || cvid <= 0) {
      setError("专栏 ID 无效");
      setLoading(false);
      return;
    }
    if (typeof window.biliDesk.bili.getArticle !== "function") {
      setError("专栏服务未就绪，请完全重启应用后再试");
      setLoading(false);
      return;
    }

    void window.biliDesk.bili
      .getArticle(cvid)
      .then((detail) => {
        if (cancelled) return;
        if (!detail.content?.trim() && detail.dynId) {
          navigate(`/dynamic/${detail.dynId}`, { replace: true });
          return;
        }
        setArticle(detail);
        setLiked(Boolean(detail.liked));
        setLikeCount(detail.like);
        setCoined(Boolean(detail.coined));
        setCoinCount(detail.coin);
        setFavorited(Boolean(detail.favorited));
        setFavCount(detail.favorite);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(formatDisplayedError(err, undefined, "加载专栏失败"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [cvid, navigate]);

  const html = useMemo(
    () => (article?.content ? sanitizeArticleHtml(article.content) : ""),
    [article?.content],
  );

  const showTip = (message: string) => {
    setTip(message);
    window.setTimeout(() => setTip(""), 1800);
  };

  const handleLike = async () => {
    if (!article || liking) return;
    const next = !liked;
    setLiking(true);
    try {
      await window.biliDesk.bili.likeArticle(article.id, next);
      setLiked(next);
      setLikeCount((prev) => Math.max(0, prev + (next ? 1 : -1)));
    } catch (err) {
      showTip(formatDisplayedError(err, undefined, "点赞失败"));
    } finally {
      setLiking(false);
    }
  };

  const handleCoin = async () => {
    if (!article || coining || coined) return;
    setCoining(true);
    try {
      await window.biliDesk.bili.coinArticle(article.id, article.mid, 1);
      setCoined(true);
      setCoinCount((prev) => prev + 1);
      showTip("已投币");
    } catch (err) {
      showTip(formatDisplayedError(err, undefined, "投币失败"));
    } finally {
      setCoining(false);
    }
  };

  const handleFavorite = async () => {
    if (!article || favoriting) return;
    const next = !favorited;
    setFavoriting(true);
    try {
      await window.biliDesk.bili.favoriteArticle(article.id, next);
      setFavorited(next);
      setFavCount((prev) => Math.max(0, prev + (next ? 1 : -1)));
    } catch (err) {
      showTip(formatDisplayedError(err, undefined, "收藏失败"));
    } finally {
      setFavoriting(false);
    }
  };

  const handleShare = async () => {
    if (!article) return;
    try {
      await navigator.clipboard.writeText(
        `https://www.bilibili.com/read/cv${article.id}`,
      );
      showTip("链接已复制");
    } catch {
      showTip("复制失败");
    }
  };

  const handleContentClick = async (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    const anchor = target?.closest("a");
    if (!anchor) return;
    const href = anchor.getAttribute("href");
    if (!href) return;
    event.preventDefault();
    event.stopPropagation();
    await openBiliHref(href, navigate);
  };

  return (
    <div className="flex h-full flex-col">
      <PageBackHeader fallback="/" label="返回" />
      <div className="scrollbar-overlay min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            加载专栏中...
          </div>
        ) : error ? (
          <ErrorState
            error={error}
            hint="article"
            fallback="专栏加载失败，请稍后重试。"
            className="min-h-[50vh]"
          />
        ) : !article ? (
          <p className="px-6 py-16 text-center text-sm text-muted-foreground">
            专栏不存在
          </p>
        ) : (
          <div className="m-detail mx-auto flex max-w-3xl gap-6 px-6 py-6">
            <div className="min-w-0 flex-1 space-y-5">
              {article.banner && (
                <BiliImage
                  src={article.banner}
                  alt=""
                  className="max-h-[360px] w-full rounded-xl object-cover"
                />
              )}

              <h1 className="text-2xl font-semibold leading-snug">
                {article.title}
              </h1>

              <div className="flex items-center gap-3">
                {article.authorFace ? (
                  <BiliImage
                    src={article.authorFace}
                    alt={article.author}
                    className="h-11 w-11 rounded-full object-cover"
                  />
                ) : (
                  <div className="h-11 w-11 rounded-full bg-secondary" />
                )}
                <div className="min-w-0">
                  {article.mid ? (
                    <Link
                      to={`/up/${article.mid}`}
                      className="truncate text-[15px] font-medium text-sky-400 hover:underline"
                    >
                      {article.author || "用户"}
                    </Link>
                  ) : (
                    <p className="truncate text-[15px] font-medium">
                      {article.author || "用户"}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {formatPubTime(article.pubTime)}
                    {article.categoryName ? ` · ${article.categoryName}` : ""}
                    {article.words > 0
                      ? ` · ${article.words.toLocaleString()} 字`
                      : ""}
                    {article.view > 0
                      ? ` · ${formatCount(article.view)} 阅读`
                      : ""}
                  </p>
                </div>
              </div>

              {html ? (
                <div
                  className="article-body"
                  onClick={(event) => void handleContentClick(event)}
                  dangerouslySetInnerHTML={{ __html: html }}
                />
              ) : (
                <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-muted-foreground">
                  {article.summary || "这篇专栏没有正文内容"}
                </p>
              )}

              {article.collectionId ? (
                <ArticleCollectionCard
                  id={article.collectionId}
                  current={article.id}
                />
              ) : null}

              <div className="border-t border-border pt-5">
                <DynamicCommentSection
                  oid={String(article.id)}
                  type={ARTICLE_COMMENT_TYPE}
                  replyCount={article.reply}
                  ownerMid={article.mid}
                  focusRpid={focusRpid}
                  focusRoot={focusRoot}
                />
              </div>
            </div>

            <aside className="m-actionbar sticky top-4 hidden h-fit w-14 shrink-0 flex-col items-center gap-4 self-start rounded-full border border-border/70 bg-card/90 px-2 py-4 shadow-sm lg:flex">
              {tip && (
                <span className="m-actionbar-tip absolute -left-24 top-2 rounded-full bg-black/80 px-2 py-1 text-[11px] text-white">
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
                onClick={() => void handleCoin()}
                disabled={coining || coined}
                className={cn(
                  "flex flex-col items-center gap-1 text-xs transition-colors",
                  coined
                    ? "text-amber-400"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary/60">
                  <Coins className="h-4 w-4" />
                </span>
                {formatCount(coinCount)}
              </button>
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
                  <Star className={cn("h-4 w-4", favorited && "fill-current")} />
                </span>
                {formatCount(favCount)}
              </button>
              <button
                type="button"
                onClick={() => void handleShare()}
                className="flex flex-col items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary/60">
                  <Share2 className="h-4 w-4" />
                </span>
                {formatCount(article.share)}
              </button>
              <div className="flex flex-col items-center gap-1 text-xs text-muted-foreground">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary/60">
                  <MessageCircle className="h-4 w-4" />
                </span>
                {formatCount(article.reply)}
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
