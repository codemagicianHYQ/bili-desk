import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  addComment,
  addWatchLater,
  coinVideo,
  favVideo,
  getComments,
  getFavFolders,
  getPlay,
  getRelated,
  getVideoRelation,
  isLoggedIn,
  likeVideo,
  tripleVideo,
  type MobileComment,
  type MobilePlay,
  type MobileRelation,
  type MobileVideo,
} from "../api";
import { formatCount } from "../components/format";
import { VideoRow } from "../components/VideoCard";
import { ErrorBlock, LoadingBlock } from "../components/StateBlock";

export function VideoPage() {
  const { bvid = "" } = useParams();
  const navigate = useNavigate();
  const [play, setPlay] = useState<MobilePlay | null>(null);
  const [relation, setRelation] = useState<MobileRelation | null>(null);
  const [comments, setComments] = useState<MobileComment[]>([]);
  const [related, setRelated] = useState<MobileVideo[]>([]);
  const [commentText, setCommentText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  useEffect(() => {
    let alive = true;
    setPlay(null);
    setError("");
    void (async () => {
      try {
        const detail = await getPlay(bvid);
        if (!alive) return;
        setPlay(detail);
        const [rel, commentPage, relatedList] = await Promise.all([
          isLoggedIn()
            ? getVideoRelation(bvid, detail.aid).catch(() => null)
            : Promise.resolve(null),
          getComments(detail.aid, 1).catch(() => ({
            comments: [] as MobileComment[],
            hasMore: false,
          })),
          getRelated(bvid).catch(() => [] as MobileVideo[]),
        ]);
        if (!alive) return;
        setRelation(rel);
        setComments(commentPage.comments);
        setRelated(relatedList.slice(0, 12));
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "播放失败");
      }
    })();
    return () => {
      alive = false;
    };
  }, [bvid]);

  const requireLogin = () => {
    if (isLoggedIn()) return true;
    navigate("/me");
    return false;
  };

  const act = async (label: string, fn: () => Promise<void>) => {
    if (!requireLogin() || !play) return;
    setBusy(label);
    try {
      await fn();
      const next = await getVideoRelation(play.bvid, play.aid);
      setRelation(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : `${label}失败`);
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="min-h-full bg-background pb-8">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="px-3 py-3 text-sm text-muted-foreground"
      >
        返回
      </button>
      {error && !play && <ErrorBlock message={error} />}
      {!play && !error && <LoadingBlock text="正在准备播放..." />}
      {play && (
        <>
          <video
            key={play.url}
            src={play.url}
            poster={play.cover}
            controls
            autoPlay
            playsInline
            className="aspect-video w-full bg-black"
          />
          {play.chargeExclusive && (
            <div className="mx-3 mt-3 rounded-xl bg-card px-3 py-2 text-sm">
              <p className="font-medium">充电专属视频</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {play.chargeSubtitle}
              </p>
            </div>
          )}
          <div className="px-3 py-3">
            <h1 className="text-base font-semibold leading-6">{play.title}</h1>
            <button
              type="button"
              onClick={() => navigate(`/up/${play.mid}`)}
              className="mt-3 flex items-center gap-2"
            >
              <img
                src={play.face}
                alt=""
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-full object-cover"
              />
              <span className="text-sm">{play.author}</span>
            </button>
            <div className="mt-3 grid grid-cols-5 gap-2 text-center text-xs">
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() =>
                  void act("点赞", () => likeVideo(play.aid, !relation?.liked))
                }
                className="rounded-xl bg-card py-2"
              >
                {relation?.liked ? "已赞" : "点赞"}
                <div className="text-muted-foreground">
                  {formatCount(play.like)}
                </div>
              </button>
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => void act("投币", () => coinVideo(play.aid, 1))}
                className="rounded-xl bg-card py-2"
              >
                投币
                <div className="text-muted-foreground">
                  {formatCount(play.coin)}
                </div>
              </button>
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() =>
                  void act("收藏", async () => {
                    const folders = await getFavFolders();
                    const first = folders[0];
                    if (!first) throw new Error("没有可用收藏夹");
                    await favVideo(play.aid, [first.id]);
                  })
                }
                className="rounded-xl bg-card py-2"
              >
                {relation?.favorited ? "已藏" : "收藏"}
                <div className="text-muted-foreground">
                  {formatCount(play.favorite)}
                </div>
              </button>
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() =>
                  void act("三连", () => tripleVideo(play.aid, play.bvid))
                }
                className="rounded-xl bg-card py-2"
              >
                三连
              </button>
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() =>
                  void act("稍后再看", () => addWatchLater(play.aid))
                }
                className="rounded-xl bg-card py-2"
              >
                稍后再看
              </button>
            </div>
            {play.desc && (
              <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">
                {play.desc}
              </p>
            )}
          </div>

          <div className="border-t border-border px-3 py-3">
            <h2 className="mb-2 text-sm font-semibold">
              评论 {formatCount(play.reply)}
            </h2>
            <form
              className="mb-3 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (!commentText.trim() || !requireLogin()) return;
                void act("评论", async () => {
                  await addComment(play.aid, commentText.trim());
                  const page = await getComments(play.aid, 1);
                  setComments(page.comments);
                  setCommentText("");
                });
              }}
            >
              <input
                value={commentText}
                onChange={(event) => setCommentText(event.target.value)}
                placeholder="发一条评论"
                className="h-9 flex-1 rounded-full border border-border bg-card px-3 text-sm"
              />
              <button
                type="submit"
                className="rounded-full bg-primary px-3 text-sm text-primary-foreground"
              >
                发送
              </button>
            </form>
            <div className="space-y-3">
              {comments.map((item) => (
                <div key={item.rpid} className="flex gap-2">
                  <img
                    src={item.face}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 rounded-full object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">{item.name}</p>
                    <p className="text-sm">{item.content}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {related.length > 0 && (
            <div className="border-t border-border pt-2">
              <h2 className="px-3 py-2 text-sm font-semibold">相关推荐</h2>
              {related.map((video) => (
                <VideoRow key={video.bvid} video={video} />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
