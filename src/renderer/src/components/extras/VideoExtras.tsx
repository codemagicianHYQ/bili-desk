import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  Flag,
  Loader2,
  MessagesSquare,
  NotebookPen,
  Play,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import type { CommentItem } from "@shared/types";
import type { NoteSummary } from "@shared/types/extras";
import { BiliEmoteText } from "@/components/comment/BiliEmoteText";
import { formatCommentTime } from "@/components/comment/comment-tree";
import { BiliImage } from "@/components/ui/bili-image";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { NoteBody } from "@/components/video/ArchiveNoteCard";
import { useReplyEmotes } from "@/hooks/use-reply-emotes";
import { cn, formatCount } from "@/lib/utils";
import {
  Avatar,
  extra,
  extraError,
  Modal,
  PagedFooter,
  Retry,
  Spinner,
  useExtra,
  useOpenUser,
  usePaged,
} from "./kit";

function aidToBvid(aid: number): string {
  const alphabet = "FcwAPNKTMug3GV5Lj7EJnHpWsx4tb8haYeviqBz6rkCy12mUSDQX9RdoZf";
  const bytes = "BV1000000000".split("");
  let index = 11;
  let tmp = ((1n << 51n) | BigInt(aid)) ^ 23442827791579n;
  while (tmp > 0n) {
    bytes[index--] = alphabet[Number(tmp % 58n)];
    tmp /= 58n;
  }
  [bytes[3], bytes[9]] = [bytes[9], bytes[3]];
  [bytes[4], bytes[7]] = [bytes[7], bytes[4]];
  return bytes.join("");
}

function NoteReader({
  note,
  cid,
  onSeek,
  onClose,
}: {
  note: NoteSummary;
  cid?: number;
  onSeek?: (t: number) => void;
  onClose: () => void;
}) {
  const isPublic = Boolean(note.author);
  const { data, error, reload } = useExtra(note.id, () =>
    extra("noteDetail", note.aid, note.id, isPublic),
  );
  const navigate = useNavigate();
  const openUser = useOpenUser(onClose);
  const openVideo = (t = 0, part = 0) => {
    const q = new URLSearchParams();
    if (part) q.set("cid", String(part));
    if (t > 0) q.set("t", String(Math.floor(t)));
    onClose();
    navigate(
      `/video/${note.bvid || aidToBvid(note.aid)}${q.size ? `?${q}` : ""}`,
    );
  };
  return (
    <Modal
      title={note.title}
      subtitle={note.time}
      icon={NotebookPen}
      onClose={onClose}
      className="max-w-2xl"
      footer={
        !isPublic && note.aid ? (
          <Button size="sm" onClick={() => openVideo()}>
            <Play className="h-3.5 w-3.5" />
            打开视频
          </Button>
        ) : undefined
      }
    >
      {note.author && (
        <button
          type="button"
          onClick={() => openUser(note.author!.mid)}
          className="mb-4 flex items-center gap-2 text-sm font-medium hover:text-primary"
        >
          <Avatar src={note.author.face} className="h-7 w-7" />
          {note.author.name}
        </button>
      )}
      {error ? (
        <Retry error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : (
        <div className="whitespace-pre-wrap break-words text-sm leading-7">
          <NoteBody
            note={data}
            cid={onSeek ? (cid ?? 0) : undefined}
            onSeek={(t, part) => {
              if (!onSeek) return openVideo(t, part);
              onClose();
              onSeek(t);
            }}
          />
        </div>
      )}
    </Modal>
  );
}

export function PublicNotes({
  aid,
  cid,
  onSeek,
}: {
  aid: number;
  cid: number;
  onSeek: (t: number) => void;
}) {
  const list = usePaged(
    aid ? String(aid) : null,
    (c) => extra("publicNotes", aid, Number(c) || 1),
    (n) => n.id,
  );
  const [open, setOpen] = useState<NoteSummary | null>(null);
  if (!list.items.length) return null;
  return (
    <div className="space-y-2 border-t border-border/60 pt-3">
      <p className="text-sm font-medium">
        公开笔记{" "}
        <span className="ml-1 text-xs font-normal text-muted-foreground">
          {list.total || list.items.length}
        </span>
      </p>
      <div className="m-stack grid gap-2 md:grid-cols-2">
        {list.items.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => setOpen(n)}
            className="flex flex-col gap-1.5 rounded-xl border border-transparent bg-secondary/40 p-3 text-left transition-colors hover:border-primary/30 hover:bg-secondary/70"
          >
            <span className="line-clamp-1 text-sm font-medium">{n.title}</span>
            <span className="line-clamp-2 flex-1 text-xs leading-5 text-muted-foreground">
              {n.summary}
            </span>
            <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              {n.author && (
                <>
                  <Avatar src={n.author.face} className="h-4 w-4" />
                  <span className="truncate">{n.author.name}</span>
                </>
              )}
              <span className="ml-auto flex shrink-0 items-center gap-1">
                <ThumbsUp className="h-3 w-3" />
                {formatCount(n.likes)}
              </span>
            </span>
          </button>
        ))}
      </div>
      <PagedFooter list={list} empty="" />
      {open && (
        <NoteReader
          note={open}
          cid={cid}
          onSeek={onSeek}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

export function MyNotesPanel() {
  const list = usePaged(
    "mine",
    (c) => extra("myNotes", Number(c) || 1),
    (n) => n.id,
  );
  const [open, setOpen] = useState<NoteSummary | null>(null);
  const [deleting, setDeleting] = useState<NoteSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    setError("");
    try {
      await window.biliDesk.bili.deleteArchiveNote(deleting.aid, deleting.id);
      list.setItems((items) => items.filter((n) => n.id !== deleting.id));
    } catch (err) {
      setError(extraError(err));
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  };

  return (
    <section>
      {error && <p className="mb-3 text-xs text-red-400">{error}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {list.items.map((n) => (
          <div
            key={n.id}
            className="group relative flex gap-4 rounded-2xl border border-border bg-card/60 p-3 transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md"
          >
            <button
              type="button"
              aria-label={n.title}
              onClick={() => setOpen(n)}
              className="absolute inset-0 rounded-2xl"
            />
            <div className="flex aspect-video w-36 shrink-0 items-center justify-center self-start overflow-hidden rounded-xl bg-secondary">
              {n.cover ? (
                <BiliImage
                  src={n.cover}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                <NotebookPen className="h-6 w-6 text-muted-foreground" />
              )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col pr-5">
              <p className="line-clamp-1 text-sm font-medium group-hover:text-primary">
                {n.title}
              </p>
              <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
                {n.summary}
              </p>
              <p className="mt-auto pt-1 text-[11px] text-muted-foreground/80">
                {n.time}
              </p>
            </div>
            <button
              type="button"
              aria-label="删除笔记"
              onClick={() => setDeleting(n)}
              className="absolute right-2.5 top-2.5 rounded-md p-1 text-muted-foreground opacity-0 transition hover:bg-red-500/10 hover:text-red-400 focus:opacity-100 group-hover:opacity-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
      <PagedFooter
        list={list}
        empty="还没有笔记，可以在视频播放页记录"
        icon={NotebookPen}
      />
      {open && <NoteReader note={open} onClose={() => setOpen(null)} />}
      <ConfirmDialog
        open={deleting != null}
        title="删除这篇笔记？"
        description={`「${deleting?.title ?? ""}」将从 B 站账号中删除，无法恢复。`}
        confirmLabel="删除"
        destructive
        loading={busy}
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(null)}
      />
    </section>
  );
}

function AppealDialog({ aid, onClose }: { aid: number; onClose: () => void }) {
  const { data, error, reload } = useExtra("appeal", () =>
    extra("appealReasons"),
  );
  const [reason, setReason] = useState(0);
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [fail, setFail] = useState("");
  const current = data?.find((r) => r.id === reason);

  const submit = async () => {
    setBusy(true);
    setFail("");
    try {
      await extra("submitAppeal", aid, reason, desc);
      setDone(true);
    } catch (err) {
      setFail(extraError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="举报视频"
      subtitle="请选择最符合的一项，帮助审核人员处理"
      icon={Flag}
      onClose={onClose}
      footer={
        done ? (
          <Button size="sm" onClick={onClose}>
            完成
          </Button>
        ) : (
          <>
            {fail && (
              <p className="mr-auto self-center text-xs text-red-400">{fail}</p>
            )}
            <Button size="sm" variant="ghost" onClick={onClose}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={!reason || !desc.trim() || busy}
              onClick={() => void submit()}
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              提交举报
            </Button>
          </>
        )
      }
    >
      {done ? (
        <div className="flex flex-col items-center gap-2 py-10 text-sm">
          <CheckCircle2 className="h-10 w-10 text-emerald-500" />
          举报已提交
        </div>
      ) : error ? (
        <Retry error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {data.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={r.id === reason}
                onClick={() => setReason(r.id)}
                className={cn(
                  "rounded-xl border px-3 py-2 text-left text-xs transition-colors",
                  r.id === reason
                    ? "border-primary bg-primary/10 font-medium text-primary"
                    : "border-border hover:bg-secondary/60",
                )}
              >
                {r.name}
              </button>
            ))}
          </div>
          <div className="relative">
            <textarea
              value={desc}
              maxLength={200}
              onChange={(e) => setDesc(e.target.value)}
              placeholder={
                current?.hint || "请描述具体问题和出现的时间点（必填）"
              }
              className="h-28 w-full resize-none rounded-xl border border-border bg-background/50 p-3 text-sm outline-none focus:border-primary/60"
            />
            <span className="absolute bottom-3 right-3 text-[11px] text-muted-foreground">
              {desc.length}/200
            </span>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function VideoAppealButton({ aid }: { aid: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="text-muted-foreground"
        onClick={() => setOpen(true)}
      >
        <Flag className="h-3.5 w-3.5" />
        举报视频
      </Button>
      {open && <AppealDialog aid={aid} onClose={() => setOpen(false)} />}
    </>
  );
}

function DialogView({
  item,
  type,
  onClose,
}: {
  item: CommentItem;
  type: number;
  onClose: () => void;
}) {
  const emotes = useReplyEmotes();
  const openUser = useOpenUser(onClose);
  const list = usePaged(
    item.dialog ?? null,
    (c) =>
      extra(
        "commentDialog",
        type,
        item.oidStr ?? String(item.oid),
        String(item.root),
        item.dialog!,
        c,
      ),
    (r) => r.rpid,
  );
  return (
    <Modal
      title="查看对话"
      subtitle="只显示这条对话链上的回复"
      icon={MessagesSquare}
      onClose={onClose}
      className="max-w-xl"
    >
      <ol className="relative space-y-3 before:absolute before:bottom-4 before:left-[17px] before:top-4 before:w-px before:bg-border">
        {list.items.map((r) => (
          <li key={r.rpid} className="relative flex gap-3">
            <button
              type="button"
              onClick={() => openUser(r.member.mid)}
              className="self-start"
            >
              <Avatar src={r.member.face} className="ring-4 ring-card" />
            </button>
            <div
              className={cn(
                "min-w-0 flex-1 rounded-xl rounded-tl-sm px-3.5 py-2.5",
                r.rpid === item.rpid
                  ? "bg-primary/10 ring-1 ring-primary/30"
                  : "bg-secondary/50",
              )}
            >
              <button
                type="button"
                onClick={() => openUser(r.member.mid)}
                className="text-xs font-medium text-muted-foreground hover:text-primary"
              >
                {r.member.name}
              </button>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">
                <BiliEmoteText
                  text={r.content}
                  emotes={{ ...emotes, ...r.emotes }}
                  mentions={r.mentions}
                  size={20}
                />
              </p>
              <p className="mt-1.5 flex items-center gap-3 text-[11px] text-muted-foreground">
                {formatCommentTime(r.ctime)}
                {r.like > 0 && (
                  <span className="flex items-center gap-1">
                    <ThumbsUp className="h-3 w-3" />
                    {formatCount(r.like)}
                  </span>
                )}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <PagedFooter list={list} empty="没有找到相关对话" icon={MessagesSquare} />
    </Modal>
  );
}

export function CommentDialogButton({
  item,
  type,
}: {
  item: CommentItem;
  type: number;
}) {
  const [open, setOpen] = useState(false);
  if (!item.dialog || !item.root || item.parent === item.root) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 transition-colors hover:text-primary"
      >
        <MessagesSquare className="h-3.5 w-3.5" />
        查看对话
      </button>
      {open && (
        <DialogView item={item} type={type} onClose={() => setOpen(false)} />
      )}
    </>
  );
}
