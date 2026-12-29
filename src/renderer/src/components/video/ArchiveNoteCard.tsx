import { useState } from "react";
import { ChevronDown, ChevronUp, Flag, Trash2 } from "lucide-react";
import type { ArchiveNote, ArchiveNoteSegment } from "@shared/types";
import { BiliImage } from "@/components/ui/bili-image";
import { cn, formatDuration } from "@/lib/utils";

function Segment({
  segment,
  cid,
  onSeek,
}: {
  segment: ArchiveNoteSegment;
  cid?: number;
  onSeek: (time: number, cid: number) => void;
}) {
  if (segment.kind === "image") {
    return (
      <BiliImage
        src={segment.url}
        alt="笔记图片"
        className="my-2 block max-h-80 max-w-full rounded-lg object-contain"
      />
    );
  }
  if (segment.kind === "tag") {
    const otherPart = cid !== undefined && segment.cid > 0 && segment.cid !== cid;
    return (
      <button
        type="button"
        disabled={otherPart}
        title={otherPart ? "切换到对应分 P 后可跳转" : "跳转到此处"}
        onClick={() => onSeek(segment.seconds, segment.cid)}
        className="mx-0.5 inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 text-xs leading-5 text-primary hover:bg-primary/20 disabled:opacity-60"
      >
        <Flag className="h-3 w-3" />
        {otherPart && segment.index > 0 ? `P${segment.index} ` : ""}
        {formatDuration(segment.seconds)}
      </button>
    );
  }
  const decoration = [
    segment.underline && "underline",
    segment.strike && "line-through",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <span
      className={cn(segment.bold && "font-semibold")}
      style={{
        textDecorationLine: decoration || undefined,
        color: segment.color || (segment.background ? "#18191c" : undefined),
        backgroundColor: segment.background,
      }}
    >
      {segment.text}
    </span>
  );
}

export function NoteBody({
  note,
  cid,
  onSeek,
}: {
  note: ArchiveNote;
  /** 不传表示任意分 P 都可跳转 */
  cid?: number;
  onSeek: (time: number, cid: number) => void;
}) {
  return (
    <>
      {note.segments.length > 0
        ? note.segments.map((segment, index) => (
            <Segment key={index} segment={segment} cid={cid} onSeek={onSeek} />
          ))
        : note.summary || "这篇笔记没有内容"}
    </>
  );
}

export function ArchiveNoteCard({
  note,
  cid,
  disabled,
  onSeek,
  onDelete,
}: {
  note: ArchiveNote;
  cid: number;
  disabled?: boolean;
  onSeek: (time: number) => void;
  onDelete: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="rounded-lg bg-secondary/40 p-3">
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 break-words text-sm font-medium">
          {note.title}
        </p>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          className="inline-flex shrink-0 items-center gap-0.5 text-xs text-muted-foreground hover:text-primary"
        >
          {expanded ? "收起" : "查看全文"}
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
        <button
          type="button"
          disabled={disabled}
          title="删除笔记"
          aria-label="删除笔记"
          onClick={onDelete}
          className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-red-400 disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      {expanded ? (
        <div className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">
          <NoteBody note={note} cid={cid} onSeek={onSeek} />
        </div>
      ) : (
        note.summary && (
          <p className="mt-1 line-clamp-2 break-words text-xs text-muted-foreground">
            {note.summary}
          </p>
        )
      )}
    </div>
  );
}
