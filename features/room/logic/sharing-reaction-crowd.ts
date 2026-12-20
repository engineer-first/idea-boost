import type { ServerMessage } from "@/contracts/room-protocol";
import {
  SHARING_REACTION_DURATION_MS,
  SHARING_REACTION_FAIR_SHARE,
  SHARING_REACTION_INTERVAL_MS,
  type SharingReactionKind,
} from "@/contracts/sharing-reactions";

/** 画面に浮かぶ1つの反応。誰の反応かは持たない。 */
export type SharingReactionItem = {
  id: string;
  kind: SharingReactionKind;
  /** 何回分か。ふつうは1。混んできて数を増やせない分だけ増え、大きさになる。 */
  weight: number;
  /** 浮かぶ列と、動きを減らす設定で置く段。同時に出ている反応とは組を重ねない。 */
  lane: number;
  row: number;
  /** 列と段を、出してよい範囲の中の位置（0〜1）にしたもの。 */
  x: number;
  y: number;
  /** 連打した分をずらして出す待ち時間。 */
  delay: number;
  /** 連打の2つ目からは読み上げない。 */
  announced: boolean;
  /** 1人が3秒の間に押した4つ目から。混んだら、ほかの人の反応に場所をゆずる。 */
  extra: boolean;
  eventIds: string[];
  expiresAt: number;
};

/** 列 × 段が、同時に出す数の上限になる。列は、付箋と道具の列にかかりにくい中ほどから、散らして使う順に並べる。 */
export type SharingReactionLayout = {
  laneOrder: readonly number[];
  rows: number;
};

export const SHARING_REACTION_LAYOUTS = {
  wide: { laneOrder: [2, 4, 1, 3, 0, 5], rows: 3 },
  phone: { laneOrder: [1, 0], rows: 5 },
} as const satisfies Record<string, SharingReactionLayout>;

type ReceivedReaction = Extract<ServerMessage, { type: "reaction:received" }>;

/**
 * 届いた反応を、ほかの人の分とも連打の分とも合わせず、1つずつ足す。
 * 上限の 2/3 を超えたら1通を1つにまとめ、上限に届いたら出ている同じ種類を大きくする。
 * ただし1人の連打で埋まっているときは、その分と入れ替えて、ほかの人の反応を新しく出す。
 */
export function addSharingReaction(
  items: SharingReactionItem[],
  event: ReceivedReaction,
  now: number,
  layout: SharingReactionLayout,
): SharingReactionItem[] {
  if (items.some((item) => item.eventIds.includes(event.id))) return items;
  const limit = layout.laneOrder.length * layout.rows;
  const count = event.count ?? 1;
  const recent = event.recent ?? 0;
  let visible = items.filter((item) => item.expiresAt > now);

  if (visible.length >= limit) {
    const extras =
      recent < SHARING_REACTION_FAIR_SHARE
        ? visible.filter((item) => item.extra)
        : [];
    const same = visible.filter((item) => item.kind === event.kind);
    if (extras.length === 0 && same.length > 0) {
      // いちばん小さいもの（同じなら長く残るもの）から育て、1つだけを大きくしない。
      const target = same.reduce((best, item) =>
        item.weight < best.weight ||
        (item.weight === best.weight && item.expiresAt > best.expiresAt)
          ? item
          : best,
      );
      return visible.map((item) =>
        item === target
          ? {
              ...item,
              weight: item.weight + count,
              eventIds: [...item.eventIds, event.id],
            }
          : item,
      );
    }
    const oldest = (extras.length > 0 ? extras : visible).reduce(
      (best, item) => (item.expiresAt < best.expiresAt ? item : best),
    );
    visible = visible.filter((item) => item !== oldest);
  }

  const room = Math.ceil((limit * 2) / 3) - visible.length;
  const added = Math.min(count, Math.max(1, room));
  const next = [...visible];
  for (let index = 0; index < added; index++) {
    const delay = Math.round((index * SHARING_REACTION_INTERVAL_MS) / added);
    next.push({
      id: index === 0 ? event.id : `${event.id}:${index}`,
      kind: event.kind,
      weight: index === added - 1 ? count - added + 1 : 1,
      ...findPlace(next, layout),
      delay,
      announced: index === 0,
      extra: recent + index >= SHARING_REACTION_FAIR_SHARE,
      eventIds: [event.id],
      expiresAt: now + delay + SHARING_REACTION_DURATION_MS,
    });
  }
  return next;
}

/** 空いている場所のうち、最後に使ってから長くたった列を選ぶ。 */
function findPlace(
  items: readonly SharingReactionItem[],
  { laneOrder, rows }: SharingReactionLayout,
): Pick<SharingReactionItem, "lane" | "row" | "x" | "y"> {
  const candidates = laneOrder.flatMap((lane) => {
    const inLane = items.filter((item) => item.lane === lane);
    const used = new Set(inLane.map(({ row }) => row));
    const row = Array.from({ length: rows }, (_, index) => index).find(
      (index) => !used.has(index),
    );
    if (row === undefined) return [];
    const lastUsed = Math.max(0, ...inLane.map(({ expiresAt }) => expiresAt));
    return [{ lane, row, lastUsed }];
  });
  const { lane, row } = candidates.reduce((best, item) =>
    item.lastUsed < best.lastUsed ? item : best,
  );
  // 隣り合う列は半段ずらし、大きくなっても横の反応とぶつけない。
  return {
    lane,
    row,
    x: lane / (laneOrder.length - 1),
    y: (row + (lane % 2) / 2) / (rows - 0.5),
  };
}

/** 何回分かを大きさにする倍率。はじめの数回でよく育ち、1.6倍で頭打ちにする。 */
export function sharingReactionScale(weight: number): number {
  return 1 + 0.6 * (1 - Math.exp(-(weight - 1) / 7));
}
