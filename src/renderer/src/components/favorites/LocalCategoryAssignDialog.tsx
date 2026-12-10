import { useEffect, useMemo, useState } from "react";
import type { CategoryTreeNode } from "@shared/types";
import { Button } from "@/components/ui/button";
import {
  APP_OVERLAY_ZCLASS,
  OverlayPortal,
} from "@/components/ui/overlay-portal";
import { cn } from "@/lib/utils";
import { Folder, Loader2, X } from "lucide-react";

export type LocalCategoryPick = {
  categoryL1Id: number;
  categoryL2Id: number | null;
  categoryL3Id: number | null;
  label: string;
};

interface LocalCategoryAssignDialogProps {
  open: boolean;
  tree: CategoryTreeNode[];
  selectedCount: number;
  loading?: boolean;
  error?: string;
  onConfirm: (pick: LocalCategoryPick) => void;
  onClose: () => void;
}

export function LocalCategoryAssignDialog({
  open,
  tree,
  selectedCount,
  loading = false,
  error = "",
  onConfirm,
  onClose,
}: LocalCategoryAssignDialogProps) {
  const [l1Id, setL1Id] = useState<number | null>(null);
  const [l2Id, setL2Id] = useState<number | null>(null);
  const [l3Id, setL3Id] = useState<number | null>(null);

  useEffect(() => {
    if (!open) {
      setL1Id(null);
      setL2Id(null);
      setL3Id(null);
      return;
    }
    setL1Id(tree[0]?.id ?? null);
    setL2Id(null);
    setL3Id(null);
  }, [open, tree]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loading) onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, loading, onClose]);

  const l1 = useMemo(
    () => tree.find((item) => item.id === l1Id) ?? null,
    [tree, l1Id],
  );
  const l2 = useMemo(
    () => l1?.children.find((item) => item.id === l2Id) ?? null,
    [l1, l2Id],
  );

  if (!open) return null;

  const labelParts = [
    l1?.name,
    l2?.name,
    l2?.children.find((c) => c.id === l3Id)?.name,
  ]
    .filter(Boolean)
    .join(" / ");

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
          className="bili-glass w-full max-w-lg rounded-2xl border border-border bg-card/40 shadow-2xl"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div>
              <h2 className="text-base font-semibold">批量改本地分类</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                已选 {selectedCount} 个 · 只改本地类目，不影响 B 站官方收藏夹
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

          <div className="grid max-h-[55vh] grid-cols-3 gap-2 overflow-hidden p-3">
            <div className="space-y-1 overflow-y-auto">
              <p className="px-2 text-[11px] text-muted-foreground">一级</p>
              {tree.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setL1Id(item.id);
                    setL2Id(null);
                    setL3Id(null);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm",
                    l1Id === item.id
                      ? "bg-primary/15 text-primary"
                      : "hover:bg-secondary",
                  )}
                >
                  <Folder className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{item.name}</span>
                </button>
              ))}
            </div>
            <div className="space-y-1 overflow-y-auto">
              <p className="px-2 text-[11px] text-muted-foreground">
                二级（可选）
              </p>
              {(l1?.children ?? []).length === 0 ? (
                <p className="px-2 py-6 text-xs text-muted-foreground">
                  无二级
                </p>
              ) : (
                (l1?.children ?? []).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setL2Id(item.id);
                      setL3Id(null);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm",
                      l2Id === item.id
                        ? "bg-primary/15 text-primary"
                        : "hover:bg-secondary",
                    )}
                  >
                    <span className="truncate">{item.name}</span>
                  </button>
                ))
              )}
            </div>
            <div className="space-y-1 overflow-y-auto">
              <p className="px-2 text-[11px] text-muted-foreground">
                三级（可选）
              </p>
              {(l2?.children ?? []).length === 0 ? (
                <p className="px-2 py-6 text-xs text-muted-foreground">
                  无三级
                </p>
              ) : (
                (l2?.children ?? []).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={loading}
                    onClick={() => setL3Id(item.id)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm",
                      l3Id === item.id
                        ? "bg-primary/15 text-primary"
                        : "hover:bg-secondary",
                    )}
                  >
                    <span className="truncate">{item.name}</span>
                  </button>
                ))
              )}
            </div>
          </div>

          {error ? (
            <p className="px-5 pb-2 text-xs text-red-400">{error}</p>
          ) : (
            <p className="px-5 pb-2 text-xs text-muted-foreground">
              将改为：{labelParts || "请选择一级分类"}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
            <Button
              size="sm"
              variant="outline"
              disabled={loading}
              onClick={onClose}
            >
              取消
            </Button>
            <Button
              size="sm"
              disabled={loading || l1Id == null}
              onClick={() => {
                if (l1Id == null) return;
                onConfirm({
                  categoryL1Id: l1Id,
                  categoryL2Id: l2Id,
                  categoryL3Id: l3Id,
                  label: labelParts,
                });
              }}
            >
              {loading ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : null}
              确认修改
            </Button>
          </div>
        </div>
      </div>
    </OverlayPortal>
  );
}
