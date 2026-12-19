import type { ServerMessage } from "@/contracts/room-protocol";
import {
  SHARING_REACTION_DURATION_MS,
  SHARING_REACTION_MAX_VISIBLE,
  SHARING_REACTION_MERGE_LIMIT_MS,
  SHARING_REACTION_MERGE_MS,
  type SharingReactionKind,
} from "@/contracts/sharing-reactions";

/** 続けて届いた同じ種類を合わせた、1つのかたまり。 */
export type SharingReactionStack = {
  /** 最初に届いた反応の ID。合わさっても変えない。 */
  id: string;
  kind: SharingReactionKind;
  count: number;
  /** 送った人。届いた順で、同じ人は1度だけ。 */
  senderIds: string[];
  /** 画面の置き場（0〜5）。ほかのかたまりと重ねない。 */
  slot: number;
  eventIds: string[];
  startedAt: number;
  lastAt: number;
  expiresAt: number;
};

type ReceivedReaction = Extract<ServerMessage, { type: "reaction:received" }>;

/** 届いた反応を、続いている同じ種類のかたまりへ合わせる。無ければ新しく置く。 */
export function addSharingReaction(
  stacks: SharingReactionStack[],
  event: ReceivedReaction,
  now: number,
): SharingReactionStack[] {
  if (stacks.some((stack) => stack.eventIds.includes(event.id))) return stacks;
  const visible = stacks.filter((stack) => stack.expiresAt > now);
  const count = event.count ?? 1;
  const target = visible.find(
    (stack) =>
      stack.kind === event.kind &&
      now - stack.lastAt < SHARING_REACTION_MERGE_MS &&
      now - stack.startedAt < SHARING_REACTION_MERGE_LIMIT_MS,
  );
  if (target)
    return visible.map((stack) =>
      stack === target
        ? {
            ...stack,
            count: stack.count + count,
            senderIds: stack.senderIds.includes(event.senderId)
              ? stack.senderIds
              : [...stack.senderIds, event.senderId],
            eventIds: [...stack.eventIds, event.id],
            lastAt: now,
            expiresAt: now + SHARING_REACTION_DURATION_MS,
          }
        : stack,
    );
  // いっぱいなら、最後に押されてから長くたったものから譲る。
  const kept =
    visible.length < SHARING_REACTION_MAX_VISIBLE
      ? visible
      : visible.filter(
          (stack) =>
            stack !==
            visible.reduce((oldest, item) =>
              item.lastAt < oldest.lastAt ? item : oldest,
            ),
        );
  const used = new Set(kept.map((stack) => stack.slot));
  let slot = 0;
  while (used.has(slot)) slot++;
  return [
    ...kept,
    {
      id: event.id,
      kind: event.kind,
      count,
      senderIds: [event.senderId],
      slot,
      eventIds: [event.id],
      startedAt: now,
      lastAt: now,
      expiresAt: now + SHARING_REACTION_DURATION_MS,
    },
  ];
}

/** 押された数で大きくする倍率。はじめの数回でよく育ち、1.6倍で頭打ちにする。 */
export function sharingReactionScale(count: number): number {
  return 1 + 0.6 * (1 - Math.exp(-(count - 1) / 7));
}

/** 5回・10回の区切りをまたいだか。10回ごとは大きく弾ける。 */
export function sharingReactionMilestone(
  previous: number,
  count: number,
): "big" | "small" | null {
  if (Math.floor(count / 10) > Math.floor(previous / 10)) return "big";
  if (Math.floor(count / 5) > Math.floor(previous / 5)) return "small";
  return null;
}
