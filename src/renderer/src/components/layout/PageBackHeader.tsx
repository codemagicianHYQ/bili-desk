import { IS_MOBILE, canGoBack } from "@/lib/platform";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface PageBackHeaderProps {
  fallback?: string;
  label?: string;
  className?: string;
  trailing?: ReactNode;
}

export function PageBackHeader({
  fallback = "/",
  label = "返回",
  className,
  trailing,
}: PageBackHeaderProps) {
  const navigate = useNavigate();
  // 安卓端顶栏已有返回键
  if (IS_MOBILE && !trailing) return null;

  return (
    <div
      data-page-chrome
      className={cn(
        "sticky top-0 z-30 flex shrink-0 items-center justify-between gap-3 border-b border-border/60 bg-background/40 px-4 py-2.5 backdrop-blur-md supports-[backdrop-filter]:bg-background/30",
        className,
      )}
    >
      {IS_MOBILE ? <span /> : <Button
        variant="ghost"
        size="sm"
        className="gap-2 rounded-full border border-transparent bg-secondary/40 px-4 shadow-sm transition-colors hover:border-border hover:bg-secondary/70"
        onClick={() => {
          if (canGoBack()) {
            navigate(-1);
          } else {
            navigate(fallback);
          }
        }}
      >
        <ArrowLeft className="h-4 w-4" />
        {label}
      </Button>}
      {trailing}
    </div>
  );
}
