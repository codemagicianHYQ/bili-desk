import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, FolderTree } from "lucide-react";
import { isPhoneWidth } from "@/lib/platform";

/** 放在侧栏前面：手机上把常驻侧栏变成可展开的抽屉 */
export function MobilePaneToggle({ label }: { label: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    ref.current?.parentElement?.classList.toggle("m-pane-open", open);
  }, [open]);
  if (!isPhoneWidth()) return null;
  return (
    <button
      ref={ref}
      type="button"
      className="m-pane-toggle"
      data-mobile-back={open ? "" : undefined}
      aria-expanded={open}
      onClick={() => setOpen((v) => !v)}
    >
      <FolderTree className="h-4 w-4 text-primary" />
      <span className="flex-1 text-left">{open ? `收起${label}` : `展开${label}`}</span>
      {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
    </button>
  );
}
