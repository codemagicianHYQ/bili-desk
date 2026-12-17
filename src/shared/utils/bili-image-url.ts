/** 把 B 站图床地址补成可直接请求的 https 链接。 */
export function normalizeBiliImageUrl(url: string): string {
  const raw = url.trim();
  if (!raw) return "";
  if (raw.startsWith("//")) return `https:${raw}`;
  if (raw.startsWith("http://"))
    return `https://${raw.slice("http://".length)}`;
  if (raw.startsWith("https://")) return raw;
  if (
    raw.startsWith("data:") ||
    raw.startsWith("blob:") ||
    raw.startsWith("bilimedia:")
  ) {
    return raw;
  }
  if (raw.startsWith("/")) return `https://i0.hdslb.com${raw}`;
  // `i0.hdslb.com/bfs/...` 这种只缺协议的主机名
  if (/^(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]|$)/i.test(raw)) {
    return `https://${raw}`;
  }
  // 空间头图接口会只给 `bfs/space/xxx.png`，没有域名也没有前导斜杠
  return `https://i0.hdslb.com/${raw.replace(/^\/+/, "")}`;
}
