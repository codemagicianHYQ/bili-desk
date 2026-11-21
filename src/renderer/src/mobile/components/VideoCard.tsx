import { useNavigate } from "react-router-dom";
import type { MobileVideo } from "../api";
import { formatCount, formatDuration } from "./format";

export function VideoCard({ video }: { video: MobileVideo }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => navigate(`/video/${video.bvid}`)}
      className="overflow-hidden rounded-xl bg-card text-left transition active:scale-[0.98]"
    >
      <span className="relative block aspect-video bg-secondary">
        {video.cover ? (
          <img
            src={video.cover}
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        ) : null}
        <span className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/75 to-transparent px-1.5 pb-1.5 pt-6 text-[10px] text-white">
          <span>{formatCount(video.play)}</span>
          {video.duration > 0 ? (
            <span>{formatDuration(video.duration)}</span>
          ) : (
            <span />
          )}
        </span>
      </span>
      <span className="block px-2 py-2">
        <span className="line-clamp-2 text-[13px] font-medium leading-5">
          {video.title}
        </span>
        <span className="mt-1.5 flex items-center gap-1 text-[11px] text-muted-foreground">
          <span className="rounded bg-secondary px-1 text-[9px] leading-4">
            UP
          </span>
          <span className="truncate">{video.author || "未知"}</span>
        </span>
      </span>
    </button>
  );
}

export function VideoRow({ video }: { video: MobileVideo }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => navigate(`/video/${video.bvid}`)}
      className="flex w-full gap-3 px-3 py-2.5 text-left active:bg-secondary/40"
    >
      <span className="relative h-20 w-32 shrink-0 overflow-hidden rounded-xl bg-secondary">
        {video.cover ? (
          <img
            src={video.cover}
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        ) : null}
        {video.duration > 0 && (
          <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[10px] text-white">
            {formatDuration(video.duration)}
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1 py-0.5">
        <span className="line-clamp-2 text-sm font-medium leading-5">
          {video.title}
        </span>
        <span className="mt-2 block text-xs text-muted-foreground">
          {video.author || "未知"}
        </span>
      </span>
    </button>
  );
}
