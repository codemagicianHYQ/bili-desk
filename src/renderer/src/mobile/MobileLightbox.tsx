import { useRef, useState, type TouchEvent } from "react";
import { Download, Loader2, X } from "lucide-react";
import { BiliImage } from "@/components/ui/bili-image";
import { APP_OVERLAY_ZCLASS, OverlayPortal } from "@/components/ui/overlay-portal";
import { normalizeBiliImage } from "@/lib/bili-image";
import { mobile, mobileToast } from "@/lib/platform";
import { cn } from "@/lib/utils";

interface Props {
  src: string;
  index: number;
  total: number;
  onClose: () => void;
  onStep: (delta: number) => void;
}

const dist = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);

/** 触屏看图：左右滑切换，双指/双击缩放，放大后拖动 */
export function MobileLightbox({ src, index, total, onClose, onStep }: Props) {
  const [view, setView] = useState({ src, s: 1, x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const g = useRef({ x: 0, y: 0, vx: 0, vy: 0, d: 0, s: 1, moved: false, multi: false, lastTap: 0, timer: 0 });
  const v = view.src === src ? view : { src, s: 1, x: 0, y: 0 };

  const apply = (s: number, x: number, y: number) => {
    const scale = Math.max(1, Math.min(5, s));
    const mx = ((scale - 1) * window.innerWidth) / 2;
    const my = ((scale - 1) * window.innerHeight) / 2;
    setView({ src, s: scale, x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) });
  };

  const save = async () => {
    setSaving(true);
    try {
      const url = normalizeBiliImage(src).replace(/(hdslb\.com\/[^@]+)@.*$/, "$1");
      const res = await mobile().saveFile({ name: `bililoft-${Date.now()}`, url });
      mobileToast(`已保存到 ${res.path}`);
    } catch (err) {
      mobileToast(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <OverlayPortal>
      <div
        className={cn("fixed inset-0 flex items-center justify-center overflow-hidden bg-black/95", APP_OVERLAY_ZCLASS)}
        style={{ touchAction: "none" }}
        role="dialog"
        aria-modal="true"
        aria-label="图片预览"
        onTouchStart={(e) => {
          const st = g.current;
          if ((e.target as Element).closest("button")) return;
          if (e.touches.length >= 2) {
            st.multi = true;
            st.d = dist(e);
            st.s = v.s;
            return;
          }
          Object.assign(st, { x: e.touches[0].clientX, y: e.touches[0].clientY, vx: v.x, vy: v.y, moved: false, multi: false });
        }}
        onTouchMove={(e) => {
          const st = g.current;
          if (e.touches.length >= 2) {
            if (st.d > 0) apply((st.s * dist(e)) / st.d, v.x, v.y);
            return;
          }
          if (st.multi) return;
          const dx = e.touches[0].clientX - st.x;
          const dy = e.touches[0].clientY - st.y;
          if (Math.hypot(dx, dy) > 10) st.moved = true;
          if (v.s > 1) apply(v.s, st.vx + dx, st.vy + dy);
          else if (st.moved) setView({ src, s: 1, x: dx, y: 0 });
        }}
        onTouchEnd={(e) => {
          const st = g.current;
          if (e.touches.length || (e.target as Element).closest("button")) return;
          if (st.multi) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - st.x;
          const dy = t.clientY - st.y;
          if (st.moved) {
            if (v.s > 1) return;
            setView({ src, s: 1, x: 0, y: 0 });
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) onStep(dx < 0 ? 1 : -1);
            else if (dy > 90) onClose();
            return;
          }
          const now = Date.now();
          if (now - st.lastTap < 260) {
            clearTimeout(st.timer);
            st.lastTap = 0;
            apply(v.s > 1 ? 1 : 2.5, 0, 0);
          } else {
            st.lastTap = now;
            st.timer = window.setTimeout(onClose, 260);
          }
        }}
      >
        <div style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.s})` }}>
          <BiliImage src={src} alt="图片预览" loading="eager" className="max-h-screen max-w-[100vw] object-contain" />
        </div>
        <button type="button" className="absolute right-3 top-3 rounded-full bg-black/50 p-2.5 text-white" onClick={onClose} aria-label="关闭">
          <X className="h-5 w-5" />
        </button>
        {total > 1 && (
          <p className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-3 py-1 text-xs text-white">
            {index + 1} / {total}
          </p>
        )}
        <button type="button" disabled={saving} className="absolute bottom-3 right-3 rounded-full bg-black/50 p-2.5 text-white" onClick={() => void save()} aria-label="保存图片">
          {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Download className="h-5 w-5" />}
        </button>
      </div>
    </OverlayPortal>
  );
}
