import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { getLiveRoom, type MobileLiveRoom } from "../api";
import { formatCount } from "../components/format";
import { ErrorBlock, LoadingBlock } from "../components/StateBlock";

export function LivePage() {
  const { roomId = "" } = useParams();
  const navigate = useNavigate();
  const [room, setRoom] = useState<MobileLiveRoom | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    setRoom(null);
    setError("");
    void getLiveRoom(Number(roomId))
      .then((next) => {
        if (alive) setRoom(next);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : "直播加载失败");
      });
    return () => {
      alive = false;
    };
  }, [roomId]);

  return (
    <section className="min-h-full bg-black text-white">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="px-3 py-3 text-sm text-white/80"
      >
        返回
      </button>
      {error && <ErrorBlock message={error} />}
      {!room && !error && <LoadingBlock text="正在进入直播间..." />}
      {room && (
        <>
          <video
            key={room.url}
            src={room.url}
            poster={room.cover}
            controls
            autoPlay
            playsInline
            className="aspect-video w-full bg-black"
          />
          <div className="px-3 py-3">
            <h1 className="text-base font-medium">{room.title}</h1>
            <p className="mt-1 text-sm text-white/60">
              {room.uname} · {formatCount(room.online)}人气
            </p>
          </div>
        </>
      )}
    </section>
  );
}
