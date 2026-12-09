import { describe, expect, it } from "vitest";
import { CANVAS_COORDINATE_LIMIT, NOTE_HEIGHT, NOTE_WIDTH } from "./board";
import {
  FREE_BOARD_COLUMNS,
  FREE_BOARD_GAP,
  FREE_BOARD_ORIGIN,
  placeFreeBoardNote,
  placeFreeBoardNoteInArea,
  placeFreeBoardNoteNear,
} from "./free-board-placement";

const overlaps = (
  a: { x: number; y: number },
  b: { x: number; y: number; height?: number },
) =>
  a.x < b.x + NOTE_WIDTH &&
  b.x < a.x + NOTE_WIDTH &&
  a.y < b.y + (b.height ?? NOTE_HEIGHT) &&
  b.y < a.y + NOTE_HEIGHT;

describe("フリーボードで書いた付箋の置き場所", () => {
  it("板が空なら左上の決まった位置に置く", () => {
    expect(placeFreeBoardNote([])).toEqual(FREE_BOARD_ORIGIN);
  });

  it("書いた順に左から右へ並べ、列が埋まったら次の行へ進む", () => {
    const placed: { x: number; y: number }[] = [];
    for (let i = 0; i < FREE_BOARD_COLUMNS + 1; i++)
      placed.push(placeFreeBoardNote(placed));
    expect(placed[1]).toEqual({
      x: FREE_BOARD_ORIGIN.x + NOTE_WIDTH + FREE_BOARD_GAP,
      y: FREE_BOARD_ORIGIN.y,
    });
    expect(placed[FREE_BOARD_COLUMNS]).toEqual({
      x: FREE_BOARD_ORIGIN.x,
      y: FREE_BOARD_ORIGIN.y + NOTE_HEIGHT + FREE_BOARD_GAP,
    });
  });

  it("人が動かした付箋や長い付箋と重なる場所は飛ばす", () => {
    const existing = [
      { x: FREE_BOARD_ORIGIN.x + 10, y: FREE_BOARD_ORIGIN.y + 10 },
      {
        x: FREE_BOARD_ORIGIN.x + NOTE_WIDTH + FREE_BOARD_GAP,
        y: FREE_BOARD_ORIGIN.y,
        height: NOTE_HEIGHT * 3,
      },
    ];
    const next = placeFreeBoardNote(existing);
    for (const note of existing) expect(overlaps(next, note)).toBe(false);
  });
});

describe("フリーボードで複製した付箋の置き場所", () => {
  const source = { x: 1000, y: 600 };
  const pitchX = NOTE_WIDTH + FREE_BOARD_GAP;
  const pitchY = NOTE_HEIGHT + FREE_BOARD_GAP;

  it("元の付箋のすぐ右に置く", () => {
    expect(placeFreeBoardNoteNear(source, [source])).toEqual({
      x: source.x + pitchX,
      y: source.y,
    });
  });

  it("右がふさがっていれば下、下もふさがっていれば左、上の順に空いた所へ置く", () => {
    const right = { x: source.x + pitchX, y: source.y };
    const below = { x: source.x, y: source.y + pitchY };
    const left = { x: source.x - pitchX, y: source.y };
    expect(placeFreeBoardNoteNear(source, [source, right])).toEqual(below);
    expect(placeFreeBoardNoteNear(source, [source, right, below])).toEqual(
      left,
    );
    expect(
      placeFreeBoardNoteNear(source, [source, right, below, left]),
    ).toEqual({ x: source.x, y: source.y - pitchY });
  });

  it("まわりが全部ふさがっていれば、ふだんの置き場所の決め方で置く", () => {
    const around = [
      source,
      { x: source.x + pitchX, y: source.y },
      { x: source.x, y: source.y + pitchY },
      { x: source.x - pitchX, y: source.y },
      { x: source.x, y: source.y - pitchY },
    ];
    expect(placeFreeBoardNoteNear(source, around)).toEqual(
      placeFreeBoardNote(around),
    );
  });
});

// 決まった並びの乱数。テストで同じ置き場所を再現する。
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

describe("見えている所の、空いた所へ散らして置く", () => {
  const area = { x: 1000, y: 500, width: 1200, height: 600 };
  const inside = (point: { x: number; y: number }) =>
    point.x >= area.x &&
    point.y >= area.y &&
    point.x + NOTE_WIDTH <= area.x + area.width &&
    point.y + NOTE_HEIGHT <= area.y + area.height;

  it("見えている所からはみ出さず、書くたびに違う所へ置く", () => {
    const random = seeded(1);
    const placed: { x: number; y: number }[] = [];
    for (let i = 0; i < 6; i++)
      placed.push(placeFreeBoardNoteInArea(placed, area, { random }));
    for (const point of placed) expect(inside(point)).toBe(true);
    // 左上から順に並べず、ばらける（同じ行にそろわない）。
    expect(new Set(placed.map((point) => point.y)).size).toBeGreaterThan(1);
  });

  it("置いてある付箋と重ならない", () => {
    const random = seeded(2);
    const placed: { x: number; y: number }[] = [];
    for (let i = 0; i < 8; i++) {
      const next = placeFreeBoardNoteInArea(placed, area, { random });
      for (const note of placed) expect(overlaps(next, note)).toBe(false);
      placed.push(next);
    }
  });

  it("空いた所があれば、手描きの線とも重ならない", () => {
    const random = seeded(3);
    // 左半分を線がふさいでいる。
    const strokes = [
      { x: area.x, y: area.y, width: area.width / 2, height: area.height },
    ];
    for (let i = 0; i < 5; i++) {
      const next = placeFreeBoardNoteInArea([], area, { random, strokes });
      expect(next.x).toBeGreaterThanOrEqual(area.x + area.width / 2);
    }
  });

  it("見えている所が埋まっていても、見えている所の中に置く", () => {
    const random = seeded(4);
    const full: { x: number; y: number }[] = [];
    for (let x = area.x; x < area.x + area.width; x += NOTE_WIDTH)
      for (let y = area.y; y < area.y + area.height; y += NOTE_HEIGHT)
        full.push({ x, y });
    expect(inside(placeFreeBoardNoteInArea(full, area, { random }))).toBe(true);
  });

  it("付箋より狭い所しか見えていなければ、見えている所の左上にそろえる", () => {
    const small = { x: 10, y: 20, width: 100, height: 80 };
    expect(placeFreeBoardNoteInArea([], small, { random: seeded(5) })).toEqual({
      x: 10,
      y: 20,
    });
  });
});

describe("板の端の近くでも、板の座標の範囲に置く", () => {
  it("見えている所が板の端を越えていても、付箋が端からはみ出さない", () => {
    const area = { x: 999_500, y: -1_000_200, width: 1000, height: 600 };
    for (let seed = 1; seed < 6; seed++) {
      const next = placeFreeBoardNoteInArea([], area, { random: seeded(seed) });
      expect(next.x + NOTE_WIDTH).toBeLessThanOrEqual(CANVAS_COORDINATE_LIMIT);
      expect(next.y).toBeGreaterThanOrEqual(-CANVAS_COORDINATE_LIMIT);
    }
  });
});

describe("長い本文の付箋", () => {
  it("本文の高さで見えている所に収める", () => {
    const area = { x: 0, y: 0, width: 800, height: 500 };
    for (let seed = 1; seed < 8; seed++) {
      const next = placeFreeBoardNoteInArea([], area, {
        random: seeded(seed),
        height: 420,
      });
      expect(next.y + 420).toBeLessThanOrEqual(area.height);
    }
  });
});

describe("散らし方", () => {
  it("見えている所の真ん中寄りに多く置き、端に貼り付きにくい", () => {
    const area = { x: 0, y: 0, width: 1600, height: 900 };
    const random = seeded(7);
    let nearEdge = 0;
    const tries = 200;
    for (let i = 0; i < tries; i++) {
      const point = placeFreeBoardNoteInArea([], area, { random });
      const centerX = point.x + NOTE_WIDTH / 2;
      const centerY = point.y + NOTE_HEIGHT / 2;
      if (
        centerX < area.width * 0.2 ||
        centerX > area.width * 0.8 ||
        centerY < area.height * 0.2 ||
        centerY > area.height * 0.8
      )
        nearEdge += 1;
    }
    // 一様に散らすと半分近くが端の帯に入る。真ん中寄りなら 3 割を切る。
    expect(nearEdge / tries).toBeLessThan(0.3);
  });

  it("真ん中が埋まっていても、端の空きを見つけて重ならずに置く", () => {
    const area = { x: 0, y: 0, width: 1600, height: 900 };
    // 左上の角（600×450）だけを空け、ほかを付箋でふさぐ。
    const center: { x: number; y: number }[] = [];
    for (let x = 0; x < 1600; x += NOTE_WIDTH)
      for (let y = 0; y < 900; y += NOTE_HEIGHT)
        if (x >= 600 || y >= 450) center.push({ x, y });
    const next = placeFreeBoardNoteInArea(center, area, { random: seeded(9) });
    for (const note of center) expect(overlaps(next, note)).toBe(false);
  });
});
