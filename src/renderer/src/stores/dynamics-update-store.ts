import { create } from "zustand";

const POLL_MS = 120_000;

interface DynamicsUpdateState {
  count: number;
  baseline: string;
  /** 全量动态流已读到 baseline */
  markSeen: (baseline: string) => void;
  check: () => Promise<void>;
}

let seq = 0;

export const useDynamicsUpdateStore = create<DynamicsUpdateState>(
  (set, get) => ({
    count: 0,
    baseline: "",
    markSeen: (baseline) => {
      seq += 1;
      set({ count: 0, baseline });
    },
    check: async () => {
      const current = ++seq;
      try {
        const count = await window.biliDesk.bili.getDynamicsUpdateNum(
          get().baseline,
        );
        if (current === seq) set({ count });
      } catch {
        // 提醒失败不打扰用户
      }
    },
  }),
);

export function startDynamicsUpdatePolling(): () => void {
  const store = useDynamicsUpdateStore;
  store.getState().markSeen("");
  void store.getState().check();
  const timer = window.setInterval(() => {
    if (!document.hidden) void store.getState().check();
  }, POLL_MS);
  return () => {
    window.clearInterval(timer);
    store.getState().markSeen("");
  };
}
