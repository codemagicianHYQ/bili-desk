import type {
  UpProfile,
  UpRelation,
  UserRelationListType,
} from "@shared/types";
import { Link } from "react-router-dom";
import { BiliImage } from "@/components/ui/bili-image";
import { LiveOnAirMark } from "@/components/live/LiveOnAirMark";
import {
  OfficialVerifyBadge,
  OfficialVerifyLine,
  officialKind,
} from "@/components/up/OfficialVerify";
import { FollowActionButton } from "@/components/video/FollowActionButton";
import { cn, formatCount } from "@/lib/utils";
import { IS_MOBILE } from "@/lib/platform";
import { Pencil, Zap } from "lucide-react";

export function UpSpaceHeader({
  profile,
  relation,
  currentMid,
  onOpenRelation,
  onRelationChange,
  onSpecialChange,
  onError,
}: {
  profile: UpProfile;
  relation: UpRelation | null;
  currentMid: number;
  onOpenRelation: (type: UserRelationListType) => void;
  onRelationChange: (following: boolean) => void;
  onSpecialChange: (special: boolean) => void;
  onError: (message: string) => void;
}) {
  const official = officialKind(profile.officialType, profile.officialDesc);
  const living = Boolean(profile.isLive && profile.liveRoomId);
  const avatar = (
    <span className="relative block">
      <BiliImage
        src={profile.face}
        alt={profile.name}
        className={cn(
          "h-24 w-24 rounded-full border-4 border-background object-cover shadow-lg",
          living ? "ring-2 ring-[#fb7299]" : "ring-2 ring-primary/25",
        )}
      />
      {profile.pendant ? (
        <BiliImage
          src={profile.pendant}
          alt=""
          className="pointer-events-none absolute -inset-2 h-[112px] w-[112px] object-contain"
        />
      ) : null}
      {official && <OfficialVerifyBadge type={official.type} size="md" />}
      {living ? <LiveOnAirMark /> : null}
    </span>
  );

  return (
    <div className="m-up-head relative">
      <div className="m-up-banner relative h-56 overflow-hidden sm:h-60">
        {profile.topPhoto ? (
          <BiliImage
            src={profile.topPhoto}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-sky-600/80 via-primary/60 to-rose-500/70" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/45 to-black/10" />
      </div>

      <div className="m-up-body relative mx-auto max-w-5xl px-6">
        <div
          className={cn(
            "-mt-12 flex flex-col gap-4 sm:flex-row sm:items-end",
            IS_MOBILE && "flex-row items-end",
          )}
        >
          {living ? (
            <Link
              to={`/live/${profile.liveRoomId}`}
              className="relative shrink-0"
              aria-label="进入直播间"
            >
              {avatar}
            </Link>
          ) : (
            <span className="relative shrink-0">{avatar}</span>
          )}

          <div className="flex min-w-0 flex-1 flex-col gap-3 pb-1 sm:flex-row sm:items-end sm:justify-between">
            <div
              className={cn(
                "m-stats flex flex-wrap items-end gap-6 text-sm",
                IS_MOBILE && "mb-1 grid w-full grid-cols-3 gap-2",
              )}
            >
              <button
                type="button"
                className="text-left transition-colors hover:text-primary"
                onClick={() => onOpenRelation("followers")}
              >
                <div className="text-lg font-semibold tabular-nums">
                  {formatCount(profile.fans)}
                </div>
                <div className="text-xs text-muted-foreground">粉丝</div>
              </button>
              <button
                type="button"
                className="text-left transition-colors hover:text-primary"
                onClick={() => onOpenRelation("followings")}
              >
                <div className="text-lg font-semibold tabular-nums">
                  {formatCount(profile.following)}
                </div>
                <div className="text-xs text-muted-foreground">关注</div>
              </button>
              <div>
                <div className="text-lg font-semibold tabular-nums">
                  {formatCount(profile.likes ?? 0)}
                </div>
                <div className="text-xs text-muted-foreground">获赞</div>
              </div>
              {!IS_MOBILE && (
                <div>
                  <div className="text-lg font-semibold tabular-nums">
                    {formatCount(profile.archiveViews ?? 0)}
                  </div>
                  <div className="text-xs text-muted-foreground">播放</div>
                </div>
              )}
              {!IS_MOBILE && (profile.favourites ?? 0) > 0 && (
                <div>
                  <div className="text-lg font-semibold tabular-nums">
                    {formatCount(profile.favourites ?? 0)}
                  </div>
                  <div className="text-xs text-muted-foreground">收藏夹</div>
                </div>
              )}
            </div>

            {currentMid !== profile.mid && (
              <FollowActionButton
                mid={profile.mid}
                uname={profile.name}
                face={profile.face}
                isFollowing={relation?.isFollowing ?? false}
                isSpecial={Boolean(relation?.special)}
                disabled={!relation}
                size="default"
                className="self-start sm:self-end"
                onFollowingChange={onRelationChange}
                onSpecialChange={onSpecialChange}
                onError={onError}
              />
            )}
          </div>
        </div>

        <div className="mt-4 pb-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-2xl font-semibold">{profile.name}</h1>
            {profile.vipLabel ? (
              <span className="rounded-full bg-pink-500/15 px-2 py-0.5 text-[11px] font-medium text-pink-400">
                {profile.vipLabel}
              </span>
            ) : null}
            {profile.level != null && profile.level > 0 && (
              <span
                className={cn(
                  "rounded px-1.5 py-0.5 text-[11px] font-semibold text-white",
                  profile.level >= 6
                    ? "bg-red-500"
                    : profile.level >= 4
                      ? "bg-amber-500"
                      : "bg-slate-400",
                )}
              >
                LV{profile.level}
              </span>
            )}
          </div>
          {official && (
            <div className="mt-1.5">
              <OfficialVerifyLine type={official.type} desc={official.desc} />
            </div>
          )}
          <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">
            {profile.sign || "这个人很神秘，什么都没有写"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {IS_MOBILE ? null : `UID ${profile.mid}`}
            {profile.ipLocation
              ? `${IS_MOBILE ? "" : " · "}IP属地：${profile.ipLocation}`
              : IS_MOBILE
                ? ""
                : ""}
          </p>
          {currentMid === profile.mid ? (
            <Link
              to="/me"
              className="mt-3 flex h-10 items-center justify-center gap-1.5 rounded-full border border-[#fb7299] text-sm font-medium text-[#fb7299]"
            >
              <Pencil className="h-4 w-4" />
              编辑资料
            </Link>
          ) : null}
          {profile.upowerEnabled ? (
            <div className="mt-3 flex items-center gap-2 rounded-xl bg-secondary/45 px-3 py-2.5">
              <Zap className="h-4 w-4 text-amber-400" />
              <span className="text-sm font-medium">充电</span>
              <span className="ml-auto text-xs text-muted-foreground">
                {profile.chargeCount
                  ? `${profile.chargeCount}人充电`
                  : "已开通充电"}
              </span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
