import { useNavigate } from "react-router-dom";

export function PageHeader({
  title,
  back = true,
  right,
}: {
  title: string;
  back?: boolean;
  right?: React.ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-border bg-background/95 px-2 py-2 backdrop-blur">
      {back ? (
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="rounded-full px-3 py-2 text-sm text-muted-foreground"
        >
          返回
        </button>
      ) : (
        <span className="w-12" />
      )}
      <h1 className="flex-1 truncate text-center text-base font-semibold">
        {title}
      </h1>
      <div className="min-w-12 text-right">{right}</div>
    </header>
  );
}
