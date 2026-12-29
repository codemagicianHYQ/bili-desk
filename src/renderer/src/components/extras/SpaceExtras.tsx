import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Headphones, MessageSquare, Music2, Play, Star, Zap } from "lucide-react";
import type { ChargeRank, ChargeRankItem, ExtraPage, UpAudio, UpMedia } from "@shared/types/extras";
import { BiliImage } from "@/components/ui/bili-image";
import { cn, formatCount } from "@/lib/utils";
import { Avatar, bigCount, Empty, extra, Modal, PagedFooter, RankNo, Retry, Segmented, Spinner, useExtra, useOpenUser, usePaged } from "./kit";

function Head({ title, count }: { title: string; count: number }) {
  return (
    <h3 className="mb-3 text-base font-medium">
      {title}
      <span className="ml-1.5 text-sm font-normal text-muted-foreground">{count}</span>
    </h3>
  );
}

function CollectionDialog({ item, onClose }: { item: UpMedia["collections"][number]; onClose: () => void }) {
  const { data, error, reload } = useExtra(String(item.id), () => extra("articleCollection", item.id));
  const [order, setOrder] = useState<"asc" | "desc">("asc");
  const rows = (data?.articles ?? []).map((a, i) => ({ ...a, no: i + 1 }));
  if (order === "desc") rows.reverse();
  return (
    <Modal
      title={item.name}
      subtitle={`${item.count} 篇 · ${formatCount(item.read)} 阅读`}
      icon={BookOpen}
      onClose={onClose}
      className="max-w-xl"
      bodyClassName="px-3 py-3"
      toolbar={rows.length > 10 && <Segmented value={order} onChange={setOrder} options={[{ id: "asc", label: "正序" }, { id: "desc", label: "倒序" }]} />}
    >
      {error ? (
        <Retry error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : data.articles.length === 0 ? (
        <Empty text="文集里还没有文章" icon={BookOpen} />
      ) : (
        <>
          {data.summary && <p className="mb-2 px-2 text-sm text-muted-foreground">{data.summary}</p>}
          <ol>
            {rows.map((a) => (
              <li key={a.id}>
                <Link to={`/article/${a.id}`} onClick={onClose} className="flex items-center gap-3 rounded-lg px-2 py-2.5 text-sm transition-colors hover:bg-secondary/60 hover:text-primary">
                  <span className="w-7 shrink-0 text-xs tabular-nums text-muted-foreground">{a.no}</span>
                  <span className="min-w-0 flex-1 truncate">{a.title}</span>
                  <span className="text-xs text-muted-foreground">{formatCount(a.view)}</span>
                </Link>
              </li>
            ))}
          </ol>
        </>
      )}
    </Modal>
  );
}

function UpAudios({ mid, first }: { mid: number; first: ExtraPage<UpAudio> }) {
  const list = usePaged(String(mid), async (c) => (c ? extra("upAudios", mid, Number(c)) : first), (a) => a.sid);
  return (
    <section>
      <Head title="音频" count={first.total} />
      <div className="grid gap-2 md:grid-cols-2">
        {list.items.map((a) => (
          <Link key={a.sid} to={`/audio/${a.sid}`} className="group flex items-center gap-3 rounded-xl border border-border bg-card/60 p-2.5 transition-colors hover:bg-secondary/40">
            <span className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">
              {a.cover ? <BiliImage src={a.cover} alt="" className="h-full w-full object-cover" /> : <Music2 className="h-5 w-5 text-muted-foreground" />}
              <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                <Play className="h-5 w-5 fill-white text-white" />
              </span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium group-hover:text-primary">{a.title}</span>
              <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                <Headphones className="h-3 w-3" />
                {formatCount(a.play)}
                <span className="ml-1 truncate">{a.author}</span>
              </span>
            </span>
          </Link>
        ))}
      </div>
      <PagedFooter list={list} empty="暂无音频" />
    </section>
  );
}

export function useUpMedia(mid: number) {
  return useExtra(mid ? String(mid) : null, () => extra("upMedia", mid));
}

export function UpMediaSections({ mid, data }: { mid: number; data: UpMedia | null }) {
  const [open, setOpen] = useState<UpMedia["collections"][number] | null>(null);
  const [all, setAll] = useState(false);
  if (!data) return null;
  const { collections, audios } = data;
  return (
    <>
      {collections.length > 0 && (
        <section>
          <Head title="文集" count={collections.length} />
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {(all ? collections : collections.slice(0, 6)).map((c) => (
              <button key={c.id} type="button" onClick={() => setOpen(c)} className="group flex items-center gap-3 rounded-xl border border-border bg-card/60 p-2.5 text-left transition-colors hover:bg-secondary/40">
                <span className="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary/10 text-primary">
                  {c.cover ? <BiliImage src={c.cover} alt="" className="h-full w-full object-cover" /> : <BookOpen className="h-5 w-5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium group-hover:text-primary">{c.name}</span>
                  <span className="mt-1 block truncate text-xs text-muted-foreground">
                    {c.count} 篇 · {formatCount(c.read)} 阅读
                  </span>
                </span>
              </button>
            ))}
          </div>
          {collections.length > 6 && (
            <button type="button" onClick={() => setAll(!all)} className="mx-auto mt-4 block text-xs text-muted-foreground hover:text-primary">
              {all ? "收起" : `展开全部 ${collections.length} 个`}
            </button>
          )}
        </section>
      )}
      {audios.items.length > 0 && <UpAudios mid={mid} first={audios} />}
      {open && <CollectionDialog item={open} onClose={() => setOpen(null)} />}
    </>
  );
}

export function AudioMetaInfo({ sid }: { sid: number }) {
  const { data } = useExtra(String(sid), () => extra("audioMeta", sid));
  if (!data) return null;
  const stats = [
    [Headphones, data.play, "播放"],
    [Star, data.collect, "收藏"],
    [MessageSquare, data.comment, "评论"],
  ] as const;
  return (
    <div className="mt-3 space-y-3 text-xs text-white/70">
      {data.play > 0 && (
        <div className="flex justify-center gap-4">
          {stats.map(([Icon, n, label]) => (
            <span key={label} title={label} className="flex items-center gap-1">
              <Icon className="h-3.5 w-3.5" />
              {formatCount(n)}
            </span>
          ))}
        </div>
      )}
      {data.tags.length > 0 && (
        <div className="flex flex-wrap justify-center gap-1.5">
          {data.tags.map((t) => (
            <span key={t} className="rounded-full bg-white/10 px-2 py-0.5 text-[11px]">{t}</span>
          ))}
        </div>
      )}
      {data.members.length > 0 && (
        <dl className="max-h-28 space-y-1 overflow-y-auto text-[11px]">
          {data.members.map((m) => (
            <div key={m.role}>
              <dt className="inline text-white/50">{m.role}：</dt>
              <dd className="inline">{m.names}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function ChargeRow({ item, onOpen }: { item: ChargeRankItem; onOpen: (mid: number) => void }) {
  return (
    <button type="button" onClick={() => onOpen(item.mid)} className="group flex items-center gap-3 rounded-xl border border-border/70 bg-card/50 px-3 py-2.5 text-left transition-colors hover:border-amber-400/40 hover:bg-amber-500/5">
      <RankNo rank={item.rank} />
      <Avatar src={item.face} />
      <span className="min-w-0 flex-1 truncate text-sm group-hover:text-primary">{item.name}</span>
      {item.days > 0 && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{item.days} 天</span>}
    </button>
  );
}

export function ChargeRanking({ mid, fallback }: { mid: number; fallback: ReactNode }) {
  const openUser = useOpenUser();
  const base = useExtra(String(mid), async () => {
    const [monthly, custom] = await Promise.allSettled([extra("chargeRank", mid, 0, 1), extra("chargeRank", mid, -1, 1)]);
    if (monthly.status === "rejected" && custom.status === "rejected") throw monthly.reason;
    const pick = (r: PromiseSettledResult<ChargeRank>) => (r.status === "fulfilled" && r.value.items.length ? r.value : null);
    return { monthly: pick(monthly), custom: pick(custom) };
  });
  const [picked, setPicked] = useState(0);
  const monthly = base.data?.monthly;
  const custom = base.data?.custom;
  const first = monthly ?? custom;
  const level = picked || first?.level || 0;
  const list = usePaged(
    first ? `${mid}:${level}` : null,
    async (c) => (!c && first?.level === level ? first : !c && level < 0 && custom ? custom : extra("chargeRank", mid, level, Number(c) || 1)),
    (r) => r.mid || r.rank,
  );

  if (base.error) return <Retry error={base.error} onRetry={base.reload} />;
  if (!base.data) return <Spinner />;
  if (!first) return <>{fallback}</>;

  const tabs = [
    ...(monthly ? (monthly.levels.length ? monthly.levels.map((l) => ({ id: l.id, label: l.name, sub: l.price ? `¥${l.price}/月` : "" })) : [{ id: monthly.level, label: "包月充电", sub: "" }]) : []),
    ...(custom ? [{ id: -1, label: "本月充电", sub: "" }] : []),
  ];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-amber-400/25 bg-gradient-to-r from-amber-500/15 to-transparent p-5">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-md shadow-amber-500/25">
          <Zap className="h-5 w-5 fill-current" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">充电排行</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {list.total > 0 ? `${level < 0 ? "本月" : "该档位"}共 ${bigCount(list.total)} 人为 TA 充电` : "感谢每一位支持者"}
          </p>
        </div>
        {monthly?.mine && monthly.level === level && (
          <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs text-amber-600 dark:text-amber-400">
            我的排名 {monthly.mine.rank} · 已充电 {monthly.mine.days} 天
          </span>
        )}
      </div>
      {tabs.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={t.id === level}
              onClick={() => setPicked(t.id)}
              className={cn("rounded-full border px-3.5 py-1.5 text-xs transition-colors", t.id === level ? "border-amber-400/60 bg-amber-500/15 font-medium text-amber-500" : "border-border text-muted-foreground hover:text-foreground")}
            >
              {t.label}
              {t.sub && <span className="ml-1.5 opacity-70">{t.sub}</span>}
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-2 md:grid-cols-2">
        {list.items.map((r) => (
          <ChargeRow key={r.mid || r.rank} item={r} onOpen={openUser} />
        ))}
      </div>
      <PagedFooter list={list} empty="这个档位还没有人上榜" icon={Zap} />
    </section>
  );
}
