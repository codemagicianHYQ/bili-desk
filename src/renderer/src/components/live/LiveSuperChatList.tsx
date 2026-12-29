import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { LiveSuperChat } from "@shared/types";
import { BiliImage } from "@/components/ui/bili-image";
import { formatDuration } from "@/lib/utils";

export function LiveSuperChatList({ items }: { items: LiveSuperChat[] }) {
  const [now, setNow] = useState(() => Date.now());
  const [collapsed, setCollapsed] = useState(false);
  const hasItems = items.length > 0;

  useEffect(() => {
    if (!hasItems) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasItems]);

  const visible = items
    .filter((item) => item.expiresAt > now)
    .sort((a, b) => b.price - a.price || b.expiresAt - a.expiresAt);
  if (visible.length === 0) return null;

  return (
    <section className="shrink-0 border-b border-border">
      <button
        type="button"
        aria-expanded={!collapsed}
        onClick={() => setCollapsed((value) => !value)}
        className="flex w-full items-center justify-between px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
      >
        <span>醒目留言 {visible.length}</span>
        {collapsed ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronUp className="h-3.5 w-3.5" />
        )}
      </button>
      {!collapsed && (
        <ul className="max-h-48 space-y-1.5 overflow-y-auto px-3 pb-2">
          {visible.map((item) => (
            <li key={item.id} className="overflow-hidden rounded-lg">
              <div
                className="flex items-center gap-1.5 px-2 py-1 text-xs"
                style={{ backgroundColor: item.color, color: item.priceColor }}
              >
                {item.face && (
                  <BiliImage
                    src={item.face}
                    alt=""
                    className="h-5 w-5 shrink-0 rounded-full object-cover"
                  />
                )}
                {item.uid > 0 ? (
                  <Link
                    to={`/up/${item.uid}`}
                    className="min-w-0 flex-1 truncate hover:underline"
                  >
                    {item.uname}
                  </Link>
                ) : (
                  <span className="min-w-0 flex-1 truncate">{item.uname}</span>
                )}
                <span className="shrink-0 font-semibold">¥{item.price}</span>
                <span className="shrink-0 tabular-nums opacity-80">
                  {formatDuration(Math.ceil((item.expiresAt - now) / 1000))}
                </span>
              </div>
              <p
                className="break-words px-2 py-1.5 text-[13px] leading-5 text-white"
                style={{ backgroundColor: item.bottomColor }}
              >
                {item.message}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
