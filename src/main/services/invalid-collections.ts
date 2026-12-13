import type {
  InvalidCollectionRecord,
  InvalidCollectionScanResult,
  UserCollectionItem,
} from "@shared/types";
import { collectionGroupKey } from "@shared/utils/collection-groups";
import { appStore } from "../store/app-store";
import { biliApi } from "./bili-api";
import {
  collectionInvalidReason,
  isPlaceholderCollectionTitle,
  rememberCollectionMeta,
} from "./collection-invalid";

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

function readMetaCache(): CollectionMetaCache {
  const raw = appStore.get("collectionMetaCache");
  return raw && typeof raw === "object" ? (raw as CollectionMetaCache) : {};
}

function readSamples(id: number): string[] {
  const samples = appStore.get("collectionSamples") ?? {};
  const entry = samples[`season:${id}`];
  return Array.isArray(entry?.titles) ? entry.titles.slice(0, 6) : [];
}

function overlayOriginal(item: UserCollectionItem): UserCollectionItem {
  const cached = readMetaCache()[collectionGroupKey(item)];
  if (!cached) return item;
  const useCachedTitle =
    isPlaceholderCollectionTitle(item.title) &&
    cached.title &&
    !isPlaceholderCollectionTitle(cached.title);
  return {
    ...item,
    title: useCachedTitle ? cached.title : item.title,
    titlePlaceholder: useCachedTitle ? false : Boolean(item.titlePlaceholder),
    cover: item.cover || cached.cover,
    description: item.description || cached.description,
    ownerMid: item.ownerMid || cached.ownerMid || undefined,
    ownerName: item.ownerName || cached.ownerName || undefined,
    ownerFace: item.ownerFace || cached.ownerFace || undefined,
    total: item.total || cached.total,
  };
}

function toRecord(
  item: UserCollectionItem,
  detectedAt: number,
): InvalidCollectionRecord {
  const restored = overlayOriginal(item);
  return {
    id: restored.id,
    kind: "season",
    title: restored.title,
    titlePlaceholder: Boolean(
      restored.titlePlaceholder || isPlaceholderCollectionTitle(restored.title),
    ),
    cover: restored.cover,
    description: restored.description,
    ownerMid: restored.ownerMid ?? 0,
    ownerName: restored.ownerName ?? "",
    ownerFace: restored.ownerFace ?? "",
    total: restored.total,
    sampleTitles: readSamples(restored.id),
    reason:
      restored.invalidReason ||
      collectionInvalidReason(restored.attr ?? 0, restored.title),
    attr: restored.attr,
    detectedAt,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function scanInvalidCollections(): Promise<InvalidCollectionScanResult> {
  const listed = await biliApi.listAllCollectedSeasons();
  for (const item of listed) {
    if (!item.invalid) rememberCollectionMeta(item);
  }

  const flagged = listed.filter((item) => item.invalid);
  const now = Math.floor(Date.now() / 1000);
  const items: InvalidCollectionRecord[] = [];

  for (const item of flagged) {
    let current = overlayOriginal(item);
    const needProbe =
      isPlaceholderCollectionTitle(current.title) ||
      !current.ownerName ||
      !current.cover;
    if (needProbe) {
      try {
        const probed = await biliApi.getFavSeasonMeta(item.id);
        if (probed) {
          current = overlayOriginal({
            ...current,
            ...probed,
            title: isPlaceholderCollectionTitle(probed.title)
              ? current.title
              : probed.title,
            cover: probed.cover || current.cover,
            description: probed.description || current.description,
            ownerMid: probed.ownerMid || current.ownerMid,
            ownerName: probed.ownerName || current.ownerName,
            ownerFace: probed.ownerFace || current.ownerFace,
            invalid: true,
            invalidReason:
              current.invalidReason ||
              probed.invalidReason ||
              collectionInvalidReason(
                probed.attr ?? current.attr ?? 0,
                current.title,
              ),
          });
        }
      } catch {
        // 接口失败仍用列表 + 缓存
      }
      await sleep(160);
    }
    items.push(toRecord(current, now));
  }

  appStore.set("invalidCollections", items);
  appStore.set("lastInvalidCollectionScanAt", now);
  return {
    items,
    scannedAt: now,
    totalSubscribed: listed.length,
  };
}

export function getInvalidCollectionArchive(): InvalidCollectionScanResult {
  const items = (appStore.get("invalidCollections") ??
    []) as InvalidCollectionRecord[];
  const scannedAt =
    Number(appStore.get("lastInvalidCollectionScanAt") ?? 0) || 0;
  return {
    items,
    scannedAt,
    totalSubscribed: items.length,
  };
}

export async function cleanInvalidCollections(
  seasonIds?: number[],
): Promise<InvalidCollectionScanResult> {
  const archive = getInvalidCollectionArchive();
  const targets =
    seasonIds && seasonIds.length > 0
      ? archive.items.filter((item) => seasonIds.includes(item.id))
      : archive.items;
  if (targets.length === 0) {
    return { ...archive, cleaned: 0 };
  }

  let cleaned = 0;
  const failed: InvalidCollectionRecord[] = [];
  for (const item of targets) {
    try {
      await biliApi.setUgcSeasonSubscribe(item.id, false);
      cleaned += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/不存在|已取消|未订阅|失效/.test(message)) {
        cleaned += 1;
      } else {
        failed.push(item);
      }
    }
    await sleep(280 + Math.floor(Math.random() * 180));
  }

  const keepIds = new Set(failed.map((item) => item.id));
  const remaining = archive.items.filter(
    (item) =>
      keepIds.has(item.id) ||
      (seasonIds && seasonIds.length > 0 && !seasonIds.includes(item.id)),
  );
  appStore.set("invalidCollections", remaining);
  return {
    items: remaining,
    scannedAt: archive.scannedAt,
    totalSubscribed: remaining.length,
    cleaned,
  };
}
