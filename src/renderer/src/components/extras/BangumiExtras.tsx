import { useState } from "react";
import { Link } from "react-router-dom";
import { Crown, Heart, MessageSquareQuote, Play, Star, ThumbsUp, Trophy } from "lucide-react";
import type { BangumiRankItem } from "@shared/types/extras";
import { BiliImage } from "@/components/ui/bili-image";
import { usePageRefresh } from "@/lib/page-refresh";
import { cn, formatCount } from "@/lib/utils";
import { Avatar, bigCount, Empty, extra, PagedFooter, Retry, Segmented, Spinner, useExtra, useOpenUser, usePaged } from "./kit";

const PODIUM = ["text-amber-300", "text-slate-200", "text-orange-300"];

function Stats({ item, className }: { item: BangumiRankItem; className?: string }) {
  return (
    <span className={cn("flex items-center gap-3 text-xs", className)}>
      <span className="flex items-center gap-1">
        <Play className="h-3 w-3" />
        {bigCount(item.play)}
      </span>
      <span className="flex items-center gap-1">
        <Heart className="h-3 w-3" />
        {bigCount(item.follow)}
      </span>
    </span>
  );
}

export function BangumiRanking({ types }: { types: Array<{ id: number; label: string }> }) {
  const [type, setType] = useState(1);
  const { data, error, reload } = useExtra(String(type), () => extra("bangumiRank", type));
  usePageRefresh("bilidesk:refresh-bangumi", async () => reload());

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-1">
        {types.filter((t) => t.id !== 7).map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={type === t.id}
            onClick={() => setType(t.id)}
            className={cn("rounded-full px-3 py-1 text-sm transition-colors", type === t.id ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}
          >
            {t.label}
          </button>
        ))}
        <span className="ml-auto text-xs text-muted-foreground">近三日热度榜</span>
      </div>
      {error ? (
        <Retry error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : data.length === 0 ? (
        <Empty text="暂无榜单" icon={Trophy} />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            {data.slice(0, 3).map((it, i) => (
              <Link key={it.seasonId} to={`/season/bangumi/${it.seasonId}`} className="group relative block aspect-[16/9] overflow-hidden rounded-2xl bg-muted text-white shadow-sm transition-shadow hover:shadow-xl">
                <BiliImage src={it.wideCover} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/50 to-black/20" />
                <span className={cn("absolute left-4 top-3 flex items-center gap-1.5 text-4xl font-black italic drop-shadow-lg", PODIUM[i])}>
                  {i === 0 && <Crown className="h-7 w-7 fill-current" />}
                  {it.rank}
                </span>
                {it.badge && (
                  <span className="absolute right-3 top-3 rounded-md px-2 py-0.5 text-[11px]" style={{ background: it.badgeColor || "#FB7299" }}>
                    {it.badge}
                  </span>
                )}
                <div className="absolute inset-x-4 bottom-3 flex items-end gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-lg font-semibold">{it.title}</p>
                    <p className="mb-1.5 truncate text-xs text-white/70">{it.indexShow}</p>
                    <Stats item={it} className="text-white/80" />
                  </div>
                  {it.rating && <span className="text-2xl font-bold text-orange-400">{it.rating}</span>}
                </div>
              </Link>
            ))}
          </div>
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {data.slice(3).map((it) => (
              <Link key={it.seasonId} to={`/season/bangumi/${it.seasonId}`} className="group flex items-center gap-4 rounded-2xl border border-border/70 bg-card/50 p-3 transition-all hover:border-primary/30 hover:bg-secondary/40">
                <span className={cn("w-8 shrink-0 text-center text-xl font-bold italic tabular-nums", it.rank <= 10 ? "text-primary" : "text-muted-foreground/60")}>
                  {it.rank}
                </span>
                <BiliImage src={it.cover} alt="" className="h-24 w-[72px] shrink-0 rounded-lg bg-muted object-cover" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="truncate font-medium group-hover:text-primary">{it.title}</p>
                  <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    {it.badge && (
                      <span className="rounded px-1.5 py-px text-[10px] text-white" style={{ background: it.badgeColor || "#FB7299" }}>
                        {it.badge}
                      </span>
                    )}
                    <span className="truncate">{it.indexShow}</span>
                  </p>
                  <Stats item={it} className="text-muted-foreground" />
                </div>
                {it.rating && <span className="pr-2 text-xl font-bold text-orange-400">{it.rating}</span>}
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function BangumiReviews({ mediaId }: { mediaId: number }) {
  const [sort, setSort] = useState<"hot" | "new">("hot");
  const [kind, setKind] = useState<"short" | "long">("short");
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set());
  const openUser = useOpenUser();
  const list = usePaged(`${mediaId}:${kind}:${sort}`, (c) => extra(kind === "long" ? "bangumiLongReviews" : "bangumiReviews", mediaId, sort === "new", c), (r) => r.id);
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-3 font-medium">
          <MessageSquareQuote className="h-4 w-4 text-primary" />
          {(["short", "long"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cn("transition-colors", kind === k ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {k === "short" ? "短评" : "长评"}
              {kind === k && list.total > 0 && <span className="ml-1.5 text-sm font-normal text-muted-foreground">{formatCount(list.total)}</span>}
            </button>
          ))}
        </h2>
        <Segmented value={sort} onChange={setSort} options={[{ id: "hot", label: "默认" }, { id: "new", label: "最新" }]} />
      </div>
      <div className="columns-1 gap-3 md:columns-2">
        {list.items.map((r) => (
          <article key={r.id} className="mb-3 break-inside-avoid rounded-2xl border border-border/70 bg-card/50 p-4">
            <div className="flex items-center gap-2.5">
              <button type="button" onClick={() => openUser(r.author.mid)}>
                <Avatar src={r.author.face} className="h-8 w-8" />
              </button>
              <div className="min-w-0 flex-1">
                <button type="button" onClick={() => openUser(r.author.mid)} className="block max-w-full truncate text-sm font-medium hover:text-primary">
                  {r.author.name}
                </button>
                <div className="flex gap-0.5" aria-label={`${r.score} 分`}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} className={cn("h-3 w-3 fill-current", n <= Math.round(r.score / 2) ? "text-orange-400" : "text-muted-foreground/25")} />
                  ))}
                </div>
              </div>
            </div>
            {r.articleId ? (
              <div className="mt-3">
                <Link to={`/article/${r.articleId}`} className="font-medium leading-snug hover:text-primary">
                  {r.spoiler && <span className="mr-1.5 rounded bg-orange-500/15 px-1.5 py-0.5 align-middle text-[10px] text-orange-500">含剧透</span>}
                  {r.title}
                </Link>
                {r.spoiler && !revealed.has(r.id) ? (
                  <button type="button" onClick={() => setRevealed(new Set(revealed).add(r.id))} className="mt-2 block w-full rounded-lg bg-secondary/60 py-4 text-xs text-muted-foreground hover:text-foreground">
                    这篇长评可能包含剧透，点击展开
                  </button>
                ) : (
                  <p className="mt-2 line-clamp-4 break-words text-sm leading-relaxed text-muted-foreground">{r.content}</p>
                )}
                <Link to={`/article/${r.articleId}`} className="mt-2 inline-block text-xs text-primary hover:underline">阅读全文</Link>
              </div>
            ) : (
              <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/90">{r.content}</p>
            )}
            <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
              <span>{r.time}</span>
              {r.progress && <span>· {r.progress}</span>}
              {r.likes > 0 && (
                <span className="ml-auto flex items-center gap-1">
                  <ThumbsUp className="h-3 w-3" />
                  {formatCount(r.likes)}
                </span>
              )}
            </p>
          </article>
        ))}
      </div>
      <PagedFooter list={list} empty={kind === "long" ? "还没有长评" : "还没有短评"} icon={MessageSquareQuote} />
    </section>
  );
}
