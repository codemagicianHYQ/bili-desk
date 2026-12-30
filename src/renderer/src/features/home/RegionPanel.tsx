import { useEffect, useRef, useState } from "react";
import {
  Baby, Bot, Car, ChefHat, Clapperboard, Cpu, Drama, Dumbbell, Film, Gamepad2, Ghost, GraduationCap,
  Hammer, Heart, HeartPulse, BookOpen, Home, Laugh, LayoutGrid, Lightbulb, MessagesSquare, Moon, Mountain, Music, Newspaper,
  Palette, PawPrint, PersonStanding, Plane, Shirt, Sprout, Tv, Video, type LucideIcon,
} from "lucide-react";
import { extra, PagedFooter, usePaged } from "@/components/extras/kit";
import { VideoCard } from "@/components/video/VideoCard";
import { usePageRefresh } from "@/lib/page-refresh";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/stores/app-store";
import { useHomeTabStore } from "@/stores/home-tab-store";

const REGIONS: Array<[number, string, LucideIcon]> = [
  [1005, "动画", Tv], [1008, "游戏", Gamepad2], [1007, "鬼畜", Laugh], [1003, "音乐", Music],
  [1004, "舞蹈", PersonStanding], [1001, "影视", Film], [1002, "娱乐", Drama], [1010, "知识", GraduationCap],
  [1012, "科技数码", Cpu], [1009, "资讯", Newspaper], [1020, "美食", ChefHat], [1021, "小剧场", Clapperboard],
  [1013, "汽车", Car], [1014, "时尚美妆", Shirt], [1018, "体育运动", Dumbbell], [1024, "动物", PawPrint],
  [1029, "vlog", Video], [1006, "绘画", Palette], [1011, "人工智能", Bot], [1015, "家装房产", Home],
  [1016, "户外潮流", Mountain], [1017, "健身", HeartPulse], [1019, "手工", Hammer], [1022, "旅游出行", Plane],
  [1023, "三农", Sprout], [1025, "亲子", Baby], [1026, "健康", Heart], [1027, "情感", MessagesSquare],
  [1030, "生活兴趣", Lightbulb], [1031, "生活经验", BookOpen], [1028, "神秘学", Moon],
];

const GRID: Record<number, string> = { 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4", 5: "grid-cols-5" };
const STORE_KEY = "bilidesk:region";

function RegionContent() {
  const cols = useAppStore((s) => s.homeGridColumns);
  const [region, setRegion] = useState(() => {
    const saved = Number(localStorage.getItem(STORE_KEY));
    return REGIONS.some(([id]) => id === saved) ? saved : REGIONS[0][0];
  });
  const scrollRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const list = usePaged(
    String(region),
    async (c) => {
      const page = Number(c) || 1;
      const items = await extra("regionFeed", region, page);
      return { items, total: 0, cursor: items.length ? String(page + 1) : "" };
    },
    (v) => v.bvid,
  );
  usePageRefresh("bilidesk:refresh-region", async () => {
    scrollRef.current?.scrollTo({ top: 0 });
    list.reload();
  });

  const { cursor, loading, error, more } = list;
  useEffect(() => {
    if (!cursor || loading || error || !endRef.current) return;
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && more(), {
      root: scrollRef.current,
      rootMargin: "400px",
    });
    io.observe(endRef.current);
    return () => io.disconnect();
  }, [cursor, loading, error, more]);

  const [, name, Icon] = REGIONS.find(([id]) => id === region) ?? [0, "", Ghost];

  return (
    <div className="m-stack flex h-full">
      <nav aria-label="视频分区" className="m-hstrip scrollbar-overlay w-40 shrink-0 space-y-0.5 overflow-y-auto border-r border-border p-3">
        {REGIONS.map(([id, label, I]) => (
          <button
            key={id}
            type="button"
            aria-current={id === region}
            onClick={() => {
              setRegion(id);
              localStorage.setItem(STORE_KEY, String(id));
              scrollRef.current?.scrollTo({ top: 0 });
            }}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-colors",
              id === region ? "bg-primary/15 font-medium text-primary" : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
            )}
          >
            <I className="h-4 w-4 shrink-0" />
            {label}
          </button>
        ))}
      </nav>
      <div ref={scrollRef} className="scrollbar-overlay min-w-0 flex-1 overflow-y-auto p-6">
        <div className="m-hide mb-5 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-primary/60 text-primary-foreground shadow-md shadow-primary/20">
            <Icon className="h-5 w-5" />
          </span>
          <h2 className="text-xl font-semibold">{name}</h2>
        </div>
        <div className={cn("grid gap-4", GRID[cols] ?? "grid-cols-4")}>
          {list.items.map((v) => (
            <VideoCard key={v.bvid} video={v} />
          ))}
        </div>
        <div ref={endRef}>
          <PagedFooter list={list} empty="这个分区暂时没有内容" icon={LayoutGrid} />
        </div>
      </div>
    </div>
  );
}

export function RegionPanel() {
  const active = useHomeTabStore((s) => s.tab === "region");
  const [visited, setVisited] = useState(active);
  useEffect(() => {
    if (active) setVisited(true);
  }, [active]);
  if (!visited && !active) return null;
  return (
    <div className={cn("h-full", !active && "hidden")}>
      <RegionContent />
    </div>
  );
}
