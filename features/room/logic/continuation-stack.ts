import { countNoteTextLines, NOTE_WIDTH } from "@/contracts/board";
import type {
  ContinuationCardPhase,
  RoomContinuation,
} from "@/contracts/canvas-continuation";
import { unionBounds } from "./board-minimap";
import type { CanvasBounds } from "./canvas-camera";

// 成果から続けた盤面で、元の成果で決めた課題・問い・アイデアを重ねて置く札の並べ方。
// 成果の主役は採用したアイデアなので、いちばん手前に大きく置き、課題と問いはそこへ至る軌跡として後ろに重ねる。
// サーバーが決めた札の列（幅は付箋 1 枚、workers/room/canvas-continuation.ts）の右端と上端にそろえて左へ広げ、
// 列の右に並ぶ書いた付箋の置き場所には掛けない。サーバーの位置は書き換えず、どの画面でも同じ式で置く。

export type ContinuationStackCard = {
  phase: ContinuationCardPhase;
  content: string;
  /** idea は主役（採用したアイデア）、trail はそこへ至る軌跡（課題・問い）。 */
  role: "idea" | "trail";
  x: number;
  y: number;
  width: number;
  /** 見込みの高さ。描く側はこれを下限にして、本文が入りきらなければ伸ばす。 */
  height: number;
  /** 重ねた紙に見せる傾き（度）。主役は傾けない。 */
  tilt: number;
};

// 寸法は札の描き方（molecules/continuation-cards.tsx）と対で決める。変えるときは両方を直す。
/**
 * 軌跡の札。成果の台紙を開いたとき（表示の 100% は板の 0.75 倍）に読めるよう、本文は 20px で書き、
 * 1 行に入る字数を保つために付箋より広くする。
 */
export const STACK_TRAIL_WIDTH = 360;
const TRAIL_PADDING = 16;
const TRAIL_LABEL_HEIGHT = 20;
const TRAIL_LABEL_GAP = 4;
const TRAIL_FONT_SIZE = 20;
const TRAIL_LINE_HEIGHT = 28;
// 本文の下に空けてから、手前の札を重ねる。
const TRAIL_TEXT_CLEARANCE = 14;
// 本文より下の、手前の札に隠れる紙の長さ。
const TRAIL_TAIL = 140;
/** 主役の札。見出しの大きさ（30px・太字）で書く。 */
export const STACK_IDEA_WIDTH = 400;
const IDEA_PADDING = 24;
const IDEA_LABEL_HEIGHT = 20;
const IDEA_LABEL_GAP = 8;
const IDEA_FONT_SIZE = 30;
const IDEA_LINE_HEIGHT = 42;
const IDEA_MIN_HEIGHT = 250;
// 本文の下に、決定のはんこ（72px と下の余白 16px）を本文に掛けずに置く。札の下の余白（pb-[100px]）と同じ。
const IDEA_STAMP_SPACE = 12 + 72 + 16;
// 決定の付箋は中心から 1.1 倍に描く（features/notes の sticky-note.css）。主役が上へ広がるぶんを空ける。
const DECIDED_NOTE_SCALE = 1.1;
/** 後ろの札を左へずらす量。 */
const STACK_STEP_X = 40;
// 後ろから順の傾き。向きを交互にして、紙を重ねたように見せる。
const TRAIL_TILTS = [-2, 1.5];

function lineCount(content: string, width: number, fontSize: number): number {
  const perLine = Math.max(1, Math.floor(width / fontSize));
  return content
    .split("\n")
    .reduce((count, line) => count + countNoteTextLines(line, perLine), 0);
}

/** 軌跡の札の上端から、見出しと本文が終わって手前の札を重ねてよい所までの長さ。 */
function trailStrip(content: string): number {
  const lines = lineCount(
    content,
    STACK_TRAIL_WIDTH - TRAIL_PADDING * 2,
    TRAIL_FONT_SIZE,
  );
  return (
    TRAIL_PADDING +
    TRAIL_LABEL_HEIGHT +
    TRAIL_LABEL_GAP +
    lines * TRAIL_LINE_HEIGHT +
    TRAIL_TEXT_CLEARANCE
  );
}

function ideaHeight(content: string): number {
  const lines = lineCount(
    content,
    STACK_IDEA_WIDTH - IDEA_PADDING * 2,
    IDEA_FONT_SIZE,
  );
  return Math.max(
    IDEA_MIN_HEIGHT,
    IDEA_PADDING +
      IDEA_LABEL_HEIGHT +
      IDEA_LABEL_GAP +
      lines * IDEA_LINE_HEIGHT +
      IDEA_STAMP_SPACE,
  );
}

/**
 * 重ねた札を、後ろから手前の順で返す（最後が主役）。続きのルームでなければ空。
 * 主役は採用したアイデア。アイデアの札が無い成果では、いちばん後に決めた札を主役にする。
 */
export function continuationStack(
  continuation: RoomContinuation | null | undefined,
): ContinuationStackCard[] {
  const cards = [...(continuation?.cards ?? [])].sort(
    (a, b) => a.phase - b.phase,
  );
  const idea = cards.find((card) => card.phase === 3) ?? cards.at(-1);
  if (!idea) return [];
  const trail = cards.filter((card) => card !== idea);
  const right = Math.min(...cards.map((card) => card.x)) + NOTE_WIDTH;
  const ideaX = right - STACK_IDEA_WIDTH;
  let y = Math.min(...cards.map((card) => card.y));
  const stack: ContinuationStackCard[] = trail.map((card, index) => {
    const strip = trailStrip(card.content);
    const placed = {
      phase: card.phase,
      content: card.content,
      role: "trail" as const,
      x: ideaX - (trail.length - index) * STACK_STEP_X,
      y,
      width: STACK_TRAIL_WIDTH,
      height: strip + TRAIL_TAIL,
      tilt: TRAIL_TILTS[index % TRAIL_TILTS.length] ?? 0,
    };
    y += strip;
    return placed;
  });
  const height = ideaHeight(idea.content);
  // 主役は 1.1 倍に広がるので、後ろの札の本文に掛からないよう、広がるぶんだけ下げる。
  if (trail.length > 0) y += Math.ceil((height * (DECIDED_NOTE_SCALE - 1)) / 2);
  stack.push({
    phase: idea.phase,
    content: idea.content,
    role: "idea",
    x: ideaX,
    y,
    width: STACK_IDEA_WIDTH,
    height,
    tilt: 0,
  });
  return stack;
}

/** 重ねた札をすべて囲む範囲。続きのルームでなければ null。 */
export function continuationStackBounds(
  continuation: RoomContinuation | null | undefined,
): CanvasBounds | null {
  return unionBounds(continuationStack(continuation));
}
