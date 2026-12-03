import { create } from "zustand";
import { formatDisplayedError } from "@/lib/ipc-error";
import type { ToViewItem, ToViewSource, VideoItem } from "@shared/types";

const TOVIEW_MAX = 1000;

interface WatchLaterState {
  videos: ToViewItem[];
  bvids: Set<string>;
  count: number;
  localVideos: ToViewItem[];
  localBvids: Set<string>;
  localCount: number;
  loading: boolean;
  ready: boolean;
  refreshing: boolean;
  error: string;
  ensureLoaded: () => Promise<void>;
  fetch: () => Promise<void>;
  refresh: () => Promise<void>;
  add: (aid: number, bvid: string, video?: VideoItem) => Promise<ToViewSource>;
  remove: (aid: number, bvid: string) => Promise<void>;
  clearOfficial: () => Promise<void>;
  removeMany: (items: Array<{ aid: number; bvid: string }>) => Promise<void>;
  toggle: (
    aid: number,
    bvid: string,
    video?: VideoItem,
  ) => Promise<"removed" | ToViewSource>;
  isInList: (bvid: string) => boolean;
  reset: () => void;
}

function toToViewItem(video: VideoItem): ToViewItem {
  return {
    ...video,
    progress: 0,
    addAt: Math.floor(Date.now() / 1000),
    cid: 0,
  };
}

function setFromLocal(videos: ToViewItem[]) {
  return {
    localVideos: videos,
    localBvids: new Set(videos.map((item) => item.bvid)),
    localCount: videos.length,
  };
}

export const useWatchLaterStore = create<WatchLaterState>((set, get) => ({
  videos: [],
  bvids: new Set(),
  count: 0,
  localVideos: [],
  localBvids: new Set(),
  localCount: 0,
  loading: false,
  ready: false,
  refreshing: false,
  error: "",

  ensureLoaded: async () => {
    if (get().ready || get().loading) return;
    await get().fetch();
  },

  fetch: async () => {
    set({ loading: true, error: "" });
    try {
      const [official, local] = await Promise.all([
        window.biliDesk.bili.getToViewList().then(
          (result) => ({ ok: true as const, result }),
          (err: unknown) => ({ ok: false as const, err }),
        ),
        window.biliDesk.bili.getLocalToViewList(),
      ]);

      let localVideos = local.videos ?? [];

      if (!official.ok) {
        set({
          ...setFromLocal(localVideos),
          error:
            official.err instanceof Error
              ? official.err.message
              : "加载稍后再看失败",
          ready: true,
        });
        return;
      }

      const officialVideos = official.result.videos;
      const officialBvids = new Set(officialVideos.map((video) => video.bvid));
      // 官方已有的稿件从本地溢出里清掉，避免两边各一份
      const dupes = localVideos
        .filter((item) => officialBvids.has(item.bvid))
        .map((item) => item.bvid);
      if (dupes.length > 0) {
        try {
          await window.biliDesk.bili.removeManyFromLocalToView(dupes);
        } catch {
          // 清本地失败不挡主流程
        }
        localVideos = localVideos.filter(
          (item) => !officialBvids.has(item.bvid),
        );
      }

      set({
        ...setFromLocal(localVideos),
        videos: officialVideos,
        bvids: officialBvids,
        count: official.result.count,
        error: "",
        ready: true,
      });
    } catch (err) {
      set({
        error: formatDisplayedError(err, undefined, "加载稍后再看失败"),
        ready: true,
      });
    } finally {
      set({ loading: false });
    }
  },

  refresh: async () => {
    set({ refreshing: true });
    await get().fetch();
    set({ refreshing: false });
  },

  add: async (aid, bvid, video) => {
    if (get().bvids.has(bvid)) return "official";
    if (get().localBvids.has(bvid)) return "local";

    const forceLocal = get().count >= TOVIEW_MAX;
    const result = await window.biliDesk.bili.addToView(
      aid,
      bvid,
      video,
      forceLocal,
    );

    if (result.source === "local") {
      const item = result.item ?? (video ? toToViewItem(video) : undefined);
      set((state) => {
        if (state.localBvids.has(bvid) || !item) {
          return {
            count: Math.max(state.count, TOVIEW_MAX),
          };
        }
        const localBvids = new Set(state.localBvids);
        localBvids.add(bvid);
        return {
          localBvids,
          localVideos: [item, ...state.localVideos],
          localCount: localBvids.size,
          count: Math.max(state.count, TOVIEW_MAX),
        };
      });
      return "local";
    }

    set((state) => {
      const bvids = new Set(state.bvids);
      bvids.add(bvid);
      const exists = state.videos.some((item) => item.bvid === bvid);
      const videos = exists
        ? state.videos
        : video
          ? [toToViewItem(video), ...state.videos]
          : state.videos;
      const localBvids = new Set(state.localBvids);
      localBvids.delete(bvid);
      return {
        bvids,
        videos,
        count: bvids.size,
        localBvids,
        localVideos: state.localVideos.filter((item) => item.bvid !== bvid),
        localCount: localBvids.size,
      };
    });
    return "official";
  },

  remove: async (aid, bvid) => {
    const inOfficial = get().bvids.has(bvid);
    const inLocal = get().localBvids.has(bvid);

    if (inOfficial) {
      await window.biliDesk.bili.removeFromToView(aid);
      set((state) => {
        const bvids = new Set(state.bvids);
        bvids.delete(bvid);
        return {
          bvids,
          videos: state.videos.filter((item) => item.bvid !== bvid),
          count: bvids.size,
        };
      });
      return;
    }

    if (inLocal) {
      await window.biliDesk.bili.removeFromLocalToView(bvid);
      set((state) => {
        const localBvids = new Set(state.localBvids);
        localBvids.delete(bvid);
        return {
          localBvids,
          localVideos: state.localVideos.filter((item) => item.bvid !== bvid),
          localCount: localBvids.size,
        };
      });
    }
  },

  clearOfficial: async () => {
    await window.biliDesk.bili.clearToView();
    set({ videos: [], bvids: new Set(), count: 0 });
  },

  removeMany: async (items) => {
    if (items.length === 0) return;
    const official = items.filter((item) => get().bvids.has(item.bvid));
    const local = items.filter(
      (item) => !get().bvids.has(item.bvid) && get().localBvids.has(item.bvid),
    );

    for (const item of official) {
      try {
        await window.biliDesk.bili.removeFromToView(item.aid);
        // 每删成功一条就从 UI 拿掉，避免中途失败导致服务端已删、本地还在
        set((state) => {
          if (!state.bvids.has(item.bvid)) return state;
          const bvids = new Set(state.bvids);
          bvids.delete(item.bvid);
          return {
            bvids,
            videos: state.videos.filter((video) => video.bvid !== item.bvid),
            count: bvids.size,
          };
        });
      } catch {
        // 继续删后面的
      }
    }

    const localBvids = local.map((item) => item.bvid);
    if (localBvids.length > 0) {
      try {
        await window.biliDesk.bili.removeManyFromLocalToView(localBvids);
        set((state) => {
          const drop = new Set(localBvids);
          const nextLocal = new Set(state.localBvids);
          for (const bvid of drop) nextLocal.delete(bvid);
          return {
            localBvids: nextLocal,
            localVideos: state.localVideos.filter(
              (item) => !drop.has(item.bvid),
            ),
            localCount: nextLocal.size,
          };
        });
      } catch {
        // ignore
      }
    }
  },

  toggle: async (aid, bvid, video) => {
    if (get().bvids.has(bvid) || get().localBvids.has(bvid)) {
      await get().remove(aid, bvid);
      return "removed";
    }
    return get().add(aid, bvid, video);
  },

  isInList: (bvid) => get().bvids.has(bvid) || get().localBvids.has(bvid),

  reset: () => {
    set({
      videos: [],
      bvids: new Set(),
      count: 0,
      localVideos: [],
      localBvids: new Set(),
      localCount: 0,
      ready: false,
      error: "",
    });
  },
}));

export { TOVIEW_MAX };
