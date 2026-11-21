export function LoadingBlock({ text = "加载中..." }: { text?: string }) {
  return (
    <p className="py-10 text-center text-sm text-muted-foreground">{text}</p>
  );
}

export function ErrorBlock({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="px-4 py-10 text-center">
      <p className="text-sm text-red-400">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded-full bg-secondary px-4 py-2 text-sm"
        >
          重试
        </button>
      ) : null}
    </div>
  );
}

export function EmptyBlock({ text }: { text: string }) {
  return (
    <p className="py-10 text-center text-sm text-muted-foreground">{text}</p>
  );
}
