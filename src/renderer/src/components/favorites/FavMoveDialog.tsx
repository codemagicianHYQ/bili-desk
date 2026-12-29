import { useEffect, useState } from "react";
import type { FavFolder } from "@shared/types";
import { Button } from "@/components/ui/button";
import {
  APP_OVERLAY_ZCLASS,
  OverlayPortal,
} from "@/components/ui/overlay-portal";
import { cn } from "@/lib/utils";
import { Copy, Folder, FolderInput, Loader2, X } from "lucide-react";
import { Segmented } from "@/components/extras/kit";

interface FavMoveDialogProps {
  open: boolean;
  folders: FavFolder[];
  sourceFolderId: number;
  selectedCount: number;
  loading?: boolean;
  error?: string;
  /** copy 为 true 时复制；whole 表示整个收藏夹 */
  onConfirm: (targetFolderId: number, copy: boolean, whole: boolean) => void;
  onClose: () => void;
}

export function FavMoveDialog({
  open,
  folders,
  sourceFolderId,
  selectedCount,
  loading = false,
  error = "",
  onConfirm,
  onClose,
}: FavMoveDialogProps) {
  const [targetId, setTargetId] = useState<number | null>(null);
  const [mode, setMode] = useState<"move" | "copy">("move");
  const [whole, setWhole] = useState(false);
  const copying = mode === "copy" || selectedCount === 0;
  const verb = copying ? "复制" : "移动";

  useEffect(() => {
    if (!open) return;
    setMode("move");
    setWhole(selectedCount === 0);
  }, [open, selectedCount]);

  useEffect(() => {
    if (!open) {
      setTargetId(null);
      return;
    }
    const firstOther = folders.find((folder) => folder.id !== sourceFolderId);
    setTargetId(firstOther?.id ?? null);
  }, [open, folders, sourceFolderId]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loading) onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, loading, onClose]);

  if (!open) return null;

  const targets = folders.filter((folder) => folder.id !== sourceFolderId);
  const source = folders.find((folder) => folder.id === sourceFolderId);
  const sourceTitle = source?.title ?? "当前收藏夹";

  return (
    <OverlayPortal>
    <div
      className={`fixed inset-0 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center ${APP_OVERLAY_ZCLASS}`}
      data-glass-scrim
      onClick={() => {
        if (!loading) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        data-glass-panel
        className="bili-glass w-full max-w-md rounded-2xl border border-border bg-card/40 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-semibold">{verb}到其他收藏夹</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {copying
                ? `保留「${sourceTitle}」中的原内容`
                : `已选 ${selectedCount} 个视频 · 从「${sourceTitle}」移出`}
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50"
            aria-label="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {selectedCount > 0 && (
          <div className="space-y-3 px-5 pt-4">
            <Segmented
              className="flex"
              value={mode}
              onChange={(next) => !loading && setMode(next)}
              options={[
                { id: "move", label: <><FolderInput className="h-3.5 w-3.5" />移动</> },
                { id: "copy", label: <><Copy className="h-3.5 w-3.5" />复制</> },
              ]}
            />
            {copying && (
              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={whole}
                  disabled={loading}
                  onChange={(e) => setWhole(e.target.checked)}
                  className="accent-primary"
                />
                复制整个收藏夹（含未加载的内容，共 {source?.mediaCount ?? 0} 个）
              </label>
            )}
          </div>
        )}
        {selectedCount === 0 && (
          <p className="mx-5 mt-4 rounded-xl bg-primary/10 px-3 py-2 text-xs text-primary">
            将复制整个收藏夹的 {source?.mediaCount ?? 0} 个内容
          </p>
        )}

        <div className="max-h-[45vh] space-y-1 overflow-y-auto p-3">
          {targets.length === 0 ? (
            <p className="px-2 py-8 text-center text-sm text-muted-foreground">
              没有其他可选的收藏夹
            </p>
          ) : (
            targets.map((folder) => {
              const active = targetId === folder.id;
              return (
                <button
                  key={folder.id}
                  type="button"
                  disabled={loading}
                  onClick={() => setTargetId(folder.id)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm transition-colors",
                    active
                      ? "bg-primary/15 text-primary"
                      : "hover:bg-secondary",
                  )}
                >
                  <Folder className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">
                    {folder.title}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {folder.mediaCount}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {error && <p className="px-5 pb-2 text-xs text-red-400">{error}</p>}

        <div className="flex gap-2 border-t border-border p-4">
          <Button
            type="button"
            variant="secondary"
            className="flex-1"
            disabled={loading}
            onClick={onClose}
          >
            取消
          </Button>
          <Button
            type="button"
            className="flex-1"
            disabled={loading || targetId == null || targets.length === 0}
            onClick={() => {
              if (targetId != null) onConfirm(targetId, copying, copying && whole);
            }}
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {verb}中...
              </>
            ) : (
              `确认${verb}`
            )}
          </Button>
        </div>
      </div>
    </div>
    </OverlayPortal>
  );
}
