import type { DotVoteKind } from "@/contracts/room-protocol";

// 付箋の右下の角に、枠をまたいではみ出して貼る票の札（DotVoteSticker の結果・自分の票）。
// 札の中には票の数だけシールを少しずつ重ね、数字を添える。寸法は dot-vote-sticker.tsx の
// 描き方と合わせ、盤面が札の置き方を決めるときの札の幅の見積もり（voteBadgeWidth）にも使う。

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

/** 決定のはんこの角（features/notes の DecisionStampCorner と同じ値）。 */
export type VoteBadgeStampCorner = "top-right" | "bottom-right" | "top-left";

/**
 * 決定のはんこが右下に付く付箋で、札を左へずらす幅（px）。はんこは付箋の右の端から内側へ 28px 入るので、
 * 札の右へのはみ出し（8px）と札の間（4px）を足す（sticky-note.css の .sticky-note-stamp）。
 */
export const VOTE_BADGE_STAMP_SHIFT =
  VOTE_BADGE_OUTSET_X + 28 + VOTE_BADGE_GAP_PX;

export type VoteBadgeRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/**
 * 付箋の右下に貼った札の範囲。札はどの付箋でも右下に貼る（右へ 8px、下へ 20px はみ出す）。
 * shift は下の辺に沿って左へずらす幅（px）、drop は下へ送る幅（px）。
 */
export function voteBadgeRect(
  note: VoteBadgeRect,
  badge: { width: number; height: number },
  { shift = 0, drop = 0 }: { shift?: number; drop?: number } = {},
): VoteBadgeRect {
  return {
    x: note.x + note.width + VOTE_BADGE_OUTSET_X - badge.width - shift,
    y: note.y + note.height - VOTE_BADGE_INSET_Y + drop,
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

// 座標の計算で出る端数の誤差（1e-13 ほど）を「掛かっている」と数えないための幅（px）。
// これが無いと、ずらした直後も同じ相手に当たり続け、盤面の場所によって置き方が変わる。
const SHIFT_EPSILON_PX = 0.001;

/**
 * 票の札の置き方を決める。札はどの付箋でも右下に貼り、ほかの角へは移さない
 * （どの付箋の票かを、いつも同じ所で探せるようにする）。
 * - 先に貼ったほかの札やはんこに掛かるときは、下の辺に沿って左へずらす（札と札の間は種類ごとの
 *   札の間と同じだけ空ける）。左下の端までずらしても避けられなければ、右下のまま、掛かる相手の
 *   下まで送る（drop）。札どうしは重ねない。
 * - 決定のはんこが右下に付く付箋は、はんこの左までずらす。
 * - 置いた先でほかの付箋の紙面に掛かるときは、白で縁取って前に出す（raised）。
 *   札は付箋より前の層に描くので、掛かっても隠れない。
 */
export function placeVoteBadge({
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
  /** 先に置いたほかの付箋の札と、ほかの付箋のはんこ。 */
  badges?: readonly VoteBadgeRect[];
  stampCorner?: VoteBadgeStampCorner;
}): { shift: number; drop: number; raised: boolean } {
  // 自分のはんこは、札より幅の狭い付箋でも必ず避ける（札が付箋の左へはみ出してよい）。
  const start = stampCorner === "bottom-right" ? VOTE_BADGE_STAMP_SHIFT : 0;
  // ほかの札を避けるときは、札の左の端が、左下に貼ったときの位置（付箋の左へ 8px はみ出す）を
  // 越えない範囲でずらす。
  const maxShift = Math.max(
    start,
    note.width + 2 * VOTE_BADGE_OUTSET_X - badge.width,
  );
  const base = voteBadgeRect(note, badge);
  // 下へ送る先は、どれかの札のすぐ下だけを試せばよい。いちばん下の札の下は必ず空いている。
  const drops = [
    0,
    ...badges
      .map((other) =>
        Math.ceil(
          other.y +
            other.height +
            VOTE_BADGE_GAP_PX -
            base.y -
            SHIFT_EPSILON_PX,
        ),
      )
      .filter((drop) => drop > 0)
      .sort((a, b) => a - b),
  ];
  let placement = { shift: start, drop: 0 };
  for (const drop of drops) {
    const shift = clearShift(note, badge, badges, { start, maxShift, drop });
    if (shift === null) continue;
    placement = { shift, drop };
    break;
  }
  const rect = voteBadgeRect(note, badge, placement);
  return {
    ...placement,
    raised: others.some((other) => overlaps(rect, other)),
  };
}

/** 下の辺に沿って左へずらし、どの札にも掛からない最初の幅を返す。空きが無ければ null。 */
function clearShift(
  note: VoteBadgeRect,
  badge: { width: number; height: number },
  badges: readonly VoteBadgeRect[],
  { start, maxShift, drop }: { start: number; maxShift: number; drop: number },
): number | null {
  const base = voteBadgeRect(note, badge);
  let shift = start;
  // 1 回ごとに、掛かった札 1 つの左へ出る。札の数だけ試せば、空きがあるかが分かる。
  for (let tries = 0; tries <= badges.length; tries++) {
    const rect = voteBadgeRect(note, badge, { shift, drop });
    const hit = badges.find((other) =>
      overlaps(rect, other, VOTE_BADGE_GAP_PX - SHIFT_EPSILON_PX),
    );
    if (hit === undefined) return shift;
    // 付箋の位置が半端な値でも、ずらす幅は整数にする（置き方の値を増やさず、札をにじませない）。
    const next = Math.ceil(
      base.x + base.width - (hit.x - VOTE_BADGE_GAP_PX) - SHIFT_EPSILON_PX,
    );
    if (next <= shift || next > maxShift) return null;
    shift = next;
  }
  return null;
}
