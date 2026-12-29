import {
  useCallback,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";

const GAP = 16;

/** 按实际高度把卡片放进较短的一列，两列底部尽量齐平 */
export function DynamicMasonry<T extends { id: string }>({
  items,
  columns,
  scrollRef,
  sentinelRef,
  render,
}: {
  items: T[];
  columns: 1 | 2;
  scrollRef: RefObject<HTMLDivElement | null>;
  /** 位于较短一列的底部，用来提前加载 */
  sentinelRef: Ref<HTMLDivElement>;
  render: (item: T) => ReactNode;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLDivElement | null>(null);
  const placed = useRef(new Map<string, { col: number; top: number }>());
  const observer = useRef<ResizeObserver | null>(null);

  const layout = useCallback(() => {
    const box = boxRef.current;
    const root = scrollRef.current;
    if (!box || !root || columns !== 2 || !box.clientWidth) return;
    const cells = [...box.children].filter(
      (el): el is HTMLElement => el instanceof HTMLElement && !!el.dataset.cell,
    );
    const heights = cells.map((el) => el.getBoundingClientRect().height);
    const viewBottom =
      root.getBoundingClientRect().bottom - box.getBoundingClientRect().top;
    const prev = placed.current;
    const next = new Map<string, { col: number; top: number }>();
    const tops = [0, 0];
    cells.forEach((el, i) => {
      const id = el.dataset.cell!;
      const old = prev.get(id);
      const shorter = tops[1] < tops[0] ? 1 : 0;
      // 已经看过的卡片不换列，视口下方的可以重新平衡
      const keep =
        old &&
        root.scrollTop > 0 &&
        (old.top < viewBottom || tops[shorter] < viewBottom);
      const col = keep ? old.col : shorter;
      const top = tops[col];
      el.style.transform = `translate(${col ? `calc(100% + ${GAP}px)` : "0px"}, ${top}px)`;
      next.set(id, { col, top });
      tops[col] = top + heights[i] + GAP;
    });
    placed.current = next;
    box.style.height = `${Math.max(0, Math.max(...tops) - GAP)}px`;
    if (markRef.current) {
      markRef.current.style.top = `${Math.max(0, Math.min(...tops) - GAP)}px`;
    }
  }, [columns, scrollRef]);

  useLayoutEffect(() => {
    placed.current = new Map();
    if (columns !== 2) {
      boxRef.current?.style.removeProperty("height");
      for (const el of boxRef.current?.children ?? []) {
        (el as HTMLElement).style.removeProperty("transform");
      }
      markRef.current?.style.removeProperty("top");
      return;
    }
    const ro = new ResizeObserver(layout);
    observer.current = ro;
    return () => {
      ro.disconnect();
      observer.current = null;
    };
  }, [columns, layout]);

  useLayoutEffect(() => {
    const box = boxRef.current;
    const ro = observer.current;
    if (!box || !ro) return;
    ro.disconnect();
    for (const el of box.children) {
      if ((el as HTMLElement).dataset.cell) ro.observe(el);
    }
    layout();
  }, [items, layout]);

  const setMark = useCallback(
    (el: HTMLDivElement | null) => {
      markRef.current = el;
      if (typeof sentinelRef === "function") sentinelRef(el);
      else if (sentinelRef) {
        (sentinelRef as { current: HTMLDivElement | null }).current = el;
      }
    },
    [sentinelRef],
  );

  const two = columns === 2;
  return (
    <div ref={boxRef} className={two ? "relative" : "relative space-y-4"}>
      {items.map((item) => (
        <div
          key={item.id}
          data-cell={item.id}
          className={two ? "absolute left-0 top-0" : undefined}
          style={two ? { width: `calc(50% - ${GAP / 2}px)` } : undefined}
        >
          {render(item)}
        </div>
      ))}
      <div
        ref={setMark}
        className={
          two
            ? "pointer-events-none absolute bottom-0 left-0 w-px"
            : "pointer-events-none absolute bottom-0 left-0 h-px w-px"
        }
      />
    </div>
  );
}
