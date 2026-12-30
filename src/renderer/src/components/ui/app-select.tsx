import { useMemo, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { IS_MOBILE } from "@/lib/platform";
import { APP_OVERLAY_ZCLASS, OverlayPortal } from "@/components/ui/overlay-portal";
import { cn } from "@/lib/utils";

export interface AppSelectOption {
  value: string;
  label: string;
  group?: string;
}

interface AppSelectProps {
  value: string;
  options: AppSelectOption[];
  onChange: (value: string) => void;
  title?: string;
  className?: string;
  "aria-label"?: string;
}

export function AppSelect({
  value,
  options,
  onChange,
  title = "请选择",
  className,
  "aria-label": ariaLabel,
}: AppSelectProps) {
  const [open, setOpen] = useState(false);
  const current = options.find((item) => item.value === value);
  const groups = useMemo(() => {
    const map = new Map<string, AppSelectOption[]>();
    for (const item of options) {
      const key = item.group ?? "";
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return [...map];
  }, [options]);

  if (!IS_MOBILE) {
    return (
      <select
        value={value}
        aria-label={ariaLabel ?? title}
        onChange={(event) => onChange(event.target.value)}
        className={className}
      >
        {groups.map(([group, items]) =>
          group ? (
            <optgroup key={group} label={group}>
              {items.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </optgroup>
          ) : (
            items.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))
          ),
        )}
      </select>
    );
  }

  return (
    <>
      <button
        type="button"
        aria-label={ariaLabel ?? title}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-background/70 px-2 text-xs text-foreground",
          className,
        )}
      >
        <span className="min-w-0 truncate">{current?.label ?? title}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      </button>
      {open && (
        <OverlayPortal>
          <div
            className={cn("m-sheet-scrim fixed inset-0", APP_OVERLAY_ZCLASS)}
            onClick={() => setOpen(false)}
          >
            <div
              role="dialog"
              aria-label={title}
              className="m-sheet"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="m-sheet-grip" />
              <p className="mb-2 px-1 text-sm font-semibold">{title}</p>
              <div className="max-h-[60vh] overflow-y-auto">
                {groups.map(([group, items]) => (
                  <div key={group || "default"} className="mb-2">
                    {group ? (
                      <p className="px-3 py-1 text-xs text-muted-foreground">{group}</p>
                    ) : null}
                    {items.map((item) => {
                      const active = item.value === value;
                      return (
                        <button
                          key={item.value}
                          type="button"
                          className={cn(
                            "flex min-h-12 w-full items-center justify-between rounded-xl px-3 text-left text-[15px]",
                            active ? "bg-primary/12 font-medium text-primary" : "text-foreground",
                          )}
                          onClick={() => {
                            onChange(item.value);
                            setOpen(false);
                          }}
                        >
                          <span className="min-w-0 truncate">{item.label}</span>
                          {active ? <Check className="h-4 w-4 shrink-0" /> : null}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}
    </>
  );
}
