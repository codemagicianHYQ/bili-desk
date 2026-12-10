import { create } from "zustand";
import type {
  CategoryTreeNode,
  FavoriteItemAssignment,
  FavFolder,
} from "@shared/types";
import {
  folderListCache,
  type FolderListCache,
} from "@/lib/session-data-cache";

export type { FolderListCache };

interface FavoritesState {
  tree: CategoryTreeNode[];
  assignments: FavoriteItemAssignment[];
  folders: FavFolder[];
  taxonomyReady: boolean;
  foldersReady: boolean;
  coversEnriched: boolean;
  refreshing: boolean;
  refreshVersion: number;
  ensureTaxonomy: (options?: { force?: boolean }) => Promise<void>;
  ensureFolders: (options?: { force?: boolean }) => Promise<FavFolder[]>;
  enrichCoversOnce: () => Promise<void>;
  refresh: () => Promise<void>;
  invalidateTaxonomy: () => void;
  invalidateFolders: () => void;
  addFolder: (folder: FavFolder) => void;
  patchFolder: (id: number, patch: Partial<FavFolder>) => void;
  setFolders: (folders: FavFolder[]) => void;
  /** 乐观更新收藏夹数量，key 为 folder.id，value 为增量 */
  patchFolderCounts: (deltas: Record<number, number>) => void;
  getFolderList: (mediaId: number) => FolderListCache | undefined;
  putFolderList: (mediaId: number, list: FolderListCache) => void;
  removeItemsFromFolderList: (mediaId: number, aids: number[]) => void;
  /** 本地分类乐观删除，避免每次删完都整树重载 */
  removeAssignmentsByMediaIds: (mediaIds: number[]) => void;
  patchAssignmentsCategories: (
    mediaIds: number[],
    category: {
      categoryL1Id: number;
      categoryL2Id: number | null;
      categoryL3Id: number | null;
    },
  ) => void;
  clearFolderList: (mediaId: number) => void;
  clearFolderLists: () => void;
}

export const useFavoritesStore = create<FavoritesState>((set, get) => ({
  tree: [],
  assignments: [],
  folders: [],
  taxonomyReady: false,
  foldersReady: false,
  coversEnriched: false,
  refreshing: false,
  refreshVersion: 0,

  ensureTaxonomy: async ({ force = false } = {}) => {
    if (!force && get().taxonomyReady) return;

    const [nextTree, nextAssignments] = await Promise.all([
      window.biliDesk.taxonomy.getTree(),
      window.biliDesk.taxonomy.getFavoriteAssignments(),
    ]);

    set({
      tree: nextTree,
      assignments: nextAssignments,
      taxonomyReady: true,
    });
  },

  ensureFolders: async ({ force = false } = {}) => {
    if (!force && get().foldersReady) {
      return get().folders;
    }

    const list = await window.biliDesk.bili.getFavFolders();
    set({ folders: list, foldersReady: true });
    return list;
  },

  enrichCoversOnce: async () => {
    if (get().coversEnriched) return;

    let remaining = 1;
    let guard = 0;

    while (remaining > 0 && guard < 20) {
      const result = await window.biliDesk.taxonomy.enrichFavoriteCovers();
      remaining = result.remaining;
      guard++;

      if (result.updated > 0) {
        const nextAssignments =
          await window.biliDesk.taxonomy.getFavoriteAssignments();
        set({ assignments: nextAssignments, taxonomyReady: true });
      }

      if (remaining === 0) break;
    }

    set({ coversEnriched: true });
  },

  refresh: async () => {
    if (get().refreshing) return;

    set({
      refreshing: true,
      foldersReady: false,
      taxonomyReady: false,
    });
    folderListCache.clear();
    try {
      await Promise.all([
        get().ensureTaxonomy({ force: true }),
        get().ensureFolders({ force: true }),
      ]);
      set((state) => ({ refreshVersion: state.refreshVersion + 1 }));
    } finally {
      set({ refreshing: false });
    }
  },

  invalidateTaxonomy: () => {
    set({ taxonomyReady: false, coversEnriched: false });
  },

  invalidateFolders: () => {
    folderListCache.clear();
    set({ foldersReady: false });
  },

  addFolder: (folder) => {
    set((state) => {
      if (!state.foldersReady) return state;
      if (state.folders.some((item) => item.id === folder.id)) return state;
      return { folders: [...state.folders, folder] };
    });
  },

  patchFolder: (id, patch) => {
    set((state) => ({
      folders: state.folders.map((folder) =>
        folder.id === id ? { ...folder, ...patch } : folder,
      ),
    }));
  },

  setFolders: (folders) => {
    set({ folders, foldersReady: true });
  },

  patchFolderCounts: (deltas) => {
    set((state) => ({
      folders: state.folders.map((folder) => {
        const delta = deltas[folder.id];
        if (!delta) return folder;
        return {
          ...folder,
          mediaCount: Math.max(0, folder.mediaCount + delta),
        };
      }),
    }));
  },

  getFolderList: (mediaId) => folderListCache.get(String(mediaId)),

  putFolderList: (mediaId, list) => {
    folderListCache.set(String(mediaId), list);
  },

  removeItemsFromFolderList: (mediaId, aids) => {
    const current = folderListCache.get(String(mediaId));
    if (!current) return;
    const removed = new Set(aids);
    folderListCache.set(String(mediaId), {
      ...current,
      resources: current.resources.filter((item) => !removed.has(item.id)),
    });
  },

  removeAssignmentsByMediaIds: (mediaIds) => {
    const removed = new Set(mediaIds.filter((id) => id > 0));
    if (removed.size === 0) return;
    set((state) => ({
      assignments: state.assignments.filter(
        (item) => !removed.has(item.mediaId),
      ),
    }));
  },

  patchAssignmentsCategories: (mediaIds, category) => {
    const ids = new Set(mediaIds.filter((id) => id > 0));
    if (ids.size === 0) return;
    set((state) => ({
      assignments: state.assignments.map((item) =>
        ids.has(item.mediaId)
          ? {
              ...item,
              categoryL1Id: category.categoryL1Id,
              categoryL2Id: category.categoryL2Id,
              categoryL3Id: category.categoryL3Id,
            }
          : item,
      ),
    }));
  },

  clearFolderList: (mediaId) => {
    folderListCache.delete(String(mediaId));
  },

  clearFolderLists: () => {
    folderListCache.clear();
  },
}));
