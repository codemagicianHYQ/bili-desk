import { Link } from "react-router-dom";
import { Play } from "lucide-react";
import { isPhoneWidth } from "@/lib/platform";
import type { RecommendDislikeReason, VideoItem } from "@shared/types";
import { cn, formatCount, formatDuration, formatPubdate } from "@/lib/utils";
import { BiliImage } from "@/components/ui/bili-image";
import { Badge } from "@/components/ui/badge";
import {
  ChargeCoverBadge,
  useCoverChargeBadge,
} from "@/components/video/charge-badge";
import { WatchLaterButton } from "@/components/video/WatchLaterButton";
import { RecommendDislikeMenu } from "@/components/video/RecommendDislikeMenu";

interface VideoCardProps {
  video: VideoItem;
  className?: string;
  /** owner: UP 主 + 播放量；stats: 发布时间 + 播放量（用于自己的投稿） */
  meta?: "owner" | "stats";
  /** 在 UP 主名旁显示「已关注」标签 */
  showFollowedBadge?: boolean;
  /** 禁用跳转（编辑多选等场景） */
  interactive?: boolean;
  /** 隐藏稍后再看快捷按钮 */
  hideWatchLater?: boolean;
  /** 0–100，贴在封面底部，和历史记录页一致 */
  progressPercent?: number;
  /** 封面左下角进度文案，例如「看到 0:14」 */
  progressLabel?: string;
  onCardClick?: () => void;
  /** 首页推荐：右下角「不感兴趣」菜单 */
  onDislike?: (reason: RecommendDislikeReason) => void;
}

export function VideoCard({
  video,
  className,
  meta = "owner",
  showFollowedBadge = false,
  interactive = true,
  hideWatchLater = false,
  progressPercent = 0,
  progressLabel,
  onCardClick,
  onDislike,
}: VideoCardProps) {
  const showProgress = progressPercent > 0;
  const chargeBadge = useCoverChargeBadge(video.bvid, video.chargeBadge);
  const content = (
    <>
      <div className="relative aspect-video bg-muted">
        <div className="absolute inset-0 overflow-hidden rounded-[inherit]">
          <BiliImage
            src={video.cover}
            alt={video.title}
            variant="cover"
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
          />
          {interactive && (
            <div className="m-hover-only absolute inset-0 z-[1] flex items-center justify-center bg-black/0 opacity-0 transition-opacity group-hover:bg-black/20 group-hover:opacity-100">
              <Play className="h-10 w-10 fill-white text-white" />
            </div>
          )}
          {progressLabel && (
            <span className="absolute bottom-2 left-2 z-[1] rounded bg-black/70 px-1.5 py-0.5 text-xs text-white">
              {progressLabel}
            </span>
          )}
          <ChargeCoverBadge label={chargeBadge} />
          <span className="absolute bottom-2 right-2 z-[1] rounded bg-black/70 px-1.5 py-0.5 text-xs text-white">
            {formatDuration(video.duration)}
          </span>
          {video.selfOnly ? (
            <span className="absolute left-2 top-2 z-[1] rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
              仅自己可见
            </span>
          ) : null}
          {showProgress && (
            <div className="absolute inset-x-0 bottom-0 z-[2] h-0.5 bg-black/35">
              <div
                className="h-full bg-primary"
                style={{ width: `${Math.min(100, progressPercent)}%` }}
              />
            </div>
          )}
        </div>
        {!hideWatchLater && (
          <WatchLaterButton
            aid={video.aid}
            bvid={video.bvid}
            video={video}
            className={chargeBadge ? "top-9" : undefined}
          />
        )}
      </div>
      <div className="m-card-body flex flex-1 flex-col gap-2 p-3">
        <h3 className="line-clamp-2 min-h-[2.5rem] text-sm font-medium leading-snug">
          {video.title}
        </h3>
        <div className="m-card-meta mt-auto flex items-center justify-between gap-2 text-xs text-muted-foreground">
          {meta === "stats" ? (
            <span>{formatPubdate(video.pubdate) || "—"}</span>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
              <span
                className={cn(
                  "min-w-0 flex-1 truncate",
                  showFollowedBadge && "font-medium text-primary",
                )}
                title={showFollowedBadge ? `${video.owner.name} · 已关注` : video.owner.name}
              >
                {video.owner.name}
              </span>
              {showFollowedBadge && !isPhoneWidth() && (
                <Badge
                  variant="default"
                  className="shrink-0 px-1.5 py-0 text-[10px] leading-4"
                >
                  已关注
                </Badge>
              )}
              {video.pubdate > 0 && (
                <>
                  <span className="m-card-date shrink-0 text-muted-foreground/50">
                    ·
                  </span>
                  <span className="m-card-date shrink-0">
                    {formatPubdate(video.pubdate)}
                  </span>
                </>
              )}
            </div>
          )}
          <span className="shrink-0">{formatCount(video.play)} 播放</span>
          {onDislike && (
            <RecommendDislikeMenu video={video} onDislike={onDislike} />
          )}
        </div>
      </div>
    </>
  );

  const cardClassName = cn(
    "group flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card transition-all duration-200",
    interactive && "hover:-translate-y-0.5 hover:shadow-lg",
    !interactive && onCardClick && "cursor-pointer",
    className,
  );

  if (!interactive) {
    return (
      <div
        role={onCardClick ? "button" : undefined}
        tabIndex={onCardClick ? 0 : undefined}
        onClick={onCardClick}
        onKeyDown={
          onCardClick
            ? (event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onCardClick();
                }
              }
            : undefined
        }
        className={cardClassName}
      >
        {content}
      </div>
    );
  }

  return (
    <Link to={`/video/${video.bvid}`} className={cardClassName}>
      {content}
    </Link>
  );
}
