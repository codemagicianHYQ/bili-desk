import { useEffect, useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import type { CommentAiPortrait } from "@shared/types";
import { Button } from "@/components/ui/button";
import { extractIpcErrorMessage } from "@/lib/ipc-error";
import { cn } from "@/lib/utils";

interface CommentAiPortraitPanelProps {
  oid: string | number;
  type?: number;
  title?: string;
  className?: string;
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

  useEffect(() => {
    setOpen(false);
    setData(null);
    setError("");
  }, [oid, type]);

  const run = async () => {
    setOpen(true);
    if (data) return;
    setLoading(true);
    setError("");
    try {
      const result = await window.biliDesk.ai.summarizeComments({
        oid,
        type,
        title,
      });
      setData(result);
    } catch (err) {
      setError(extractIpcErrorMessage(err) || "生成评论区画像失败");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={cn("space-y-2", className)}>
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
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              正在采样热评并生成画像…
            </p>
          )}

          {error && !loading && (
            <div className="space-y-2">
              <p className="text-sm text-red-400">{error}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setData(null);
                  void run();
                }}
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

              <p className="text-xs text-muted-foreground">
                情绪倾向：{data.sentiment}
                {data.sampleCount > 0
                  ? ` · 基于约 ${data.sampleCount} 条采样`
                  : ""}
              </p>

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
            </div>
          )}
        </div>
      )}
    </div>
  );
}
