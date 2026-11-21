import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  followUser,
  getUpProfile,
  getUpVideos,
  isLoggedIn,
  type MobileUpProfile,
  type MobileVideo,
} from "../api";
import { formatCount } from "../components/format";
import { PageHeader } from "../components/PageHeader";
import { VideoCard } from "../components/VideoCard";
import { ErrorBlock, LoadingBlock } from "../components/StateBlock";

export function UpPage() {
  const { mid = "" } = useParams();
  const navigate = useNavigate();
  const upMid = Number(mid);
  const [profile, setProfile] = useState<MobileUpProfile | null>(null);
  const [videos, setVideos] = useState<MobileVideo[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void (async () => {
      try {
        const [nextProfile, nextVideos] = await Promise.all([
          getUpProfile(upMid),
          getUpVideos(upMid, 1),
        ]);
        if (!alive) return;
        setProfile(nextProfile);
        setVideos(nextVideos.videos);
        setHasMore(nextVideos.hasMore);
        setPage(1);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "加载失败");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [upMid]);

  return (
    <div>
      <PageHeader title={profile?.name || "UP 主页"} />
      {error && <ErrorBlock message={error} />}
      {loading && !profile && <LoadingBlock />}
      {profile && (
        <div className="px-4 py-4">
          <div className="flex items-start gap-3">
            <button
              type="button"
              className="relative shrink-0"
              onClick={() => {
                if (profile.isLive && profile.roomId) {
                  navigate(`/live/${profile.roomId}`);
                }
              }}
            >
              <img
                src={profile.face}
                alt=""
                referrerPolicy="no-referrer"
                className={`h-16 w-16 rounded-full object-cover ${
                  profile.isLive ? "ring-2 ring-[#fb7299]" : ""
                }`}
              />
              {profile.isLive && (
                <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-[#00aeec] px-1.5 text-[10px] text-white">
                  直播中
                </span>
              )}
            </button>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold">{profile.name}</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {formatCount(profile.fans)}粉丝
              </p>
              <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">
                {profile.sign || "这个人很懒，什么都没有写"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!isLoggedIn()) {
                  navigate("/me");
                  return;
                }
                void followUser(profile.mid, !profile.followed)
                  .then(() =>
                    setProfile((prev) =>
                      prev ? { ...prev, followed: !prev.followed } : prev,
                    ),
                  )
                  .catch((err: unknown) =>
                    setError(err instanceof Error ? err.message : "操作失败"),
                  );
              }}
              className={`rounded-full px-3 py-1.5 text-sm ${
                profile.followed
                  ? "bg-secondary text-muted-foreground"
                  : "bg-primary text-primary-foreground"
              }`}
            >
              {profile.followed ? "已关注" : "关注"}
            </button>
          </div>
          <h3 className="mb-3 mt-5 text-sm font-semibold">投稿</h3>
          <div className="grid grid-cols-2 gap-3">
            {videos.map((video) => (
              <VideoCard key={video.bvid} video={video} />
            ))}
          </div>
          {hasMore && (
            <button
              type="button"
              className="mt-4 w-full rounded-full bg-secondary py-2 text-sm"
              onClick={() => {
                void getUpVideos(upMid, page + 1).then((result) => {
                  setVideos((prev) => [...prev, ...result.videos]);
                  setHasMore(result.hasMore);
                  setPage(page + 1);
                });
              }}
            >
              加载更多
            </button>
          )}
        </div>
      )}
    </div>
  );
}
