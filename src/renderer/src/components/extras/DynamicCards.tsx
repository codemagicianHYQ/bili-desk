import { useState, type SyntheticEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { BellRing, Check, Hash, Loader2, Play } from "lucide-react";
import type { DynamicLinkCard, DynamicReserveCard } from "@shared/types/extras";
import { BiliImage } from "@/components/ui/bili-image";
import { openBiliHref } from "@/lib/open-bili-href";
import { cn } from "@/lib/utils";
import { extra, extraError } from "./kit";

/** 动态卡片整体可点击，子控件要拦住冒泡 */
const isolate = {
  onClick: (e: SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
  },
  onKeyDown: (e: SyntheticEvent) => e.stopPropagation(),
};

export function DynamicTopicChip({ topic }: { topic: { id: number; name: string } }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  if (pathname === `/topic/${topic.id}`) return null;
  return (
    <button
      type="button"
      {...isolate}
      onClick={(e) => {
        isolate.onClick(e);
        navigate(`/topic/${topic.id}?name=${encodeURIComponent(topic.name)}`);
      }}
      className="inline-flex max-w-full items-center gap-1 rounded-full bg-[#00aeec]/10 py-1 pl-1.5 pr-3 text-xs font-medium text-[#00aeec] transition-colors hover:bg-[#00aeec]/20"
    >
      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#00aeec] text-white">
        <Hash className="h-2.5 w-2.5" strokeWidth={3} />
      </span>
      <span className="truncate">{topic.name}</span>
    </button>
  );
}

// 列表滚动或切换页面后保留刚改过的预约状态
type ReserveState = Pick<DynamicReserveCard, "status" | "total" | "countText">;
const changed = new Map<number, ReserveState>();

export function DynamicReserveView({ card, dynamicId }: { card: DynamicReserveCard; dynamicId: string }) {
  const navigate = useNavigate();
  const [state, setState] = useState<ReserveState>(() => changed.get(card.rid) ?? card);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const on = card.mode === "toggle" && state.status === 2;
  const hint = [card.when, state.countText].filter(Boolean).join(" · ");
  const showButton = card.mode === "toggle" || (card.mode === "jump" && card.jumpUrl);

  const act = async () => {
    if (card.mode === "jump") {
      void openBiliHref(card.jumpUrl, navigate);
      return;
    }
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await extra("toggleReserve", card.rid, dynamicId, state.status, state.total);
      const merged = {
        status: next.status,
        total: next.countText ? next.total : state.total,
        countText: state.countText && next.countText ? next.countText : state.countText,
      };
      changed.set(card.rid, merged);
      setState(merged);
    } catch (err) {
      setError(extraError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg bg-black/25 px-3 py-2.5">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#00aeec]/15 text-[#00aeec]">
          <BellRing className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" title={card.title}>{card.title}</p>
          {hint && <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p>}
        </div>
        {showButton && (
          <button
            type="button"
            disabled={card.disabled || busy}
            title={on && !card.disabled ? "点击取消预约" : undefined}
            {...isolate}
            onClick={(e) => {
              isolate.onClick(e);
              void act();
            }}
            className={cn(
              "flex shrink-0 items-center gap-1 rounded-md px-3.5 py-1.5 text-sm transition-opacity",
              on || card.disabled ? "bg-white/10 text-muted-foreground" : "bg-[#00aeec] text-white hover:opacity-90",
            )}
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : on && <Check className="h-3.5 w-3.5" />}
            {on ? card.checkText : card.uncheckText}
          </button>
        )}
      </div>
      {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
    </div>
  );
}

export function DynamicLinkView({ card }: { card: DynamicLinkCard }) {
  const navigate = useNavigate();
  const video = card.kind === "video";
  return (
    <button
      type="button"
      {...isolate}
      onClick={(e) => {
        isolate.onClick(e);
        void openBiliHref(card.jumpUrl, navigate);
      }}
      className="group block w-full rounded-lg bg-black/25 p-2.5 text-left transition-colors hover:bg-black/35"
    >
      {card.head && <span className="mb-2 block text-xs text-muted-foreground">{card.head}</span>}
      <span className="flex items-center gap-3">
        {card.cover && (
          <span className={cn("relative shrink-0 overflow-hidden rounded-md bg-white/10", video ? "h-[68px] w-[120px]" : "h-14 w-14")}>
            <BiliImage src={card.cover} alt="" className="h-full w-full object-cover" />
            {video && (
              <>
                <span className="absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 transition-opacity group-hover:opacity-100">
                  <Play className="h-5 w-5 fill-white text-white" />
                </span>
                {card.duration && <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[10px] text-white">{card.duration}</span>}
              </>
            )}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className={cn("text-sm font-medium group-hover:text-[#00aeec]", video ? "line-clamp-2" : "block truncate")}>{card.title}</span>
          {card.desc && <span className="mt-1 block truncate text-xs text-muted-foreground">{card.desc}</span>}
        </span>
        {card.buttonText && <span className="shrink-0 rounded-md bg-[#00aeec] px-3.5 py-1.5 text-sm text-white">{card.buttonText}</span>}
      </span>
    </button>
  );
}
