import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Gift,
  Loader2,
  RefreshCw,
  Trophy,
  Users,
  X,
  Zap,
} from "lucide-react";
import type { MentionSuggestItem, SpaceDynamicItem } from "@shared/types";
import type { LotteryDetail } from "@shared/types/extras";
import { BiliEmoteText } from "@/components/comment/BiliEmoteText";
import { BiliImage } from "@/components/ui/bili-image";
import { cn, formatCount } from "@/lib/utils";
import { useAppStore } from "@/stores/app-store";
import {
  Avatar,
  Empty,
  extra,
  extraError,
  minuteTime,
  Modal,
  Retry,
  Spinner,
  useExtra,
  useOpenUser,
} from "./kit";

const TIER_STYLE = [
  "bg-amber-500/15 text-amber-500",
  "bg-slate-400/20 text-slate-400",
  "bg-orange-500/15 text-orange-500",
];
const TITLES: Record<number, string> = {
  1: "互动抽奖",
  10: "预约抽奖",
  12: "充电抽奖",
};
const STATUS: Record<LotteryDetail["status"], string> = {
  open: "进行中",
  drawing: "开奖中",
  drawn: "已开奖",
  invalid: "已失效",
};

/** 同一抽奖可能同时出现在详情页和弹窗里，参与后互相同步 */
const SYNC_EVENT = "bilidesk:lottery-sync";
type SyncDetail = { key: string; data?: LotteryDetail };
const sync = (detail: SyncDetail) =>
  window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail }));
export const refreshLottery = (dynamicId: string) =>
  sync({ key: `1:${dynamicId}` });

export function lotteryTarget(item: SpaceDynamicItem) {
  if (item.hasLottery) return { id: item.id, type: 1 };
  const { businessId, businessType } = item.lottery ?? {};
  return businessId && businessType && TITLES[businessType]
    ? { id: businessId, type: businessType }
    : null;
}

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

function Countdown({ seconds }: { seconds: number }) {
  const units: Array<[number, string]> = [
    [Math.floor(seconds / 86400), "天"],
    [Math.floor((seconds % 86400) / 3600), "时"],
    [Math.floor((seconds % 3600) / 60), "分"],
    [seconds % 60, "秒"],
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="text-xs text-muted-foreground">距开奖</span>
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {units.map(([n, unit]) => (
          <span key={unit} className="flex items-center gap-1.5">
            <span className="min-w-9 rounded-lg bg-rose-500/10 px-1.5 py-1 text-center text-base font-semibold tabular-nums text-rose-500">
              {String(n).padStart(2, "0")}
            </span>
            {unit}
          </span>
        ))}
      </div>
    </div>
  );
}

function MentionPicker({
  need,
  picked,
  onChange,
}: {
  need: number;
  picked: MentionSuggestItem[];
  onChange: (next: MentionSuggestItem[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);
  const { data, error, reload } = useExtra(`m:${term}`, () =>
    window.biliDesk.bili.getMentionSuggest(term),
  );
  const has = (mid: number) => picked.some((p) => p.mid === mid);
  const toggle = (u: MentionSuggestItem) =>
    onChange(
      has(u.mid) ? picked.filter((p) => p.mid !== u.mid) : [...picked, u],
    );

  return (
    <div className="space-y-2 rounded-xl border border-border bg-background/60 p-3">
      <p className="text-xs font-medium">
        选择要 @ 的好友（{picked.length}/{need}）
      </p>
      {picked.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {picked.map((u) => (
            <button
              key={u.mid}
              type="button"
              onClick={() => toggle(u)}
              className="flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary"
            >
              @{u.name}
              <X className="h-3 w-3" />
            </button>
          ))}
        </div>
      )}
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="搜索用户"
        className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm outline-none focus:border-primary/50"
      />
      <div className="max-h-44 overflow-y-auto">
        {error ? (
          <Retry error={error} onRetry={reload} />
        ) : !data ? (
          <Spinner className="py-4" />
        ) : data.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">
            没有找到用户
          </p>
        ) : (
          data.map((u) => (
            <button
              key={u.mid}
              type="button"
              onClick={() => toggle(u)}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-secondary/60"
            >
              <Avatar src={u.face} className="h-6 w-6" />
              <span className="min-w-0 flex-1 truncate">{u.name}</span>
              {has(u.mid) && <Check className="h-4 w-4 text-primary" />}
            </button>
          ))
        )}
      </div>
    </div>
  );
}

function conditions(d: LotteryDetail, type: number): Array<[string, string]> {
  const total = `${d.prizes.reduce((n, p) => n + p.count, 0)} 名`;
  if (type === 10) {
    return [
      ["参与条件", d.reserveTitle || "预约本场活动"],
      ["抽取人数", total],
    ];
  }
  if (type === 12) {
    return [
      ["参与条件", "关注 UP 主，并开通对应充电"],
      ["抽奖范围", d.chargeLevel ? `${d.chargeLevel}用户` : "充电用户"],
      ["抽取人数", total],
    ];
  }
  return [
    [
      "参与条件",
      `${d.needFollow ? "关注 UP 主、" : ""}转发本动态${d.atCount > 0 ? `并 @ ${d.atCount} 位好友` : ""}`,
    ],
    ["抽奖范围", d.needFollow ? "仅粉丝" : "所有用户"],
    ["抽取人数", total],
  ];
}

function joinLabel(d: LotteryDetail, type: number) {
  if (type === 10) return "预约并参与抽奖";
  if (type === 12) return d.followed ? "一键参与抽奖" : "关注 UP 主并参与抽奖";
  const follow = d.needFollow && !d.followed;
  if (d.reposted) return "关注 UP 主参与抽奖";
  return follow ? "关注 UP 主并转发参与" : "转发动态参与抽奖";
}

const PRIMARY =
  "flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 text-sm font-medium text-white shadow-md shadow-rose-500/20 transition-opacity hover:opacity-90 disabled:opacity-50";
const SUBTLE =
  "flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50";

function JoinArea({
  id,
  type,
  data,
  onChange,
  onReload,
  onLeave,
}: {
  id: string;
  type: number;
  data: LotteryDetail;
  onChange: (next: LotteryDetail) => void;
  onReload: () => void;
  onLeave?: () => void;
}) {
  const navigate = useNavigate();
  const loggedIn = useAppStore((s) => Boolean(s.user?.isLogin));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<MentionSuggestItem[]>([]);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [charging, setCharging] = useState(false);
  const lock = useRef(false);
  const needsAt = type === 1 && data.atCount > 0 && !data.reposted;

  useEffect(() => {
    if (!charging) return;
    window.addEventListener("focus", onReload);
    return () => window.removeEventListener("focus", onReload);
  }, [charging, onReload]);

  const run = async (action: () => Promise<LotteryDetail>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      onChange(await action());
      setPicking(false);
      setConfirmCancel(false);
    } catch (err) {
      setError(extraError(err));
      // 关注和转发可能只完成了一半
      onReload();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const join = () => {
    if (!loggedIn) {
      onLeave?.();
      navigate("/login");
      return;
    }
    if (needsAt && !picking) {
      setPicking(true);
      return;
    }
    void run(() =>
      extra(
        "joinLottery",
        id,
        type,
        picked.map(({ mid, name }) => ({ mid, name })),
      ),
    );
  };

  const spinner = busy && <Loader2 className="h-4 w-4 animate-spin" />;
  let body: ReactNode;
  if (data.own) {
    body = (
      <p className="text-center text-xs text-muted-foreground">
        这是你发起的抽奖
      </p>
    );
  } else if (data.participated) {
    body = (
      <div className="flex h-10 items-center justify-between rounded-xl bg-emerald-500/10 pl-4 pr-2">
        <span className="flex items-center gap-2 text-sm font-medium text-emerald-500">
          <CheckCircle2 className="h-4 w-4" />
          已成功参与，等待开奖
        </span>
        {type === 10 &&
          (confirmCancel ? (
            <span className="flex items-center">
              <button
                type="button"
                className={SUBTLE}
                onClick={() => setConfirmCancel(false)}
              >
                保留
              </button>
              <button
                type="button"
                disabled={busy}
                className={cn(SUBTLE, "text-red-400 hover:text-red-400")}
                onClick={() =>
                  void run(() => extra("cancelLotteryReserve", id))
                }
              >
                {spinner}
                确认取消
              </button>
            </span>
          ) : (
            <button
              type="button"
              className={SUBTLE}
              onClick={() => setConfirmCancel(true)}
            >
              取消预约
            </button>
          ))}
      </div>
    );
  } else if (type === 12 && loggedIn && !data.charged) {
    body = (
      <div className="space-y-2">
        <button
          type="button"
          className={PRIMARY}
          onClick={() => {
            setCharging(true);
            void window.biliDesk.app.openExternal(data.chargeUrl);
          }}
        >
          <Zap className="h-4 w-4" />
          去充电{data.chargeLevel && `（${data.chargeLevel}）`}
          <ExternalLink className="h-3.5 w-3.5 opacity-70" />
        </button>
        <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
          将在浏览器中完成充电，完成后回到这里参与
          <button type="button" className={SUBTLE} onClick={onReload}>
            <RefreshCw className="h-3 w-3" />
            刷新
          </button>
        </div>
      </div>
    );
  } else {
    body = (
      <div className="space-y-3">
        {picking && needsAt && (
          <MentionPicker
            need={data.atCount}
            picked={picked}
            onChange={setPicked}
          />
        )}
        <button
          type="button"
          className={PRIMARY}
          disabled={
            busy || (picking && needsAt && picked.length < data.atCount)
          }
          onClick={join}
        >
          {spinner}
          {!loggedIn
            ? "登录后参与抽奖"
            : needsAt && !picking
              ? `选择 ${data.atCount} 位好友参与抽奖`
              : joinLabel(data, type)}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {body}
      {error && <p className="text-center text-xs text-red-400">{error}</p>}
    </div>
  );
}

export function LotteryPanel({
  id,
  type = 1,
  fallback = null,
  inModal = false,
  onLeave,
}: {
  id: string;
  type?: number;
  fallback?: ReactNode;
  inModal?: boolean;
  onLeave?: () => void;
}) {
  const key = `${type}:${id}`;
  const {
    data: box,
    error,
    reload,
    setData,
  } = useExtra(key, async () => ({
    detail: await extra("lotteryDetail", id, type),
  }));
  const data = box?.detail;
  const openUser = useOpenUser(onLeave);
  const myMid = useAppStore((s) => s.user?.mid ?? 0);
  const [expanded, setExpanded] = useState(false);
  const now = useNow(data?.status === "open");
  const left = data ? Math.max(0, Math.ceil(data.drawTime - now / 1000)) : 0;
  const status =
    data?.status === "open" && left === 0 ? "drawing" : data?.status;

  useEffect(() => {
    const onSync = (e: Event) => {
      const msg = (e as CustomEvent<SyncDetail>).detail;
      if (msg.key !== key) return;
      if (msg.data) setData(() => ({ detail: msg.data ?? null }));
      else reload();
    };
    window.addEventListener(SYNC_EVENT, onSync);
    return () => window.removeEventListener(SYNC_EVENT, onSync);
  }, [key, reload, setData]);

  useEffect(() => {
    if (status !== "drawing") return;
    const timer = window.setInterval(reload, 15000);
    return () => window.clearInterval(timer);
  }, [status, reload]);

  if (!data || !status) {
    if (!inModal) return <>{fallback}</>;
    if (error) return <Retry error={error} onRetry={reload} />;
    if (!box) return <Spinner />;
    return <Empty icon={Gift} text="抽奖不存在或已失效" />;
  }

  const won =
    myMid > 0 &&
    data.prizes.some((p) => p.winners.some((w) => w.mid === myMid));

  return (
    <section
      className={cn(
        "space-y-4",
        !inModal &&
          "overflow-hidden rounded-2xl border border-rose-400/25 bg-gradient-to-br from-rose-500/10 via-card/60 to-amber-500/10 p-4",
      )}
    >
      <div className="flex items-center gap-3">
        {!inModal && (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-400 to-pink-600 text-white shadow-md shadow-rose-500/25">
            <Gift className="h-5 w-5" />
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            {!inModal && (TITLES[type] ?? "互动抽奖")}
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-medium",
                status === "open"
                  ? "bg-rose-500 text-white"
                  : "bg-secondary text-muted-foreground",
              )}
            >
              {STATUS[status]}
            </span>
          </h3>
          <span className="flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {minuteTime(data.drawTime)} 开奖
          </span>
          <span className="flex items-center gap-1">
            <Users className="h-3 w-3" />
            {formatCount(data.participants)} 人参与
          </span>
        </div>
      </div>

      {status === "open" && <Countdown seconds={left} />}
      {status === "drawing" && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          正在开奖，请稍候
        </p>
      )}
      {won && (
        <p className="rounded-xl bg-amber-500/15 px-4 py-2.5 text-sm font-medium text-amber-500">
          恭喜你中奖了！领奖信息请留意 B 站通知
        </p>
      )}

      {status !== "drawn" && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl bg-secondary/40 px-4 py-3 text-xs">
          {conditions(data, type).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="space-y-2">
        {data.prizes.map((p, i) => (
          <div
            key={p.label}
            className="rounded-xl bg-background/60 p-3 ring-1 ring-inset ring-border/60"
          >
            <div className="flex items-center gap-3">
              {p.image && (
                <BiliImage
                  src={p.image}
                  alt=""
                  className="h-12 w-12 rounded-lg object-cover"
                />
              )}
              <span
                className={cn(
                  "flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold",
                  TIER_STYLE[i],
                )}
              >
                <Trophy className="h-3 w-3" />
                {p.label}
              </span>
              <p className="min-w-0 flex-1 break-words text-sm font-medium">
                {p.name}
              </p>
              <span className="shrink-0 text-xs text-muted-foreground">
                × {p.count}
              </span>
            </div>
            {p.winners.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-dashed border-border pt-3">
                <span className="mr-1 text-xs text-muted-foreground">
                  中奖用户
                </span>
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
                  <button
                    type="button"
                    onClick={() => setExpanded(true)}
                    className="px-1 text-xs text-primary hover:underline"
                  >
                    展开全部 {p.winners.length} 人
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {status === "open" && (
        <JoinArea
          key={key}
          id={id}
          type={type}
          data={data}
          onChange={(next) => sync({ key, data: next })}
          onReload={reload}
          onLeave={onLeave}
        />
      )}
    </section>
  );
}

export function LotteryDialog({
  id,
  type,
  onClose,
}: {
  id: string;
  type: number;
  onClose: () => void;
}) {
  return (
    <Modal title={TITLES[type] ?? "抽奖详情"} icon={Gift} onClose={onClose}>
      <LotteryPanel id={id} type={type} inModal onLeave={onClose} />
    </Modal>
  );
}

function LotteryLink({ id, label }: { id: string; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        onKeyDown={(e) => e.stopPropagation()}
        className="mx-0.5 inline-flex items-center gap-0.5 align-baseline font-medium text-[#00AEEC] hover:underline"
      >
        <Gift className="h-[1em] w-[1em]" />
        {label}
      </button>
      {open && (
        <LotteryDialog id={id} type={1} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

/** 动态正文，互动抽奖入口可点击 */
export function DynamicText({
  item,
  text = item.text ?? "",
}: {
  item: SpaceDynamicItem;
  text?: string;
}) {
  const plain = (value: string) =>
    value && (
      <BiliEmoteText
        text={value}
        mentions={item.mentions}
        emotes={item.emotes}
      />
    );
  if (!item.hasLottery) return <>{plain(text)}</>;

  const label =
    (item.lotteryText ?? "").replace(/\u200b/g, "").trim() || "互动抽奖";
  let at = item.lotteryText ? text.indexOf(item.lotteryText) : -1;
  let length = item.lotteryText?.length ?? 0;
  if (at < 0) {
    at = text.indexOf(label);
    length = label.length;
  }
  const link = <LotteryLink id={item.id} label={label} />;
  if (at < 0) {
    return (
      <>
        {link} {plain(text)}
      </>
    );
  }
  return (
    <>
      {plain(text.slice(0, at))}
      {link}
      {plain(text.slice(at + length))}
    </>
  );
}
