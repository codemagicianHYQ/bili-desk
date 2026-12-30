import { IS_MOBILE } from "@/lib/platform";
import { useId, useState } from "react";
import { BarChart3, Coins, MapPin, MessageCircle, MessageSquareText, Play, Share2, ShieldCheck, Star, ThumbsUp, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { bigCount, Empty, extra, minuteTime, Modal, Retry, Spinner, useExtra } from "./kit";

const ICONS: Record<string, [LucideIcon, string]> = {
  click: [Play, "bg-sky-500/15 text-sky-500"],
  fans: [Users, "bg-violet-500/15 text-violet-500"],
  like: [ThumbsUp, "bg-pink-500/15 text-pink-500"],
  coin: [Coins, "bg-amber-500/15 text-amber-500"],
  fav: [Star, "bg-orange-500/15 text-orange-500"],
  share: [Share2, "bg-emerald-500/15 text-emerald-500"],
  reply: [MessageCircle, "bg-indigo-500/15 text-indigo-500"],
  dm: [MessageSquareText, "bg-teal-500/15 text-teal-500"],
};

const signed = (n: number) => (n > 0 ? `+${bigCount(n)}` : n < 0 ? `-${bigCount(-n)}` : "0");
const day = (ts: number) => {
  const d = new Date(ts * 1000);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

function TrendChart({ points }: { points: Array<{ date: number; value: number }> }) {
  const gid = useId();
  const [hover, setHover] = useState<number | null>(null);
  const W = 800;
  const H = 200;
  const values = points.map((p) => p.value);
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const x = (i: number) => (points.length > 1 ? (i / (points.length - 1)) * W : W / 2);
  const y = (v: number) => 12 + ((max - v) / (max - min)) * (H - 24);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const active = hover === null ? null : points[hover];

  return (
    <div>
      <div
        className="relative h-52 text-primary"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left) / r.width) * (points.length - 1));
          setHover(Math.max(0, Math.min(points.length - 1, i)));
        }}
        onMouseLeave={() => !IS_MOBILE && setHover(null)}
        onPointerDown={(e) => {
          if (!IS_MOBILE) return;
          const r = e.currentTarget.getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left) / r.width) * (points.length - 1));
          setHover(Math.max(0, Math.min(points.length - 1, i)));
        }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full w-full overflow-visible">
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[max, (max + min) / 2, min].map((v) => (
            <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} className="stroke-border" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={`${line} L${x(points.length - 1)},${y(0)} L0,${y(0)} Z`} fill={`url(#${gid})`} />
          <path d={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="pointer-events-none absolute left-0 top-0 text-[10px] text-muted-foreground">{bigCount(max)}</span>
        {active && hover !== null && (
          <>
            <span className="pointer-events-none absolute inset-y-0 w-px bg-primary/30" style={{ left: `${(x(hover) / W) * 100}%` }} />
            <span className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-primary" style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(active.value) / H) * 100}%` }} />
            <span
              className="pointer-events-none absolute top-0 whitespace-nowrap rounded-lg border border-border bg-card px-2.5 py-1 text-xs text-foreground shadow-md"
              style={{ left: `${(x(hover) / W) * 100}%`, transform: `translateX(${hover > points.length / 2 ? "calc(-100% - 8px)" : "8px"})` }}
            >
              {day(active.date)} <b className="ml-1 tabular-nums">{signed(active.value)}</b>
            </span>
          </>
        )}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-muted-foreground">
        <span>{day(points[0].date)}</span>
        <span>{day(points[Math.floor(points.length / 2)].date)}</span>
        <span>{day(points[points.length - 1].date)}</span>
      </div>
    </div>
  );
}

export function CreatorDashboard() {
  const stats = useExtra("creator", () => extra("creatorStats"));
  const [type, setType] = useState(1);
  const trend = useExtra(stats.data ? String(type) : null, () => extra("creatorTrend", type));

  if (stats.error) return <Retry error={stats.error} onRetry={stats.reload} />;
  if (!stats.data) return <Spinner />;
  if (stats.data.every((m) => m.total === 0)) return <Empty text="发布稿件后，这里会显示你的创作数据" icon={BarChart3} />;
  const current = stats.data.find((m) => m.trend === type);
  const sum = trend.data?.reduce((s, p) => s + p.value, 0) ?? 0;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.data.map((m) => {
          const [Icon, tone] = ICONS[m.key] ?? ICONS.click;
          return (
            <button
              key={m.key}
              type="button"
              disabled={!m.trend}
              aria-pressed={m.trend === type}
              onClick={() => setType(m.trend)}
              className={cn(
                "rounded-2xl border bg-card/60 p-4 text-left transition-all disabled:cursor-default",
                m.trend === type ? "border-primary/60 bg-primary/5 shadow-sm" : "border-border/70 enabled:hover:border-primary/30",
              )}
            >
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className={cn("flex h-7 w-7 items-center justify-center rounded-lg", tone)}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
                {m.label}
              </span>
              <span className="mt-3 block text-2xl font-semibold tabular-nums" title={m.total.toLocaleString()}>{bigCount(m.total)}</span>
              <span className={cn("mt-0.5 block text-xs tabular-nums", m.inc > 0 ? "text-emerald-500" : m.inc < 0 ? "text-red-400" : "text-muted-foreground/70")}>
                较前日 {signed(m.inc)}
              </span>
            </button>
          );
        })}
      </div>
      <section className="rounded-2xl border border-border/70 bg-card/60 p-5">
        <div className="mb-5 flex items-baseline justify-between">
          <h3 className="text-sm font-medium">近 30 天{current?.label}趋势</h3>
          {trend.data && <span className="text-xs text-muted-foreground">合计 <b className="text-sm text-foreground">{signed(sum)}</b></span>}
        </div>
        {trend.error ? (
          <Retry error={trend.error} onRetry={trend.reload} />
        ) : !trend.data ? (
          <Spinner className="h-[236px] items-center" />
        ) : trend.data.length === 0 ? (
          <Empty text="暂无趋势数据" icon={BarChart3} />
        ) : (
          <TrendChart points={trend.data} />
        )}
      </section>
    </div>
  );
}

export function LoginLog({ onClose }: { onClose: () => void }) {
  const { data, error, reload } = useExtra("login-log", () => extra("loginLog"));
  return (
    <Modal title="登录记录" subtitle="最近一周的账号登录情况" icon={ShieldCheck} onClose={onClose} className="max-w-md">
      {error ? (
        <Retry error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : data.length === 0 ? (
        <Empty text="最近一周没有登录记录" icon={ShieldCheck} />
      ) : (
        <ul className="divide-y divide-border/60">
          {data.map((r, i) => (
            <li key={i} className="flex items-center gap-3 py-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary/70 text-muted-foreground">
                <MapPin className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{r.geo}</p>
                <p className="mt-0.5 truncate text-xs tabular-nums text-muted-foreground">{r.ip}</p>
              </div>
              <span className="shrink-0 text-xs text-muted-foreground">{minuteTime(r.time)}</span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
