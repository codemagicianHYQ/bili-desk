import { canGoBack, IS_MOBILE } from "@/lib/platform";
import { MobileDanmakuBar } from "@/mobile/MobileDanmakuBar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type {
  VideoDetail,
  VideoPlayInfo,
  VideoSubtitleTrack,
} from "@shared/types";
import { Button } from "@/components/ui/button";
import {
  cn,
  formatCount,
  formatDuration,
  formatPubdateTime,
} from "@/lib/utils";
import { BiliImage } from "@/components/ui/bili-image";
import { VideoPlayer } from "@/components/video/VideoPlayer";
import { UpOwnerCard } from "@/components/video/UpOwnerCard";
import { VideoActionBar } from "@/components/video/VideoActionBar";
import { WatchLaterButton } from "@/components/video/WatchLaterButton";
import { VideoCommentSection } from "@/features/video/VideoCommentSection";
import { RelatedVideosPanel } from "@/features/video/RelatedVideosPanel";
import { VideoTagList } from "@/components/video/VideoTagList";
import { VideoAiSummaryCard } from "@/components/video/VideoAiSummaryCard";
import { VideoWatchExtras } from "@/components/video/VideoWatchExtras";
import { VideoSideTools } from "@/components/video/VideoSideTools";
import { VideoPlaylistPanel } from "@/components/video/VideoPlaylistPanel";
import { BiliEmoteText } from "@/components/comment/BiliEmoteText";
import { extractIpcErrorMessage, formatDisplayedError } from "@/lib/ipc-error";
import { notifyRefreshDone } from "@/lib/page-refresh";
import { ContentUnavailable } from "@/components/ui/content-unavailable";
import { videoDetailCache } from "@/lib/session-data-cache";
import {
  readQualityPref,
  writeQualityPref,
} from "@/components/video/quality-pref";
import {
  ArrowLeft,
  ArrowUp,
  BadgeCheck,
  Check,
  Copy,
  Gauge,
  MessageSquare,
  Play,
  Repeat2,
  Zap,
} from "lucide-react";

type BelowTab = "intro" | "comments" | "related";

interface VideoPageProps {
  bvid: string;
  active?: boolean;
}

function parsePositiveInt(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

export function VideoPage({ bvid, active = true }: VideoPageProps) {
  const navigate = useNavigate();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [video, setVideo] = useState<VideoDetail | null>(null);
  const [playInfo, setPlayInfo] = useState<VideoPlayInfo | null>(null);
  const [selectedCid, setSelectedCid] = useState<number | null>(null);
  const [quality, setQuality] = useState(readQualityPref);
  const [reloadKey, setReloadKey] = useState(0);
  const [seekAt, setSeekAt] = useState<{ time: number; nonce: number } | null>(
    null,
  );
  const [error, setError] = useState("");
  const [playError, setPlayError] = useState("");
  const [playErrorDetail, setPlayErrorDetail] = useState("");
  const [resumeCancelled, setResumeCancelled] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [onlineLabel, setOnlineLabel] = useState("");
  const [belowTab, setBelowTab] = useState<BelowTab>(
    IS_MOBILE ? "intro" : "comments",
  );
  const [bvidCopied, setBvidCopied] = useState(false);
  const [previewEnded, setPreviewEnded] = useState(false);
  const [previewSeconds, setPreviewSeconds] = useState(0);
  const [subtitles, setSubtitles] = useState<VideoSubtitleTrack[]>([]);
  const playRequestIdRef = useRef(0);
  const streamModeRef = useRef<"mp4" | "dash">("mp4");
  const loweredQnRef = useRef(false);
  const skipQualityFetchRef = useRef(false);

  const resumeCid = useMemo(
    () => parsePositiveInt(searchParams.get("cid")),
    [searchParams],
  );
  const focusRpid = parsePositiveInt(searchParams.get("rpid")) ?? 0;
  const focusRoot = parsePositiveInt(searchParams.get("root")) ?? 0;
  const resumeTimeRaw = useMemo(() => {
    const t = Number(searchParams.get("t"));
    return Number.isFinite(t) && t >= 5 ? t : undefined;
  }, [searchParams]);

  useEffect(() => {
    setResumeCancelled(false);
    setBelowTab(IS_MOBILE ? "intro" : "comments");
    setBvidCopied(false);
    setPreviewEnded(false);
    setPreviewSeconds(0);
  }, [bvid, resumeCid, resumeTimeRaw]);

  const initialTime = useMemo(() => {
    if (resumeCancelled) return undefined;
    if (resumeTimeRaw == null || !selectedCid || !video) return undefined;
    if (resumeCid != null) {
      return resumeCid === selectedCid ? resumeTimeRaw : undefined;
    }
    // 未指定分 P 时，只对默认第一 P 续播，避免切 P 误跳
    return selectedCid === video.pages[0]?.cid ? resumeTimeRaw : undefined;
  }, [resumeCancelled, resumeCid, resumeTimeRaw, selectedCid, video]);

  const applyPlayInfo = useCallback(
    (info: VideoPlayInfo, requestedQn?: number) => {
      setPlayInfo(info);
      setPlayError("");
      setPlayErrorDetail("");
      if (
        info.qualityDenied &&
        requestedQn != null &&
        requestedQn !== info.quality
      ) {
        writeQualityPref(info.quality);
        skipQualityFetchRef.current = true;
        setQuality(info.quality);
      }
    },
    [],
  );

  const fetchPlayUrl = useCallback(
    (targetBvid: string, cid: number, qn?: number) => {
      const requestId = ++playRequestIdRef.current;
      return window.biliDesk.bili
        .getPlayUrl(targetBvid, cid, qn, {
          preferMp4: streamModeRef.current === "mp4",
        })
        .then((info) => {
          if (requestId !== playRequestIdRef.current) return;
          applyPlayInfo(info, qn);
        })
        .catch((e: Error) => {
          if (requestId !== playRequestIdRef.current) return;
          const message = extractIpcErrorMessage(e);
          console.warn("[BiliDesk][playurl] getPlayUrl failed", {
            bvid: targetBvid,
            cid,
            qn,
            mode: streamModeRef.current,
            message,
          });
          if (streamModeRef.current === "mp4") {
            streamModeRef.current = "dash";
            setPlayError("正在切换播放线路...");
            setPlayErrorDetail(message);
            return window.biliDesk.bili
              .getPlayUrl(targetBvid, cid, qn, { preferMp4: false })
              .then((info) => {
                if (requestId !== playRequestIdRef.current) return;
                applyPlayInfo(info, qn);
              })
              .catch((dashErr: Error) => {
                if (requestId !== playRequestIdRef.current) return;
                const dashMessage = extractIpcErrorMessage(dashErr);
                console.warn("[BiliDesk][playurl] DASH fallback failed", {
                  bvid: targetBvid,
                  cid,
                  qn,
                  message: dashMessage,
                });
                setPlayError(dashMessage);
                setPlayErrorDetail(
                  `bvid=${targetBvid} cid=${cid} qn=${qn ?? "-"} mode=dash`,
                );
              });
          }
          setPlayError(message);
          setPlayErrorDetail(
            `bvid=${targetBvid} cid=${cid} qn=${qn ?? "-"} mode=${streamModeRef.current}`,
          );
        });
    },
    [applyPlayInfo],
  );

  useEffect(() => {
    if (!bvid) return;

    setPlayError("");
    setPlayErrorDetail("");
    setPlayInfo(null);
    setReloadKey(0);
    playRequestIdRef.current += 1;
    streamModeRef.current = readQualityPref() >= 80 ? "dash" : "mp4";
    loweredQnRef.current = false;

    const cached = videoDetailCache.get(bvid);
    // 旧缓存无 ugcSeason 字段时强制重拉，避免合集列表缺失
    if (cached && "ugcSeason" in cached && cached.chargeChecked) {
      setVideo(cached);
      setError("");
      const preferredCid =
        resumeCid && cached.pages.some((part) => part.cid === resumeCid)
          ? resumeCid
          : (cached.pages[0]?.cid ?? null);
      setSelectedCid(preferredCid);
      return;
    }

    window.biliDesk.bili
      .getVideo(bvid)
      .then((detail) => {
        videoDetailCache.set(bvid, detail);
        setVideo(detail);
        const preferredCid =
          resumeCid && detail.pages.some((part) => part.cid === resumeCid)
            ? resumeCid
            : (detail.pages[0]?.cid ?? null);
        setSelectedCid(preferredCid);
      })
      .catch((e: unknown) =>
        setError(formatDisplayedError(e, undefined, "视频信息获取失败")),
      );
  }, [bvid, resumeCid]);

  useEffect(() => {
    streamModeRef.current = readQualityPref() >= 80 ? "dash" : "mp4";
    if (loweredQnRef.current) {
      loweredQnRef.current = false;
      setQuality(readQualityPref());
    }
  }, [bvid, selectedCid]);

  useEffect(() => {
    if (!bvid || !selectedCid) return;
    if (skipQualityFetchRef.current) {
      skipQualityFetchRef.current = false;
      return;
    }
    void fetchPlayUrl(bvid, selectedCid, quality);
  }, [bvid, selectedCid, quality, fetchPlayUrl]);

  const handleQualityChange = useCallback((qn: number) => {
    writeQualityPref(qn);
    loweredQnRef.current = false;
    streamModeRef.current = qn >= 80 ? "dash" : "mp4";
    setQuality((prev) => (prev === qn ? prev : qn));
  }, []);

  const handleRefresh = useCallback(() => {
    if (!bvid || !selectedCid) {
      notifyRefreshDone();
      return Promise.resolve();
    }
    streamModeRef.current = quality >= 80 ? "dash" : "mp4";
    loweredQnRef.current = false;
    // 播放器先继续放旧流，新地址到了再替换，避免整页黑屏
    return Promise.resolve(fetchPlayUrl(bvid, selectedCid, quality)).finally(
      notifyRefreshDone,
    );
  }, [bvid, selectedCid, quality, fetchPlayUrl]);

  useEffect(() => {
    const onRefresh = () => {
      void handleRefresh();
    };
    window.addEventListener("bilidesk:refresh-video", onRefresh);
    return () => {
      window.removeEventListener("bilidesk:refresh-video", onRefresh);
    };
  }, [handleRefresh]);

  const handlePlayerError = useCallback(
    (message: string, kind?: "stall" | "decode" | "other", detail?: string) => {
      if (detail) setPlayErrorDetail(detail);
      if (
        (kind === "stall" || kind === "decode") &&
        bvid &&
        selectedCid &&
        playInfo
      ) {
        if (playInfo.format === "dash" && playInfo.dash) {
          if (kind === "decode") {
            loweredQnRef.current = true;
            streamModeRef.current = "mp4";
            setPlayError("1080P 解码失败，正在切换 720P...");
            setPlayInfo(null);
            setQuality(64);
            return;
          }
          setPlayError(message);
          return;
        }

        if (playInfo.format === "dash") {
          streamModeRef.current = "mp4";
          setPlayError("正在切换播放线路...");
          setPlayInfo(null);
          void fetchPlayUrl(bvid, selectedCid, quality);
          return;
        }

        if (streamModeRef.current === "mp4") {
          streamModeRef.current = "dash";
          setPlayError("正在切换播放线路...");
          setPlayInfo(null);
          void fetchPlayUrl(bvid, selectedCid, quality);
          return;
        }

        if (!loweredQnRef.current) {
          const lower = [...playInfo.qualities]
            .map((item) => item.qn)
            .filter((qn) => qn < playInfo.quality)
            .sort((a, b) => b - a)[0];
          if (lower != null) {
            loweredQnRef.current = true;
            setPlayError("正在切换较低清晰度...");
            setQuality(lower);
            return;
          }
        }
      }
      setPlayError(message);
    },
    [bvid, selectedCid, playInfo, quality, fetchPlayUrl],
  );

  const handleWatchFromStart = useCallback(() => {
    setResumeCancelled(true);
    if (!searchParams.has("t")) return;
    const next = new URLSearchParams(searchParams);
    next.delete("t");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const onScroll = () => {
      setShowBackToTop(el.scrollTop > 400);
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => el.removeEventListener("scroll", onScroll);
  }, [bvid, video?.aid]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
      setShowBackToTop(false);
    }
  }, [bvid]);

  useEffect(() => {
    if (focusRpid > 0) setBelowTab("comments");
  }, [focusRpid]);

  useEffect(() => {
    if (!video?.aid || !selectedCid || !active) {
      setOnlineLabel("");
      return;
    }
    let cancelled = false;
    const pull = () => {
      void window.biliDesk.bili
        .getVideoOnlineTotal(video.aid, selectedCid, video.bvid || bvid)
        .then((info) => {
          if (cancelled) return;
          setOnlineLabel(info.total ? `${info.total} 人在看` : "");
        })
        .catch(() => {
          if (!cancelled) setOnlineLabel("");
        });
    };
    pull();
    const timer = window.setInterval(pull, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [video?.aid, video?.bvid, selectedCid, active, bvid]);

  useEffect(() => {
    if (!selectedCid || !bvid) {
      setSubtitles([]);
      return;
    }
    let cancelled = false;
    void window.biliDesk.bili
      .getVideoSubtitles(bvid, selectedCid)
      .then((tracks) => {
        if (!cancelled) setSubtitles(tracks);
      })
      .catch(() => {
        if (!cancelled) setSubtitles([]);
      });
    return () => {
      cancelled = true;
    };
  }, [bvid, selectedCid]);

  const scrollToTop = useCallback(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  if (error) {
    return <ContentUnavailable kind="video" error={error} />;
  }

  if (!video) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        加载中...
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          className="bili-watch-scroll scrollbar-overlay h-full overflow-x-hidden overflow-y-auto"
        >
          <div className="bili-watch-column bili-watch-player-wrap mx-auto flex h-full w-full shrink-0 flex-col px-4 pt-3 lg:px-6">
            <div className="bili-watch-player-card flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-card">
              <div className="relative z-0 min-h-0 flex-1 bg-black">
                {IS_MOBILE && (
                  <button
                    type="button"
                    className="m-player-back"
                    aria-label="返回"
                    onClick={() => {
                      if (canGoBack()) navigate(-1);
                      else navigate("/");
                    }}
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </button>
                )}
                {playInfo && selectedCid ? (
                  <VideoPlayer
                    className="h-full w-full [&_video]:h-full [&_video]:w-full [&_video]:object-contain"
                    playInfo={playInfo}
                    aid={video.aid}
                    bvid={bvid}
                    cid={selectedCid}
                    poster={video.cover}
                    active={active}
                    subtitleTracks={subtitles}
                    initialTime={initialTime}
                    reloadKey={reloadKey}
                    selectedQn={quality}
                    onQualityChange={handleQualityChange}
                    onError={handlePlayerError}
                    onWatchFromStart={handleWatchFromStart}
                    seekAt={seekAt}
                    timelineDuration={video.duration || undefined}
                    onPreviewBoundary={setPreviewEnded}
                    onPreviewLength={setPreviewSeconds}
                  />
                ) : (
                  <div className="relative h-full w-full overflow-hidden bg-black">
                    <BiliImage
                      src={video.cover}
                      alt={video.title}
                      className="h-full w-full object-cover opacity-60"
                    />
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-6 text-center text-sm text-white/80">
                      <p>{playError || "正在加载播放器..."}</p>
                      {playErrorDetail && (
                        <p className="max-w-xl break-all font-mono text-xs text-white/50">
                          {playErrorDetail}
                        </p>
                      )}
                    </div>
                  </div>
                )}
                {video.charge && (
                  <ChargeAccessNotice
                    resetKey={video.bvid || bvid}
                    title={video.charge.title}
                    subtitle={
                      previewEnded && !video.charge.unlocked
                        ? previewSeconds > 0
                          ? `试看 ${formatDuration(previewSeconds)} 已结束，完整版 ${formatDuration(video.duration)}`
                          : `试看已结束，完整版 ${formatDuration(video.duration)}`
                        : previewSeconds > 0
                          ? `可试看 ${formatDuration(previewSeconds)} · ${video.charge.subtitle}`
                          : video.charge.subtitle
                    }
                    buttonText={
                      video.charge.unlocked
                        ? undefined
                        : video.charge.buttonText
                    }
                    payUrl={
                      video.charge.unlocked ? undefined : video.charge.payUrl
                    }
                    ended={previewEnded && !video.charge.unlocked}
                  />
                )}
              </div>

              {IS_MOBILE && selectedCid ? (
                <MobileDanmakuBar bvid={bvid} cid={selectedCid} />
              ) : null}
              <div
                data-watch-actions
                className={cn(
                  "relative z-20 shrink-0 space-y-2 border-t border-border px-4 py-2",
                  IS_MOBILE && "hidden",
                )}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <h1 className="text-sm font-semibold leading-snug break-words line-clamp-2 lg:text-base">
                      {video.title}
                    </h1>
                    <div className="flex flex-wrap items-center gap-2.5">
                      {onlineLabel && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-pink-500/15 px-2 py-0.5 text-xs font-medium text-pink-400">
                          <span className="relative flex h-1.5 w-1.5">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-pink-400 opacity-75" />
                            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-pink-400" />
                          </span>
                          {onlineLabel}
                        </span>
                      )}
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground transition-colors hover:text-primary"
                        title="复制 BV 号"
                        onClick={async () => {
                          const id = video.bvid || bvid;
                          try {
                            await navigator.clipboard.writeText(id);
                            setBvidCopied(true);
                            window.setTimeout(() => setBvidCopied(false), 1600);
                          } catch {
                            setBvidCopied(false);
                          }
                        }}
                      >
                        {video.bvid || bvid}
                        {bvidCopied ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3 opacity-70" />
                        )}
                        <span className="font-sans">
                          {bvidCopied ? "已复制" : "复制"}
                        </span>
                      </button>
                    </div>
                  </div>
                  <VideoActionBar
                    video={video}
                    className="shrink-0 grow-0 pt-0.5"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="bili-watch-column mx-auto w-full space-y-6 px-4 py-4 lg:px-6">
            {IS_MOBILE && (
              <div className="m-watch-tabs">
                {(
                  [
                    ["intro", "简介"],
                    [
                      "comments",
                      `评论${video.stat.reply > 0 ? ` ${formatCount(video.stat.reply)}` : ""}`,
                    ],
                    ["related", "相关"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={cn("m-watch-tab", belowTab === id && "active")}
                    onClick={() => setBelowTab(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {(!IS_MOBILE || belowTab === "intro") && (
              <>
                {IS_MOBILE && (
                  <div className="m-watch-intro space-y-3">
                    <h1 className="text-[17px] font-semibold leading-snug">
                      {video.title}
                    </h1>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>{formatCount(video.stat.view)} 播放</span>
                      <span>{formatCount(video.stat.danmaku)} 弹幕</span>
                      {video.pubdate > 0 && (
                        <span>{formatPubdateTime(video.pubdate)}</span>
                      )}
                      {onlineLabel && (
                        <span className="text-pink-400">{onlineLabel}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="text-xs font-medium text-primary"
                      onClick={() =>
                        document
                          .querySelector(".bili-page-layer.is-active .m-desc")
                          ?.classList.toggle("m-desc-open")
                      }
                    >
                      展开 / 收起简介
                    </button>
                  </div>
                )}
                <UpOwnerCard
                  mid={video.owner.mid}
                  name={video.owner.name}
                  face={video.owner.face}
                  trailing={
                    <WatchLaterButton
                      aid={video.aid}
                      bvid={video.bvid}
                      video={video}
                      variant="inline"
                      className={IS_MOBILE ? "h-8 rounded-full px-3 text-xs" : undefined}
                    />
                  }
                />
                {IS_MOBILE && (
                  <VideoActionBar video={video} className="m-watch-actions" />
                )}

                {video.staff && video.staff.length > 0 && (
                  <div className="flex flex-wrap gap-3">
                    {video.staff.map((member) => (
                      <Link
                        key={`${member.mid}-${member.title}`}
                        to={`/up/${member.mid}`}
                        className="flex min-w-[140px] items-center gap-2 rounded-xl border border-border bg-muted/30 px-2.5 py-2 transition-colors hover:bg-muted/60"
                      >
                        <BiliImage
                          src={member.face}
                          alt={member.name}
                          className="h-9 w-9 rounded-full object-cover"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">
                            {member.name}
                          </div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            {member.title}
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}

                {video.honors && video.honors.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {video.honors.map((honor) => (
                      <span
                        key={`${honor.type}-${honor.desc}`}
                        className="rounded-md bg-amber-500/15 px-2 py-1 text-xs font-medium text-amber-600 dark:text-amber-300"
                      >
                        {honor.desc}
                      </span>
                    ))}
                  </div>
                )}

                <div className="m-watch-stats flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
                  <span
                    className="inline-flex items-center gap-1.5"
                    title="播放"
                  >
                    <Play className="h-4 w-4 opacity-80" />
                    {formatCount(video.stat.view)}
                  </span>
                  <span
                    className="inline-flex items-center gap-1.5"
                    title="弹幕"
                  >
                    <MessageSquare className="h-4 w-4 opacity-80" />
                    {formatCount(video.stat.danmaku)}
                  </span>
                  {video.pubdate > 0 && (
                    <span className="tabular-nums" title="发布时间">
                      {formatPubdateTime(video.pubdate)}
                    </span>
                  )}
                  {[
                    playInfo
                      ? { icon: Gauge, label: playInfo.qualityLabel }
                      : null,
                    video.copyright === 1
                      ? { icon: BadgeCheck, label: "自制" }
                      : video.copyright === 2
                        ? { icon: Repeat2, label: "转载" }
                        : null,
                  ]
                    .filter(
                      (item): item is { icon: typeof Play; label: string } =>
                        Boolean(item),
                    )
                    .map((item) => (
                      <span
                        key={item.label}
                        className="inline-flex items-center gap-1 rounded-md bg-secondary/40 px-1.5 py-0.5 text-xs"
                      >
                        <item.icon className="h-3 w-3 opacity-70" />
                        {item.label}
                      </span>
                    ))}
                </div>

                <VideoPlaylistPanel
                  bvid={video.bvid || bvid}
                  selectedCid={selectedCid}
                  pages={video.pages}
                  ugcSeason={video.ugcSeason}
                  onSelectPart={setSelectedCid}
                />

                <p
                  className="m-desc text-sm leading-relaxed text-muted-foreground"
                  onClick={
                    IS_MOBILE
                      ? (e) => e.currentTarget.classList.toggle("m-desc-open")
                      : undefined
                  }
                >
                  {video.desc ? (
                    <BiliEmoteText text={video.desc} />
                  ) : (
                    "暂无简介"
                  )}
                </p>
                <VideoTagList tags={video.tags} />
                {selectedCid ? (
                  <VideoAiSummaryCard
                    bvid={video.bvid || bvid}
                    cid={selectedCid}
                    upMid={video.owner.mid}
                    onSeek={(time) => setSeekAt({ time, nonce: Date.now() })}
                  />
                ) : null}
                {selectedCid ? (
                  <VideoWatchExtras
                    bvid={video.bvid || bvid}
                    cid={selectedCid}
                    onSeek={(time) => setSeekAt({ time, nonce: Date.now() })}
                  />
                ) : null}
                {selectedCid ? (
                  <VideoSideTools
                    bvid={video.bvid || bvid}
                    aid={video.aid}
                    cid={selectedCid}
                    qn={quality}
                    onSeek={(time) => setSeekAt({ time, nonce: Date.now() })}
                  />
                ) : null}
                {playError && playInfo && (
                  <div className="space-y-1 text-sm text-red-400">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>{playError}</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7"
                        onClick={handleRefresh}
                      >
                        刷新播放器
                      </Button>
                    </div>
                    {playErrorDetail && (
                      <p className="break-all font-mono text-xs text-muted-foreground">
                        {playErrorDetail}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}

            <div
              className={cn(
                "space-y-4",
                IS_MOBILE && belowTab === "intro" && "hidden",
              )}
            >
              <div
                className={cn(
                  "relative mx-auto grid w-full max-w-md grid-cols-2 rounded-full border border-border/70 bg-secondary/50 p-1",
                  IS_MOBILE && "hidden",
                )}
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-full bg-background shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{
                    left: 4,
                    transform:
                      belowTab === "related"
                        ? "translateX(100%)"
                        : "translateX(0)",
                  }}
                />
                <button
                  type="button"
                  className={cn(
                    "relative z-10 rounded-full py-1.5 text-sm transition-colors duration-300",
                    belowTab === "comments"
                      ? "font-medium text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  onClick={() => setBelowTab("comments")}
                >
                  评论
                  {video.stat.reply > 0 ? (
                    <span className="ml-1 text-xs font-normal text-muted-foreground">
                      {formatCount(video.stat.reply)}
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  className={cn(
                    "relative z-10 rounded-full py-1.5 text-sm transition-colors duration-300",
                    belowTab === "related"
                      ? "font-medium text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  onClick={() => setBelowTab("related")}
                >
                  相关推荐
                </button>
              </div>

              <div className="relative">
                <div
                  className={cn(
                    "transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
                    belowTab === "comments"
                      ? "translate-x-0 opacity-100"
                      : "pointer-events-none h-0 overflow-hidden -translate-x-8 opacity-0",
                  )}
                  aria-hidden={belowTab !== "comments"}
                >
                  <VideoCommentSection
                    aid={video.aid}
                    bvid={video.bvid || bvid}
                    title={video.title}
                    ownerMid={video.owner.mid}
                    replyCount={video.stat.reply}
                    scrollRootRef={scrollRef}
                    focusRpid={focusRpid}
                    focusRoot={focusRoot}
                  />
                </div>
                <div
                  className={cn(
                    "transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
                    belowTab === "related"
                      ? "translate-x-0 opacity-100"
                      : "pointer-events-none h-0 overflow-hidden translate-x-8 opacity-0",
                  )}
                  aria-hidden={belowTab !== "related"}
                >
                  <RelatedVideosPanel hideTitle bvid={video.bvid || bvid} />
                </div>
              </div>
            </div>
          </div>
        </div>

        {showBackToTop && (
          <Button
            type="button"
            size="icon"
            variant="secondary"
            className="absolute bottom-6 right-6 z-10 h-10 w-10 rounded-full border border-border shadow-lg backdrop-blur-sm"
            onClick={scrollToTop}
            aria-label="回到顶部"
            title="回到顶部"
          >
            <ArrowUp className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );
}

function ChargeAccessNotice({
  resetKey,
  title,
  subtitle,
  buttonText,
  payUrl,
  ended,
}: {
  resetKey: string;
  title: string;
  subtitle: string;
  buttonText?: string;
  payUrl?: string;
  ended: boolean;
}) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    setVisible(true);
    // 试看结束的全屏遮罩要一直留着；角标提示只显示 5 秒
    if (ended) return;
    const timer = window.setTimeout(() => setVisible(false), 5000);
    return () => window.clearTimeout(timer);
  }, [resetKey, ended]);

  const openPay = () => {
    if (!payUrl) return;
    void window.biliDesk.app.openExternal(payUrl);
  };
  const card = (
    <div className="pointer-events-auto flex max-w-xl items-center gap-3 rounded-lg bg-black/75 px-3 py-2 text-white shadow-lg">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{title}</p>
        <p className="mt-0.5 flex items-center gap-1 text-xs text-white/80">
          <Zap className="h-3.5 w-3.5 shrink-0 text-[#00aeec]" />
          <span className="truncate">{subtitle}</span>
        </p>
      </div>
      {buttonText && payUrl && (
        <button
          type="button"
          className="shrink-0 rounded-md bg-[#fb7299] px-3 py-1.5 text-sm font-medium text-white"
          onClick={openPay}
        >
          {buttonText}
        </button>
      )}
    </div>
  );
  if (ended) {
    return (
      <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/55 px-6">
        {card}
      </div>
    );
  }
  if (!visible) return null;
  return (
    <div className="pointer-events-none absolute bottom-14 left-3 z-20">
      {card}
    </div>
  );
}
