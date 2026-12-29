import { useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, ChevronDown, ChevronLeft, ChevronRight, ListMusic, Music2 } from "lucide-react";
import type { AudioPlaylist } from "@shared/types/extras";
import { BiliImage } from "@/components/ui/bili-image";
import { cn, formatCount, formatDuration } from "@/lib/utils";
import { useAppStore } from "@/stores/app-store";
import { extra, PagedFooter, useExtra, usePaged } from "./kit";

export function ArticleCollectionCard({ id, current }: { id: number; current: number }) {
  const { data } = useExtra(String(id), () => extra("articleCollection", id));
  const [open, setOpen] = useState(false);
  if (!data?.articles.length) return null;
  const idx = data.articles.findIndex((a) => a.id === current);
  const prev = data.articles[idx - 1];
  const next = idx >= 0 ? data.articles[idx + 1] : undefined;
  const nav = "flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-secondary/50 px-3 py-2.5 text-sm transition-colors hover:bg-primary/10 hover:text-primary";

  return (
    <section className="rounded-2xl border border-border bg-card/60 p-4">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 text-left">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
          <BookOpen className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{data.name}</span>
          <span className="text-xs text-muted-foreground">
            文集 · {idx >= 0 ? `${idx + 1}/` : ""}
            {data.articles.length} 篇{data.read > 0 && ` · ${formatCount(data.read)} 阅读`}
          </span>
        </span>
        <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ol className="mt-3 max-h-72 space-y-0.5 overflow-y-auto border-t border-border/60 pt-3">
          {data.articles.map((a, i) => (
            <li key={a.id}>
              <Link to={`/article/${a.id}`} className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm", a.id === current ? "bg-primary/10 font-medium text-primary" : "hover:bg-secondary/60")}>
                <span className="w-5 shrink-0 text-xs tabular-nums opacity-60">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate">{a.title}</span>
                <span className="text-xs text-muted-foreground">{formatCount(a.view)}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
      {(prev || next) && (
        <div className="mt-3 flex gap-2">
          {prev && (
            <Link to={`/article/${prev.id}`} className={nav}>
              <ChevronLeft className="h-4 w-4 shrink-0" />
              <span className="truncate">{prev.title}</span>
            </Link>
          )}
          {next && (
            <Link to={`/article/${next.id}`} className={cn(nav, "justify-end")}>
              <span className="truncate">{next.title}</span>
              <ChevronRight className="h-4 w-4 shrink-0" />
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

function PlaylistSongs({ list, current }: { list: AudioPlaylist; current?: number }) {
  const songs = usePaged(String(list.id), async (c) => {
    const from = Number(c) || 0;
    const to = from + 15;
    const items = await extra("audioBriefs", list.sids.slice(from, to));
    return { items, total: list.count, cursor: to < list.sids.length ? String(to) : "" };
  });
  return (
    <div className="mt-4 rounded-2xl border border-border bg-card/50 p-2">
      {songs.items.map((s) => (
        <Link key={s.sid} to={`/audio/${s.sid}`} className={cn("flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-secondary/60", s.sid === current && "bg-primary/10 text-primary")}>
          <BiliImage src={s.cover} alt="" className="h-10 w-10 rounded-lg bg-muted object-cover" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm">{s.title}</p>
            <p className="truncate text-xs text-muted-foreground">{s.author}</p>
          </div>
          {s.duration > 0 && <span className="pr-2 text-xs tabular-nums text-muted-foreground">{formatDuration(s.duration)}</span>}
        </Link>
      ))}
      <PagedFooter list={songs} empty="歌单里还没有歌曲" icon={Music2} />
    </div>
  );
}

export function AudioPlaylists({ current }: { current?: number }) {
  const mid = useAppStore((s) => s.user?.mid ?? 0);
  const { data } = useExtra(mid ? String(mid) : null, () => extra("audioPlaylists"));
  const [selected, setSelected] = useState(0);
  if (!data?.length) return null;
  const active = data.find((p) => p.id === selected);
  return (
    <section>
      <h2 className="mb-3 flex items-center gap-2 font-medium">
        <ListMusic className="h-4 w-4 text-primary" />
        我的歌单
      </h2>
      <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 md:grid-cols-6">
        {data.map((p) => (
          <button key={p.id} type="button" aria-pressed={p.id === selected} onClick={() => setSelected(p.id === selected ? 0 : p.id)} className="group text-left">
            <div className={cn("flex aspect-square items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-primary/30 to-secondary ring-offset-2 ring-offset-background", p.id === selected && "ring-2 ring-primary")}>
              {p.cover ? <BiliImage src={p.cover} alt="" className="h-full w-full object-cover transition-transform group-hover:scale-105" /> : <Music2 className="h-8 w-8 text-primary" />}
            </div>
            <p className="mt-2 truncate text-sm group-hover:text-primary">{p.title}</p>
            <p className="text-xs text-muted-foreground">{p.count} 首</p>
          </button>
        ))}
      </div>
      {active && <PlaylistSongs list={active} current={current} />}
    </section>
  );
}
