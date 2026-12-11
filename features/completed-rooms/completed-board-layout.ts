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
/** 2 軸マップの空きの詰め方。 */
export type MapPacking = "wide" | "narrow";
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
// 軸の交わる所から、少なくとも見せる広さ。詰めた盤面は付箋に合わせて狭める。
const AXIS_REACH = 240;
const COMPACT_AXIS_REACH = 160;
// 2 軸マップの空きを詰めるとき、隣の付箋・軸との間に残す隙間。
const COMPACT_GAP = 16;
// 重ならない付箋どうしでも、横・縦の並び順が分かるようにずらす幅。
const ORDER_STEP = 24;
// これより近い距離は、同じ位置とみなす。
const TIE = 0.5;
// 軸の名前を置く余白。縦軸は上端、横軸は右端に取り、付箋と重ねない。
const Y_LABEL_SPACE = 48;
const X_LABEL_SPACE = 200;

/**
 * 見返す場面の付箋とグループを、盤面の座標へ置く。
 * 板の描き方は書いた場所のまま、2 軸マップは割合の座標をマップの広さへ写す。
 */
export function layoutCompletedBoard(
  board: CompletedBoard,
  {
    compact = "wide",
  }: {
    /**
     * 2 軸マップの付箋どうしの空きを詰めて、付箋を大きく見せる。
     * どの象限にあるかと、横・縦の並び順は変えない。帯の小さな絵は詰めずに描く（false）。
     * wide は横に付箋の幅ずつ並べて縦で詰め、横に長い盤面にする。
     * narrow は横も、記録で縦に重なる付箋どうしだけ離し、付箋が多いときに幅を狭める。
     */
    compact?: false | MapPacking;
  } = {},
): CompletedBoardLayout {
  // 旧サーバーは描き方を送らないので、アイデアのフェーズを 2 軸マップとして読む。
  const map = board.layout ? board.layout === "map" : board.phase === 3;
  const dimensions = getIdeaMapDimensions(board.ideaMapSizeLevel);
  const adopted = new Set(board.decisions.map((d) => d.noteId));
  const placed = [...board.notes]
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
  const centerX = dimensions.width / 2;
  const centerY = dimensions.height / 2;
  const notes =
    map && compact ? compactMap(placed, centerX, centerY, compact) : placed;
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
  const reach = compact ? COMPACT_AXIS_REACH : AXIS_REACH;
  const lefts = [
    ...notes.map((n) => n.x),
    ...groups.map((g) => g.x),
    ...(map ? [centerX - reach] : []),
  ];
  const tops = [
    ...notes.map((n) => n.y),
    ...groups.map((g) => g.y),
    ...(map ? [centerY - reach] : []),
  ];
  const rights = [
    ...notes.map((n) => n.x + NOTE_WIDTH),
    ...groups.map((g) => g.x + g.width),
    ...(map ? [centerX + reach] : []),
  ];
  const bottoms = [
    ...notes.map((n) => n.y + n.height),
    ...groups.map((g) => g.y + g.height),
    ...(map ? [centerY + reach] : []),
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

/**
 * 2 軸マップの付箋を、軸からの向きと並び順を保ったまま軸の側へ寄せる。
 * 横に寄せてから縦に寄せる。重なりうる付箋どうしは本文が隠れないだけ離し、
 * 縦で重ならない付箋どうしは並び順が分かるだけずらす。もともと近い付箋は動かさない。
 */
function compactMap(
  notes: readonly PlacedCompletedNote[],
  centerX: number,
  centerY: number,
  packing: MapPacking,
): PlacedCompletedNote[] {
  // グループの付箋は、枠と名前の分だけ大きいものとして寄せる。
  const padX = (i: number) => (notes[i].groups.length ? GROUP_PADDING : 0);
  const padY = (i: number) => (notes[i].groups.length ? GROUP_LABEL_SPACE : 0);
  // 相手が入っていないグループは、そのグループ全体（枠）の範囲で比べ、相手を枠の中へ入れない。
  const span = (
    i: number,
    other: number,
    range: (index: number) => readonly [number, number],
  ): readonly [number, number] => {
    const outside = notes[i].groups.filter(
      (g) => !notes[other].groups.includes(g),
    );
    const ranges = notes.flatMap((n, j) =>
      j === i || n.groups.some((g) => outside.includes(g)) ? [range(j)] : [],
    );
    return [
      Math.min(...ranges.map((r) => r[0])),
      Math.max(...ranges.map((r) => r[1])),
    ];
  };
  const collideBy =
    (range: (index: number) => readonly [number, number]) =>
    (a: number, b: number) =>
      overlaps(span(a, b, range), span(b, a, range));
  // wide は横に長い盤面向けに、横は付箋の幅ずつ並べ、縦で詰める。
  // narrow は横も、記録で縦に重なる付箋どうしだけ離す（縦に寄せるときに離すので重ならない）。
  // 縦軸をまたぐ付箋は、どちらでも記録で縦に重なるときだけよける。
  const yRange = (i: number) =>
    [notes[i].y - padY(i), notes[i].y + notes[i].height + padY(i)] as const;
  const xs = compactAxis(
    notes.map((n, i) => ({
      center: n.x + NOTE_WIDTH / 2,
      size: NOTE_WIDTH + padX(i) * 2,
    })),
    centerX,
    packing === "wide" ? () => true : collideBy(yRange),
    collideBy(yRange),
  );
  const xRange = (i: number) =>
    [
      xs[i] - NOTE_WIDTH / 2 - padX(i),
      xs[i] + NOTE_WIDTH / 2 + padX(i),
    ] as const;
  const ys = compactAxis(
    notes.map((n, i) => ({
      center: n.y + n.height / 2,
      size: n.height + padY(i) * 2,
    })),
    centerY,
    collideBy(xRange),
    collideBy(xRange),
  );
  return notes.map((n, i) => ({
    ...n,
    x: xs[i] - NOTE_WIDTH / 2,
    y: ys[i] - n.height / 2,
  }));
}

/** 1 つの軸で、付箋の中心を軸の側へ寄せた位置。 */
function compactAxis(
  items: readonly { center: number; size: number }[],
  axis: number,
  /** もう一方の軸で重なる（寄せると本文が隠れうる）、同じ側の付箋どうしか。 */
  collide: (a: number, b: number) => boolean,
  /** 軸をまたいでこちらへ出ている付箋 b を、a がよけるか。 */
  collideCrossing: (a: number, b: number) => boolean,
): number[] {
  const result = items.map((item) => item.center);
  for (const sign of [1, -1]) {
    const all = items.map((item, index) => ({
      index,
      distance: (item.center - axis) * sign,
      half: item.size / 2,
      compacted: (item.center - axis) * sign,
    }));
    const side = all
      .filter((item) => item.distance > 0)
      .sort((a, b) => a.distance - b.distance);
    // 軸の上や反対側から、軸をまたいで（または隙間より近くまで）こちらへ出ている付箋。
    // 軸の近くの付箋は寄せても動かないので、その位置のまま、こちらの付箋をよけさせる。
    const crossing = all.filter(
      (item) => item.distance <= 0 && item.half + item.distance > -COMPACT_GAP,
    );
    // 軸から同じ距離の付箋は、同じだけ寄せて並びを崩さない。
    const done: typeof side = [...crossing];
    for (let start = 0; start < side.length; ) {
      let end = start + 1;
      while (
        end < side.length &&
        side[end].distance - side[start].distance < TIE
      )
        end += 1;
      const tied = side.slice(start, end);
      const previous = done.at(-1);
      // 軸をまたぐ付箋は、並び順のずらしには数えない。
      let compacted = 0;
      for (const item of tied) {
        // 軸の線と重ねない。
        compacted = Math.max(
          compacted,
          Math.min(item.distance, item.half + COMPACT_GAP),
        );
        if (previous && previous.distance > 0)
          compacted = Math.max(
            compacted,
            previous.compacted +
              Math.min(item.distance - previous.distance, ORDER_STEP),
          );
        for (const other of done) {
          const hits =
            other.distance > 0
              ? collide(item.index, other.index)
              : collideCrossing(item.index, other.index);
          if (!hits) continue;
          compacted = Math.max(
            compacted,
            other.compacted +
              Math.min(
                item.distance - other.distance,
                other.half + item.half + COMPACT_GAP,
              ),
          );
        }
      }
      for (const item of tied) {
        item.compacted = compacted;
        result[item.index] = axis + compacted * sign;
        done.push(item);
      }
      start = end;
    }
  }
  return result;
}

function overlaps(
  a: readonly [number, number],
  b: readonly [number, number],
): boolean {
  return a[0] < b[1] + COMPACT_GAP && b[0] < a[1] + COMPACT_GAP;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
