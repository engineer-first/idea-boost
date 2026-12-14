import type { DotVoteKind } from "@/contracts/room-protocol";

// 付箋の角に、枠をまたいではみ出して貼る票の札（DotVoteSticker の結果・自分の票）。
// 札の中には票の数だけシールを少しずつ重ね、数字を添える。寸法は dot-vote-sticker.tsx の
// 描き方と合わせ、盤面が角を選ぶときの札の幅の見積もり（voteBadgeWidth）にも使う。

/** 札の高さ（px）。付箋の角から縦に半分はみ出す。 */
export const VOTE_BADGE_HEIGHT = 28;
/** 札の中のシールの直径（px）。 */
export const VOTE_BADGE_STICKER_PX = 18;
/** 重ねたシールの左端の間隔（px）。票が増えて並ぶ幅の上限を超えるときは詰める。 */
const VOTE_BADGE_STICKER_STEP_PX = 7;
/**
 * 重ねたシールが並ぶ幅の上限（px）。数字が主で、シールは多さの気配が分かればよいので、
 * 3 枚の幅で止めて、それより多い票は重なりを詰める（票が多くても札が付箋の幅を占めない）。
 */
const VOTE_BADGE_STACK_MAX_PX = 28;
/** 札の中に重ねるシールの最大枚数。超えた分は数字だけで示す。 */
export const VOTE_BADGE_MAX_STICKERS = 5;
/** 札が付箋の角から横へはみ出す幅（px）。 */
export const VOTE_BADGE_OUTSET_X = 8;
/** 札が付箋の内側へ入る深さ（px）。本文の上下の余白（8px）と同じにし、本文を隠さない。 */
export const VOTE_BADGE_INSET_Y = 8;
/** 付箋の本文の頭とみなす上の端の高さ（px）。前に出す札は、隣の付箋のここを隠さない角を先に選ぶ。 */
const VOTE_BADGE_TEXT_HEAD_PX = 48;
/** 種類ごとの札の間（px）。 */
export const VOTE_BADGE_GAP_PX = 4;

// 札の左の余白 4px・シールと数字の間 4px・右の余白 8px・枠 1.5px × 2、数字は 1 桁 10px と見積もる。
const CHIP_FIXED_PX = 4 + 4 + 8 + 3;
const DIGIT_PX = 10;

export type VoteBadgeCounts = Record<DotVoteKind, number>;

export function voteBadgeStickerCount(count: number): number {
  return Math.min(Math.max(count, 0), VOTE_BADGE_MAX_STICKERS);
}

/** 重ねたシールの左端の間隔（px）。 */
export function voteBadgeStickerStep(stickers: number): number {
  if (stickers <= 1) return 0;
  return Math.min(
    VOTE_BADGE_STICKER_STEP_PX,
    (VOTE_BADGE_STACK_MAX_PX - VOTE_BADGE_STICKER_PX) / (stickers - 1),
  );
}

/** 重ねたシールが並ぶ幅（px）。 */
export function voteBadgeStackWidth(stickers: number): number {
  return (
    VOTE_BADGE_STICKER_PX + voteBadgeStickerStep(stickers) * (stickers - 1)
  );
}

function chipWidth(count: number): number {
  if (count <= 0) return 0;
  const stack = voteBadgeStackWidth(voteBadgeStickerCount(count));
  return CHIP_FIXED_PX + stack + String(count).length * DIGIT_PX;
}

/** 種類ごとの札を並べた幅の見積もり（px）。票が無ければ 0。 */
export function voteBadgeWidth(counts: VoteBadgeCounts): number {
  const chips = [chipWidth(counts.subjective), chipWidth(counts.objective)];
  const shown = chips.filter((width) => width > 0);
  return (
    shown.reduce((sum, width) => sum + width, 0) +
    Math.max(shown.length - 1, 0) * VOTE_BADGE_GAP_PX
  );
}

// FNV-1a。全員の画面で同じ値になるよう、付箋の ID と票の順番だけから決める。
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

function spread(seed: number, shift: number, max: number): number {
  // 0〜1 を -max〜max に広げ、0.5 刻みに丸める（描き直しても小数の揺れが出ない）。
  const unit = ((seed >>> shift) & 0xff) / 0xff;
  return Math.round((unit * 2 - 1) * max * 2) / 2;
}

export type VoteStickerJitter = { rotate: number; dx: number; dy: number };

/**
 * 札の中で重ねるシールの傾き（度）と位置のずれ（px）。手で雑に貼った感じを出すため、
 * 付箋ごと・票ごとに決まった値にし、描き直しても全員の画面でも同じに見える。
 */
export function voteStickerJitter(
  seed: string,
  index: number,
): VoteStickerJitter {
  const value = hash(`${seed}:${index}`);
  return {
    rotate: spread(value, 0, 14),
    dx: spread(value, 8, 1.5),
    dy: spread(value, 16, 2),
  };
}

/** 札を貼る付箋の角。 */
export type VoteBadgeCorner =
  | "bottom-right"
  | "bottom-left"
  | "top-right"
  | "top-left";

/** 決定のはんこの角（features/notes の DecisionStampCorner と同じ値）。 */
export type VoteBadgeStampCorner = "top-right" | "bottom-right" | "top-left";

export type VoteBadgeRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

const CORNERS: readonly VoteBadgeCorner[] = [
  "bottom-right",
  "bottom-left",
  "top-right",
  "top-left",
];

export function voteBadgeRect(
  note: VoteBadgeRect,
  badge: { width: number; height: number },
  corner: VoteBadgeCorner,
): VoteBadgeRect {
  const right = corner.endsWith("right");
  const bottom = corner.startsWith("bottom");

  return {
    x: right
      ? note.x + note.width + VOTE_BADGE_OUTSET_X - badge.width
      : note.x - VOTE_BADGE_OUTSET_X,
    y: bottom
      ? note.y + note.height - VOTE_BADGE_INSET_Y
      : note.y + VOTE_BADGE_INSET_Y - badge.height,
    width: badge.width,
    height: badge.height,
  };
}

function overlaps(a: VoteBadgeRect, b: VoteBadgeRect, gap = 0): boolean {
  return (
    a.x < b.x + b.width + gap &&
    b.x < a.x + a.width + gap &&
    a.y < b.y + b.height + gap &&
    b.y < a.y + a.height + gap
  );
}

/**
 * 票の札を貼る角を選ぶ。右下・左下・右上・左上の順に、ほかの付箋にも、先に貼った札にも
 * 掛からない角を選ぶ（札と札の間は種類ごとの札の間と同じだけ空ける）。決定のはんこの角は使わない。
 * どの角もほかの付箋に掛かるときは、札に掛からず、隣の付箋の本文の頭も隠さない角、
 * 札に掛からない角の順に選んで前に出し（raised）、それも無ければ最初の角に前に出して置く。札は付箋より前の層に描くので、前に出しても隠れない。
 */
export function chooseVoteBadgeCorner({
  note,
  badge,
  others,
  badges = [],
  stampCorner,
}: {
  note: VoteBadgeRect;
  badge: { width: number; height: number };
  /** ほかの付箋の紙面。 */
  others: readonly VoteBadgeRect[];
  /** 先に角を決めたほかの付箋の札。 */
  badges?: readonly VoteBadgeRect[];
  stampCorner?: VoteBadgeStampCorner;
}): { corner: VoteBadgeCorner; raised: boolean } {
  const corners = CORNERS.filter((corner) => corner !== stampCorner);
  const rects = corners.map((corner) => voteBadgeRect(note, badge, corner));
  const clearOfBadges = rects.map((rect) =>
    badges.every((other) => !overlaps(rect, other, VOTE_BADGE_GAP_PX)),
  );
  const free = corners.findIndex(
    (_, index) =>
      clearOfBadges[index] &&
      others.every((other) => !overlaps(rects[index], other)),
  );
  if (free >= 0) return { corner: corners[free], raised: false };
  // 前に出す札は、隣の付箋の本文の頭（上の端）を隠さない角を先に選ぶ。
  const heads = others.map((other) => ({
    ...other,
    height: Math.min(other.height, VOTE_BADGE_TEXT_HEAD_PX),
  }));
  const quiet = corners.findIndex(
    (_, index) =>
      clearOfBadges[index] &&
      heads.every((head) => !overlaps(rects[index], head)),
  );
  if (quiet >= 0) return { corner: corners[quiet], raised: true };
  const apart = clearOfBadges.indexOf(true);
  return { corner: corners[Math.max(apart, 0)], raised: true };
}
