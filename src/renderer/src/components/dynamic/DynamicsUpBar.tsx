import { useEffect, useRef } from "react";
import { LayoutGrid } from "lucide-react";
import type { DynamicUpItem } from "@shared/types";
import { BiliImage } from "@/components/ui/bili-image";
import { cn } from "@/lib/utils";

export function DynamicsUpBar({
  ups,
  selectedMid,
  onSelect,
}: {
  ups: DynamicUpItem[];
  selectedMid: number;
  onSelect: (mid: number) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);

  // 竖向滚轮转为横向滚动，到头后交还给页面
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      if (event.deltaY < 0 && el.scrollLeft <= 0) return;
      if (event.deltaY > 0 && el.scrollLeft >= max - 1) return;
      event.preventDefault();
      el.scrollLeft += event.deltaY;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const itemClass = (active: boolean) =>
    cn(
      "flex w-16 shrink-0 flex-col items-center gap-1.5 rounded-xl px-1 py-2 text-xs transition-colors",
      active
        ? "bg-primary/10 text-primary"
        : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
    );

  return (
    <div
      ref={scrollRef}
      role="group"
      aria-label="最常访问"
      className="scrollbar-overlay mb-4 flex gap-1 overflow-x-auto pb-1"
    >
      <button
        type="button"
        aria-pressed={selectedMid === 0}
        onClick={() => onSelect(0)}
        className={itemClass(selectedMid === 0)}
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary">
          <LayoutGrid className="h-5 w-5" />
        </span>
        <span>全部动态</span>
      </button>
      {ups.map((up) => (
        <button
          key={up.mid}
          type="button"
          title={up.hasUpdate ? `${up.name}（有更新）` : up.name}
          aria-pressed={selectedMid === up.mid}
          onClick={() => onSelect(selectedMid === up.mid ? 0 : up.mid)}
          className={itemClass(selectedMid === up.mid)}
        >
          <span className="relative">
            <BiliImage
              src={up.face}
              alt=""
              className={cn(
                "h-11 w-11 rounded-full bg-secondary object-cover",
                selectedMid === up.mid && "ring-2 ring-primary",
              )}
            />
            {up.hasUpdate && (
              <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-background bg-primary" />
            )}
          </span>
          <span className="w-full truncate text-center">{up.name}</span>
        </button>
      ))}
    </div>
  );
}
