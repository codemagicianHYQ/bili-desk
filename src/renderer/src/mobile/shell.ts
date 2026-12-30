import { App as CapApp } from "@capacitor/app";
import { isPhoneWidth, mobile, mobileToast } from "@/lib/platform";
import { useAppStore } from "@/stores/app-store";
import { useHomeSearchStore } from "@/stores/home-search-store";
import { useHomeTabStore } from "@/stores/home-tab-store";
import { router } from "@/router";
import "./mobile.css";

export const ROOT_TABS = ["/", "/dynamics", "/messages", "/me"];
export const CLOSE_NAV_EVENT = "bilimobile:close-nav";

export function loadMobileStyles() {
  // 保证移动端覆盖样式排在全局样式之后
  const style = document.querySelector('style[data-vite-dev-id$="mobile.css"], link[rel="stylesheet"][href*="/assets/shell-"]');
  if (style) document.head.appendChild(style);
}

const root = document.documentElement;
const tick = () => new Promise((r) => setTimeout(r, 60));

function visible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const s = getComputedStyle(el);
  return s.display !== "none" && s.visibility !== "hidden" && s.pointerEvents !== "none" && Number(s.opacity) > 0.05;
}

function overlays(): HTMLElement[] {
  const list: HTMLElement[] = [];
  for (const el of Array.from(document.body.children)) {
    if (el.id === "root" || !(el instanceof HTMLElement) || el.dataset.mobileIgnore) continue;
    if (visible(el)) list.push(el);
  }
  const layer = document.querySelector(".bili-page-layer.is-active");
  layer?.querySelectorAll<HTMLElement>('[role="dialog"],[role="menu"],[data-glass-scrim],[data-glass-popover]').forEach((el) => {
    if (visible(el)) list.push(el);
  });
  return list;
}

function fire(target: EventTarget, type: string) {
  const init = { bubbles: true, cancelable: true, composed: true, clientX: 1, clientY: 1, view: window };
  target.dispatchEvent(type.startsWith("pointer") ? new PointerEvent(type, init) : new MouseEvent(type, init));
}

async function dismissOverlay(): Promise<boolean> {
  const before = overlays();
  if (!before.length) return false;
  const top = before[before.length - 1];
  const gone = () => !overlays().includes(top);
  const target = document.activeElement && top.contains(document.activeElement) ? document.activeElement : top;
  target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true, cancelable: true }));
  await tick();
  if (gone()) return true;

  const r = top.getBoundingClientRect();
  const full = r.width >= window.innerWidth - 4 && r.height >= window.innerHeight - 4;
  if (!full) {
    for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
      fire(document.body, t);
      await tick();
      if (gone()) return true;
    }
    return false;
  }
  const close = Array.from(top.querySelectorAll<HTMLElement>("button")).find((b) =>
    /^(关闭|取消|close|×|✕)$/i.test((b.getAttribute("aria-label") || b.title || b.textContent || "").trim()),
  );
  if (close) {
    close.click();
    await tick();
    if (gone()) return true;
  }
  const scrim = document.elementFromPoint(2, 2) ?? top;
  const hit = top.contains(scrim) ? scrim : top;
  for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) fire(hit, t);
  await tick();
  // 全屏弹窗没关掉时也吞掉返回，避免在弹窗下面切走页面
  return true;
}

export function goBack() {
  const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
  if (idx > 0) void router.navigate(-1);
  else void router.navigate("/", { replace: true });
}

let lastBackAt = 0;
let handling = false;

async function handleBack() {
  if (handling) return;
  handling = true;
  try {
    if (root.classList.contains("bili-player-fill") && document.querySelector("body > .m-dm-scrim") && (await dismissOverlay())) return;
    if (root.classList.contains("bili-player-fill")) {
      await window.biliDesk.app.setFullscreen(false);
      root.classList.remove("bili-player-fill", "bili-os-fullscreen", "bili-player-os");
      return;
    }
    if (root.classList.contains("m-nav-open")) {
      window.dispatchEvent(new Event(CLOSE_NAV_EVENT));
      return;
    }
    if (root.classList.contains("m-search-open")) {
      window.dispatchEvent(new Event("bilimobile:close-search"));
      return;
    }
    if (await dismissOverlay()) return;
    const inner = document.querySelector<HTMLElement>(".bili-page-layer.is-active [data-mobile-back]");
    if (inner && visible(inner)) {
      inner.click();
      return;
    }
    const path = router.state.location.pathname;
    if (path === "/") {
      if (useHomeTabStore.getState().tab !== "video") {
        useHomeTabStore.getState().setTab("video");
        return;
      }
      if (useHomeSearchStore.getState().query) {
        window.dispatchEvent(new Event("bilimobile:clear-search"));
        return;
      }
      if (Date.now() - lastBackAt < 2000) {
        mobile().flush();
        void mobile().moveToBack();
      } else {
        lastBackAt = Date.now();
        mobileToast("再按一次返回桌面");
      }
      return;
    }
    if (ROOT_TABS.includes(path)) {
      void router.navigate("/", { replace: true });
      return;
    }
    goBack();
  } finally {
    handling = false;
  }
}

function hslToHex(raw: string): string {
  const m = /([\d.]+)[ ,]+([\d.]+)%[ ,]+([\d.]+)%/.exec(raw);
  if (!m) return "#141216";
  const h = Number(m[1]);
  const s = Number(m[2]) / 100;
  const l = Number(m[3]) / 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function syncChrome() {
  const glass = root.dataset.themePreset === "glass";
  const color = glass ? "#161822" : hslToHex(getComputedStyle(root).getPropertyValue("--background"));
  void mobile().setChrome({ color, light: !glass && !root.classList.contains("dark") });
}

function installMediaWatch() {
  let awake = false;
  const update = () => {
    const playing = Array.from(document.querySelectorAll("video")).some((v) => !v.paused && !v.ended);
    if (playing !== awake) {
      awake = playing;
      void mobile().setKeepAwake({ on: playing });
    }
  };
  for (const t of ["playing", "pause", "ended", "emptied"]) document.addEventListener(t, update, true);
  setInterval(update, 5000);
  const pauseAll = () => {
    mobile().flush();
    document.querySelectorAll("video").forEach((v) => v.pause());
  };
  void mobile().addListener("background", pauseAll);
  void mobile().addListener("pip", ({ active }: { active: boolean }) => {
    root.classList.toggle("m-pip", active);
    if (active) root.classList.add("bili-player-fill", "bili-os-fullscreen");
    else if (!root.classList.contains("bili-player-os")) root.classList.remove("bili-player-fill", "bili-os-fullscreen");
  });
}

async function openPendingLink() {
  const { link } = await mobile().takeLink();
  if (!link) return;
  const path = await mobile().resolveSharedLink(link);
  if (path) {
    if (root.classList.contains("bili-player-os")) await window.biliDesk.app.setFullscreen(false);
    void router.navigate(path);
  }
  else mobileToast("没有识别到可打开的 B 站链接");
}

/** 触屏上的 HTML5 拖拽：长按后拖动，转成 drag 事件 */
function installTouchDrag() {
  let src: HTMLElement | null = null;
  let timer = 0;
  let dt: DataTransfer | null = null;
  let over: Element | null = null;
  let sx = 0;
  let sy = 0;
  const send = (el: Element, type: string, x: number, y: number) =>
    el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
  const reset = () => {
    clearTimeout(timer);
    src?.classList.remove("m-dragging");
    src = null;
    dt = null;
    over = null;
  };
  document.addEventListener(
    "touchstart",
    (e) => {
      const el = (e.target as Element).closest?.<HTMLElement>('[draggable="true"]');
      if (!el || e.touches.length !== 1 || (e.target as Element).closest("input,textarea")) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      src = el;
      timer = window.setTimeout(() => {
        if (!src) return;
        dt = new DataTransfer();
        src.classList.add("m-dragging");
        navigator.vibrate?.(15);
        send(src, "dragstart", sx, sy);
      }, 450);
    },
    { passive: true },
  );
  document.addEventListener(
    "touchmove",
    (e) => {
      if (!src) return;
      const { clientX: x, clientY: y } = e.touches[0];
      if (!dt) {
        if (Math.hypot(x - sx, y - sy) > 10) reset();
        return;
      }
      e.preventDefault();
      const el = document.elementFromPoint(x, y);
      if (!el) return;
      if (el !== over) {
        if (over) send(over, "dragleave", x, y);
        send(el, "dragenter", x, y);
        over = el;
      }
      send(el, "dragover", x, y);
    },
    { passive: false },
  );
  const end = (e: TouchEvent) => {
    if (src && dt) {
      const t = e.changedTouches[0];
      if (e.cancelable) e.preventDefault();
      const el = document.elementFromPoint(t.clientX, t.clientY);
      if (el && e.type === "touchend") send(el, "drop", t.clientX, t.clientY);
      send(src, "dragend", t.clientX, t.clientY);
    }
    reset();
  };
  document.addEventListener("touchend", end, { passive: false });
  document.addEventListener("touchcancel", end);
  document.addEventListener("contextmenu", (e) => {
    if (src && dt) e.preventDefault();
  });
}

/** 下拉刷新：复用顶栏的刷新按钮 */
function installPullRefresh() {
  const tip = document.createElement("div");
  tip.className = "m-pull-tip";
  tip.dataset.mobileIgnore = "1";
  document.body.appendChild(tip);
  let sx = 0;
  let sy = 0;
  let dist = 0;
  let armed = false;
  const button = () => document.querySelector<HTMLButtonElement>("[data-refresh-button]");
  document.addEventListener(
    "touchstart",
    (e) => {
      armed = false;
      dist = 0;
      const path = router.state.location.pathname;
      if (e.touches.length !== 1 || /^\/(video|live)\//.test(path) || !button()) return;
      let el = e.target as HTMLElement | null;
      if (!el?.closest("[data-app-main]") || el.closest("input,textarea,canvas,[data-no-pull]")) return;
      while (el && !el.hasAttribute("data-app-main")) {
        if (el.scrollTop > 0) return;
        el = el.parentElement;
      }
      armed = true;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    },
    { passive: true },
  );
  document.addEventListener(
    "touchmove",
    (e) => {
      if (!armed) return;
      const dx = e.touches[0].clientX - sx;
      const dy = e.touches[0].clientY - sy;
      if (!dist && (dy < 0 || (Math.abs(dx) > 12 && Math.abs(dx) > dy))) {
        armed = false;
        return;
      }
      dist = Math.max(0, Math.min(110, dy * 0.5));
      tip.style.transform = `translate(-50%, ${dist}px) rotate(${dist * 4}deg)`;
      tip.style.opacity = String(Math.min(1, dist / 50));
      tip.classList.toggle("ready", dist >= 64);
    },
    { passive: true },
  );
  const end = () => {
    if (armed && dist >= 64) button()?.click();
    armed = false;
    tip.style.opacity = "0";
  };
  document.addEventListener("touchend", end);
  document.addEventListener("touchcancel", () => {
    armed = false;
    end();
  });
}

export function installMobileShell() {
  root.classList.toggle("m-phone", isPhoneWidth());
  (window as any).__mobileBack = handleBack;
  if (mobile().isNative) void CapApp.addListener("backButton", () => void handleBack());
  installMediaWatch();
  installTouchDrag();
  installPullRefresh();

  let last = "";
  const chrome = () =>
    requestAnimationFrame(() => {
      const { theme, themePreset } = useAppStore.getState();
      const key = `${theme}|${themePreset}|${root.className.includes("dark")}`;
      if (key !== last) {
        last = key;
        syncChrome();
      }
    });
  useAppStore.subscribe(chrome);
  setTimeout(chrome, 300);

  // 软键盘弹出时收起底栏
  const isField = (el: EventTarget | null) =>
    el instanceof HTMLElement &&
    (el.isContentEditable || el.tagName === "TEXTAREA" || (el instanceof HTMLInputElement && !/checkbox|radio|range|color|file|button/.test(el.type)));
  document.addEventListener("focusin", (e) => root.classList.toggle("m-typing", isField(e.target)));
  document.addEventListener("focusout", () => root.classList.remove("m-typing"));

  // 未拦截的外链交给系统浏览器或站内路由
  window.addEventListener("click", (e) => {
    if (e.defaultPrevented) return;
    const a = (e.target as Element | null)?.closest?.("a");
    const href = a?.getAttribute("href") ?? "";
    if (!a || !/^(https?:)?\/\//.test(href)) return;
    e.preventDefault();
    void window.biliDesk.app.openExternal(href.startsWith("//") ? `https:${href}` : href).catch(() => mobileToast("无法打开该链接"));
  });

  void mobile().addListener("link", () => void openPendingLink());
  setTimeout(() => void openPendingLink(), 500);
}
