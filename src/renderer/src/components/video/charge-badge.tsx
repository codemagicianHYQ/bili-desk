import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Zap } from "lucide-react";
import { cn } from "@/lib/utils";

const resolved = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();
const pending = new Map<string, (value: string) => void>();
let flushTimer: number | null = null;

function scheduleChargeBadgeFlush() {
  if (flushTimer != null) return;
  flushTimer = window.setTimeout(() => {
    flushTimer = null;
    const ids = [...pending.keys()].slice(0, 24);
    if (ids.length === 0) return;
    const jobs = ids.map((id) => {
      const resolve = pending.get(id)!;
      pending.delete(id);
      return { id, resolve };
    });
    if (pending.size > 0) scheduleChargeBadgeFlush();
    void window.biliDesk.bili
      .lookupChargeBadges(ids)
      .then((map) => {
        for (const job of jobs) {
          if (!(job.id in map)) {
            inflight.delete(job.id);
            job.resolve("");
            continue;
          }
          resolved.set(job.id, map[job.id] ?? "");
          job.resolve(map[job.id] ?? "");
        }
      })
      .catch(() => {
        for (const job of jobs) {
          inflight.delete(job.id);
          job.resolve("");
        }
      });
  }, 40);
}

function requestChargeBadge(bvid: string): Promise<string> {
  const cached = resolved.get(bvid);
  if (cached !== undefined) return Promise.resolve(cached);
  const existing = inflight.get(bvid);
  if (existing) return existing;
  let resolve!: (value: string) => void;
  const promise = new Promise<string>((res) => {
    resolve = res;
  });
  inflight.set(bvid, promise);
  pending.set(bvid, resolve);
  scheduleChargeBadgeFlush();
  return promise;
}

/** known 有值时不再请求。列表没标时按 bvid 查稿件详情 */
export function useCoverChargeBadge(bvid?: string, known?: string): string {
  const [badge, setBadge] = useState(known ?? "");

  useEffect(() => {
    if (known) {
      setBadge(known);
      return;
    }
    const id = bvid?.trim();
    if (!id) {
      setBadge("");
      return;
    }
    let cancel = false;
    setBadge("");
    void requestChargeBadge(id).then((value) => {
      if (!cancel) setBadge(value);
    });
    return () => {
      cancel = true;
    };
  }, [bvid, known]);

  return known || badge;
}

/**
 * 打开「仅充电」时批量识别角标；返回已确认是充电视频的 bvid 集合。
 * 识别未完成前列表会逐步变短，scanning 为 true。
 */
export function useChargeOnlyFilter(bvids: string[], enabled: boolean) {
  const uniqueKey = useMemo(() => {
    const ids = [
      ...new Set(bvids.map((id) => id.trim()).filter(Boolean)),
    ].sort();
    return ids.join("\0");
  }, [bvids]);

  const [chargeIds, setChargeIds] = useState<Set<string>>(() => new Set());
  const [scanning, setScanning] = useState(false);
  const [checked, setChecked] = useState(0);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setChargeIds(new Set());
      setScanning(false);
      setChecked(0);
      setTotal(0);
      return;
    }

    const ids = uniqueKey ? uniqueKey.split("\0") : [];
    let cancelled = false;
    const nextCharge = new Set<string>();
    let done = 0;

    for (const id of ids) {
      const cached = resolved.get(id);
      if (cached === undefined) continue;
      done += 1;
      if (cached) nextCharge.add(id);
    }

    setChargeIds(new Set(nextCharge));
    setChecked(done);
    setTotal(ids.length);
    setScanning(done < ids.length);

    void (async () => {
      const pendingIds = ids.filter((id) => !resolved.has(id));
      const CHUNK = 48;
      for (let i = 0; i < pendingIds.length; i += CHUNK) {
        if (cancelled) return;
        const chunk = pendingIds.slice(i, i + CHUNK);
        const values = await Promise.all(chunk.map((id) => requestChargeBadge(id)));
        if (cancelled) return;
        chunk.forEach((id, index) => {
          if (values[index]) nextCharge.add(id);
        });
        done += chunk.length;
        setChargeIds(new Set(nextCharge));
        setChecked(Math.min(done, ids.length));
      }
      if (!cancelled) setScanning(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [enabled, uniqueKey]);

  return { chargeIds, scanning, checked, total };
}

export function ChargeCoverBadge({
  label,
  className,
}: {
  label?: string;
  className?: string;
}) {
  if (!label) return null;
  return (
    <span
      className={cn(
        "absolute right-2 top-2 z-[2] inline-flex items-center gap-0.5 rounded bg-[#00aeec] px-1.5 py-0.5 text-[11px] font-medium leading-4 text-white",
        className,
      )}
    >
      <Zap className="h-3 w-3 fill-current" />
      {label}
    </span>
  );
}

export function ChargeMarkedCover({
  bvid,
  known,
  className,
  badgeClassName,
  children,
}: {
  bvid?: string;
  known?: string;
  className?: string;
  badgeClassName?: string;
  children: ReactNode;
}) {
  const label = useCoverChargeBadge(bvid, known);
  return (
    <div className={cn("relative", className)}>
      {children}
      <ChargeCoverBadge label={label} className={badgeClassName} />
    </div>
  );
}
