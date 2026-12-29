import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { MessageCircle, Share2, ThumbsUp } from "lucide-react";
import { BiliEmoteText } from "@/components/comment/BiliEmoteText";
import { formatCount } from "@/lib/utils";
import { Avatar, extra, PagedFooter, Segmented, useOpenUser, usePaged } from "./kit";

function InteractionList({ id, kind }: { id: string; kind: "forward" | "like" }) {
  const navigate = useNavigate();
  const openUser = useOpenUser();
  const list = usePaged(
    `${id}:${kind}`,
    (c) => extra("dynamicInteractions", id, kind, c),
    (it) => it.key,
  );
  const forward = kind === "forward";
  return (
    <div className="pt-4">
      <div className={forward ? "space-y-1" : "grid gap-1 sm:grid-cols-2"}>
        {list.items.map((it) => (
          <div key={it.key} className="flex gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-secondary/50">
            <button type="button" onClick={() => openUser(it.mid)} className="self-start">
              <Avatar src={it.face} />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <button type="button" onClick={() => openUser(it.mid)} className="truncate text-sm font-medium hover:text-primary">
                  {it.name}
                </button>
                {it.time && <span className="shrink-0 text-xs text-muted-foreground">{it.time}</span>}
              </div>
              {forward ? (
                <button
                  type="button"
                  onClick={() => navigate(`/dynamic/${it.dynamicId}`)}
                  className="mt-1 block w-full whitespace-pre-wrap break-words text-left text-sm leading-relaxed text-foreground/85 hover:text-foreground"
                >
                  <BiliEmoteText text={it.text} emotes={it.emotes} size={20} />
                </button>
              ) : (
                <p className="text-xs text-muted-foreground">{it.text}</p>
              )}
            </div>
          </div>
        ))}
      </div>
      <PagedFooter list={list} empty={forward ? "还没有人转发" : "还没有人点赞"} icon={forward ? Share2 : ThumbsUp} />
    </div>
  );
}

export function DynamicInteractionTabs({
  id,
  reply,
  forward,
  like,
  children,
}: {
  id: string;
  reply: number;
  forward: number;
  like: number;
  children: ReactNode;
}) {
  const [tab, setTab] = useState<"reply" | "forward" | "like">("reply");
  const label = (Icon: typeof Share2, text: string, n: number) => (
    <>
      <Icon className="h-3.5 w-3.5" />
      {text}
      <span className="font-normal opacity-70">{formatCount(n)}</span>
    </>
  );
  return (
    <div>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { id: "reply", label: label(MessageCircle, "评论", reply) },
          { id: "forward", label: label(Share2, "转发", forward) },
          { id: "like", label: label(ThumbsUp, "赞", like) },
        ]}
      />
      <div className={tab === "reply" ? "pt-4" : "hidden"}>{children}</div>
      {tab !== "reply" && <InteractionList id={id} kind={tab} />}
    </div>
  );
}
