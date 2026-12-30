import { useEffect, useRef, useState } from "react";
import type {
  DynamicMention,
  DynamicPublishOptions,
  MentionSuggestItem,
  TopicSuggest,
} from "@shared/types";
import {
  AtSign,
  CalendarClock,
  Gift,
  Hash,
  Radio,
  Vote,
  X,
} from "lucide-react";
import { CommentImagePicker } from "@/components/comment/CommentImagePicker";
import { imageFilesToPayload } from "@/components/comment/comment-images";
import { AppDateField } from "@/components/ui/app-date-field";
import { Button } from "@/components/ui/button";
import {
  OverlayPortal,
  APP_OVERLAY_ZCLASS,
} from "@/components/ui/overlay-portal";
import { extractIpcErrorMessage } from "@/lib/ipc-error";
import { cn } from "@/lib/utils";

export function PublishDynamicDialog({
  open,
  onClose,
  onPublished,
  editId,
  initialText = "",
  keepImages = [],
}: {
  open: boolean;
  onClose: () => void;
  onPublished?: (id: string) => void;
  editId?: string;
  initialText?: string;
  keepImages?: string[];
}) {
  const [text, setText] = useState(initialText);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [more, setMore] = useState(false);
  const [privatePub, setPrivatePub] = useState(false);
  const [closeComment, setCloseComment] = useState(false);
  const [timer, setTimer] = useState("");
  const [mentions, setMentions] = useState<DynamicMention[]>([]);
  const [mentionQuery, setMentionQuery] = useState("");
  const [mentionHits, setMentionHits] = useState<DynamicMention[]>([]);
  const [topicQuery, setTopicQuery] = useState("");
  const [topicHits, setTopicHits] = useState<TopicSuggest[]>([]);
  const [topic, setTopic] = useState<TopicSuggest | null>(null);
  const [voteTitle, setVoteTitle] = useState("");
  const [voteOptions, setVoteOptions] = useState("");
  const [lotteryPrize, setLotteryPrize] = useState("");
  const [lotteryFollow, setLotteryFollow] = useState(true);
  const [reserveTitle, setReserveTitle] = useState("");
  const [reserveTime, setReserveTime] = useState("");
  /** 正文里光标前正在输入的「@xxx」 */
  const [inlineMention, setInlineMention] = useState<{
    start: number;
    end: number;
    term: string;
  } | null>(null);
  const [inlineHits, setInlineHits] = useState<MentionSuggestItem[]>([]);
  const [inlineIndex, setInlineIndex] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const inlineTerm = inlineMention ? inlineMention.term : null;

  useEffect(() => {
    if (inlineTerm == null) {
      setInlineHits([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void window.biliDesk.bili
        .getMentionSuggest(inlineTerm)
        .then((list) => {
          if (cancelled) return;
          setInlineHits(list);
          setInlineIndex(0);
        })
        .catch(() => {
          if (!cancelled) setInlineHits([]);
        });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [inlineTerm]);

  useEffect(() => {
    if (!open) return;
    setText(initialText);
    setFiles([]);
    setError("");
    setMore(false);
    setPrivatePub(false);
    setCloseComment(false);
    setTimer("");
    setMentions([]);
    setMentionQuery("");
    setMentionHits([]);
    setTopicQuery("");
    setTopicHits([]);
    setTopic(null);
    setVoteTitle("");
    setVoteOptions("");
    setLotteryPrize("");
    setLotteryFollow(true);
    setReserveTitle("");
    setReserveTime("");
    setInlineMention(null);
  }, [open, editId, initialText]);

  if (!open) return null;

  const editing = Boolean(editId);

  const searchMention = async () => {
    const term = mentionQuery.trim();
    if (!term) return;
    const list = await window.biliDesk.bili.getMentionSuggest(term);
    setMentionHits(
      list.slice(0, 8).map((user) => ({ mid: user.mid, name: user.name })),
    );
  };

  const addMention = (user: DynamicMention) => {
    setMentions((prev) =>
      prev.some((item) => item.mid === user.mid) ? prev : [...prev, user],
    );
  };

  const detectInlineMention = (value: string, caret: number) => {
    const before = value.slice(0, caret);
    const match = before.match(/@([^\s@]{0,20})$/);
    if (!match) {
      setInlineMention(null);
      return;
    }
    setInlineMention({
      start: caret - match[0].length,
      end: caret,
      term: match[1],
    });
  };

  const pickInlineMention = (user: MentionSuggestItem) => {
    if (!inlineMention) return;
    const insert = `@${user.name} `;
    const next = (
      text.slice(0, inlineMention.start) +
      insert +
      text.slice(inlineMention.end)
    ).slice(0, 1000);
    const caret = inlineMention.start + insert.length;
    setText(next);
    addMention({ mid: user.mid, name: user.name });
    setInlineMention(null);
    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  };

  const searchTopic = async () => {
    setTopicHits(await window.biliDesk.bili.searchTopics(topicQuery));
  };

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const images = await imageFilesToPayload(files);
      const options: DynamicPublishOptions = {};
      if (privatePub) options.privatePub = true;
      if (closeComment) options.closeComment = true;
      if (timer) {
        const stamp = Math.floor(new Date(timer).getTime() / 1000);
        if (Number.isFinite(stamp) && stamp > Math.floor(Date.now() / 1000)) {
          options.timerPubTime = stamp;
        }
      }
      if (mentions.length > 0) options.mentions = mentions;
      if (topic) options.topic = topic;
      if (keepImages.length > 0) options.keepImages = keepImages;
      const voteLines = voteOptions
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      if (voteTitle.trim() && voteLines.length >= 2) {
        options.vote = {
          title: voteTitle.trim(),
          options: voteLines,
          durationHours: 24,
          choiceCount: 1,
        };
      }
      if (lotteryPrize.trim()) {
        options.lottery = {
          prize: lotteryPrize.trim(),
          durationHours: 24,
          needFollow: lotteryFollow,
        };
      }
      if (reserveTitle.trim() && reserveTime) {
        const startTs = Math.floor(new Date(reserveTime).getTime() / 1000);
        if (Number.isFinite(startTs)) {
          options.reserve = { title: reserveTitle.trim(), startTs };
        }
      }
      if (editing && editId) {
        await window.biliDesk.bili.editDynamic(editId, text, images, options);
        onPublished?.(editId);
      } else {
        const created = await window.biliDesk.bili.createDynamic(
          text,
          images,
          options,
        );
        onPublished?.(created.id);
      }
      onClose();
    } catch (err) {
      setError(
        extractIpcErrorMessage(err) || (editing ? "保存失败" : "发布失败"),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <OverlayPortal>
      <div
        className={cn(
          "fixed inset-0 flex items-center justify-center bg-black/55 p-4",
          APP_OVERLAY_ZCLASS,
        )}
        data-glass-scrim
        onClick={() => {
          if (!busy) onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          data-glass-panel
          className="bili-glass flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-2xl"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold">
                {editing ? "编辑动态" : "发动态"}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {editing ? "改完后会同步到 B 站" : "写点什么，发给关注你的人"}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50"
              aria-label="关闭"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="scrollbar-overlay min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <div className="relative">
              <textarea
                ref={textareaRef}
                value={text}
                onChange={(event) => {
                  const value = event.target.value.slice(0, 1000);
                  setText(value);
                  detectInlineMention(value, event.target.selectionStart);
                }}
                onKeyDown={(event) => {
                  if (!inlineMention || inlineHits.length === 0) return;
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setInlineIndex((prev) => (prev + 1) % inlineHits.length);
                  } else if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setInlineIndex(
                      (prev) =>
                        (prev - 1 + inlineHits.length) % inlineHits.length,
                    );
                  } else if (event.key === "Enter" || event.key === "Tab") {
                    event.preventDefault();
                    const hit = inlineHits[inlineIndex];
                    if (hit) pickInlineMention(hit);
                  } else if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    setInlineMention(null);
                  }
                }}
                onBlur={() =>
                  window.setTimeout(() => setInlineMention(null), 150)
                }
                rows={6}
                placeholder="分享新鲜事，输入 @ 可以提到别人，#话题# 按你选中的话题发出"
                className="min-h-[148px] w-full resize-none rounded-2xl border border-border/80 bg-background/70 px-3.5 py-3 text-sm leading-6 outline-none placeholder:text-muted-foreground/80 focus:border-primary/60"
              />
              {inlineMention && inlineHits.length > 0 && (
                <ul
                  data-glass-popover=""
                  role="listbox"
                  className="absolute left-2 right-2 top-full z-10 mt-1 max-h-60 overflow-y-auto rounded-xl bg-card py-1 shadow-2xl ring-1 ring-border"
                >
                  {inlineHits.map((user, index) => (
                    <li key={user.mid}>
                      <button
                        type="button"
                        className={cn(
                          "flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm",
                          index === inlineIndex
                            ? "bg-primary/15"
                            : "hover:bg-secondary",
                        )}
                        onMouseEnter={() => setInlineIndex(index)}
                        onMouseDown={(event) => {
                          event.preventDefault();
                          pickInlineMention(user);
                        }}
                      >
                        {user.face ? (
                          <img
                            src={user.face}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="h-6 w-6 shrink-0 rounded-full object-cover"
                          />
                        ) : (
                          <span className="h-6 w-6 shrink-0 rounded-full bg-secondary" />
                        )}
                        <span className="min-w-0 flex-1 truncate">
                          {user.name}
                        </span>
                        {user.followed && (
                          <span className="shrink-0 text-[10px] text-primary">
                            已关注
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <CommentImagePicker
                files={files}
                onChange={setFiles}
                max={9}
                disabled={busy}
              />
              <p
                className={cn(
                  "shrink-0 text-xs tabular-nums",
                  text.trim().length >= 1000
                    ? "text-red-400"
                    : "text-muted-foreground",
                )}
              >
                {text.trim().length}/1000
                {keepImages.length > 0 ? ` · 原图 ${keepImages.length}` : ""}
              </p>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPrivatePub((value) => !value)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs transition-colors",
                  privatePub
                    ? "border-primary/40 bg-primary/15 text-primary"
                    : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                仅自己可见
              </button>
              <button
                type="button"
                onClick={() => setCloseComment((value) => !value)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs transition-colors",
                  closeComment
                    ? "border-primary/40 bg-primary/15 text-primary"
                    : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                关闭评论
              </button>
              <label className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground">
                <CalendarClock className="h-3.5 w-3.5" />
                定时
                <AppDateField
                  kind="datetime-local"
                  value={timer}
                  aria-label="定时发布时间"
                  onChange={setTimer}
                  className="bg-transparent text-xs text-foreground outline-none"
                />
              </label>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {(
                [
                  { icon: AtSign, label: "@ 人" },
                  { icon: Hash, label: "话题" },
                  { icon: Vote, label: "投票" },
                  { icon: Gift, label: "抽奖" },
                  { icon: Radio, label: "预约" },
                ] as const
              ).map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => setMore(true)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs transition-colors",
                    more
                      ? "bg-primary/15 text-primary"
                      : "bg-secondary/80 text-muted-foreground hover:text-foreground",
                  )}
                >
                  <item.icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              ))}
              {more && (
                <button
                  type="button"
                  className="px-2 py-1 text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => setMore(false)}
                >
                  收起
                </button>
              )}
            </div>
            {more && (
              <div className="mt-3 space-y-3 rounded-2xl border border-border/70 bg-secondary/30 p-3 text-sm">
                <div>
                  <div className="flex gap-2">
                    <input
                      value={mentionQuery}
                      onChange={(event) => setMentionQuery(event.target.value)}
                      placeholder="搜索要 @ 的人"
                      className="h-9 min-w-0 flex-1 rounded-xl border border-border bg-background/70 px-3 text-sm outline-none focus:border-primary/60"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void searchMention()}
                    >
                      搜索
                    </Button>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {mentionHits.map((user) => (
                      <button
                        key={user.mid}
                        type="button"
                        className="rounded-full bg-secondary px-2 py-0.5 text-xs"
                        onClick={() => {
                          addMention(user);
                          setText((prev) => `${prev}@${user.name} `);
                        }}
                      >
                        @{user.name}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="flex gap-2">
                    <input
                      value={topicQuery}
                      onChange={(event) => setTopicQuery(event.target.value)}
                      placeholder="搜索话题"
                      className="h-9 min-w-0 flex-1 rounded-xl border border-border bg-background/70 px-3 text-sm outline-none focus:border-primary/60"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void searchTopic()}
                    >
                      搜索
                    </Button>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {topicHits.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="rounded-full bg-secondary px-2 py-0.5 text-xs"
                        onClick={() => {
                          setTopic(item);
                          setText((prev) =>
                            prev.includes(`#${item.name}#`)
                              ? prev
                              : `${prev}#${item.name}# `,
                          );
                        }}
                      >
                        #{item.name}
                      </button>
                    ))}
                  </div>
                  {topic && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      已选话题 #{topic.name}
                    </p>
                  )}
                </div>
                {!editing && (
                  <>
                    <input
                      value={voteTitle}
                      onChange={(event) => setVoteTitle(event.target.value)}
                      placeholder="投票标题，下面一行一个选项"
                      className="h-9 w-full rounded-xl border border-border bg-background/70 px-3 text-sm outline-none focus:border-primary/60"
                    />
                    <textarea
                      value={voteOptions}
                      onChange={(event) => setVoteOptions(event.target.value)}
                      rows={3}
                      placeholder={"选项一\n选项二"}
                      className="w-full rounded-xl border border-border bg-background/70 px-3 py-2 text-sm outline-none focus:border-primary/60"
                    />
                    <input
                      value={lotteryPrize}
                      onChange={(event) => setLotteryPrize(event.target.value)}
                      placeholder="抽奖奖品，留空则不抽奖"
                      className="h-9 w-full rounded-xl border border-border bg-background/70 px-3 text-sm outline-none focus:border-primary/60"
                    />
                    <button
                      type="button"
                      onClick={() => setLotteryFollow((value) => !value)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs transition-colors",
                        lotteryFollow
                          ? "border-primary/40 bg-primary/15 text-primary"
                          : "border-border text-muted-foreground",
                      )}
                    >
                      抽奖需要关注
                    </button>
                    <input
                      value={reserveTitle}
                      onChange={(event) => setReserveTitle(event.target.value)}
                      placeholder="直播预约标题"
                      className="h-9 w-full rounded-xl border border-border bg-background/70 px-3 text-sm outline-none focus:border-primary/60"
                    />
                    <AppDateField
                      kind="datetime-local"
                      value={reserveTime}
                      aria-label="直播预约时间"
                      onChange={setReserveTime}
                      className="h-9 rounded-xl border border-border bg-background/70 px-3 text-sm outline-none focus:border-primary/60"
                    />
                  </>
                )}
              </div>
            )}
            {error && (
              <p className="mt-3 rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-400">
                {error}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-border/70 px-5 py-3.5">
            <Button
              variant="outline"
              className="rounded-full px-4"
              disabled={busy}
              onClick={onClose}
            >
              取消
            </Button>
            <Button
              className="rounded-full px-5"
              disabled={
                busy ||
                (!text.trim() && files.length === 0 && keepImages.length === 0)
              }
              onClick={() => void submit()}
            >
              {busy ? "提交中..." : editing ? "保存" : "发布"}
            </Button>
          </div>
        </div>
      </div>
    </OverlayPortal>
  );
}
