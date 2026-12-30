import type Artplayer from "artplayer";
import { readDanmakuPref, sanitizeDanmakuPref, writeDanmakuPref, type DanmakuPref } from "@/components/video/danmaku-pref";
import { isPhoneWidth, mobile, mobileToast } from "@/lib/platform";

type ComponentOption = NonNullable<Artplayer["option"]["controls"]>[number];

const clock = (s: number) => {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const ss = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};

export function createPipControl(): ComponentOption {
  return {
    name: "bili-pip",
    position: "right",
    index: 65,
    html: `<div class="bili-fs-btn" aria-label="画中画"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"/><rect x="12" y="12" width="7" height="5" fill="currentColor"/></svg></div>`,
    async click() {
      const v = (this as Artplayer).video;
      const { ok } = await mobile().enterPip({ width: v.videoWidth || 16, height: v.videoHeight || 9 });
      if (!ok) mobileToast("当前设备不支持画中画");
    },
  };
}

export function createDanmakuControl(cid: number): ComponentOption {
  return {
    name: "bili-dm",
    position: "right",
    index: 30,
    html: `<div class="bili-fs-btn m-dm-ctl" aria-label="弹幕设置">弹幕</div>`,
    click() {
      window.dispatchEvent(new CustomEvent("bilimobile:dm-open", { detail: cid }));
    },
  };
}

/** 把画面下方的弹幕栏接到播放器里的弹幕插件 */
export function bindMobileDanmaku(art: Artplayer, cid: number): () => void {
  const plugin = () => (art.plugins as any).artplayerPluginDanmuku;
  const onEmit = (e: Event) => {
    const d = (e as CustomEvent<{ cid: number; text: string; mode: number; color: string }>).detail;
    if (d.cid === cid) void plugin()?.emit({ text: d.text, mode: d.mode, color: d.color, border: true });
  };
  // 竖屏小窗和横屏全屏用不同字号，保存的始终是小窗字号
  let fontSize = readDanmakuPref().fontSize;
  const scaled = () => (isPhoneWidth() && document.documentElement.classList.contains("bili-player-fill") ? Math.round(fontSize * 1.4) : fontSize);
  const onConfig = (e: Event) => {
    const d = (e as CustomEvent<{ cid: number; patch: Partial<DanmakuPref> }>).detail;
    if (d.cid !== cid) return;
    const patch = { ...d.patch };
    if (patch.fontSize) {
      fontSize = patch.fontSize;
      patch.fontSize = scaled();
    }
    plugin()?.config(patch);
    window.dispatchEvent(new CustomEvent("bilimobile:dm-changed", { detail: { cid, pref: sanitizeDanmakuPref({ ...readDanmakuPref(), ...plugin()?.option, ...d.patch, fontSize }) } }));
  };
  art.on("artplayerPluginDanmuku:config", (option: unknown) => {
    const pref = sanitizeDanmakuPref({ ...(option as object), fontSize });
    writeDanmakuPref(pref);
    window.dispatchEvent(new CustomEvent("bilimobile:dm-changed", { detail: { cid, pref } }));
  });
  const observer = new MutationObserver(() => {
    const p = plugin();
    if (p && p.option.fontSize !== scaled()) p.config({ fontSize: scaled() });
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("bilimobile:danmaku", onEmit);
  window.addEventListener("bilimobile:dm-config", onConfig);
  return () => {
    observer.disconnect();
    window.removeEventListener("bilimobile:danmaku", onEmit);
    window.removeEventListener("bilimobile:dm-config", onConfig);
  };
}

const CONTROLS = ".art-controls,.art-progress,.art-settings,.art-contextmenu,.art-selector-list,.bili-speed-panel,input,button";

/** 长按倍速、横滑调进度；全屏时左侧竖滑调亮度，右侧竖滑调音量 */
export function attachMobileGestures(art: Artplayer, host: HTMLElement, live = false): () => void {
  const tip = document.createElement("div");
  tip.className = "m-gesture-tip";
  host.appendChild(tip);
  let mode: "" | "pending" | "hold" | "seek" | "volume" | "brightness" = "";
  let sx = 0, sy = 0, base = 0, target = 0, lastSent = 0, holdTimer = 0, savedRate = 1;
  let full = false;
  let rect: DOMRect;
  const show = (t: string) => {
    tip.textContent = t;
    tip.style.display = "block";
  };
  const hide = () => (tip.style.display = "none");
  const release = () => {
    clearTimeout(holdTimer);
    if (mode === "hold") art.playbackRate = savedRate;
    mode = "";
    hide();
  };

  const start = (e: TouchEvent) => {
    release();
    if (e.touches.length !== 1) return;
    if ((e.target as Element).closest(CONTROLS)) return;
    const panel = host.querySelector<HTMLElement>(".bili-speed-panel");
    if (panel) panel.style.display = "none";
    full = document.documentElement.classList.contains("bili-player-fill");
    rect = host.getBoundingClientRect();
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
    // 避开系统边缘手势
    if (full && (sy < 24 || sy > rect.height - 24 || sx < 24 || sx > rect.width - 24)) return;
    mode = "pending";
    if (!live) {
      holdTimer = window.setTimeout(() => {
        if (mode !== "pending" || art.video.paused) return;
        mode = "hold";
        savedRate = art.playbackRate || 1;
        const rate = Math.max(2, savedRate);
        art.playbackRate = rate;
        show(`${rate}x 快进中`);
      }, 500);
    }
  };
  const move = (e: TouchEvent) => {
    if (!mode) return;
    if (mode === "hold") return void e.stopPropagation();
    const dx = e.touches[0].clientX - sx;
    const dy = e.touches[0].clientY - sy;
    if (mode === "pending") {
      if (Math.hypot(dx, dy) < 16) return;
      clearTimeout(holdTimer);
      if (Math.abs(dx) > Math.abs(dy) * (full ? 1 : 1.5)) {
        if (live || !art.duration) return void (mode = "");
        mode = "seek";
        base = target = art.currentTime;
      } else {
        if (!full) return void (mode = "");
        const kind = sx < rect.width / 2 ? "brightness" : "volume";
        mode = kind;
        base = target = -1;
        void mobile().level({ kind }).then(({ value }) => {
          if (mode === kind) base = target = value;
        });
      }
    }
    e.stopPropagation();
    if (mode === "seek") {
      const span = Math.min(art.duration, 180);
      target = Math.max(0, Math.min(art.duration - 0.5, base + (dx / rect.width) * span));
      show(`${clock(target)} / ${clock(art.duration)}`);
    } else if (base >= 0) {
      target = Math.max(0, Math.min(1, base - (dy / (rect.height * 0.7))));
      show(`${mode === "volume" ? "音量" : "亮度"} ${Math.round(target * 100)}%`);
      if (Date.now() - lastSent > 60) {
        lastSent = Date.now();
        void mobile().level({ kind: mode, value: target });
      }
    }
  };
  const end = (e: TouchEvent) => {
    if (mode === "seek" && e.type === "touchend") art.emit("bili-keyboard-commit", target);
    else if ((mode === "volume" || mode === "brightness") && base >= 0) void mobile().level({ kind: mode, value: target });
    release();
  };
  const noMenu = (e: Event) => e.preventDefault();
  host.addEventListener("touchstart", start, { capture: true, passive: true });
  host.addEventListener("touchmove", move, { capture: true, passive: true });
  host.addEventListener("touchend", end, true);
  host.addEventListener("touchcancel", end, true);
  host.addEventListener("contextmenu", noMenu);
  return () => {
    release();
    host.removeEventListener("touchstart", start, true);
    host.removeEventListener("touchmove", move, true);
    host.removeEventListener("touchend", end, true);
    host.removeEventListener("touchcancel", end, true);
    host.removeEventListener("contextmenu", noMenu);
    tip.remove();
  };
}
