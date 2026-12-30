import { useEffect, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { APP_OVERLAY_ZCLASS, OverlayPortal } from "@/components/ui/overlay-portal";
import { DEFAULT_DANMAKU_PREF, readDanmakuPref, writeDanmakuPref, type DanmakuPref } from "@/components/video/danmaku-pref";
import { formatDisplayedError } from "@/lib/ipc-error";
import { mobileToast } from "@/lib/platform";
import { cn } from "@/lib/utils";

const COLORS = ["#FFFFFF", "#FE0302", "#FF7204", "#FFAA02", "#FFD302", "#FFFF00", "#A0EE00", "#00CD00", "#019899", "#4266BE", "#89D5FF", "#CC0273"];
const MODES: Array<[0 | 1 | 2, string]> = [[0, "滚动"], [1, "顶部"], [2, "底部"]];
const AREAS: Array<[string, DanmakuPref["margin"]]> = [["1/4", [10, "75%"]], ["半屏", [10, "50%"]], ["3/4", [10, "25%"]], ["满屏", [10, 10]]];

function usePref(cid: number) {
  const [pref, setPref] = useState(readDanmakuPref);
  useEffect(() => {
    const onChange = (e: Event) => {
      const d = (e as CustomEvent<{ cid: number; pref: DanmakuPref }>).detail;
      if (d.cid === cid) setPref(d.pref);
    };
    window.addEventListener("bilimobile:dm-changed", onChange);
    return () => window.removeEventListener("bilimobile:dm-changed", onChange);
  }, [cid]);
  const update = (patch: Partial<DanmakuPref>) => {
    const next = { ...pref, ...patch };
    setPref(next);
    writeDanmakuPref(next);
    window.dispatchEvent(new CustomEvent("bilimobile:dm-config", { detail: { cid, patch } }));
  };
  return [pref, update] as const;
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" onClick={onClick} className={cn("rounded-lg px-3 py-1.5 text-xs", on ? "bg-primary/20 font-medium text-primary" : "bg-secondary text-muted-foreground")}>
      {children}
    </button>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-10 items-center gap-3 text-sm">
      <span className="w-20 shrink-0 text-muted-foreground">{label}</span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

function Slider({ value, min, max, step, text, onChange }: { value: number; min: number; max: number; step: number; text: string; onChange: (v: number) => void }) {
  return (
    <>
      <input type="range" className="min-w-0 flex-1 accent-[hsl(var(--primary))]" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="w-12 text-right text-xs tabular-nums">{text}</span>
    </>
  );
}

/** 手机竖屏播放器太窄，弹幕开关、设置和发送都放到画面下方 */
export function MobileDanmakuBar({ bvid, cid }: { bvid: string; cid: number }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [pref, update] = usePref(cid);

  useEffect(() => {
    const onOpen = (e: Event) => {
      if ((e as CustomEvent<number>).detail !== cid) return;
      setOpen(true);
    };
    window.addEventListener("bilimobile:dm-open", onOpen);
    return () => window.removeEventListener("bilimobile:dm-open", onOpen);
  }, [cid]);

  const send = async (form: HTMLFormElement) => {
    const message = text.trim();
    if (!message || busy) return;
    const video = form.closest(".bili-page-layer")?.querySelector("video");
    setBusy(true);
    try {
      await window.biliDesk.bili.sendDanmaku({
        cid,
        bvid,
        progress: Math.floor((video?.currentTime ?? 0) * 1000),
        message,
        mode: pref.mode === 1 ? 5 : pref.mode === 2 ? 4 : 1,
        color: Number.parseInt(pref.color.slice(1), 16),
      });
      window.dispatchEvent(new CustomEvent("bilimobile:danmaku", { detail: { cid, text: message, mode: pref.mode, color: pref.color } }));
      setText("");
      (document.activeElement as HTMLElement | null)?.blur();
      mobileToast("弹幕已发送");
    } catch (err) {
      mobileToast(formatDisplayedError(err, undefined, "发送弹幕失败"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <form
        data-watch-actions
        className="m-danmaku-bar"
        onSubmit={(e) => {
          e.preventDefault();
          void send(e.currentTarget);
        }}
      >
        <button type="button" className={cn("m-dm-icon", pref.visible && "on")} aria-label={pref.visible ? "关闭弹幕" : "开启弹幕"} aria-pressed={pref.visible} onClick={() => update({ visible: !pref.visible })}>
          弹
        </button>
        <button type="button" className="m-dm-icon" aria-label="弹幕设置" onClick={() => setOpen(true)}>
          <SlidersHorizontal className="h-4 w-4" />
        </button>
        <input value={text} maxLength={100} enterKeyHint="send" placeholder="发个友善的弹幕见证当下" onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="m-dm-send" disabled={busy || !text.trim()}>发送</button>
      </form>
      {open && (
        <OverlayPortal>
          <div className={cn("m-sheet-scrim m-dm-scrim fixed inset-0", APP_OVERLAY_ZCLASS)} role="dialog" aria-label="弹幕设置" onClick={() => setOpen(false)}>
            <div className="m-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="mb-2 flex items-center justify-between">
                <p className="font-medium">弹幕设置</p>
                <button type="button" className="px-2 py-1 text-xs text-muted-foreground" onClick={() => update({ ...DEFAULT_DANMAKU_PREF })}>恢复默认</button>
              </div>
              <Row label="显示弹幕">
                <Chip on={pref.visible} onClick={() => update({ visible: true })}>开启</Chip>
                <Chip on={!pref.visible} onClick={() => update({ visible: false })}>关闭</Chip>
              </Row>
              <Row label="显示区域">
                {AREAS.map(([label, margin]) => (
                  <Chip key={label} on={pref.margin[1] === margin[1]} onClick={() => update({ margin })}>{label}</Chip>
                ))}
              </Row>
              <Row label="不透明度">
                <Slider value={pref.opacity} min={0.1} max={1} step={0.05} text={`${Math.round(pref.opacity * 100)}%`} onChange={(opacity) => update({ opacity })} />
              </Row>
              <Row label="字号">
                <Slider value={pref.fontSize} min={12} max={40} step={1} text={`${pref.fontSize}`} onChange={(fontSize) => update({ fontSize })} />
              </Row>
              <Row label="速度">
                <Slider value={11 - pref.speed} min={1} max={10} step={1} text={`${(5 / pref.speed).toFixed(1)}x`} onChange={(v) => update({ speed: 11 - v })} />
              </Row>
              <Row label="显示类型">
                {MODES.map(([m, label]) => (
                  <Chip key={m} on={pref.modes.includes(m)} onClick={() => update({ modes: pref.modes.includes(m) ? pref.modes.filter((x) => x !== m) : [...pref.modes, m] })}>{label}</Chip>
                ))}
              </Row>
              <Row label="其他">
                <Chip on={pref.antiOverlap} onClick={() => update({ antiOverlap: !pref.antiOverlap })}>防重叠</Chip>
                <Chip on={pref.synchronousPlayback} onClick={() => update({ synchronousPlayback: !pref.synchronousPlayback })}>跟随倍速</Chip>
              </Row>
              <div className="my-2 border-t border-border/60" />
              <Row label="发送位置">
                {MODES.map(([m, label]) => (
                  <Chip key={m} on={pref.mode === m} onClick={() => update({ mode: m })}>{label}</Chip>
                ))}
              </Row>
              <Row label="发送颜色">
                {COLORS.map((c) => (
                  <button key={c} type="button" aria-label={c} onClick={() => update({ color: c })} className={cn("h-6 w-6 rounded-full border border-border", pref.color === c && "ring-2 ring-primary ring-offset-2 ring-offset-card")} style={{ background: c }} />
                ))}
              </Row>
            </div>
          </div>
        </OverlayPortal>
      )}
    </>
  );
}
