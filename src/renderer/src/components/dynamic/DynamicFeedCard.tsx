import { useRef, useState, type MouseEvent } from "react";
import { formatDisplayedError } from "@/lib/ipc-error";
import { Link, useNavigate } from "react-router-dom";
import type { SpaceDynamicItem } from "@shared/types";
import { BiliImage } from "@/components/ui/bili-image";
import {
  ChargeCoverBadge,
  useCoverChargeBadge,
} from "@/components/video/charge-badge";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import { BiliEmoteText } from "@/components/comment/BiliEmoteText";
import { UserHoverCard } from "@/components/user/UserHoverCard";
import { cn, formatCount, formatDuration } from "@/lib/utils";
import { parseBiliAppPath } from "@shared/utils/bili-app-link";
import {
  ExternalLink,
  Lock,
  MessageCircle,
  MoreHorizontal,
  Radio,
  Share2,
  ThumbsUp,
  Zap,
} from "lucide-react";
import { openBiliHref } from "@/lib/open-bili-href";
import { DynamicMoreSheet } from "@/components/dynamic/DynamicMoreSheet";
import { DynamicAttachCards } from "@/components/dynamic/DynamicAttachCards";
import { LotteryTag } from "@/components/dynamic/LotteryFilter";
import { RepostDialog } from "@/components/dynamic/RepostDialog";
import { useAppStore } from "@/stores/app-store";

function DynamicActionBar({
  item,
  onOpenDetail,
  onLikedChange,
}: {
  item: SpaceDynamicItem;
  onOpenDetail: () => void;
  onLikedChange?: (liked: boolean, likeCount: number) => void;
}) {
  const [liked, setLiked] = useState(Boolean(item.liked));
  const [likeCount, setLikeCount] = useState(item.stats?.like ?? 0);
  const [liking, setLiking] = useState(false);
  const [tip, setTip] = useState("");
  const [repostOpen, setRepostOpen] = useState(false);
  const reply = item.stats?.reply ?? 0;
  const forward = item.stats?.forward ?? 0;

  const showTip = (message: string) => {
    setTip(message);
    window.setTimeout(() => setTip(""), 1800);
  };

  const handleForward = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setRepostOpen(true);
  };

  const handleComment = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onOpenDetail();
  };

  const handleLike = async (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (liking) return;
    const next = !liked;
    setLiking(true);
    try {
      await window.biliDesk.bili.likeDynamic(item.id, next);
      const nextCount = Math.max(0, likeCount + (next ? 1 : -1));
      setLiked(next);
      setLikeCount(nextCount);
      onLikedChange?.(next, nextCount);
    } catch (err) {
      showTip(formatDisplayedError(err, undefined, "点赞失败"));
    } finally {
      setLiking(false);
    }
  };

  return (
    <div className="relative grid grid-cols-3 border-t border-border/60">
      {tip && (
        <span className="pointer-events-none absolute -top-8 left-1/2 z-10 -translate-x-1/2 rounded-full bg-black/80 px-2.5 py-1 text-xs text-white">
          {tip}
        </span>
      )}
      <button
        type="button"
        onClick={handleForward}
        className="flex items-center justify-center gap-1.5 py-3 text-sm text-muted-foreground transition-colors hover:bg-secondary/40 hover:text-foreground"
      >
        <Share2 className="h-4 w-4" />
        {forward > 0 ? formatCount(forward) : "转发"}
      </button>
      <button
        type="button"
        onClick={handleComment}
        className="flex items-center justify-center gap-1.5 py-3 text-sm text-muted-foreground transition-colors hover:bg-secondary/40 hover:text-foreground"
      >
        <MessageCircle className="h-4 w-4" />
        {reply > 0 ? formatCount(reply) : "评论"}
      </button>
      <button
        type="button"
        onClick={handleLike}
        disabled={liking}
        className={cn(
          "flex items-center justify-center gap-1.5 py-3 text-sm transition-colors hover:bg-secondary/40",
          liked
            ? "text-pink-400 hover:text-pink-300"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <ThumbsUp className={cn("h-4 w-4", liked && "fill-current")} />
        {likeCount > 0 ? formatCount(likeCount) : "点赞"}
      </button>
      <RepostDialog
        open={repostOpen}
        dynId={item.id}
        preview={item.text}
        onClose={() => setRepostOpen(false)}
      />
    </div>
  );
}

function VideoDynamicBody({ item }: { item: SpaceDynamicItem }) {
  const knownCharge =
    item.exclusiveTag && /充电|专属/.test(item.exclusiveTag)
      ? item.exclusiveTag
      : undefined;
  const chargeBadge = useCoverChargeBadge(item.bvid, knownCharge);
  const content = (
    <div className="flex gap-3 rounded-lg bg-secondary/50 p-3 transition-colors hover:bg-secondary/80">
      <div className="relative shrink-0 overflow-hidden rounded-md">
        {item.cover ? (
          <BiliImage
            src={item.cover}
            alt={item.title ?? ""}
            className="h-[86px] w-[136px] object-cover"
          />
        ) : (
          <div className="h-[86px] w-[136px] bg-secondary" />
        )}
        <ChargeCoverBadge
          label={chargeBadge}
          className="right-1 top-1 px-1 py-px text-[10px]"
        />
        {item.duration != null && item.duration > 0 && (
          <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 py-0.5 text-[11px] text-white">
            {formatDuration(item.duration)}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
        <p className="line-clamp-2 text-sm leading-snug">{item.title}</p>
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          {item.stats?.view != null && item.stats.view > 0 && (
            <span>{formatCount(item.stats.view)} 播放</span>
          )}
          {item.stats?.danmaku != null && item.stats.danmaku > 0 && (
            <span>{formatCount(item.stats.danmaku)} 弹幕</span>
          )}
        </div>
      </div>
    </div>
  );

  if (item.bvid) {
    return (
      <Link to={`/video/${item.bvid}`} onClick={(e) => e.stopPropagation()}>
        {content}
      </Link>
    );
  }
  return content;
}

function LiveDynamicBody({ item }: { item: SpaceDynamicItem }) {
  const to = item.liveRoomId ? `/live/${item.liveRoomId}` : null;
  const external =
    item.liveUrl ||
    (item.liveRoomId ? `https://live.bilibili.com/${item.liveRoomId}` : "");

  const content = (
    <div className="overflow-hidden rounded-lg bg-secondary/50 transition-colors hover:bg-secondary/80">
      <div className="relative">
        {item.cover ? (
          <BiliImage
            src={item.cover}
            alt={item.title ?? ""}
            className="aspect-video w-full object-cover"
          />
        ) : (
          <div className="aspect-video w-full bg-secondary" />
        )}
        <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded bg-red-500/90 px-1.5 py-0.5 text-[11px] font-medium text-white">
          <Radio className="h-3 w-3" />
          直播中
        </span>
      </div>
      <div className="space-y-1 p-3">
        <p className="line-clamp-2 text-sm font-medium">{item.title}</p>
        {item.text && (
          <p className="text-xs text-muted-foreground">
            <BiliEmoteText
              text={item.text}
              mentions={item.mentions}
              emotes={item.emotes}
            />
          </p>
        )}
      </div>
    </div>
  );

  if (to) {
    return (
      <Link to={to} onClick={(e) => e.stopPropagation()}>
        {content}
      </Link>
    );
  }
  const appPath = external ? parseBiliAppPath(external) : null;
  if (appPath) {
    return (
      <Link to={appPath} onClick={(e) => e.stopPropagation()}>
        {content}
      </Link>
    );
  }
  if (!external) return content;
  return (
    <a
      href={external}
      target="_blank"
      rel="noreferrer"
      className="block"
      onClick={(e) => e.stopPropagation()}
    >
      {content}
    </a>
  );
}

export function ExclusiveTag({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center gap-0.5 rounded border border-[#fb7299]/45 bg-[#fb7299]/10 px-1 py-px text-[11px] leading-4 text-[#fb7299]">
      <Zap className="h-3 w-3 fill-current" />
      {text}
    </span>
  );
}

export function DynamicMetaLine({ item }: { item: SpaceDynamicItem }) {
  const location = item.ipLocation?.trim();
  const cvId = item.cvId;
  if (!location && !cvId) return null;

  return (
    <p className="text-xs text-muted-foreground">
      {location ? <span>IP属地：{location}</span> : null}
      {location && cvId ? <span> · </span> : null}
      {cvId ? (
        <Link
          to={`/article/${cvId}`}
          onClick={(event) => event.stopPropagation()}
          className="hover:text-[#00AEEC] hover:underline"
        >
          cv{cvId}
        </Link>
      ) : null}
    </p>
  );
}

export function UpowerExclusiveCard({ item }: { item: SpaceDynamicItem }) {
  const navigate = useNavigate();
  const title = item.title?.trim() || "充电专属动态";
  const hint =
    item.text?.trim() && item.text !== "动态"
      ? item.text
      : "加入当前 UP 主的充电即可解锁观看";
  const button = item.chargeButton?.trim() || "去充电";

  const openCharge = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (item.chargeUrl) {
      void openBiliHref(item.chargeUrl, navigate);
      return;
    }
    if (item.authorMid) navigate(`/up/${item.authorMid}`);
  };

  return (
    <div className="flex items-center gap-3 rounded-xl border border-[#fb7299]/35 bg-gradient-to-r from-[#fb7299]/12 via-[#fb7299]/5 to-transparent px-3 py-3">
      <div className="relative h-11 w-11 shrink-0">
        {item.cover ? (
          <BiliImage
            src={item.cover}
            alt=""
            className="h-11 w-11 rounded-full object-cover"
          />
        ) : (
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#fb7299] text-white">
            <Zap className="h-5 w-5 fill-current" />
          </div>
        )}
        <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-white text-[#fb7299] shadow-sm ring-1 ring-[#fb7299]/30">
          <Lock className="h-2.5 w-2.5" />
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{title}</p>
        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
          {hint}
        </p>
      </div>
      <button
        type="button"
        onClick={openCharge}
        className="shrink-0 rounded-lg bg-[#fb7299] px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
      >
        {button}
      </button>
    </div>
  );
}

export function ImageGrid({
  images,
  layout = "grid",
}: {
  images: string[];
  layout?: "grid" | "stack";
}) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  if (images.length === 0) return null;

  const open = (index: number, event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setLightboxIndex(index);
  };

  if (layout === "stack" && images.length > 1) {
    return (
      <>
        <div className="space-y-2">
          <button
            type="button"
            className="block w-full overflow-hidden rounded-lg text-left"
            onClick={(event) => open(0, event)}
          >
            <BiliImage
              src={images[0]}
              alt=""
              className="max-h-[480px] w-full object-contain"
            />
          </button>
          <div className="grid grid-cols-3 gap-1.5">
            {images.slice(1).map((src, index) => (
              <button
                key={`${src}-${index + 1}`}
                type="button"
                className="overflow-hidden rounded-md"
                onClick={(event) => open(index + 1, event)}
              >
                <BiliImage
                  src={src}
                  alt=""
                  className="aspect-[4/3] w-full object-cover transition-opacity hover:opacity-90"
                />
              </button>
            ))}
          </div>
        </div>
        <ImageLightbox
          images={images}
          index={lightboxIndex ?? 0}
          open={lightboxIndex != null}
          onClose={() => setLightboxIndex(null)}
          onIndexChange={setLightboxIndex}
        />
      </>
    );
  }

  if (images.length === 1) {
    return (
      <>
        <button
          type="button"
          className="block max-w-full text-left"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setLightboxIndex(0);
          }}
        >
          <BiliImage
            src={images[0]}
            alt=""
            className="max-h-[480px] w-auto max-w-full rounded-lg object-contain"
          />
        </button>
        <ImageLightbox
          images={images}
          index={0}
          open={lightboxIndex != null}
          onClose={() => setLightboxIndex(null)}
        />
      </>
    );
  }

  const shown = images.slice(0, 9);
  return (
    <>
      <div
        className={cn(
          "grid gap-1.5",
          shown.length === 2 || shown.length === 4
            ? "grid-cols-2"
            : "grid-cols-3",
        )}
      >
        {shown.map((src, index) => (
          <button
            key={`${src}-${index}`}
            type="button"
            className="overflow-hidden rounded-md"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setLightboxIndex(index);
            }}
          >
            <BiliImage
              src={src}
              alt=""
              className="aspect-square w-full object-cover transition-opacity hover:opacity-90"
            />
          </button>
        ))}
      </div>
      <ImageLightbox
        images={shown}
        index={lightboxIndex ?? 0}
        open={lightboxIndex != null}
        onClose={() => setLightboxIndex(null)}
        onIndexChange={setLightboxIndex}
      />
    </>
  );
}

function openDynamicTarget(
  item: SpaceDynamicItem,
  navigate: ReturnType<typeof useNavigate>,
) {
  if (item.bvid) {
    navigate(`/video/${item.bvid}`);
    return;
  }
  if (item.liveRoomId) {
    navigate(`/live/${item.liveRoomId}`);
    return;
  }
  if (
    item.kind === "article" &&
    item.commentType === 12 &&
    item.commentId &&
    /^\d+$/.test(item.commentId)
  ) {
    navigate(`/article/${item.commentId}`);
    return;
  }
  if (
    item.id &&
    item.id !== "0" &&
    (item.kind === "opus" ||
      item.kind === "text" ||
      item.kind === "draw" ||
      item.kind === "forward" ||
      item.kind === "article" ||
      item.kind === "upower")
  ) {
    navigate(`/dynamic/${item.id}`);
  }
}

function dynamicImages(item: SpaceDynamicItem): string[] {
  if (item.images?.length) return item.images;
  if (item.cover) return [item.cover];
  return [];
}

function DynamicCardBody({
  item,
  depth = 0,
  imageLayout,
}: {
  item: SpaceDynamicItem;
  depth?: number;
  imageLayout?: "grid" | "stack";
}) {
  const images = dynamicImages(item);

  if (item.kind === "video") {
    return (
      <>
        {item.text && (
          <p className="text-sm text-muted-foreground">
            <BiliEmoteText
              text={item.text}
              mentions={item.mentions}
              emotes={item.emotes}
            />
          </p>
        )}
        <VideoDynamicBody item={item} />
        <DynamicAttachCards item={item} voteMode="compact" />
        <DynamicMetaLine item={item} />
      </>
    );
  }

  if (item.kind === "live") {
    return <LiveDynamicBody item={item} />;
  }

  if (item.kind === "upower") {
    return <UpowerExclusiveCard item={item} />;
  }

  return (
    <>
      {item.title && (
        <h3 className="text-[17px] font-semibold leading-snug text-foreground">
          {item.title}
        </h3>
      )}
      {item.text && (
        <p className="text-sm leading-relaxed">
          <BiliEmoteText
            text={item.text}
            mentions={item.mentions}
            emotes={item.emotes}
          />
        </p>
      )}
      {(item.kind === "draw" ||
        item.kind === "opus" ||
        item.kind === "text" ||
        item.kind === "article") && (
        <ImageGrid
          images={images}
          layout={imageLayout ?? (item.kind === "draw" ? "grid" : "stack")}
        />
      )}
      <DynamicAttachCards item={item} voteMode="compact" />
      <DynamicMetaLine item={item} />
      {item.kind === "forward" && item.orig && depth < 2 && (
        <ForwardedOrigEmbed
          item={item.orig}
          depth={depth + 1}
          imageLayout={imageLayout}
        />
      )}
      {item.kind === "forward" && !item.orig && (
        <p className="text-sm text-muted-foreground">源动态已删除</p>
      )}
    </>
  );
}

function atLabel(name?: string): string {
  const text = (name || "用户").trim() || "用户";
  return text.startsWith("@") ? text : `@${text}`;
}

export function ForwardedOrigEmbed({
  item,
  depth = 0,
  imageLayout,
}: {
  item: SpaceDynamicItem;
  depth?: number;
  imageLayout?: "grid" | "stack";
}) {
  const navigate = useNavigate();
  const deleted = !item.id || item.id === "0" || item.text === "源动态已删除";

  return (
    <div
      className="space-y-2 rounded-lg border border-border/70 bg-secondary/45 p-3"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!deleted) openDynamicTarget(item, navigate);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          if (!deleted) openDynamicTarget(item, navigate);
        }
      }}
      role={deleted ? undefined : "link"}
      tabIndex={deleted ? undefined : 0}
    >
      {(item.authorName || item.authorMid) && (
        <div className="flex items-center gap-2">
          {item.authorFace ? (
            <BiliImage
              src={item.authorFace}
              alt={item.authorName || ""}
              className="h-6 w-6 rounded-full object-cover"
            />
          ) : null}
          {item.authorMid ? (
            <Link
              to={`/up/${item.authorMid}`}
              onClick={(event) => event.stopPropagation()}
              className="truncate text-sm font-medium text-sky-400 hover:underline"
            >
              {atLabel(item.authorName)}
            </Link>
          ) : (
            <p className="truncate text-sm font-medium text-sky-400">
              {atLabel(item.authorName)}
            </p>
          )}
        </div>
      )}
      <DynamicCardBody item={item} depth={depth} imageLayout={imageLayout} />
    </div>
  );
}

export function DynamicFeedCard({
  item,
  fallbackName = "用户",
  fallbackFace = "",
  onRemoved,
  onUnfollowed,
  showLotteryTag = false,
}: {
  item: SpaceDynamicItem;
  showLotteryTag?: boolean;
  fallbackName?: string;
  fallbackFace?: string;
  onRemoved?: (id: string) => void;
  onUnfollowed?: (mid: number) => void;
}) {
  const navigate = useNavigate();
  const myMid = useAppStore((state) => state.user?.mid ?? 0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuTip, setMenuTip] = useState("");
  const menuAnchorRef = useRef<HTMLButtonElement>(null);
  const authorName = item.authorName || fallbackName;
  const authorFace = item.authorFace || fallbackFace;
  const canOpenDetail =
    item.kind === "opus" ||
    item.kind === "text" ||
    item.kind === "draw" ||
    item.kind === "forward" ||
    item.kind === "article" ||
    item.kind === "upower";

  const openDetail = () => {
    openDynamicTarget(item, navigate);
  };

  const isOwn = myMid > 0 && item.authorMid === myMid;

  const showMenuTip = (message: string) => {
    setMenuTip(message);
    window.setTimeout(() => setMenuTip(""), 1800);
  };

  const authorLink = item.authorMid ? (
    <UserHoverCard mid={item.authorMid} name={authorName} face={authorFace}>
      <Link
        to={`/up/${item.authorMid}`}
        className="truncate text-[15px] font-medium text-sky-400 hover:underline"
      >
        {authorName}
      </Link>
    </UserHoverCard>
  ) : (
    <p className="truncate text-[15px] font-medium">{authorName}</p>
  );

  const authorBlock = (
    <div className="relative flex items-start gap-3 px-5 pb-1 pt-5">
      {menuTip && (
        <span className="pointer-events-none absolute left-1/2 top-2 z-10 -translate-x-1/2 rounded-full bg-black/80 px-2.5 py-1 text-xs text-white">
          {menuTip}
        </span>
      )}
      {item.authorMid ? (
        <UserHoverCard
          mid={item.authorMid}
          name={authorName}
          face={authorFace}
          className="shrink-0"
        >
          <Link to={`/up/${item.authorMid}`} className="block">
            {authorFace ? (
              <BiliImage
                src={authorFace}
                alt={authorName}
                className="h-11 w-11 rounded-full object-cover ring-1 ring-border"
              />
            ) : (
              <div className="h-11 w-11 rounded-full bg-secondary" />
            )}
          </Link>
        </UserHoverCard>
      ) : authorFace ? (
        <BiliImage
          src={authorFace}
          alt={authorName}
          className="h-11 w-11 shrink-0 rounded-full object-cover ring-1 ring-border"
        />
      ) : (
        <div className="h-11 w-11 shrink-0 rounded-full bg-secondary" />
      )}
      <div className="min-w-0 flex-1 pt-0.5">
        {authorLink}
        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {item.pubTimeLabel && <span>{item.pubTimeLabel}</span>}
          {!item.exclusiveTag && item.pubAction && (
            <span>· {item.pubAction}</span>
          )}
          {item.ipLocation ? <span>· IP属地：{item.ipLocation}</span> : null}
          {item.cvId ? (
            <Link
              to={`/article/${item.cvId}`}
              onClick={(event) => event.stopPropagation()}
              className="hover:text-[#00AEEC] hover:underline"
            >
              · cv{item.cvId}
            </Link>
          ) : null}
          {item.exclusiveTag && <ExclusiveTag text={item.exclusiveTag} />}
          {showLotteryTag && <LotteryTag item={item} />}
        </p>
      </div>
      <div className="ml-1 flex shrink-0 items-center gap-1 pt-0.5">
        {item.kind === "live" && !item.liveRoomId && item.liveUrl && (
          <ExternalLink className="h-4 w-4 text-muted-foreground" />
        )}
        <button
          ref={menuAnchorRef}
          type="button"
          aria-label="动态设置"
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setMenuOpen(true);
          }}
        >
          <MoreHorizontal className="h-5 w-5" />
        </button>
      </div>
    </div>
  );

  return (
    <article className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      {authorBlock}

      <div
        className={cn("space-y-3 px-5 py-3", canOpenDetail && "cursor-pointer")}
        onClick={canOpenDetail ? openDetail : undefined}
        onKeyDown={
          canOpenDetail
            ? (event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  openDetail();
                }
              }
            : undefined
        }
        role={canOpenDetail ? "link" : undefined}
        tabIndex={canOpenDetail ? 0 : undefined}
      >
        <DynamicCardBody item={item} />
      </div>

      <DynamicActionBar item={item} onOpenDetail={openDetail} />
      <DynamicMoreSheet
        open={menuOpen}
        anchorRef={menuAnchorRef}
        item={item}
        isOwn={isOwn}
        authorName={authorName}
        onClose={() => setMenuOpen(false)}
        onTip={showMenuTip}
        onRemoved={onRemoved}
        onUnfollowed={onUnfollowed}
      />
    </article>
  );
}
