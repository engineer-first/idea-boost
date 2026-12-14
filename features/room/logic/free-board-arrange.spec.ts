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

  it("背の高い欄は、上に入りきる余白を広げて決め、入らなければ下に出す", () => {
    const selected = [{ x: 300, y: 300 }];
    expect(selectionActionsAnchor(selected, camera).placement).toBe("above");
    expect(selectionActionsAnchor(selected, camera, undefined, 400)).toEqual({
      left: 300,
      top: 300 + NOTE_HEIGHT,
      placement: "below",
    });
  });

  describe("ほかの付箋の本文を隠さない", () => {
    // 操作の列と、開いた枝の先に書く欄を合わせた大きさ（画面の px）。
    const size = { width: 300, height: 100 };
    const selected = { x: 300, y: 400 };
    const above = { x: 300, y: 400 - NOTE_HEIGHT - FREE_BOARD_GAP };
    const below = { x: 300, y: 400 + NOTE_HEIGHT + FREE_BOARD_GAP };

    it("すぐ上に付箋があれば、選んだ付箋の下に出す", () => {
      expect(
        selectionActionsAnchor([selected], camera, { others: [above], size }),
      ).toEqual({ left: 300, top: 400 + NOTE_HEIGHT, placement: "below" });
    });

    it("拡大していても、画面の上で重なるかで決める", () => {
      expect(
        selectionActionsAnchor(
          [selected],
          { x: 10, y: 20, zoom: 0.5 },
          { others: [{ x: 300, y: 400 - NOTE_HEIGHT - 80 }], size },
        ),
      ).toEqual({
        left: 10 + 300 * 0.5,
        top: 20 + (400 + NOTE_HEIGHT) * 0.5,
        placement: "below",
      });
    });

    it("上の付箋が横に外れていれば、いつもどおり上に出す", () => {
      expect(
        selectionActionsAnchor([selected], camera, {
          others: [{ x: 300 + size.width + 10, y: above.y }],
          size,
        }),
      ).toEqual({ left: 300, top: 400, placement: "above" });
    });

    it("狭い画面で左へ寄せた位置で、上の付箋に重なるかを決める", () => {
      expect(
        selectionActionsAnchor([{ x: 312, y: 414 }], camera, {
          others: [{ x: 40, y: 240 }],
          size,
          availableWidth: 374,
        }),
      ).toEqual({ left: 312, top: 414 + NOTE_HEIGHT, placement: "below" });
    });

    it("下に出すと画面の下からはみ出すなら、いつもどおり上に出す", () => {
      expect(
        selectionActionsAnchor([selected], camera, {
          others: [above],
          size,
          availableHeight: 400 + NOTE_HEIGHT + 8 + size.height - 1,
        }),
      ).toEqual({ left: 300, top: 400, placement: "above" });
    });

    it("長い文で背の高い上の付箋も、その高さで重なりを見る", () => {
      expect(
        selectionActionsAnchor([selected], camera, {
          others: [{ x: 300, y: 400 - 260 - 24, height: 260 }],
          size,
        }),
      ).toEqual({ left: 300, top: 400 + NOTE_HEIGHT, placement: "below" });
    });

    it("背の高い選んだ付箋は、その下端の下に出す", () => {
      expect(
        selectionActionsAnchor([{ ...selected, height: 240 }], camera, {
          others: [above],
          size,
        }),
      ).toEqual({ left: 300, top: 400 + 240, placement: "below" });
    });

    it("左上の細い付箋が横に外れていれば、いつもどおり上に出す", () => {
      expect(
        selectionActionsAnchor([selected], camera, {
          others: [{ x: 300 - 190, y: above.y, width: 180 }],
          size,
        }),
      ).toEqual({ left: 300, top: 400, placement: "above" });
    });

    it("上も下も付箋があれば、いつもどおり上に出す", () => {
      expect(
        selectionActionsAnchor([selected], camera, {
          others: [above, below],
          size,
        }),
      ).toEqual({ left: 300, top: 400, placement: "above" });
    });
  });
});
