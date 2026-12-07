// フリーボードで選んだ付箋を、重ならないように 1 列か 1 段に並べ直す。
import { describe, expect, it } from "vitest";
import { NOTE_HEIGHT, NOTE_WIDTH } from "@/contracts/board";
import { FREE_BOARD_GAP } from "@/contracts/free-board-placement";
import { arrangeNotes, selectionActionsAnchor } from "./free-board-arrange";

const notes = [
  { id: "c", x: 900, y: 420 },
  { id: "a", x: 300, y: 500 },
  { id: "b", x: 640, y: 380 },
];

describe("選んだ付箋を並べる", () => {
  it("横に並べると、左にあった順に、いちばん上の高さで間を空けて並ぶ", () => {
    expect(arrangeNotes(notes, "row")).toEqual([
      { id: "a", x: 300, y: 380 },
      { id: "b", x: 300 + NOTE_WIDTH + FREE_BOARD_GAP, y: 380 },
      { id: "c", x: 300 + 2 * (NOTE_WIDTH + FREE_BOARD_GAP), y: 380 },
    ]);
  });

  it("縦に並べると、上にあった順に、いちばん左の位置で間を空けて並ぶ", () => {
    expect(arrangeNotes(notes, "column")).toEqual([
      { id: "b", x: 300, y: 380 },
      { id: "c", x: 300, y: 380 + NOTE_HEIGHT + FREE_BOARD_GAP },
      { id: "a", x: 300, y: 380 + 2 * (NOTE_HEIGHT + FREE_BOARD_GAP) },
    ]);
  });

  it("すでに並んでいる付箋は動かさない", () => {
    const placed = arrangeNotes(notes, "row");
    expect(
      arrangeNotes(placed, "row").filter((next) => {
        const before = placed.find((note) => note.id === next.id);
        return before?.x !== next.x || before?.y !== next.y;
      }),
    ).toEqual([]);
  });
});

describe("選んだ付箋の操作を出す場所", () => {
  const camera = { x: 0, y: 0, zoom: 1 };
  it("選んだ付箋のいちばん上・左端のすぐ上に出す", () => {
    expect(
      selectionActionsAnchor(
        [
          { x: 300, y: 400 },
          { x: 500, y: 600 },
        ],
        camera,
      ),
    ).toEqual({ left: 300, top: 400, placement: "above" });
  });

  it("上に入りきらなければ選んだ付箋の下に出し、左は画面の外に出さない", () => {
    expect(
      selectionActionsAnchor(
        [
          { x: -50, y: 20 },
          { x: 100, y: 60 },
        ],
        camera,
      ),
    ).toEqual({ left: 8, top: 60 + NOTE_HEIGHT, placement: "below" });
  });
});
