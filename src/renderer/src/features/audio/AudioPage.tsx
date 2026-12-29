import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Disc3, Mic2 } from "lucide-react";
import type { AudioSong } from "@shared/types";
import { extra, Spinner, useExtra } from "@/components/extras/kit";
import { AudioPlaylists } from "@/components/extras/MediaExtras";
import { AudioMetaInfo } from "@/components/extras/SpaceExtras";
import { PageBackHeader } from "@/components/layout/PageBackHeader";
import { BiliImage } from "@/components/ui/bili-image";
import { ErrorState } from "@/components/ui/content-unavailable";
import { extractIpcErrorMessage } from "@/lib/ipc-error";
import { cn } from "@/lib/utils";

function Player({ song }: { song: AudioSong }) {
  const { data: lyrics } = useExtra(String(song.sid), () => extra("lyrics", song.sid));
  const audioRef = useRef<HTMLAudioElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);

  let current = -1;
  lyrics?.forEach((l, i) => {
    if (l.time <= time + 0.2) current = i;
  });

  useEffect(() => {
    const box = boxRef.current;
    const line = box?.children[current] as HTMLElement | undefined;
    if (box && line) {
      box.scrollTo({ top: line.offsetTop - box.clientHeight / 2 + line.clientHeight / 2, behavior: "smooth" });
    }
  }, [current]);

  return (
    <section className="relative overflow-hidden rounded-3xl bg-zinc-900 text-white shadow-xl">
      {song.cover && (
        <BiliImage src={song.cover} alt="" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-50 blur-3xl" />
      )}
      <div className="absolute inset-0 bg-black/40" />
      <div className="relative grid items-center gap-8 p-8 md:grid-cols-[280px_1fr]">
        <div className="flex flex-col items-center text-center">
          <div className={cn("rounded-2xl shadow-2xl transition-transform duration-500", playing ? "scale-100" : "scale-95")}>
            {song.cover ? (
              <BiliImage src={song.cover} alt="" className="h-56 w-56 rounded-2xl object-cover" />
            ) : (
              <div className="flex h-56 w-56 items-center justify-center rounded-2xl bg-white/10">
                <Disc3 className="h-16 w-16 text-white/50" />
              </div>
            )}
          </div>
          <h1 className="mt-6 text-xl font-semibold">{song.title}</h1>
          {song.author && <p className="mt-1 text-sm text-white/70">{song.author}</p>}
          <AudioMetaInfo sid={song.sid} />
          <div className="mt-6 w-full">
            {song.url ? (
              <audio
                ref={audioRef}
                className="w-full [color-scheme:dark]"
                controls
                src={song.url}
                onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
              />
            ) : (
              <p className="text-sm text-white/70">这首音频没有可播放的地址，可能需要会员或已下架。</p>
            )}
          </div>
        </div>
        {lyrics?.length ? (
          <div
            ref={boxRef}
            className="scrollbar-none relative h-[360px] space-y-4 overflow-y-auto py-[160px] text-center [mask-image:linear-gradient(transparent,black_25%,black_75%,transparent)]"
          >
            {lyrics.map((l, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  const a = audioRef.current;
                  if (!a) return;
                  a.currentTime = l.time;
                  void a.play().catch(() => undefined);
                }}
                className={cn("block w-full px-4 transition-all duration-300", i === current ? "scale-110 text-lg font-semibold text-white" : "text-sm text-white/50 hover:text-white/80")}
              >
                {l.text}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex max-h-[360px] flex-col items-center justify-center gap-3 overflow-y-auto text-white/60">
            {song.intro ? (
              <p className="whitespace-pre-wrap text-sm leading-7">{song.intro}</p>
            ) : (
              <>
                <Mic2 className="h-8 w-8 opacity-60" />
                <p className="text-sm">暂无歌词</p>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export function AudioPage() {
  const { id = "" } = useParams<{ id: string }>();
  const sid = Number(id);
  const [song, setSong] = useState<AudioSong | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setSong(null);
    if (!Number.isFinite(sid) || sid <= 0) {
      setError("音频 ID 无效");
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    void window.biliDesk.bili
      .getAudioSong(sid)
      .then((next) => {
        if (!cancelled) setSong(next);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(extractIpcErrorMessage(err) || "音频加载失败");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sid]);

  return (
    <div className="flex h-full flex-col">
      <PageBackHeader fallback="/" label="返回" />
      <div className="scrollbar-overlay min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl space-y-8 px-6 py-8">
          {loading && <Spinner className="py-32" />}
          {error && <ErrorState error={error} hint="audio" fallback="音频加载失败，请稍后重试。" className="min-h-[40vh]" />}
          {song && <Player key={song.sid} song={song} />}
          <AudioPlaylists current={sid} />
        </div>
      </div>
    </div>
  );
}
