import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import { textWidth } from "./bubble-note-size";

/**
 * 盤面の決定はんこ（sticky-note.css の .sticky-note-stamp：右上へ 36px はみ出す直径 64px）が
 * 本文の1行目の端へかぶさる幅。本文はこの分だけはんこの側の余白を足して手前で折り返す。
 */
export const DECISION_STAMP_TEXT_SPACE = 20;

/** 盤面の座標での長方形（左上と幅・高さ、px）。 */
export type BoardRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/** 採用した付箋を広げる起点。0 は左（上）端、0.5 は中心、1 は右（下）端。 */
export type DecidedNoteOrigin = 0 | 0.5 | 1;

/** 決定はんこを押す角。左下は使わない（はんこが右下のとき、票の札を下の辺に沿って左へずらす先になる）。 */
export type DecisionStampCorner = "top-right" | "bottom-right" | "top-left";

export type DecidedNotePlacement = {
  originX: DecidedNoteOrigin;
  originY: DecidedNoteOrigin;
  stampCorner: DecisionStampCorner;
};

export const DEFAULT_DECIDED_NOTE_PLACEMENT: DecidedNotePlacement = {
  originX: 0.5,
  originY: 0.5,
  stampCorner: "top-right",
};

// sticky-note.css と合わせる：採用で 1.1 倍、はんこは直径 64px で、
// 角から横へ 36px・縦へ 32px はみ出す（中心は付箋の端から外へ 4px、角の高さ）。
export const DECIDED_NOTE_SCALE = 1.1;
const STAMP_RADIUS = 32;
const STAMP_CENTER_OUTSET_X = 4;
// 採用した付箋の緑の枠（sticky-note.tsx の outline 4px・outlineOffset 4px）も紙面の外へ出る。
const DECIDED_OUTLINE_OUTSET = 8;

// note-group-card.tsx のグループ名の札：枠の上の外側、左から 12px（left-3）、
// 幅 192px（w-48、枠の幅 - 24px まで）。1 行に入らない名前は 2 行。text-lg（18px、行の高さ 28px）と、上下の余白・線で 6px。
const GROUP_NAME_INSET_X = 12;
const GROUP_NAME_MAX_WIDTH = 192;
const GROUP_NAME_FONT_SIZE = 18;
const GROUP_NAME_LINE_HEIGHT = 28;
const GROUP_NAME_SPACE_Y = 6;
// 左右の余白（px-2）と線、右に付く鉛筆・錠の印（間 4px と 16px）の分。
const GROUP_NAME_SPACE_X = 18 + 20;

// グループ名に重なる面積を、付箋に重なる面積の何倍に数えるか。
// 札は付箋とほぼ同じ幅なので、小さいと、すき間なく並んだグループで名前の頭に掛かる置き方が選ばれる。
const GROUP_NAME_WEIGHT = 10;

/** 名前のあるグループの範囲。 */
export type NamedGroupFrame = BoardRect & { name: string };

const STAMP_CORNERS: DecisionStampCorner[] = [
  "top-right",
  "bottom-right",
  "top-left",
];
// はんこの角ごとに、中心からの広がりを優先し、次に辺の中央、最後に角を起点にして試す。
// はんこを右上に保てるなら、起点を寄せてでも右上を選ぶ。
const ORIGINS: [DecidedNoteOrigin, DecidedNoteOrigin][] = [
  [0.5, 0.5],
  [0, 0.5],
  [1, 0.5],
  [0.5, 0],
  [0.5, 1],
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];

export function groupNameLabelRect(frame: NamedGroupFrame): BoardRect {
  const width = Math.max(
    0,
    Math.min(GROUP_NAME_MAX_WIDTH, frame.width - 2 * GROUP_NAME_INSET_X),
  );
  const isOneLine =
    textWidth(frame.name, GROUP_NAME_FONT_SIZE) + GROUP_NAME_SPACE_X <= width;
  const height =
    GROUP_NAME_LINE_HEIGHT * (isOneLine ? 1 : 2) + GROUP_NAME_SPACE_Y;
  return {
    x: frame.x + GROUP_NAME_INSET_X,
    y: frame.y - height,
    width,
    height,
  };
}

/** 採用後に付箋の紙面（緑の枠まで）とはんこが占める範囲（はんこは外接する正方形）。 */
export function decidedNoteFootprint(
  note: BoardRect,
  placement: DecidedNotePlacement,
): [BoardRect, BoardRect] {
  const originX = note.x + note.width * placement.originX;
  const originY = note.y + note.height * placement.originY;
  const scaleX = (value: number) =>
    originX + (value - originX) * DECIDED_NOTE_SCALE;
  const scaleY = (value: number) =>
    originY + (value - originY) * DECIDED_NOTE_SCALE;

  const stampCenterX =
    placement.stampCorner === "top-left"
      ? note.x - STAMP_CENTER_OUTSET_X
      : note.x + note.width + STAMP_CENTER_OUTSET_X;
  const stampCenterY =
    placement.stampCorner === "bottom-right" ? note.y + note.height : note.y;
  const stampRadius = STAMP_RADIUS * DECIDED_NOTE_SCALE;

  return [
    {
      x: scaleX(note.x - DECIDED_OUTLINE_OUTSET),
      y: scaleY(note.y - DECIDED_OUTLINE_OUTSET),
      width: (note.width + 2 * DECIDED_OUTLINE_OUTSET) * DECIDED_NOTE_SCALE,
      height: (note.height + 2 * DECIDED_OUTLINE_OUTSET) * DECIDED_NOTE_SCALE,
    },
    {
      x: scaleX(stampCenterX) - stampRadius,
      y: scaleY(stampCenterY) - stampRadius,
      width: stampRadius * 2,
      height: stampRadius * 2,
    },
  ];
}

/**
 * 採用した付箋の広げ方とはんこの角を、周りの付箋・グループ名に重なる面積が
 * 最も小さくなるように選ぶ。重ならない置き方が既定なら既定のまま（同点は既定寄り）。
 * グループ名は隠れると読めないので、付箋に掛かるより強く避ける。
 */
export function chooseDecidedNotePlacement(
  note: BoardRect,
  obstacles: readonly BoardRect[],
  groupNames: readonly BoardRect[] = [],
): DecidedNotePlacement {
  let best = DEFAULT_DECIDED_NOTE_PLACEMENT;
  let bestArea = Number.POSITIVE_INFINITY;
  for (const stampCorner of STAMP_CORNERS) {
    for (const [originX, originY] of ORIGINS) {
      const placement = { originX, originY, stampCorner };
      const footprint = decidedNoteFootprint(note, placement);
      const area =
        overlapArea(footprint, obstacles) +
        overlapArea(footprint, groupNames) * GROUP_NAME_WEIGHT;
      if (area < bestArea) {
        best = placement;
        bestArea = area;
        if (area === 0) return best;
      }
    }
  }
  return best;
}

function overlapArea(
  parts: readonly BoardRect[],
  obstacles: readonly BoardRect[],
): number {
  let area = 0;
  for (const part of parts)
    for (const obstacle of obstacles) area += intersectionArea(part, obstacle);
  return area;
}

function intersectionArea(a: BoardRect, b: BoardRect): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

type BoardNote = {
  id: string;
  x: number;
  y: number;
  content: string;
  fontSize: number;
};

/**
 * 本文の逃げ幅ははんこの角によらず同じ幅を取り、角を選び直しても付箋の高さが変わらないようにする。
 * 盤面で採用した付箋の置き方を、ほかの付箋（除外済みを含む）とグループ名の欄を
 * 避けて選ぶ。採用した付箋の高さは、はんこを避けて折り返した本文で測る。
 */
export function decidedNotePlacementOnBoard(
  decidedNoteId: string,
  notes: readonly BoardNote[],
  groupFrames: readonly NamedGroupFrame[],
): DecidedNotePlacement {
  const decided = notes.find((note) => note.id === decidedNoteId);
  if (!decided) return DEFAULT_DECIDED_NOTE_PLACEMENT;
  return chooseDecidedNotePlacement(
    {
      x: decided.x,
      y: decided.y,
      width: NOTE_WIDTH,
      height: getNoteHeight(decided.content, decided.fontSize, {
        extraRightSpace: DECISION_STAMP_TEXT_SPACE,
      }),
    },
    [
      ...notes
        .filter((note) => note.id !== decidedNoteId)
        .map((note) => ({
          x: note.x,
          y: note.y,
          width: NOTE_WIDTH,
          height: getNoteHeight(note.content, note.fontSize),
        })),
    ],
    groupFrames.map(groupNameLabelRect),
  );
}
