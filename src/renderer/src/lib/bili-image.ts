import { normalizeBiliImageUrl } from "@shared/utils/bili-image-url";

export function normalizeBiliImage(url: string): string {
  return normalizeBiliImageUrl(url);
}

export function normalizeVideoCover(url: string): string {
  const base = normalizeBiliImage(url);
  if (!base) return "";
  if (base.includes("@")) return base;
  return `${base}@672w_378h_1c.webp`;
}
