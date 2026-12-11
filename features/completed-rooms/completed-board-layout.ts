import {
  getIdeaMapDimensions,
  getNoteHeight,
  NOTE_WIDTH,
} from "@/contracts/board";
import type { CompletedBoard } from "@/contracts/completed-rooms";

type CompletedNote = CompletedBoard["notes"][number];
export type PlacedCompletedNote = {
  note: CompletedNote;
  x: number;
  y: number;
  height: number;
  adopted: boolean;
  groups: readonly string[];
};
export type PlacedCompletedGroup = {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
};
export type CompletedBoardLayout = {
  map: boolean;
  /** 2 軸マップの広さ。板の描き方では null。 */
  mapSize: { width: number; height: number } | null;
  notes: readonly PlacedCompletedNote[];
  groups: readonly PlacedCompletedGroup[];
  /** 付箋・グループ・軸を囲む、盤面の座標の範囲。 */
  bounds: { left: number; top: number; width: number; height: number };
  /** 2 軸の線を引く範囲と、軸の名前を置く所（付箋と重ならない余白）。 */
  axes: {
    lineLeft: number;
    lineRight: number;
    lineTop: number;
    lineBottom: number;
    yLabel: { x: number; y: number };
    xLabel: { x: number; y: number };
  } | null;
};

const MARGIN = 40;
const GROUP_PADDING = 15;
const GROUP_LABEL_SPACE = 30;
// 軸の交わる所から、少なくとも見せる広さ。
const AXIS_REACH = 240;
// 軸の名前を置く余白。縦軸は上端、横軸は右端に取り、付箋と重ねない。
const Y_LABEL_SPACE = 48;
const X_LABEL_SPACE = 200;

/**
 * 見返す場面の付箋とグループを、盤面の座標へ置く。
 * 板の描き方は書いた場所のまま、2 軸マップは割合の座標をマップの広さへ写す。
 */
export function layoutCompletedBoard(
  board: CompletedBoard,
): CompletedBoardLayout {
  // 旧サーバーは描き方を送らないので、アイデアのフェーズを 2 軸マップとして読む。
  const map = board.layout ? board.layout === "map" : board.phase === 3;
  const dimensions = getIdeaMapDimensions(board.ideaMapSizeLevel);
  const adopted = new Set(board.decisions.map((d) => d.noteId));
  const notes = [...board.notes]
    .sort((a, b) => a.stackOrder - b.stackOrder)
    .map((note): PlacedCompletedNote => {
      const height = getNoteHeight(note.content, note.fontSize);
      return {
        note,
        height,
        x: map
          ? clamp(
              (note.x / 100) * dimensions.width - NOTE_WIDTH / 2,
              0,
              dimensions.width - NOTE_WIDTH,
            )
          : note.x,
        y: map
          ? clamp(
              ((100 - note.y) / 100) * dimensions.height - height / 2,
              0,
              dimensions.height - height,
            )
          : note.y,
        adopted: adopted.has(note.id),
        groups: board.groups
          .filter((group) => group.noteIds.includes(note.id))
          .map((group) => group.name),
      };
    });
  const groups = board.groups.flatMap((group): PlacedCompletedGroup[] => {
    const members = notes.filter((n) => group.noteIds.includes(n.note.id));
    if (!members.length) return [];
    const x = Math.min(...members.map((n) => n.x)) - GROUP_PADDING;
    const y = Math.min(...members.map((n) => n.y)) - GROUP_LABEL_SPACE;
    return [
      {
        id: group.id,
        name: group.name,
        x,
        y,
        width:
          Math.max(...members.map((n) => n.x + NOTE_WIDTH)) - x + GROUP_PADDING,
        height:
          Math.max(...members.map((n) => n.y + n.height)) - y + GROUP_PADDING,
      },
    ];
  });
  // 2 軸マップは、付箋と軸の交わる所を囲む範囲に絞り、付箋を大きく見せる。
  const centerX = dimensions.width / 2;
  const centerY = dimensions.height / 2;
  const lefts = [
    ...notes.map((n) => n.x),
    ...groups.map((g) => g.x),
    ...(map ? [centerX - AXIS_REACH] : []),
  ];
  const tops = [
    ...notes.map((n) => n.y),
    ...groups.map((g) => g.y),
    ...(map ? [centerY - AXIS_REACH] : []),
  ];
  const rights = [
    ...notes.map((n) => n.x + NOTE_WIDTH),
    ...groups.map((g) => g.x + g.width),
    ...(map ? [centerX + AXIS_REACH] : []),
  ];
  const bottoms = [
    ...notes.map((n) => n.y + n.height),
    ...groups.map((g) => g.y + g.height),
    ...(map ? [centerY + AXIS_REACH] : []),
  ];
  const lineLeft = (lefts.length ? Math.min(...lefts) : 0) - MARGIN;
  const lineTop = (tops.length ? Math.min(...tops) : 0) - MARGIN;
  const lineRight = (rights.length ? Math.max(...rights) : 0) + MARGIN;
  const bottom = (bottoms.length ? Math.max(...bottoms) : 0) + MARGIN;
  const top = map ? lineTop - Y_LABEL_SPACE : lineTop;
  const right = map ? lineRight + X_LABEL_SPACE : lineRight;
  return {
    map,
    mapSize: map ? dimensions : null,
    notes,
    groups,
    bounds: {
      left: lineLeft,
      top,
      width: right - lineLeft,
      height: bottom - top,
    },
    axes: map
      ? {
          lineLeft,
          lineRight,
          lineTop,
          lineBottom: bottom,
          yLabel: { x: centerX, y: top },
          xLabel: { x: lineRight + 12, y: centerY },
        }
      : null,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
