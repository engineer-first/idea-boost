// 「寄せるだけでグループになる」見本の動き。付箋を動かす道すじだけをここで決め、
// 枠が付くかどうかは、整理のステップの盤面と同じ計算（contracts/grouping.ts）に任せる。
import { NOTE_DEFAULT_FONT_SIZE } from "@/contracts/board";
import { calculateRenderGroups, type RenderGroup } from "@/contracts/grouping";
import type { ProtocolNote } from "@/contracts/room-protocol";

type Point = { x: number; y: number };
type Drag = { index: number; from: number; to: number; goal: Point };

export const GROUPING_SAMPLE_STAGE = { width: 800, height: 500 } as const;

const START: readonly Point[] = [
  { x: 40, y: 72 },
  { x: 560, y: 40 },
  { x: 520, y: 310 },
  { x: 50, y: 320 },
];
const DRAGS: readonly Drag[] = [
  { index: 1, from: 600, to: 1600, goal: { x: 264, y: 72 } },
  { index: 3, from: 2500, to: 3500, goal: { x: 296, y: 310 } },
];
// 付箋のどこをつかむか。
const GRIP: Point = { x: 120, y: 104 };
// 見終える間を置いてから、薄くして最初へ戻す。
const HOLD_MS = 1900;
const FADE_MS = 300;

/** 2 組ともまとまった時。動きを減らす設定では、この形で止める。 */
export const GROUPING_SAMPLE_END_MS = 3600;
export const GROUPING_SAMPLE_LOOP_MS =
  GROUPING_SAMPLE_END_MS + HOLD_MS + FADE_MS;

const CREATED_AT = "2026-01-01T00:00:00.000Z";
const NO_VOTES = { votedByMe: false, ownCount: 0 } as const;

function noteAt(index: number, content: string, { x, y }: Point): ProtocolNote {
  return {
    id: `grouping-sample-${index}`,
    authorId: "grouping-sample",
    content,
    contentRevision: 0,
    visibility: "shared",
    color: "yellow",
    fontSize: NOTE_DEFAULT_FONT_SIZE,
    x,
    y,
    excluded: false,
    stackOrder: index,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    dotVotes: { subjective: NO_VOTES, objective: NO_VOTES },
    dotVoteStickers: [],
  };
}

/** 動き出しと止まり際をゆるめ、人の手の動きに近づける。 */
function eased(time: number, from: number, to: number): number {
  const ratio = Math.min(1, Math.max(0, (time - from) / (to - from)));
  return ratio * ratio * (3 - 2 * ratio);
}

function between(a: Point, b: Point, ratio: number): Point {
  return { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio };
}

const grip = ({ x, y }: Point): Point => ({ x: x + GRIP.x, y: y + GRIP.y });

export type GroupingSampleFrame = {
  notes: ProtocolNote[];
  groups: RenderGroup[];
  draggingId: string | null;
  cursor: Point;
  opacity: number;
};

/** 動き始めてからの時間（ms）で、盤面に見えるものを返す。 */
export function groupingSampleAt(
  elapsedMs: number,
  texts: readonly string[],
): GroupingSampleFrame {
  const time = elapsedMs % GROUPING_SAMPLE_LOOP_MS;
  const positions = START.map((start, index) => {
    const drag = DRAGS.find((item) => item.index === index);
    return drag
      ? between(start, drag.goal, eased(time, drag.from, drag.to))
      : start;
  });
  const notes = positions.map((point, index) =>
    noteAt(index, texts[index] ?? "", point),
  );
  const dragging = DRAGS.find((drag) => time >= drag.from && time < drag.to);
  const [first, second] = DRAGS;
  const cursor =
    time < first.to
      ? grip(positions[first.index])
      : time < second.from
        ? between(
            grip(first.goal),
            grip(START[second.index]),
            eased(time, first.to + 200, second.from),
          )
        : grip(positions[second.index]);
  const fadeFrom = GROUPING_SAMPLE_LOOP_MS - FADE_MS;
  return {
    notes,
    groups: calculateRenderGroups(notes, []),
    draggingId: dragging ? notes[dragging.index].id : null,
    cursor,
    opacity: time > fadeFrom ? 1 - (time - fadeFrom) / FADE_MS : 1,
  };
}
