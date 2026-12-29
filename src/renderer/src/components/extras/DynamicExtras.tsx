import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, Clock, Gift, MessageCircle, Share2, ThumbsUp, Trophy, Users } from "lucide-react";
import { BiliEmoteText } from "@/components/comment/BiliEmoteText";
import { BiliImage } from "@/components/ui/bili-image";
import { cn, formatCount } from "@/lib/utils";
import { Avatar, extra, minuteTime, PagedFooter, Segmented, useExtra, useOpenUser, usePaged } from "./kit";

const TIER_STYLE = [
  "bg-amber-500/15 text-amber-500",
  "bg-slate-400/20 text-slate-400",
  "bg-orange-500/15 text-orange-500",
];

const LOTTERY_TITLES: Record<number, string> = { 10: "预约抽奖", 12: "充电抽奖" };

export function LotteryDetailCard({ id, type = 1 }: { id: string; type?: number }) {
  const { data } = useExtra(`${type}:${id}`, () => extra("lotteryDetail", id, type));
  const openUser = useOpenUser();
  const [expanded, setExpanded] = useState(false);
  if (!data) return null;

  return (
    <section className="overflow-hidden rounded-2xl border border-rose-400/25 bg-gradient-to-br from-rose-500/10 via-card/60 to-amber-500/10">
      <div className="flex flex-wrap items-center gap-3 px-5 pt-4">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-rose-400 to-pink-600 text-white shadow-md shadow-rose-500/25">
          <Gift className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            {LOTTERY_TITLES[type] ?? "互动抽奖"}
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-medium",
                data.drawn ? "bg-secondary text-muted-foreground" : "bg-rose-500 text-white",
              )}
            >
              {data.drawn ? "已开奖" : "进行中"}
            </span>
          </h3>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {minuteTime(data.drawTime)} 开奖
            </span>
            <span className="flex items-center gap-1">
              <Users className="h-3 w-3" />
              {formatCount(data.participants)} 人参与
            </span>
            {!data.drawn && data.atCount > 0 && <span>需 @ {data.atCount} 位好友</span>}
          </p>
        </div>
        {data.participated && (
          <span className="flex items-center gap-1 text-xs font-medium text-emerald-500">
            <CheckCircle2 className="h-4 w-4" />
            已参与
          </span>
        )}
      </div>

      <div className="space-y-2.5 p-4">
        {data.prizes.map((p, i) => (
          <div key={p.label} className="rounded-xl bg-background/60 p-3">
            <div className="flex items-center gap-3">
              {p.image && (
                <BiliImage src={p.image} alt="" className="h-12 w-12 rounded-lg object-cover" />
              )}
              <span className={cn("flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold", TIER_STYLE[i])}>
                <Trophy className="h-3 w-3" />
                {p.label}
              </span>
              <p className="min-w-0 flex-1 text-sm font-medium">{p.name}</p>
              <span className="shrink-0 text-xs text-muted-foreground">× {p.count}</span>
            </div>
            {p.winners.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-dashed border-border pt-3">
                <span className="mr-1 text-xs text-muted-foreground">中奖用户</span>
                {(expanded ? p.winners : p.winners.slice(0, 8)).map((w) => (
                  <button
                    key={w.mid}
                    type="button"
                    onClick={() => openUser(w.mid)}
                    className="flex items-center gap-1.5 rounded-full bg-secondary/70 py-0.5 pl-0.5 pr-2.5 text-xs transition-colors hover:bg-primary/15 hover:text-primary"
                  >
                    <Avatar src={w.face} className="h-5 w-5" />
                    {w.name}
                  </button>
                ))}
                {!expanded && p.winners.length > 8 && (
                  <button type="button" onClick={() => setExpanded(true)} className="px-1 text-xs text-primary hover:underline">
                    展开全部 {p.winners.length} 人
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function InteractionList({ id, kind }: { id: string; kind: "forward" | "like" }) {
  const navigate = useNavigate();
  const openUser = useOpenUser();
  const list = usePaged(
    `${id}:${kind}`,
    (c) => extra("dynamicInteractions", id, kind, c),
    (it) => it.key,
  );
  const forward = kind === "forward";
  return (
    <div className="pt-4">
      <div className={forward ? "space-y-1" : "grid gap-1 sm:grid-cols-2"}>
        {list.items.map((it) => (
          <div key={it.key} className="flex gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-secondary/50">
            <button type="button" onClick={() => openUser(it.mid)} className="self-start">
              <Avatar src={it.face} />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <button type="button" onClick={() => openUser(it.mid)} className="truncate text-sm font-medium hover:text-primary">
                  {it.name}
                </button>
                {it.time && <span className="shrink-0 text-xs text-muted-foreground">{it.time}</span>}
              </div>
              {forward ? (
                <button
                  type="button"
                  onClick={() => navigate(`/dynamic/${it.dynamicId}`)}
                  className="mt-1 block w-full whitespace-pre-wrap break-words text-left text-sm leading-relaxed text-foreground/85 hover:text-foreground"
                >
                  <BiliEmoteText text={it.text} emotes={it.emotes} size={20} />
                </button>
              ) : (
                <p className="text-xs text-muted-foreground">{it.text}</p>
              )}
            </div>
          </div>
        ))}
      </div>
      <PagedFooter list={list} empty={forward ? "还没有人转发" : "还没有人点赞"} icon={forward ? Share2 : ThumbsUp} />
    </div>
  );
}

export function DynamicInteractionTabs({
  id,
  reply,
  forward,
  like,
  children,
}: {
  id: string;
  reply: number;
  forward: number;
  like: number;
  children: ReactNode;
}) {
  const [tab, setTab] = useState<"reply" | "forward" | "like">("reply");
  const label = (Icon: typeof Share2, text: string, n: number) => (
    <>
      <Icon className="h-3.5 w-3.5" />
      {text}
      <span className="font-normal opacity-70">{formatCount(n)}</span>
    </>
  );
  return (
    <div>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { id: "reply", label: label(MessageCircle, "评论", reply) },
          { id: "forward", label: label(Share2, "转发", forward) },
          { id: "like", label: label(ThumbsUp, "赞", like) },
        ]}
      />
      <div className={tab === "reply" ? "pt-4" : "hidden"}>{children}</div>
      {tab !== "reply" && <InteractionList id={id} kind={tab} />}
    </div>
  );
}
