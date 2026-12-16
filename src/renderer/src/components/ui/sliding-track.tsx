import {
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { springSettled, stepSpring, type SpringState } from "@/lib/spring";

export type SlidingIndicator = "fill" | "segment" | "underline";

interface SlidingTrackProps {
  activeId: string | null;
  className?: string;
  pillClassName?: string;
  indicator?: SlidingIndicator;
  children: ReactNode;
}

const MASS = 0.72;
/** 前沿更快到位，后沿更软地跟上 —— 开源 Liquid Glass 透镜的拉伸来源 */
const LEAD_STIFFNESS = 560;
const TRAIL_STIFFNESS = 280;
const LEAD_DAMPING = 0.82 * 2 * Math.sqrt(LEAD_STIFFNESS * MASS);
const TRAIL_DAMPING = 0.74 * 2 * Math.sqrt(TRAIL_STIFFNESS * MASS);
const PREVIEW_HOLD_MS = 220;

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

interface Edges {
  left: SpringState;
  top: SpringState;
  right: SpringState;
  bottom: SpringState;
}

function restEdges(x: number, y: number, w: number, h: number): Edges {
  return {
    left: { value: x, velocity: 0 },
    top: { value: y, velocity: 0 },
    right: { value: x + w, velocity: 0 },
    bottom: { value: y + h, velocity: 0 },
  };
}

function readTarget(
  track: HTMLElement,
  activeId: string | null,
): { x: number; y: number; w: number; h: number } | null {
  if (!activeId) return null;
  const item = track.querySelector<HTMLElement>(
    `[data-slide-id="${CSS.escape(activeId)}"]`,
  );
  if (!item) return null;
  const trackRect = track.getBoundingClientRect();
  const itemRect = item.getBoundingClientRect();
  return {
    x: itemRect.left - trackRect.left + track.scrollLeft,
    y: itemRect.top - trackRect.top + track.scrollTop,
    w: itemRect.width,
    h: itemRect.height,
  };
}

function paintPill(
  pill: HTMLElement,
  x: number,
  y: number,
  w: number,
  h: number,
  opacity: number,
  indicator: SlidingIndicator,
) {
  let px = x;
  let py = y;
  let pw = Math.max(0, w);
  let ph = Math.max(0, h);
  if (indicator === "underline") {
    const inset = Math.min(10, pw * 0.18);
    px += inset;
    pw = Math.max(8, pw - inset * 2);
    py = py + ph - 2;
    ph = 2;
  }
  pill.style.opacity = String(opacity);
  pill.style.width = `${pw}px`;
  pill.style.height = `${ph}px`;
  pill.style.transform = `translate3d(${px}px, ${py}px, 0)`;
}

function stepEdges(
  edges: Edges,
  target: { x: number; y: number; w: number; h: number },
  dt: number,
): Edges {
  const targetLeft = target.x;
  const targetTop = target.y;
  const targetRight = target.x + target.w;
  const targetBottom = target.y + target.h;
  const curCx = (edges.left.value + edges.right.value) / 2;
  const curCy = (edges.top.value + edges.bottom.value) / 2;
  const goingRight = target.x + target.w / 2 >= curCx;
  const goingDown = target.y + target.h / 2 >= curCy;

  return {
    left: stepSpring(
      edges.left,
      targetLeft,
      dt,
      goingRight ? TRAIL_STIFFNESS : LEAD_STIFFNESS,
      goingRight ? TRAIL_DAMPING : LEAD_DAMPING,
      MASS,
    ),
    right: stepSpring(
      edges.right,
      targetRight,
      dt,
      goingRight ? LEAD_STIFFNESS : TRAIL_STIFFNESS,
      goingRight ? LEAD_DAMPING : TRAIL_DAMPING,
      MASS,
    ),
    top: stepSpring(
      edges.top,
      targetTop,
      dt,
      goingDown ? TRAIL_STIFFNESS : LEAD_STIFFNESS,
      goingDown ? TRAIL_DAMPING : LEAD_DAMPING,
      MASS,
    ),
    bottom: stepSpring(
      edges.bottom,
      targetBottom,
      dt,
      goingDown ? LEAD_STIFFNESS : TRAIL_STIFFNESS,
      goingDown ? LEAD_DAMPING : TRAIL_DAMPING,
      MASS,
    ),
  };
}

function stretchedBox(edges: Edges): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  let x = edges.left.value;
  let y = edges.top.value;
  let w = edges.right.value - edges.left.value;
  let h = edges.bottom.value - edges.top.value;
  const vx = (edges.left.velocity + edges.right.velocity) / 2;
  const vy = (edges.top.velocity + edges.bottom.velocity) / 2;
  const vertical = Math.abs(vy) >= Math.abs(vx);
  const speed = Math.hypot(vx, vy);
  const stretch = Math.min(22, speed * 0.016);
  const swell = 1 + Math.min(0.08, speed * 0.00009);
  if (vertical) {
    const nextH = h * swell + stretch;
    y -= stretch * (vy >= 0 ? 0.18 : 0.82);
    h = nextH;
    const nextW = w * (1 + Math.min(0.04, speed * 0.00005));
    x -= (nextW - w) / 2;
    w = nextW;
  } else {
    const nextW = w * swell + stretch;
    x -= stretch * (vx >= 0 ? 0.18 : 0.82);
    w = nextW;
    const nextH = h * (1 + Math.min(0.04, speed * 0.00005));
    y -= (nextH - h) / 2;
    h = nextH;
  }
  return { x, y, w, h };
}

function edgesSettled(
  edges: Edges,
  target: { x: number; y: number; w: number; h: number },
): boolean {
  return (
    springSettled(edges.left, target.x) &&
    springSettled(edges.right, target.x + target.w) &&
    springSettled(edges.top, target.y) &&
    springSettled(edges.bottom, target.y + target.h)
  );
}

/**
 * 苹果 / 开源 Liquid Glass 的做法：整条轨道只有一颗透镜，
 * 材料不动，几何从上一栏流到下一栏。前沿先到、后沿拖尾，速度越大拉得越长。
 */
export function SlidingTrack({
  activeId,
  className,
  pillClassName,
  indicator = "fill",
  children,
}: SlidingTrackProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef(0);
  const readyRef = useRef(false);
  const previewRef = useRef<string | null>(null);
  const previewTimerRef = useRef(0);
  const lastTimeRef = useRef(0);
  const indicatorRef = useRef(indicator);
  const activeIdRef = useRef(activeId);
  const edgesRef = useRef<Edges>(restEdges(0, 0, 0, 0));
  indicatorRef.current = indicator;
  activeIdRef.current = activeId;

  const visualId = () => previewRef.current ?? activeIdRef.current;

  const snap = () => {
    const track = trackRef.current;
    const pill = pillRef.current;
    if (!track || !pill) return;
    const target = readTarget(track, visualId());
    if (!target) {
      pill.style.opacity = "0";
      readyRef.current = false;
      return;
    }
    edgesRef.current = restEdges(target.x, target.y, target.w, target.h);
    paintPill(
      pill,
      target.x,
      target.y,
      target.w,
      target.h,
      1,
      indicatorRef.current,
    );
    readyRef.current = true;
  };

  const tick = (now: number) => {
    const track = trackRef.current;
    const pill = pillRef.current;
    if (!track || !pill) {
      frameRef.current = 0;
      return;
    }
    const target = readTarget(track, visualId());
    if (!target) {
      pill.style.opacity = "0";
      frameRef.current = 0;
      return;
    }

    const dt = Math.min(0.032, Math.max(0.008, (now - lastTimeRef.current) / 1000));
    lastTimeRef.current = now;
    edgesRef.current = stepEdges(edgesRef.current, target, dt);
    const box = stretchedBox(edgesRef.current);
    paintPill(pill, box.x, box.y, box.w, box.h, 1, indicatorRef.current);

    if (edgesSettled(edgesRef.current, target)) {
      edgesRef.current = restEdges(target.x, target.y, target.w, target.h);
      paintPill(
        pill,
        target.x,
        target.y,
        target.w,
        target.h,
        1,
        indicatorRef.current,
      );
      frameRef.current = 0;
      return;
    }
    frameRef.current = requestAnimationFrame(tick);
  };

  const kick = () => {
    if (prefersReducedMotion()) {
      snap();
      return;
    }
    if (!readyRef.current) snap();
    if (frameRef.current) return;
    lastTimeRef.current = performance.now();
    frameRef.current = requestAnimationFrame(tick);
  };

  useLayoutEffect(() => {
    const track = trackRef.current;
    const pill = pillRef.current;
    if (!track || !pill) return;

    if (!readyRef.current || prefersReducedMotion()) snap();
    kick();

    const observer = new ResizeObserver(() => kick());
    observer.observe(track);
    track.querySelectorAll("[data-slide-id]").forEach((node) => {
      observer.observe(node);
    });

    const mutations = new MutationObserver(() => {
      track.querySelectorAll("[data-slide-id]").forEach((node) => {
        observer.observe(node);
      });
      kick();
    });
    mutations.observe(track, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-slide-id", "hidden", "class"],
    });

    const onScroll = () => kick();
    track.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      if (frameRef.current) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = 0;
      }
      observer.disconnect();
      mutations.disconnect();
      track.removeEventListener("scroll", onScroll);
    };
  }, [activeId, indicator]);

  const startPreview = (event: ReactPointerEvent<HTMLDivElement>) => {
    const item = (event.target as HTMLElement | null)?.closest<HTMLElement>(
      "[data-slide-id]",
    );
    if (!item || !trackRef.current?.contains(item)) return;
    const id = item.dataset.slideId;
    if (!id || id === (previewRef.current ?? activeId)) return;
    previewRef.current = id;
    if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
    kick();
  };

  const endPreview = () => {
    if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
    previewTimerRef.current = window.setTimeout(() => {
      if (previewRef.current && previewRef.current !== activeIdRef.current) {
        previewRef.current = null;
        kick();
      } else {
        previewRef.current = null;
      }
    }, PREVIEW_HOLD_MS);
  };

  const pillStyle: CSSProperties = {
    opacity: 0,
    willChange: "transform, width, height",
  };

  const pillIndicatorClass =
    indicator === "segment"
      ? "is-segment"
      : indicator === "underline"
        ? "is-underline"
        : undefined;

  return (
    <div
      ref={trackRef}
      className={cn("relative", className)}
      onPointerDown={startPreview}
      onPointerUp={endPreview}
      onPointerCancel={endPreview}
    >
      <div
        ref={pillRef}
        aria-hidden
        className={cn("bili-slide-pill", pillIndicatorClass, pillClassName)}
        style={pillStyle}
      />
      {children}
    </div>
  );
}
