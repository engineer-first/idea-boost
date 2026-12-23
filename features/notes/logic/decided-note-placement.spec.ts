import { describe, expect, it } from "vitest";
import {
  type BoardRect,
  chooseDecidedNotePlacement,
  DEFAULT_DECIDED_NOTE_PLACEMENT,
  decidedNoteFootprint,
  groupNameLabelRect,
} from "./decided-note-placement";

function overlaps(a: BoardRect, b: BoardRect): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

function hitsAny(
  note: BoardRect,
  placement: ReturnType<typeof chooseDecidedNotePlacement>,
  obstacles: BoardRect[],
): boolean {
  return decidedNoteFootprint(note, placement).some((part) =>
    obstacles.some((obstacle) => overlaps(part, obstacle)),
  );
}

describe("chooseDecidedNotePlacement", () => {
  const shortNote = { x: 0, y: 0, width: 200, height: 150 };
  const longNote = { x: 0, y: 0, width: 200, height: 270 };

  it("周りに何も無い短い付箋は、中心から広げて右上にはんこを押す", () => {
    expect(chooseDecidedNotePlacement(shortNote, [])).toEqual(
      DEFAULT_DECIDED_NOTE_PLACEMENT,
    );
  });

  it("80px 離れた右隣の付箋があっても、短い付箋は中心から広げて右上にはんこを押す", () => {
    const neighbor = { x: 280, y: 0, width: 200, height: 150 };
    expect(chooseDecidedNotePlacement(shortNote, [neighbor])).toEqual(
      DEFAULT_DECIDED_NOTE_PLACEMENT,
    );
  });

  it("2-4：長い付箋の右 12px に除外済みの付箋があると、採用の付箋（緑の枠まで）もはんこも右隣に重ならない", () => {
    const neighbor = { x: 212, y: 0, width: 200, height: 270 };
    expect(hitsAny(longNote, DEFAULT_DECIDED_NOTE_PLACEMENT, [neighbor])).toBe(
      true,
    );

    const placement = chooseDecidedNotePlacement(longNote, [neighbor]);

    expect(hitsAny(longNote, placement, [neighbor])).toBe(false);
  });

  it("1-5：除外で1枚だけの枠に分かれた長い付箋は、はんこが枠のグループ名に重ならない", () => {
    const frame = {
      x: -16,
      y: -16,
      width: 232,
      height: 302,
      name: "学び合う相手を探しやすくする",
    };
    const label = groupNameLabelRect(frame);
    expect(hitsAny(longNote, DEFAULT_DECIDED_NOTE_PLACEMENT, [label])).toBe(
      true,
    );

    const placement = chooseDecidedNotePlacement(longNote, [label]);

    expect(hitsAny(longNote, placement, [label])).toBe(false);
  });

  it("1-5：20px おきに並ぶグループの左上の付箋でも、はんこがグループ名に重ならない", () => {
    const label = groupNameLabelRect({
      x: -16,
      y: -16,
      width: 452,
      height: 362,
      name: "学び合う相手探し",
    });
    const neighbors = [
      { x: 220, y: 0, width: 200, height: 150 },
      { x: 0, y: 180, width: 200, height: 150 },
      { x: 220, y: 180, width: 200, height: 150 },
    ];

    const placement = chooseDecidedNotePlacement(shortNote, neighbors, [label]);

    // 名前の下の余白 (4px) に紙の縁が触れるのはよい。字には何も掛からない。
    const nameText = { ...label, height: label.height - 4 };
    expect(hitsAny(shortNote, placement, [nameText])).toBe(false);
    expect(placement.stampCorner).toBe("top-right");
  });

  it.each(["課題", "学び合う相手探し", "学び合う相手を探しやすくする"])(
    "1-5：長い付箋を 2 列 2 行にすき間なく並べたグループの左上でも、はんこが名前「%s」の字に重ならない",
    (name) => {
      const label = groupNameLabelRect({
        x: -16,
        y: -16,
        width: 444,
        height: 584,
        name,
      });
      const neighbors = [
        { x: 212, y: 0, width: 200, height: 270 },
        { x: 0, y: 282, width: 200, height: 270 },
      ];

      const placement = chooseDecidedNotePlacement(longNote, neighbors, [
        label,
      ]);

      // 欄から、左右の余白（8px）・錠の印の分（20px）・上下の余白（2px）を除いた、字のある所。
      const nameText = {
        x: label.x + 8,
        y: label.y + 2,
        width: label.width - 36,
        height: label.height - 4,
      };
      expect(hitsAny(longNote, placement, [nameText])).toBe(false);
    },
  );

  it("どの置き方でも重なるときは、重なる面積が最も小さい置き方を選ぶ", () => {
    const covering = { x: -100, y: -100, width: 400, height: 470 };
    expect(chooseDecidedNotePlacement(longNote, [covering])).toEqual(
      DEFAULT_DECIDED_NOTE_PLACEMENT,
    );
  });
});

describe("groupNameLabelRect", () => {
  const frame = { x: 100, y: 200, width: 500, height: 300 };

  it("枠の左から 4px、上の外側に、名前の長さに合わせた1行分の欄を返す", () => {
    // 全角 5 文字（18px）＋左右の余白 16px＋錠の印の分 20px。
    expect(groupNameLabelRect({ ...frame, name: "課題グルー" })).toEqual({
      x: 104,
      y: 168,
      width: 126,
      height: 32,
    });
  });

  it("192px を超える名前も、枠の幅まで伸びた欄にする", () => {
    expect(groupNameLabelRect({ ...frame, name: "あ".repeat(20) }).width).toBe(
      396,
    );
  });

  it("枠に1行で入らない名前は、左右 4px ずつを除いた幅の2行にする", () => {
    expect(groupNameLabelRect({ ...frame, name: "あ".repeat(50) })).toEqual({
      x: 104,
      y: 140,
      width: 492,
      height: 60,
    });
  });
});
