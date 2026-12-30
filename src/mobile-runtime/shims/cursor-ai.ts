const UNSUPPORTED =
  "网页端和安卓端不支持 Cursor SDK，请在设置里改用其他 AI 平台";

export function normalizeApiKey(raw?: string): string | undefined {
  let s = String(raw ?? "")
    .replace(/^\uFEFF/, "")
    .trim();
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  )
    s = s.slice(1, -1).trim();
  return s || undefined;
}
export function toPlainCursorError(
  err: unknown,
  fallback = "AI 调用失败",
): Error {
  return new Error(
    err instanceof Error ? err.message || fallback : String(err || fallback),
  );
}
export async function cursorChat(): Promise<never> {
  throw new Error(UNSUPPORTED);
}
export const hasCursorCredentials = () => false;
export async function listCursorModels(): Promise<never> {
  throw new Error(UNSUPPORTED);
}
