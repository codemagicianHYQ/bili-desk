import { useMemo, useState } from "react";
import {
  Award,
  ChevronRight,
  Gem,
  Loader2,
  Lock,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Smile,
  Wallet,
} from "lucide-react";
import type { EmotePackageItem } from "@shared/types/extras";
import { BiliImage } from "@/components/ui/bili-image";
import { invalidateReplyEmotes } from "@/hooks/use-reply-emotes";
import { cn } from "@/lib/utils";
import { LoginLog } from "./CreatorExtras";
import {
  Avatar,
  Empty,
  extra,
  minuteTime,
  extraError,
  Medal,
  Modal,
  PagedFooter,
  Retry,
  Segmented,
  Spinner,
  useExtra,
  useOpenUser,
  usePaged,
} from "./kit";

export function MedalWallSection({
  mid,
  own = false,
}: {
  mid: number;
  own?: boolean;
}) {
  const { data } = useExtra(mid ? String(mid) : null, () =>
    extra("medalWall", mid),
  );
  const [all, setAll] = useState(false);
  const openUser = useOpenUser();
  if (!data || (!own && data.length === 0)) return null;
  const limit = 8;

  return (
    <section
      className={
        own ? "rounded-xl border border-border bg-card/60 p-5" : undefined
      }
    >
      <h3
        className={cn(
          "mb-3 flex items-center gap-1.5 font-medium",
          own ? "text-sm" : "text-base",
        )}
      >
        {own && <Award className="h-4 w-4 text-primary" />}
        粉丝勋章墙
        <span className="text-sm font-normal text-muted-foreground">
          {data.length}
        </span>
      </h3>
      {data.length === 0 ? (
        <p className="py-4 text-center text-xs text-muted-foreground">
          还没有获得粉丝勋章
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {(all ? data : data.slice(0, limit)).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => openUser(m.anchor.mid)}
              className="group relative overflow-hidden rounded-xl border border-border bg-card/60 p-3 text-left transition-all hover:-translate-y-0.5 hover:shadow-md"
            >
              <span
                className="absolute -right-6 -top-6 h-16 w-16 rounded-full opacity-20 blur-xl"
                style={{ background: m.medal.color }}
              />
              <div className="flex items-center gap-2.5">
                <Avatar src={m.anchor.face} />
                <div className="min-w-0 space-y-1">
                  <p className="truncate text-xs font-medium group-hover:text-primary">
                    {m.anchor.name}
                  </p>
                  <div
                    className={cn(
                      "flex items-center gap-1.5",
                      !m.lit && "opacity-60 grayscale",
                    )}
                  >
                    <Medal medal={m.medal} />
                    {m.wearing && (
                      <span className="whitespace-nowrap text-[10px] text-primary">
                        佩戴中
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {own && m.nextIntimacy > 0 && (
                <div
                  className="mt-2.5 h-1 overflow-hidden rounded-full bg-secondary"
                  title={`亲密度 ${m.intimacy}/${m.nextIntimacy}`}
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, (m.intimacy / m.nextIntimacy) * 100)}%`,
                      background: m.medal.color,
                    }}
                  />
                </div>
              )}
            </button>
          ))}
        </div>
      )}
      {data.length > limit && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="mx-auto mt-4 block text-xs text-muted-foreground hover:text-primary"
        >
          {all ? "收起" : `展开全部 ${data.length} 枚`}
        </button>
      )}
    </section>
  );
}

function PointLog({ onClose }: { onClose: () => void }) {
  const list = usePaged("points", (c) => extra("vipPointLog", Number(c) || 1));
  return (
    <Modal title="大积分明细" icon={Gem} onClose={onClose} className="max-w-md">
      <ul className="divide-y divide-border/60">
        {list.items.map((r, i) => (
          <li key={i} className="flex items-center justify-between py-3">
            <div>
              <p className="text-sm">{r.remark}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {minuteTime(r.time)}
              </p>
            </div>
            <span
              className={cn(
                "font-semibold tabular-nums",
                r.point > 0 ? "text-pink-500" : "text-muted-foreground",
              )}
            >
              {r.point > 0 ? `+${r.point}` : r.point}
            </span>
          </li>
        ))}
      </ul>
      <PagedFooter list={list} empty="暂无积分记录" icon={Gem} />
    </Modal>
  );
}

export function EmoteManager({ onClose }: { onClose: () => void }) {
  const { data, error, reload, setData } = useExtra("emotes", () =>
    extra("emotePackages"),
  );
  const [tab, setTab] = useState<"added" | "available">("added");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(0);
  const [tip, setTip] = useState("");
  const [limit, setLimit] = useState(60);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.[tab] ?? []).filter(
      (p) => !q || p.name.toLowerCase().includes(q),
    );
  }, [data, tab, query]);

  const toggle = async (p: EmotePackageItem) => {
    const add = tab === "available";
    setBusy(p.id);
    setTip("");
    try {
      await extra("setEmotePackage", p.id, add);
      invalidateReplyEmotes();
      setData((d) =>
        add
          ? {
              added: [...d.added, { ...p, fixed: false }],
              available: d.available.filter((x) => x.id !== p.id),
            }
          : {
              added: d.added.filter((x) => x.id !== p.id),
              available: [p, ...d.available],
            },
      );
    } catch (err) {
      setTip(extraError(err));
    } finally {
      setBusy(0);
    }
  };

  return (
    <Modal
      title="表情包管理"
      subtitle="调整评论区表情面板里显示的表情包"
      icon={Smile}
      onClose={onClose}
      className="h-[600px] max-w-2xl"
      toolbar={
        <div className="space-y-2">
          <div className="flex flex-wrap gap-3">
            <Segmented
              value={tab}
              onChange={(t) => {
                setTab(t);
                setLimit(60);
              }}
              options={[
                { id: "added", label: `已添加 ${data?.added.length ?? ""}` },
                {
                  id: "available",
                  label: `可添加 ${data?.available.length ?? ""}`,
                },
              ]}
            />
            <label className="flex h-9 min-w-40 flex-1 items-center gap-2 rounded-xl border border-border px-3 focus-within:border-primary/60">
              <Search className="h-3.5 w-3.5 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索表情包"
                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
            </label>
          </div>
          {tip && <p className="text-xs text-red-400">{tip}</p>}
        </div>
      }
    >
      {error ? (
        <Retry error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : shown.length === 0 ? (
        <Empty text="没有找到表情包" icon={Smile} />
      ) : (
        <>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {shown.slice(0, limit).map((p) => {
              const locked = tab === "added" && p.fixed;
              return (
                <div
                  key={p.id}
                  className="flex items-center gap-3 rounded-xl border border-border/70 bg-secondary/20 p-2.5"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-secondary/60 p-1">
                    {p.icon ? (
                      <BiliImage
                        src={p.icon}
                        alt=""
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <Smile className="h-5 w-5 text-muted-foreground" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{p.name}</p>
                    {p.tag && (
                      <span className="text-[11px] text-pink-500">{p.tag}</span>
                    )}
                  </div>
                  {locked ? (
                    <span
                      title="默认表情包不可移除"
                      className="flex items-center gap-1 px-2 text-xs text-muted-foreground"
                    >
                      <Lock className="h-3 w-3" />
                      默认
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busy !== 0}
                      onClick={() => void toggle(p)}
                      className={cn(
                        "flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors disabled:opacity-50",
                        tab === "added"
                          ? "bg-secondary text-muted-foreground hover:bg-red-500/15 hover:text-red-400"
                          : "bg-primary/15 text-primary hover:bg-primary hover:text-primary-foreground",
                      )}
                    >
                      {busy === p.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : tab === "added" ? (
                        <Minus className="h-3 w-3" />
                      ) : (
                        <Plus className="h-3 w-3" />
                      )}
                      {tab === "added" ? "移除" : "添加"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {shown.length > limit && (
            <button
              type="button"
              onClick={() => setLimit(limit + 60)}
              className="mx-auto mt-4 block text-xs text-muted-foreground hover:text-primary"
            >
              显示更多
            </button>
          )}
        </>
      )}
    </Modal>
  );
}

export function AccountExtras({ mid }: { mid: number }) {
  const { data, error } = useExtra(String(mid), () => extra("accountAssets"));
  const [open, setOpen] = useState<"" | "points" | "emotes" | "login">("");
  const show = (v: number | null | undefined) =>
    v != null ? v.toLocaleString() : data || error ? "--" : "…";
  const card =
    "group relative flex items-center gap-3 overflow-hidden rounded-2xl border p-4 text-left";

  return (
    <div className="contents">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div
          className={cn(
            card,
            "border-sky-400/25 bg-gradient-to-br from-sky-500/15 to-transparent",
          )}
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-500 text-white shadow-md shadow-sky-500/25">
            <Wallet className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs text-muted-foreground">B币余额</p>
            <p className="text-2xl font-semibold tabular-nums">
              {show(data?.bcoin)}
            </p>
            {!!data?.coupon && (
              <p className="text-[11px] text-sky-500">含 B币券 {data.coupon}</p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen("points")}
          className={cn(
            card,
            "border-pink-400/25 bg-gradient-to-br from-pink-500/15 to-transparent transition-transform hover:-translate-y-0.5",
          )}
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-pink-500 text-white shadow-md shadow-pink-500/25">
            <Gem className="h-5 w-5" />
          </span>
          <div className="flex-1">
            <p className="text-xs text-muted-foreground">大会员积分</p>
            <p className="text-2xl font-semibold tabular-nums">
              {show(data?.vipPoint)}
            </p>
            {!!data?.expirePoint && (
              <p className="text-[11px] text-pink-500">
                {data.expirePoint} 积分即将过期
              </p>
            )}
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </button>
        <button
          type="button"
          onClick={() => setOpen("emotes")}
          className={cn(
            card,
            "border-amber-400/25 bg-gradient-to-br from-amber-500/15 to-transparent transition-transform hover:-translate-y-0.5",
          )}
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500 text-white shadow-md shadow-amber-500/25">
            <Smile className="h-5 w-5" />
          </span>
          <div className="flex-1">
            <p className="text-sm font-semibold">表情包管理</p>
            <p className="mt-1 text-xs text-muted-foreground">
              管理评论表情包
            </p>
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </button>
        <button
          type="button"
          onClick={() => setOpen("login")}
          className={cn(
            card,
            "border-emerald-400/25 bg-gradient-to-br from-emerald-500/15 to-transparent transition-transform hover:-translate-y-0.5",
          )}
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-md shadow-emerald-500/25">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div className="flex-1">
            <p className="text-sm font-semibold">登录记录</p>
            <p className="mt-1 text-xs text-muted-foreground">
              最近一周登录
            </p>
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </button>
      </div>
      <div className="order-last">
        <MedalWallSection mid={mid} own />
      </div>
      {open === "points" && <PointLog onClose={() => setOpen("")} />}
      {open === "login" && <LoginLog onClose={() => setOpen("")} />}
      {open === "emotes" && <EmoteManager onClose={() => setOpen("")} />}
    </div>
  );
}
