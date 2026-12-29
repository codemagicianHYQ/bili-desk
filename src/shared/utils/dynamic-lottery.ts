import type { DynamicLotteryKind, SpaceDynamicItem } from "../types";

const NUM = "(?:\\d+|[一二两三四五六七八九十几数多])";
const ACTION = "(?:关注|转发|转评|评论|留言|三连|点赞|投币|弹幕|互动)";
const ACTION_RE = new RegExp(ACTION);

const STRONG = new RegExp(
  [
    "抽奖|抽送|抽赠|抽福利|开奖时间|开奖日期|奖品(?:设置|清单|列表|内容|如下)",
    "幸运(?:观众|粉丝|用户|小伙伴|宝宝)",
    `(?:评论区?|转发|三连|关注|留言|随机)[^。！？!?\\n]{0,12}(?:抽|揪)(?:取|出)?${NUM}`,
    `(?:评论区?|转发|随机)[^。！？!?\\n]{0,8}(?:捞|挑选?|选出?|抓)(?:出)?${NUM}+(?:位|名|个|人)[^。！？!?\\n]{0,16}(?:送|赠|获得)`,
    `(?:抽|揪)(?:取|出)?${NUM}+(?:位|名|个|人|只|份)[^。！？!?\\n]{0,16}(?:送|赠|获得|赢|领|补贴|红包|锦鲤|幸运|粉丝|观众|小伙伴|朋友|同学|宝宝|小可爱)`,
    `${ACTION}[^。！？!?\\n]{0,10}(?:有机会|即可|参与)[^。！？!?\\n]{0,6}(?:获得|赢|领)`,
  ].join("|"),
);

/** 开奖公示不是可参与的抽奖 */
const ANNOUNCED =
  /恭喜[^。！？!?\n]{0,40}(?:中奖|获奖|获得|抽中)|(?:中奖|获奖)(?:名单|公示|结果)|(?:抽奖|开奖)结果|已私信通知|中奖(?:的)?(?:朋友|同学|小伙伴|观众|用户)?请/;

export function looksLikeLottery(raw: string): boolean {
  const text = raw.replace(/\[[^\]\n]{1,30}\]|https?:\/\/\S+/g, " ");
  if (!text.trim() || ANNOUNCED.test(text)) return false;
  return STRONG.test(text);
}

export function ownLotteryKind(
  item: SpaceDynamicItem,
): DynamicLotteryKind | undefined {
  if (item.hasLottery) return "official";
  if (item.lottery) return item.lottery.kind ?? "official";
  if (item.kind === "live") return undefined;
  const text = `${item.title ?? ""}\n${item.text ?? ""}\n${item.videoDesc ?? ""}`;
  if (item.kind === "video" && !ACTION_RE.test(text)) {
    return undefined;
  }
  return looksLikeLottery(text) ? "informal" : undefined;
}

/** 转发动态：官方抽奖以原动态为准，非官方抽奖优先看转发语 */
export function lotteryKindOf(
  item: SpaceDynamicItem,
): DynamicLotteryKind | undefined {
  const own = ownLotteryKind(item);
  if (!item.orig) return own;
  const orig = ownLotteryKind(item.orig);
  if (orig && orig !== "informal") return orig;
  if (ANNOUNCED.test(item.text ?? "")) return undefined;
  return own ?? orig;
}
