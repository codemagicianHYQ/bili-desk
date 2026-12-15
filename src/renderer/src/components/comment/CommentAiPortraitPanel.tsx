import { useEffect, useMemo, useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import type {
  CommentAiPortrait,
  CommentAiPortraitProgress,
} from "@shared/types";
import { Button } from "@/components/ui/button";
import { extractIpcErrorMessage } from "@/lib/ipc-error";
import { cn } from "@/lib/utils";

const PAGE_OPTIONS = [1, 2, 3, 4, 5] as const;
const DEFAULT_PAGES = 3;
const STORAGE_PREFIX = "bilidesk:comment-ai-sample:";

interface CommentAiPortraitPanelProps {
  oid: string | number;
  type?: number;
  title?: string;
  className?: string;
}

function storageKey(oid: string | number, type: number): string {
  return `${STORAGE_PREFIX}${type}:${oid}`;
}

function readStoredPages(oid: string | number, type: number): number {
  try {
    const raw = localStorage.getItem(storageKey(oid, type));
    const n = Number(raw);
    if (PAGE_OPTIONS.includes(n as (typeof PAGE_OPTIONS)[number])) return n;
  } catch {
    // ignore
  }
  return DEFAULT_PAGES;
}

function writeStoredPages(
  oid: string | number,
  type: number,
  pages: number,
): void {
  try {
    localStorage.setItem(storageKey(oid, type), String(pages));
  } catch {
    // ignore
  }
}

export function CommentAiPortraitPanel({
  oid,
  type = 1,
  title,
  className,
}: CommentAiPortraitPanelProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<CommentAiPortrait | null>(null);
  const [progress, setProgress] = useState<CommentAiPortraitProgress | null>(
    null,
  );
  const [pages, setPages] = useState(() => readStoredPages(oid, type));

  useEffect(() => {
    setOpen(false);
    setData(null);
    setError("");
    setProgress(null);
    setLoading(false);
    setPages(readStoredPages(oid, type));
  }, [oid, type]);

  const sampleHint = useMemo(() => {
    const approx = pages * 20;
    return `约 ${approx} 条以内（热评优先）`;
  }, [pages]);

  const changePages = (next: number) => {
    setPages(next);
    writeStoredPages(oid, type, next);
    // 改页数后旧结果不再匹配，清掉避免误以为是新采样
    if (data && data.samplePages !== next) {
      setData(null);
      setError("");
      setProgress(null);
    }
  };

  const run = async (force = false) => {
    setOpen(true);
    if (data && !force && data.samplePages === pages) return;
    setLoading(true);
    setError("");
    setData(null);
    setProgress({
      percent: 2,
      stage: "sample",
      message: `按 ${pages} 页设置开始采样…`,
    });
    const stop = window.biliDesk.ai.onCommentPortraitProgress((next) => {
      setProgress(next);
    });
    try {
      const result = await window.biliDesk.ai.summarizeComments({
        oid,
        type,
        title,
        sample: { pages },
      });
      setData(result);
      setProgress({
        percent: 100,
        stage: "done",
        message: "画像生成完成",
        sampled: result.sampleCount,
      });
    } catch (err) {
      setError(extractIpcErrorMessage(err) || "生成评论区画像失败");
    } finally {
      stop();
      setLoading(false);
    }
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="gap-1.5"
          disabled={loading}
          onClick={() => void run()}
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-sky-400" />
          )}
          评论区画像
        </Button>

        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span className="shrink-0">采样</span>
          {PAGE_OPTIONS.map((n) => {
            const active = pages === n;
            return (
              <button
                key={n}
                type="button"
                disabled={loading}
                title={`拉 ${n} 页热评（本视频记住）`}
                onClick={() => changePages(n)}
                className={cn(
                  "rounded-full border px-2 py-0.5 transition-colors disabled:opacity-50",
                  active
                    ? "border-sky-500/50 bg-sky-500/15 text-sky-400"
                    : "border-border bg-background hover:border-primary/40 hover:text-foreground",
                )}
              >
                {n}页
              </button>
            );
          })}
          <span className="text-[11px] opacity-80">{sampleHint}</span>
        </div>
      </div>

      {open && (
        <div className="rounded-xl border border-border bg-secondary/25 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-sm font-medium">
              <Sparkles className="h-4 w-4 text-sky-400" />
              评论区在聊什么
            </div>
            <button
              type="button"
              className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
              aria-label="关闭"
              onClick={() => setOpen(false)}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {loading && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="flex min-w-0 items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  <span className="truncate">
                    {progress?.message || "正在采样热评并生成画像…"}
                  </span>
                </span>
                <span className="shrink-0 font-mono tabular-nums">
                  {Math.max(0, Math.min(100, progress?.percent ?? 0))}%
                </span>
              </div>
              <div
                className="h-2 overflow-hidden rounded-full bg-secondary"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.max(
                  0,
                  Math.min(100, progress?.percent ?? 0),
                )}
              >
                <div
                  className={cn(
                    "h-full rounded-full bg-sky-500 transition-[width] duration-500 ease-out",
                    progress?.stage === "analyze" && "bg-sky-400",
                  )}
                  style={{
                    width: `${Math.max(4, Math.min(100, progress?.percent ?? 4))}%`,
                  }}
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                当前设置 {pages} 页 · {sampleHint}
                。评论少可改 1–2 页，评论多可改 4–5 页；每个视频单独记住。
              </p>
            </div>
          )}

          {error && !loading && (
            <div className="space-y-2">
              <p className="text-sm text-red-400">{error}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void run(true)}
              >
                重试
              </Button>
            </div>
          )}

          {data && !loading && (
            <div className="space-y-3 text-sm">
              <p className="leading-relaxed text-foreground/90">
                {data.overview}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <p>
                  情绪倾向：{data.sentiment}
                  {data.sampleCount > 0
                    ? ` · 基于约 ${data.sampleCount} 条`
                    : ""}
                  {data.samplePages ? ` · 采样 ${data.samplePages} 页` : ""}
                </p>
                {(data.samplePages ?? pages) !== pages && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => void run(true)}
                  >
                    按 {pages} 页重新生成
                  </Button>
                )}
              </div>

              {data.topics.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    讨论主题
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {data.topics.map((topic) => (
                      <span
                        key={topic}
                        className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs text-primary"
                      >
                        {topic}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {data.keyPoints.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    关键信息
                  </p>
                  <ul className="list-disc space-y-1 pl-4 text-foreground/85">
                    {data.keyPoints.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                </div>
              )}

              {data.notable.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    值得注意
                  </p>
                  <ul className="list-disc space-y-1 pl-4 text-foreground/85">
                    {data.notable.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-0 text-xs text-muted-foreground"
                onClick={() => void run(true)}
              >
                按当前 {pages} 页设置重新生成
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
