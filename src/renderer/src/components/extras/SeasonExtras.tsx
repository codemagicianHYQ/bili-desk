import { isPhoneWidth } from "@/lib/platform";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Clapperboard, Info, Sparkles } from "lucide-react";
import type { SeasonEpisode } from "@shared/types";
import type { SeasonExtras } from "@shared/types/extras";
import { BiliImage } from "@/components/ui/bili-image";
import { cn, formatDuration } from "@/lib/utils";
import { extra, Modal, useExtra } from "./kit";

export function SeasonInfo({ title, info }: { title: string; info: SeasonExtras }) {
  const [open, setOpen] = useState(false);
  const credits = [["角色声优", info.actors], ["制作信息", info.staff]].filter(([, v]) => v);
  if (!info.tags.length && !credits.length) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {info.tags.map((t) => (
        <span key={t} className="rounded-md bg-secondary/70 px-2 py-0.5 text-xs text-muted-foreground">{t}</span>
      ))}
      {credits.length > 0 && (
        <button type="button" onClick={() => setOpen(true)} className="flex items-center gap-1 px-1 text-xs text-primary hover:underline">
          <Info className="h-3.5 w-3.5" />
          演职人员
        </button>
      )}
      {open && (
        <Modal title={title} subtitle="演职人员" icon={Info} onClose={() => setOpen(false)} className="max-w-2xl">
          <div className="grid gap-6 sm:grid-cols-2">
            {credits.map(([label, text]) => (
              <div key={label}>
                <h3 className="mb-2 text-sm font-medium">{label}</h3>
                <p className="whitespace-pre-wrap text-xs leading-6 text-muted-foreground">{text}</p>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}

export function SeasonSeries({ current, series }: { current: number; series: SeasonExtras["series"] }) {
  const [all, setAll] = useState(false);
  if (series.length < 2) return null;
  const limit = 8;
  const shown = all || isPhoneWidth() ? series : series.filter((s, i) => i < limit || s.seasonId === current);
  return (
    <nav aria-label="同系列" className="m-chips flex flex-wrap gap-2" ref={isPhoneWidth() ? (el) => { const a = el?.querySelector<HTMLElement>("[aria-current]"); if (el && a && !el.dataset.scrolled) { el.dataset.scrolled = "1"; el.scrollLeft = a.offsetLeft - el.offsetLeft - 12; } } : undefined}>
      {shown.map((s) => (
        <Link
          key={s.seasonId}
          to={`/season/bangumi/${s.seasonId}`}
          aria-current={s.seasonId === current ? "page" : undefined}
          onClick={(e) => s.seasonId === current && e.preventDefault()}
          className={cn("rounded-lg border px-3 py-1.5 text-sm transition-colors", s.seasonId === current ? "border-primary/50 bg-primary/10 font-medium text-primary" : "border-border text-muted-foreground hover:border-primary/30 hover:text-foreground")}
        >
          {s.title}
        </Link>
      ))}
      {series.length > limit && !isPhoneWidth() && (
        <button type="button" onClick={() => setAll(!all)} className="px-2 text-xs text-muted-foreground hover:text-primary">
          {all ? "收起" : `全部 ${series.length} 部`}
        </button>
      )}
    </nav>
  );
}

export function SeasonSections({ sections, active, onPick }: { sections: SeasonExtras["sections"]; active?: number; onPick: (ep: SeasonEpisode) => void }) {
  const [picked, setPicked] = useState(() => sections.find((s) => s.episodes.some((e) => e.epId === active))?.id ?? 0);
  const section = sections.find((s) => s.id === picked) ?? sections[0];
  if (!section) return null;
  return (
    <section className="space-y-3 pt-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-2 flex items-center gap-2 font-medium">
          <Clapperboard className="h-4 w-4 text-primary" />
          {sections.length > 1 ? "更多内容" : section.title}
        </h2>
        {sections.length > 1 &&
          sections.map((s) => (
            <button key={s.id} type="button" aria-pressed={s.id === section.id} onClick={() => setPicked(s.id)} className={cn("rounded-full px-3 py-1 text-xs transition-colors", s.id === section.id ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}>
              {s.title} <span className="opacity-60">{s.episodes.length}</span>
            </button>
          ))}
      </div>
      <div key={section.id} className="flex gap-3 overflow-x-auto pb-2">
        {section.episodes.map((ep) => (
          <button key={ep.epId} type="button" onClick={() => onPick(ep)} className="group w-44 shrink-0 text-left">
            <span className={cn("relative m-0.5 block aspect-video overflow-hidden rounded-lg bg-muted", ep.epId === active && "ring-2 ring-primary")}>
              {ep.cover && <BiliImage src={ep.cover} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />}
              {ep.badge && <span className="absolute right-1 top-1 rounded bg-[#FB7299] px-1.5 text-[10px] leading-4 text-white">{ep.badge}</span>}
              {ep.duration > 0 && <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[10px] text-white">{formatDuration(ep.duration)}</span>}
            </span>
            <span className={cn("mt-1.5 line-clamp-2 px-0.5 text-xs group-hover:text-primary", ep.epId === active && "text-primary")}>{ep.title}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function SeasonRelated({ seasonId }: { seasonId: number }) {
  const { data } = useExtra(String(seasonId), () => extra("bangumiRelated", seasonId));
  const [all, setAll] = useState(false);
  if (!data?.length) return null;
  return (
    <section className="space-y-3 pt-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-medium">
          <Sparkles className="h-4 w-4 text-primary" />
          相关推荐
        </h2>
        {data.length > 6 && (
          <button type="button" onClick={() => setAll(!all)} className="text-xs text-muted-foreground hover:text-primary">{all ? "收起" : "展开更多"}</button>
        )}
      </div>
      <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 md:grid-cols-6">
        {(all ? data : data.slice(0, 6)).map((it) => (
          <Link key={it.seasonId} to={`/season/bangumi/${it.seasonId}`} className="group min-w-0">
            <div className="relative aspect-[3/4] overflow-hidden rounded-xl bg-muted">
              <BiliImage src={it.cover} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
              {it.badge && <span className="absolute right-1.5 top-1.5 rounded px-1.5 py-px text-[10px] text-white" style={{ background: it.badgeColor || "#FB7299" }}>{it.badge}</span>}
              {it.rating && (
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2 pb-1.5 pt-6 text-sm font-bold text-orange-400">{it.rating}</span>
              )}
            </div>
            <p className="mt-2 truncate text-sm group-hover:text-primary" title={it.title}>{it.title}</p>
            <p className="truncate text-xs text-muted-foreground">{it.desc}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
