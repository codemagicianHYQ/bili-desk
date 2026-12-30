import { IS_MOBILE } from "@/lib/platform";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { Mars, MessageSquare, Venus } from "lucide-react";
import type { UpProfile, UpRelation } from "@shared/types";
import {
  OfficialVerifyBadge,
  OfficialVerifyLine,
  officialKind,
} from "@/components/up/OfficialVerify";
import { BiliImage } from "@/components/ui/bili-image";
import { Button } from "@/components/ui/button";
import {
  APP_OVERLAY_ZCLASS,
  OverlayPortal,
} from "@/components/ui/overlay-portal";
import { FollowButton } from "@/components/video/FollowButton";
import { upProfileCache, upRelationCache } from "@/lib/session-data-cache";
import { cn, formatCount } from "@/lib/utils";
import { useAppStore } from "@/stores/app-store";

const SHOW_DELAY_MS = 380;
const HIDE_DELAY_MS = 220;
const CARD_WIDTH = 320;

type CardPos = { top: number; left: number };

interface UserHoverCardProps {
  mid: number;
  name?: string;
  face?: string;
  sex?: string;
  level?: number;
  children: ReactNode;
  className?: string;
}

function SexIcon({ sex }: { sex?: string }) {
  if (sex === "男") {
    return <Mars className="h-3.5 w-3.5 text-sky-400" aria-label="男" />;
  }
  if (sex === "女") {
    return <Venus className="h-3.5 w-3.5 text-pink-400" aria-label="女" />;
  }
  return null;
}

function LevelBadge({ level }: { level?: number }) {
  if (level == null || level < 0) return null;
  return (
    <span
      className={cn(
        "rounded px-1 py-px text-[10px] font-semibold text-white",
        level >= 6
          ? "bg-red-500"
          : level >= 5
            ? "bg-orange-500"
            : level >= 4
              ? "bg-amber-500"
              : "bg-slate-400",
      )}
    >
      LV{level}
    </span>
  );
}

export function UserHoverCard({
  mid,
  name = "",
  face = "",
  sex,
  level,
  children,
  className,
}: UserHoverCardProps) {
  const selfMid = useAppStore((state) => state.user?.mid);
  const cardId = useId();
  const triggerRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const showTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<CardPos>({ top: 0, left: 0 });
  const [profile, setProfile] = useState<UpProfile | null>(null);
  const [relation, setRelation] = useState<UpRelation | null>(null);
  const [loading, setLoading] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [error, setError] = useState("");

  const clearTimers = useCallback(() => {
    if (showTimer.current) {
      clearTimeout(showTimer.current);
      showTimer.current = null;
    }
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }, []);

  const updatePos = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const gap = 8;
    const panelH = panelRef.current?.offsetHeight ?? 280;
    let top = rect.bottom + gap;
    if (top + panelH > window.innerHeight - 12) {
      top = Math.max(12, rect.top - panelH - gap);
    }
    let left = rect.left + rect.width / 2 - CARD_WIDTH / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - CARD_WIDTH - 12));
    setPos({ top, left });
  }, []);

  const loadUser = useCallback(async () => {
    if (!mid) return;
    const key = String(mid);
    const cachedProfile = upProfileCache.get(key);
    const cachedRelation = upRelationCache.get(key);
    if (cachedProfile) setProfile(cachedProfile);
    if (cachedRelation) setRelation(cachedRelation);
    if (cachedProfile && cachedRelation) return;

    setLoading(true);
    setError("");
    try {
      const [upProfile, upRelation] = await Promise.all([
        cachedProfile
          ? Promise.resolve(cachedProfile)
          : window.biliDesk.bili.getUpProfile(mid),
        cachedRelation
          ? Promise.resolve(cachedRelation)
          : window.biliDesk.bili.getUpRelation(mid),
      ]);
      upProfileCache.set(key, upProfile);
      upRelationCache.set(key, upRelation);
      setProfile(upProfile);
      setRelation(upRelation);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载用户信息失败");
    } finally {
      setLoading(false);
    }
  }, [mid]);

  const openCard = useCallback(() => {
    clearTimers();
    updatePos();
    setOpen(true);
    void loadUser();
  }, [clearTimers, loadUser, updatePos]);

  const scheduleOpen = useCallback(() => {
    clearTimers();
    showTimer.current = setTimeout(() => openCard(), SHOW_DELAY_MS);
  }, [clearTimers, openCard]);

  const scheduleClose = useCallback(() => {
    clearTimers();
    hideTimer.current = setTimeout(() => setOpen(false), HIDE_DELAY_MS);
  }, [clearTimers]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  useEffect(() => {
    if (!IS_MOBILE || !open) return;
    const close = (e: Event) => {
      if (!panelRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    updatePos();
    const onScroll = () => updatePos();
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open, updatePos, profile]);

  const displayName = profile?.name || name || `UID ${mid}`;
  const displayFace = profile?.face || face;
  const displaySex = profile?.sex || sex;
  const displayLevel = profile?.level ?? level;
  const official = officialKind(profile?.officialType, profile?.officialDesc);
  const isSelf = Boolean(selfMid && selfMid === mid);
  const following = relation?.isFollowing ?? false;

  const handleFollow = async () => {
    if (!relation || isSelf) return;
    setFollowLoading(true);
    try {
      const next = !following;
      await window.biliDesk.bili.modifyFollow(mid, next);
      const nextRelation: UpRelation = {
        ...relation,
        isFollowing: next,
        special: next ? relation.special : false,
      };
      setRelation(nextRelation);
      upRelationCache.set(String(mid), nextRelation);
    } catch (err) {
      setError(err instanceof Error ? err.message : "关注操作失败");
    } finally {
      setFollowLoading(false);
    }
  };

  const openMessage = async () => {
    await window.biliDesk.app.openExternal(
      `https://message.bilibili.com/#/whisper/mid${mid}`,
    );
  };

  return (
    <>
      <span
        ref={triggerRef}
        className={cn("inline-flex", className)}
        {...(IS_MOBILE
          ? {
              onContextMenu: (e: React.MouseEvent) => {
                e.preventDefault();
                openCard();
              },
            }
          : { onMouseEnter: scheduleOpen, onMouseLeave: scheduleClose, onFocus: scheduleOpen, onBlur: scheduleClose })}
      >
        {children}
      </span>

      {open && (
        <OverlayPortal>
          <div
            ref={panelRef}
            data-user-hover={cardId}
            data-glass-popover=""
            role="dialog"
            aria-label={`${displayName} 的资料卡`}
            className={cn(
              "bili-glass fixed overflow-hidden rounded-xl border border-border bg-card shadow-2xl",
              APP_OVERLAY_ZCLASS,
            )}
            style={{
              top: pos.top,
              left: pos.left,
              width: CARD_WIDTH,
            }}
            onMouseEnter={() => {
              clearTimers();
              setOpen(true);
            }}
            onMouseLeave={IS_MOBILE ? undefined : scheduleClose}
          >
            <div className="relative h-[72px] bg-gradient-to-br from-slate-700 to-slate-900">
              {profile?.topPhoto ? (
                <BiliImage
                  src={profile.topPhoto}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : null}
              <div className="absolute inset-0 bg-gradient-to-t from-card/80 to-transparent" />
            </div>

            <div className="relative px-3 pb-3 pt-0">
              <Link
                to={`/up/${mid}`}
                className="absolute -top-8 left-3 block"
                onClick={() => setOpen(false)}
              >
                <span className="relative inline-block">
                  <BiliImage
                    src={displayFace}
                    alt={displayName}
                    className="h-16 w-16 rounded-full object-cover ring-2 ring-card"
                  />
                  {official && (
                    <OfficialVerifyBadge type={official.type} size="md" />
                  )}
                </span>
              </Link>

              <div className="flex items-start justify-end gap-2 pt-2">
                {!isSelf && (
                  <>
                    <FollowButton
                      isFollowing={following}
                      loading={followLoading}
                      disabled={!relation || followLoading}
                      onClick={() => void handleFollow()}
                      size="sm"
                      className="h-8 min-w-[72px]"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 gap-1"
                      onClick={() => void openMessage()}
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      发消息
                    </Button>
                  </>
                )}
              </div>

              <div className="mt-2 space-y-1.5">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <Link
                    to={`/up/${mid}`}
                    className="truncate text-[15px] font-semibold hover:text-primary"
                    onClick={() => setOpen(false)}
                  >
                    {displayName}
                  </Link>
                  <SexIcon sex={displaySex} />
                  <LevelBadge level={displayLevel} />
                </div>

                {official && (
                  <OfficialVerifyLine
                    type={official.type}
                    desc={official.desc}
                  />
                )}

                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                  <span>
                    <em className="mr-0.5 not-italic font-semibold text-foreground">
                      {formatCount(profile?.following ?? 0)}
                    </em>
                    关注
                  </span>
                  <span>
                    <em className="mr-0.5 not-italic font-semibold text-foreground">
                      {formatCount(profile?.fans ?? 0)}
                    </em>
                    粉丝
                  </span>
                  <span>
                    <em className="mr-0.5 not-italic font-semibold text-foreground">
                      {formatCount(profile?.likes ?? 0)}
                    </em>
                    获赞
                  </span>
                </div>

                <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                  {loading && !profile
                    ? "加载中..."
                    : profile?.sign?.trim() || "这个人很懒，什么都没有写~"}
                </p>

                {error && <p className="text-[11px] text-red-400">{error}</p>}
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}
    </>
  );
}
