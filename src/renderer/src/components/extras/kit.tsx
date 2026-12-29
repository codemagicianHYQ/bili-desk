import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import { Inbox, Loader2, X, type LucideIcon } from "lucide-react";
import type { BiliExtraCall, ExtraPage, MedalBadge } from "@shared/types/extras";
import { BiliImage } from "@/components/ui/bili-image";
import {
  APP_OVERLAY_ZCLASS,
  OverlayPortal,
} from "@/components/ui/overlay-portal";
import { formatDisplayedError } from "@/lib/ipc-error";
import { cn, formatCount, formatPubdateTime } from "@/lib/utils";

export const bigCount = (n: number) =>
  n >= 1e8 ? `${(n / 1e8).toFixed(1)}亿` : formatCount(n);

export const minuteTime = (ts: number) =>
  formatPubdateTime(ts).replace(/(\d+:\d+):\d+$/, "$1");

export const extra: BiliExtraCall = (method, ...args) =>
  window.biliDesk.bili.extra(method, ...args);

export const extraError = (err: unknown) =>
  formatDisplayedError(err, undefined, "加载失败，请稍后重试");

/** key 为 null 时不请求；key 变化时重新加载 */
export function useExtra<T>(key: string | null, load: () => Promise<T>) {
  const loadRef = useRef(load);
  loadRef.current = load;
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<{
    key: string | null;
    data: T | null;
    error: string;
  }>({ key: null, data: null, error: "" });

  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    setState((s) => ({ key, data: s.key === key ? s.data : null, error: "" }));
    loadRef.current().then(
      (data) => !cancelled && setState({ key, data, error: "" }),
      (err) => !cancelled && setState({ key, data: null, error: extraError(err) }),
    );
    return () => {
      cancelled = true;
    };
  }, [key, tick]);

  const fresh = key !== null && state.key === key;
  return {
    data: fresh ? state.data : null,
    error: fresh ? state.error : "",
    reload: useCallback(() => setTick((t) => t + 1), []),
    setData: useCallback(
      (fn: (prev: T) => T) =>
        setState((s) => (s.data === null ? s : { ...s, data: fn(s.data) })),
      [],
    ),
  };
}

interface PagedState<T> {
  key: string | null;
  items: T[];
  cursor: string;
  total: number;
  loading: boolean;
  error: string;
}

export function usePaged<T>(
  key: string | null,
  load: (cursor: string) => Promise<ExtraPage<T>>,
  idOf?: (item: T) => string | number,
) {
  const loadRef = useRef(load);
  loadRef.current = load;
  const idRef = useRef(idOf);
  idRef.current = idOf;
  const gen = useRef(0);
  const [tick, setTick] = useState(0);
  const empty: PagedState<T> = {
    key,
    items: [],
    cursor: "",
    total: 0,
    loading: key !== null,
    error: "",
  };
  const [state, setState] = useState(empty);

  const fetchPage = useCallback((k: string, cursor: string) => {
    const id = gen.current;
    setState((s) => ({ ...s, loading: true, error: "" }));
    return loadRef.current(cursor).then(
      (page) => {
        if (id !== gen.current) return;
        setState((s) => {
          const items = cursor ? [...s.items, ...page.items] : page.items;
          const getId = idRef.current;
          const seen = new Set<string | number>();
          return {
            key: k,
            items: getId
              ? items.filter((it) => {
                  const v = getId(it);
                  if (seen.has(v)) return false;
                  seen.add(v);
                  return true;
                })
              : items,
            cursor: page.cursor,
            total: page.total || (cursor ? s.total : 0),
            loading: false,
            error: "",
          };
        });
      },
      (err) => {
        if (id !== gen.current) return;
        setState((s) => ({ ...s, loading: false, error: extraError(err) }));
      },
    );
  }, []);

  useEffect(() => {
    gen.current += 1;
    setState({
      key,
      items: [],
      cursor: "",
      total: 0,
      loading: key !== null,
      error: "",
    });
    if (key !== null) void fetchPage(key, "");
    return () => {
      gen.current += 1;
    };
  }, [key, tick, fetchPage]);

  const view = state.key === key ? state : empty;
  return {
    ...view,
    more: () => {
      if (key !== null && !view.loading) void fetchPage(key, view.cursor);
    },
    reload: () => setTick((t) => t + 1),
    setItems: (fn: (items: T[]) => T[]) =>
      setState((s) => ({ ...s, items: fn(s.items) })),
  };
}

export function Spinner({ className }: { className?: string }) {
  return (
    <div className={cn("flex justify-center py-12", className)}>
      <Loader2 className="h-5 w-5 animate-spin text-primary" />
    </div>
  );
}

export function Empty({
  text,
  icon: Icon = Inbox,
  action,
}: {
  text: string;
  icon?: LucideIcon;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center text-sm text-muted-foreground">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-secondary/70">
        <Icon className="h-5 w-5 opacity-70" />
      </span>
      <p>{text}</p>
      {action}
    </div>
  );
}

export function Retry({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2 py-8 text-sm text-muted-foreground">
      <p>{error}</p>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-full bg-primary/10 px-4 py-1 text-xs font-medium text-primary hover:bg-primary/20"
      >
        重试
      </button>
    </div>
  );
}

export function PagedFooter({
  list,
  empty,
  icon,
}: {
  list: {
    items: unknown[];
    cursor: string;
    loading: boolean;
    error: string;
    more: () => void;
  };
  empty: string;
  icon?: LucideIcon;
}) {
  if (list.error) return <Retry error={list.error} onRetry={list.more} />;
  if (list.loading)
    return <Spinner className={list.items.length ? "py-4" : undefined} />;
  if (!list.items.length) return <Empty text={empty} icon={icon} />;
  if (!list.cursor) return null;
  return (
    <div className="flex justify-center py-4">
      <button
        type="button"
        onClick={list.more}
        className="rounded-full border border-border px-5 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary"
      >
        加载更多
      </button>
    </div>
  );
}

export function Avatar({ src, className }: { src: string; className?: string }) {
  return (
    <span
      className={cn(
        "block h-9 w-9 shrink-0 overflow-hidden rounded-full bg-secondary",
        className,
      )}
    >
      {src && (
        <BiliImage src={src} alt="" className="h-full w-full object-cover" />
      )}
    </span>
  );
}

export function useOpenUser(before?: () => void) {
  const navigate = useNavigate();
  return (mid: number) => {
    if (!mid) return;
    before?.();
    navigate(`/up/${mid}`);
  };
}

export function Medal({ medal }: { medal?: MedalBadge }) {
  if (!medal) return null;
  return (
    <span
      className="inline-flex shrink-0 items-stretch overflow-hidden rounded-[4px] border text-[10px] font-medium leading-4"
      style={{ borderColor: medal.color }}
    >
      <span className="px-1 text-white" style={{ background: medal.color }}>
        {medal.name}
      </span>
      <span className="bg-white/90 px-1 tabular-nums" style={{ color: medal.color }}>
        {medal.level}
      </span>
    </span>
  );
}

const RANK_COLORS = [
  "bg-gradient-to-br from-amber-300 to-amber-500 text-white",
  "bg-gradient-to-br from-slate-300 to-slate-500 text-white",
  "bg-gradient-to-br from-orange-300 to-orange-600 text-white",
];

export function RankNo({ rank }: { rank: number }) {
  return (
    <span
      className={cn(
        "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-bold tabular-nums",
        RANK_COLORS[rank - 1] ?? "text-muted-foreground",
      )}
    >
      {rank}
    </span>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: Array<{ id: T; label: ReactNode }>;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn("inline-flex rounded-xl bg-secondary/70 p-1", className)}
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="tab"
          aria-selected={o.id === value}
          onClick={() => onChange(o.id)}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-all",
            o.id === value
              ? "bg-background text-primary shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({
  title,
  subtitle,
  icon: Icon,
  onClose,
  children,
  footer,
  toolbar,
  className,
  bodyClassName,
}: {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  toolbar?: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      closeRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  return (
    <OverlayPortal>
      <div
        data-glass-scrim
        className={cn(
          "fixed inset-0 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm",
          APP_OVERLAY_ZCLASS,
        )}
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          data-glass-panel
          className={cn(
            "bili-glass flex max-h-[84vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-card text-foreground shadow-2xl",
            className,
          )}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-3 px-5 pb-3 pt-4">
            {Icon && (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                <Icon className="h-[18px] w-[18px]" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-base font-semibold">{title}</h2>
              {subtitle && (
                <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              aria-label="关闭"
              onClick={onClose}
              className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {toolbar && <div className="px-5 pb-3">{toolbar}</div>}
          <div
            className={cn(
              "min-h-0 flex-1 overflow-y-auto border-t border-border/60 px-5 py-4",
              bodyClassName,
            )}
          >
            {children}
          </div>
          {footer && (
            <div className="flex justify-end gap-2 border-t border-border/60 px-5 py-3">
              {footer}
            </div>
          )}
        </div>
      </div>
    </OverlayPortal>
  );
}
