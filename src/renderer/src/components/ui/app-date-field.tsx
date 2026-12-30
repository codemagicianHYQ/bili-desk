import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { IS_MOBILE } from "@/lib/platform";
import { APP_OVERLAY_ZCLASS, OverlayPortal } from "@/components/ui/overlay-portal";
import { cn } from "@/lib/utils";

type DateKind = "date" | "month" | "datetime-local";

interface AppDateFieldProps {
  kind?: DateKind;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  className?: string;
  "aria-label"?: string;
}

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function todayParts() {
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
    hour: now.getHours(),
    minute: now.getMinutes(),
  };
}

function parseValue(kind: DateKind, value: string) {
  const fallback = todayParts();
  if (!value) return fallback;
  if (kind === "month") {
    const [year, month] = value.split("-").map(Number);
    return { ...fallback, year: year || fallback.year, month: month || fallback.month };
  }
  const [datePart, timePart] = value.split("T");
  const [year, month, day] = (datePart ?? "").split("-").map(Number);
  const [hour, minute] = (timePart ?? "").split(":").map(Number);
  return {
    year: year || fallback.year,
    month: month || fallback.month,
    day: day || fallback.day,
    hour: Number.isFinite(hour) ? hour : fallback.hour,
    minute: Number.isFinite(minute) ? minute : fallback.minute,
  };
}

function formatDate(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function formatMonth(year: number, month: number): string {
  return `${year}-${pad(month)}`;
}

function formatDateTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): string {
  return `${formatDate(year, month, day)}T${pad(hour)}:${pad(minute)}`;
}

function inRange(value: string, min?: string, max?: string): boolean {
  if (min && value < min) return false;
  if (max && value > max) return false;
  return true;
}

function displayLabel(kind: DateKind, value: string): string {
  if (!value) {
    if (kind === "month") return "选择月份";
    if (kind === "datetime-local") return "选择时间";
    return "选择日期";
  }
  if (kind === "month") {
    const [year, month] = value.split("-");
    return `${year}年${Number(month)}月`;
  }
  if (kind === "datetime-local") {
    const [date, time] = value.split("T");
    return `${date} ${time ?? ""}`.trim();
  }
  return value;
}

export function AppDateField({
  kind = "date",
  value,
  onChange,
  min,
  max,
  className,
  "aria-label": ariaLabel,
}: AppDateFieldProps) {
  const [open, setOpen] = useState(false);
  const parsed = parseValue(kind, value);
  const [viewYear, setViewYear] = useState(parsed.year);
  const [viewMonth, setViewMonth] = useState(parsed.month);
  const [draftDay, setDraftDay] = useState(parsed.day);
  const [draftHour, setDraftHour] = useState(parsed.hour);
  const [draftMinute, setDraftMinute] = useState(parsed.minute);

  const openPicker = () => {
    const next = parseValue(kind, value);
    setViewYear(next.year);
    setViewMonth(next.month);
    setDraftDay(next.day);
    setDraftHour(next.hour);
    setDraftMinute(next.minute);
    setOpen(true);
  };

  const days = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth - 1, 1).getDay();
    const count = new Date(viewYear, viewMonth, 0).getDate();
    return { firstWeekday, count };
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const date = new Date(viewYear, viewMonth - 1 + delta, 1);
    setViewYear(date.getFullYear());
    setViewMonth(date.getMonth() + 1);
  };

  const applyDate = (day: number) => {
    const next = formatDate(viewYear, viewMonth, day);
    if (!inRange(next, min, max)) return;
    if (kind === "datetime-local") {
      setDraftDay(day);
      return;
    }
    onChange(next);
    setOpen(false);
  };

  const applyMonth = (month: number) => {
    const next = formatMonth(viewYear, month);
    if (!inRange(next, min?.slice(0, 7), max?.slice(0, 7))) return;
    onChange(next);
    setOpen(false);
  };

  const applyDateTime = () => {
    onChange(
      formatDateTime(viewYear, viewMonth, draftDay, draftHour, draftMinute),
    );
    setOpen(false);
  };

  if (!IS_MOBILE) {
    return (
      <input
        type={kind}
        value={value}
        min={min}
        max={max}
        aria-label={ariaLabel}
        onChange={(event) => onChange(event.target.value)}
        className={className}
      />
    );
  }

  return (
    <>
      <button
        type="button"
        aria-label={ariaLabel ?? displayLabel(kind, value)}
        onClick={openPicker}
        className={cn(
          "inline-flex min-w-0 items-center rounded-md border border-border bg-background/70 px-2 text-left text-xs text-foreground",
          className,
        )}
      >
        {displayLabel(kind, value)}
      </button>
      {open && (
        <OverlayPortal>
          <div
            className={cn("m-sheet-scrim fixed inset-0", APP_OVERLAY_ZCLASS)}
            onClick={() => setOpen(false)}
          >
            <div
              role="dialog"
              aria-label={displayLabel(kind, value)}
              className="m-sheet"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="m-sheet-grip" />
              {kind === "month" ? (
                <>
                  <div className="mb-3 flex items-center justify-between px-1">
                    <button
                      type="button"
                      className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-secondary"
                      onClick={() => setViewYear((year) => year - 1)}
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                    <p className="text-sm font-semibold">{viewYear}年</p>
                    <button
                      type="button"
                      className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-secondary"
                      onClick={() => setViewYear((year) => year + 1)}
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {Array.from({ length: 12 }, (_, index) => {
                      const month = index + 1;
                      const next = formatMonth(viewYear, month);
                      const disabled = !inRange(
                        next,
                        min?.slice(0, 7),
                        max?.slice(0, 7),
                      );
                      const active = value === next;
                      return (
                        <button
                          key={month}
                          type="button"
                          disabled={disabled}
                          className={cn(
                            "h-11 rounded-xl text-sm",
                            active
                              ? "bg-primary/15 font-medium text-primary"
                              : "hover:bg-secondary",
                            disabled && "opacity-35",
                          )}
                          onClick={() => applyMonth(month)}
                        >
                          {month}月
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <>
                  <div className="mb-3 flex items-center justify-between px-1">
                    <button
                      type="button"
                      className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-secondary"
                      onClick={() => shiftMonth(-1)}
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                    <p className="text-sm font-semibold">
                      {viewYear}年{viewMonth}月
                    </p>
                    <button
                      type="button"
                      className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-secondary"
                      onClick={() => shiftMonth(1)}
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  </div>
                  <div className="mb-1 grid grid-cols-7 text-center text-[11px] text-muted-foreground">
                    {WEEKDAYS.map((day) => (
                      <span key={day} className="py-1">
                        {day}
                      </span>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {Array.from({ length: days.firstWeekday }, (_, index) => (
                      <span key={`empty-${index}`} />
                    ))}
                    {Array.from({ length: days.count }, (_, index) => {
                      const day = index + 1;
                      const next = formatDate(viewYear, viewMonth, day);
                      const disabled = !inRange(next, min, max);
                      const active =
                        kind === "datetime-local"
                          ? draftDay === day
                          : value === next;
                      return (
                        <button
                          key={day}
                          type="button"
                          disabled={disabled}
                          className={cn(
                            "h-10 rounded-xl text-sm",
                            active
                              ? "bg-primary text-primary-foreground"
                              : "hover:bg-secondary",
                            disabled && "opacity-35",
                          )}
                          onClick={() => applyDate(day)}
                        >
                          {day}
                        </button>
                      );
                    })}
                  </div>
                  {kind === "datetime-local" && (
                    <div className="mt-3 flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={draftHour}
                        onChange={(event) =>
                          setDraftHour(
                            Math.min(23, Math.max(0, Number(event.target.value) || 0)),
                          )
                        }
                        className="h-10 w-16 rounded-lg border border-border bg-background px-2 text-center text-sm"
                      />
                      <span>:</span>
                      <input
                        type="number"
                        min={0}
                        max={59}
                        value={draftMinute}
                        onChange={(event) =>
                          setDraftMinute(
                            Math.min(59, Math.max(0, Number(event.target.value) || 0)),
                          )
                        }
                        className="h-10 w-16 rounded-lg border border-border bg-background px-2 text-center text-sm"
                      />
                      <button
                        type="button"
                        className="ml-auto h-10 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground"
                        onClick={applyDateTime}
                      >
                        确定
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </OverlayPortal>
      )}
    </>
  );
}
