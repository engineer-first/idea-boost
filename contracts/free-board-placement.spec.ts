import { describe, expect, it } from "vitest";
import { NOTE_HEIGHT, NOTE_WIDTH } from "./board";
import {
  FREE_BOARD_COLUMNS,
  FREE_BOARD_GAP,
  FREE_BOARD_ORIGIN,
  placeFreeBoardNote,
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
