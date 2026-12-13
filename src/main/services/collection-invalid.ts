import type { UserCollectionItem } from "@shared/types";
import { collectionGroupKey } from "@shared/utils/collection-groups";
import { appStore } from "../store/app-store";

type CollectionMetaCache = Record<
  string,
  {
    title: string;
    cover: string;
    description: string;
    ownerMid: number;
    ownerName: string;
    ownerFace: string;
    total: number;
    updatedAt: number;
  }
>;

export function isPlaceholderCollectionTitle(title: string): boolean {
  const t = title.trim();
  if (!t) return true;
  return (
    t === "已失效合集" ||
    t === "已失效" ||
    t.includes("已失效") ||
    t.includes("合集不见了") ||
    t.includes("内容已失效")
  );
}

export function isInvalidCollectionItem(
  title: string,
  attr: number,
  state?: number,
): boolean {
  if (isPlaceholderCollectionTitle(title)) return true;
  if (attr === 1 || attr === 9) return true;
  if (state === 1) return true;
  return false;
}

export function collectionInvalidReason(attr: number, title: string): string {
  if (attr === 9) return "UP 主已删除合集";
  if (attr === 1) return "合集已下架/失效";
  if (isPlaceholderCollectionTitle(title)) return "标题显示为已失效";
  return "合集不可用";
}

export function rememberCollectionMeta(item: UserCollectionItem): void {
  if (!item.id || item.kind !== "season") return;
  if (item.invalid || isPlaceholderCollectionTitle(item.title)) return;
  const raw = appStore.get("collectionMetaCache");
  const cache: CollectionMetaCache =
    raw && typeof raw === "object" ? { ...(raw as CollectionMetaCache) } : {};
  cache[collectionGroupKey(item)] = {
    title: item.title,
    cover: item.cover ?? "",
    description: item.description ?? "",
    ownerMid: item.ownerMid ?? 0,
    ownerName: item.ownerName ?? "",
    ownerFace: item.ownerFace ?? "",
    total: item.total ?? 0,
    updatedAt: Math.floor(Date.now() / 1000),
  };
  appStore.set("collectionMetaCache", cache);
}
