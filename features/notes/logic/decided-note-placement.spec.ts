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
    const frame = { x: -16, y: -16, width: 232, height: 302 };
    const label = groupNameLabelRect(frame);
    expect(hitsAny(longNote, DEFAULT_DECIDED_NOTE_PLACEMENT, [label])).toBe(
      true,
    );

    const placement = chooseDecidedNotePlacement(longNote, [label]);

    expect(hitsAny(longNote, placement, [label])).toBe(false);
  });

  it("どの置き方でも重なるときは、重なる面積が最も小さい置き方を選ぶ", () => {
    const covering = { x: -100, y: -100, width: 400, height: 470 };
    expect(chooseDecidedNotePlacement(longNote, [covering])).toEqual(
      DEFAULT_DECIDED_NOTE_PLACEMENT,
    );
  });
});

describe("groupNameLabelRect", () => {
  it("枠の左から 12px、上の外側に、最大 192px 幅の1行分の名前の欄を返す", () => {
    expect(
      groupNameLabelRect({ x: 100, y: 200, width: 500, height: 300 }),
    ).toEqual({ x: 112, y: 166, width: 192, height: 34 });
  });

  it("狭い枠では、左右 12px ずつを除いた幅にする", () => {
    expect(
      groupNameLabelRect({ x: 0, y: 0, width: 100, height: 100 }).width,
    ).toBe(76);
  });
});
