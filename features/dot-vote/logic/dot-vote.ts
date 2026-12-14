import { NOTE_HEIGHT, NOTE_WIDTH } from "@/contracts/board";
import type { RoomPhase } from "@/contracts/phase";
import type { DotVoteKind } from "@/contracts/room-protocol";

export type DotVoteRemaining = Record<DotVoteKind, number>;

export type VoteDisplayMode = "hidden" | "voting" | "result";

export type DotVoteFeedback = {
  state: "confirmed" | "failed";
  message: string;
};

// 投票するフェーズ。1=課題、2=問い、3=アイデア。
export type DotVotePhase = 1 | 2 | 3;

// 画面に出すシールの名前。内部の種別名（subjective / objective）とは対応だけを持ち、
// 種別名は保存データとプロトコルの互換のため変えない（ADR 0028）。
// 「需要ありそう」はアイデアには合うが、課題・問いには合わないため、
// 課題・問いのフェーズでは「いいね」と呼ぶ。正本は docs/glossary.md。
const DOT_VOTE_LABELS_BY_PHASE = {
  1: { subjective: "イチオシ！", objective: "いいね" },
  2: { subjective: "イチオシ！", objective: "いいね" },
  3: { subjective: "イチオシ！", objective: "需要ありそう" },
} as const satisfies Record<DotVotePhase, Record<DotVoteKind, string>>;

// ロビーでは投票しないので、名前を引くときは課題フェーズとして扱う。
// フリーボードの付箋はアイデアのフェーズ（3）に属する。
export function dotVotePhaseOf(phase: RoomPhase): DotVotePhase {
  if (phase.kind === "free") return 3;
  return phase.kind === "step" ? phase.phase : 1;
}

export function dotVoteLabels(
  phase: DotVotePhase,
  locale: "ja" | "en" = "ja",
): Readonly<Record<DotVoteKind, string>> {
  if (locale === "en")
    return {
      subjective: "Top pick!",
      objective: phase === 3 ? "High potential" : "Like",
    };
  return DOT_VOTE_LABELS_BY_PHASE[phase];
}

// シールの種類を示す短いタグ。付箋の上のシールのツールチップで使う。
// 投票パレットのタグは messages の boardVote.labelSubjective / labelObjective で訳す。
export const DOT_VOTE_KIND_TAGS = {
  subjective: "主観",
  objective: "客観",
} as const satisfies Record<DotVoteKind, string>;

// 投票基準の一文。名前と並べて示す場所（ステップガイド）で使う。
export const DOT_VOTE_CRITERIA = {
  subjective: "激しく共感する、取り組みたい",
  objective: "自分以外の人にも価値がありそう",
} as const satisfies Record<DotVoteKind, string>;

export type DotVoteGuidance = {
  target: string;
  allowance: string;
  summary: string;
  operation: string;
  withdrawal: string;
};

export function dotVoteGuidance(
  phase: DotVotePhase,
  locale: "ja" | "en" = "ja",
): DotVoteGuidance {
  const labels = dotVoteLabels(phase, locale);
  if (locale === "en") {
    const allowance = `${labels.subjective}: 1 vote · ${labels.objective}: 3 votes`;
    return {
      target: "Vote on individual notes in the current phase.",
      allowance,
      summary: `Use ${allowance} to vote on individual notes in the current phase.`,
      operation: `Drag or select a sticker from ${allowance} and place it on a note.`,
      withdrawal: "Select a placed sticker to withdraw one vote.",
    };
  }
  const allowance = `${labels.subjective}1票・${labels.objective}3票`;
  return {
    target: "投票対象は現在のフェーズの個々の付箋です。",
    allowance,
    summary: `${allowance}を使い、現在のフェーズの個々の付箋へ投票します。`,
    operation: `${allowance}を、シールをドラッグするか選択して投票対象の付箋へ貼ります。`,
    withdrawal: "貼ったシールを押すと、投票を1票取り消せます。",
  };
}

export function dotVoteStickerName(
  kind: DotVoteKind,
  phase: DotVotePhase,
  locale: "ja" | "en" = "ja",
): string {
  const label = dotVoteLabels(phase, locale)[kind];
  return locale === "en" ? `${label} sticker` : `「${label}」シール`;
}

// 投票パレットのボタンの読み上げ名。見えている種類のタグ（主観・客観）とシール名を
// 見える順で先に置き、残りの票数を続ける（WCAG 2.5.3 Label in Name）。
export function dotVoteRemainingLabel(
  kind: DotVoteKind,
  remaining: number,
  phase: DotVotePhase,
  kindTag: string,
  locale: "ja" | "en" = "ja",
): string {
  const label = dotVoteLabels(phase, locale)[kind];
  return locale === "en"
    ? `${kindTag} ${label} sticker · ${remaining} ${remaining === 1 ? "vote" : "votes"} left`
    : `${kindTag} ${label}シール 残り${remaining}票`;
}

// 札の取り消しボタンの読み上げ名。取り消しは常に1票ずつ。札に見えている票数を必ず含める
// （WCAG 2.5.3 Label in Name）。2票以上は何票のうちの1票かを添える。
export function dotVoteRemoveLabel(
  kind: DotVoteKind,
  phase: DotVotePhase,
  count: number,
  locale: "ja" | "en" = "ja",
): string {
  const name = dotVoteStickerName(kind, phase, locale);
  if (locale === "en")
    return count > 1
      ? `Withdraw one of ${count} ${name} votes`
      : `Withdraw ${count} ${name} vote`;
  return count > 1
    ? `${name} ${count}票のうち1票を取り消す`
    : `${name} ${count}票を取り消す`;
}

// 付箋の上のシールに合わせたときの1行の説明。基準の一文はステップガイドで示すため含めない。
export function dotVoteStickerTooltip(
  kind: DotVoteKind,
  phase: DotVotePhase,
  locale: "ja" | "en" = "ja",
): string {
  const label = dotVoteLabels(phase, locale)[kind];
  if (locale === "en")
    return `${label} · ${kind === "subjective" ? "Personal choice" : "Potential value"}`;
  return `${label}（${DOT_VOTE_KIND_TAGS[kind]}）`;
}

// キーボードで貼るシールは指す位置が無いので、付箋の下の帯（以前の NoteCard の
// 下 48px の投票の余白。今の画面は角の票の札で示し、この位置は保存するだけ）の中央から横へ順に、すでに貼られたシールと
// 重ならない位置を選ぶ。座標は付箋内の相対値（0〜1）なので、縦は表示中の付箋の
// 高さから帯の中心を求める。距離は付箋の幅（NOTE_WIDTH）・高さと、付箋の上の
// シールの直径（DotVoteSticker の size-7 = 28px）で測る。横の候補は30px間隔で、
// 並べたシールに少しすき間が空く。
const STICKER_DIAMETER_PX = 28;
const NOTE_VOTE_BAND_PX = 48;
const KEYBOARD_STICKER_XS = [0.5, 0.65, 0.35, 0.8, 0.2] as const;

type StickerPoint = { x: number; y: number };

function stickerDistancePx(
  a: StickerPoint,
  b: StickerPoint,
  noteHeightPx: number,
): number {
  return Math.hypot((a.x - b.x) * NOTE_WIDTH, (a.y - b.y) * noteHeightPx);
}

export function keyboardVoteStickerPosition(
  placed: ReadonlyArray<StickerPoint>,
  noteHeightPx: number,
): StickerPoint {
  const height =
    Number.isFinite(noteHeightPx) && noteHeightPx >= NOTE_HEIGHT
      ? noteHeightPx
      : NOTE_HEIGHT;
  const y = 1 - NOTE_VOTE_BAND_PX / 2 / height;
  const candidates = KEYBOARD_STICKER_XS.map((x) => ({ x, y }));
  const clearance = (candidate: StickerPoint) =>
    placed.reduce(
      (nearest, sticker) =>
        Math.min(nearest, stickerDistancePx(candidate, sticker, height)),
      Number.POSITIVE_INFINITY,
    );
  const free = candidates.find(
    (candidate) => clearance(candidate) >= STICKER_DIAMETER_PX,
  );
  if (free !== undefined) return free;
  // すべて埋まっていれば、帯の中でいちばん離れた候補に置く。
  return candidates.reduce((best, candidate) =>
    clearance(candidate) > clearance(best) ? candidate : best,
  );
}
