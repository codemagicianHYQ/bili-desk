import { useEffect, useRef, useState } from "react";
import { Anchor, Check, Flame, HeartHandshake, Lock, Palette } from "lucide-react";
import type { LiveRankKind } from "@shared/types/extras";
import { cn, formatCount } from "@/lib/utils";
import { Avatar, extra, Medal, PagedFooter, RankNo, Retry, Spinner, useExtra, useOpenUser, usePaged } from "./kit";

export type LiveTab = "chat" | LiveRankKind;

const RANKS = {
  online: { name: "在线观众", Icon: Flame, bg: "from-orange-500/15", fg: "text-orange-500", empty: "暂时没有在线观众" },
  guard: { name: "大航海", Icon: Anchor, bg: "from-sky-500/15", fg: "text-sky-500", empty: "还没有大航海成员" },
  fans: { name: "粉丝团", Icon: HeartHandshake, bg: "from-pink-500/15", fg: "text-pink-500", empty: "还没有粉丝团成员" },
};

const GUARDS: Record<number, [string, string]> = {
  1: ["总督", "bg-orange-500/15 text-orange-500"],
  2: ["提督", "bg-violet-500/15 text-violet-500"],
  3: ["舰长", "bg-sky-500/15 text-sky-500"],
};

export function LiveTabs({ value, onChange }: { value: LiveTab; onChange: (t: LiveTab) => void }) {
  const tabs: Array<[LiveTab, string]> = [["chat", "互动"], ["online", "在线榜"], ["guard", "大航海"], ["fans", "粉丝团"]];
  return (
    <div role="tablist" className="grid shrink-0 grid-cols-4 border-b border-border">
      {tabs.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={id === value}
          onClick={() => onChange(id)}
          className={cn("relative py-2 text-xs font-medium transition-colors", id === value ? "text-primary after:absolute after:bottom-0 after:left-1/2 after:h-0.5 after:w-6 after:-translate-x-1/2 after:rounded-full after:bg-primary" : "text-muted-foreground hover:text-foreground")}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function LiveRankList({ kind, roomId, uid }: { kind: LiveRankKind; roomId: number; uid: number }) {
  const openUser = useOpenUser();
  const list = usePaged(`${kind}:${uid}`, (c) => extra("liveRank", kind, roomId, uid, Number(c) || 1), (r) => r.mid || -r.rank);
  const { name, Icon, bg, fg, empty } = RANKS[kind];
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-2">
      {list.total > 0 && (
        <div className={cn("mb-2 flex items-center gap-2 rounded-xl bg-gradient-to-r to-transparent px-3 py-2.5 text-xs", bg)}>
          <Icon className={cn("h-4 w-4", fg)} />
          <span>
            {name} <b className="text-sm">{formatCount(list.total)}</b> 人
          </span>
        </div>
      )}
      {list.items.map((r) => {
        const g = GUARDS[r.guardLevel];
        return (
          <button key={r.mid || -r.rank} type="button" onClick={() => openUser(r.mid)} className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors hover:bg-secondary/60">
            <RankNo rank={r.rank} />
            <Avatar src={r.face} className="h-8 w-8" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px]">{r.name}</p>
              <div className="mt-0.5 flex items-center gap-1">
                <Medal medal={r.medal} />
                {g && <span className={cn("rounded px-1 text-[10px] leading-4", g[1])}>{g[0]}</span>}
              </div>
            </div>
            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{r.value}</span>
          </button>
        );
      })}
      <PagedFooter list={list} empty={empty} icon={Icon} />
    </div>
  );
}

export const WHITE = 0xffffff;

export function DanmuColorPicker({ roomId, value, onChange }: { roomId: number; value: number; onChange: (c: number) => void }) {
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { data, error, reload } = useExtra(asked ? String(roomId) : null, () => extra("liveDanmuColors", roomId));

  useEffect(() => onChange(WHITE), [roomId, onChange]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const groups = [...new Set(data?.map((c) => c.group))];
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        title="弹幕颜色"
        aria-label="弹幕颜色"
        aria-expanded={open}
        onClick={() => {
          setAsked(true);
          setOpen(!open);
        }}
        className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:text-foreground"
        style={value !== WHITE ? { color: `#${value.toString(16).padStart(6, "0")}` } : undefined}
      >
        <Palette className="h-4 w-4" />
      </button>
      {open && (
        <div data-glass-popover role="menu" className="bili-glass absolute bottom-10 left-0 z-30 w-72 space-y-3 rounded-2xl border border-border bg-card p-4 shadow-2xl">
          {error ? <Retry error={error} onRetry={reload} /> : !data ? <Spinner className="py-6" /> : null}
          {groups.map((g) => (
            <div key={g}>
              <p className="mb-2 text-xs text-muted-foreground">{g}</p>
              <div className="flex flex-wrap gap-2">
                {data!.filter((c) => c.group === g).map((c) => (
                  <button
                    key={`${c.value}-${c.name}`}
                    type="button"
                    disabled={!c.available}
                    title={c.available ? c.name : `${c.name}（未解锁）`}
                    aria-label={c.name}
                    onClick={() => {
                      onChange(c.value);
                      setOpen(false);
                    }}
                    className={cn("flex h-7 w-7 items-center justify-center rounded-full border border-black/10 ring-offset-2 ring-offset-card transition-transform hover:scale-110 disabled:opacity-35 disabled:hover:scale-100", c.available && c.value === value && "ring-2 ring-primary")}
                    style={{ background: c.hex }}
                  >
                    {!c.available ? <Lock className="h-3 w-3 text-black/70" /> : c.value === value && <Check className="h-3.5 w-3.5 text-black/70" />}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
