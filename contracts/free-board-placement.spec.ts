import { describe, expect, it } from "vitest";
import { NOTE_HEIGHT, NOTE_WIDTH } from "./board";
import {
  FREE_BOARD_COLUMNS,
  FREE_BOARD_GAP,
  FREE_BOARD_ORIGIN,
  placeFreeBoardNote,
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
