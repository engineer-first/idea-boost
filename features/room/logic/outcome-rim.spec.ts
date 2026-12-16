import { describe, expect, it } from "vitest";
import { BOARD_AREA_PADDING } from "./board-minimap";
import {
  areaFitBounds,
  NEXT_PATH_GAP,
  NEXT_PATH_HEIGHT,
  NEXT_PATH_OFFSET,
  NEXT_PATH_WIDTH,
  nextPathTags,
  outcomeRimBounds,
} from "./outcome-rim";

describe("outcomeRimBounds", () => {
  it("成果の物の広がりを、地図の区画と同じだけ広げた範囲にする", () => {
    expect(
      outcomeRimBounds([
        { x: 0, y: 0, width: 100, height: 100 },
        { x: 200, y: 300, width: 100, height: 50 },
      ]),
    ).toEqual({
      x: -BOARD_AREA_PADDING,
      y: -BOARD_AREA_PADDING,
      width: 300 + BOARD_AREA_PADDING * 2,
      height: 350 + BOARD_AREA_PADDING * 2,
    });
  });

  it("成果の物が無ければ台紙を敷かない", () => {
    expect(outcomeRimBounds([])).toBeNull();
  });
});

describe("nextPathTags", () => {
  const rim = { x: 0, y: 0, width: 800, height: 500 };

  it("台紙の右に、持って帰る・モックアップ・PRD の順で縦に並べる", () => {
    const tags = nextPathTags(rim);
    expect(tags.map((tag) => tag.key)).toEqual(["take", "mockup", "prd"]);
    expect(tags[0]?.bounds).toEqual({
      x: 800 + NEXT_PATH_OFFSET,
      y: 0,
      width: NEXT_PATH_WIDTH,
      height: NEXT_PATH_HEIGHT,
    });
    expect(tags[2]?.bounds.y).toBe((NEXT_PATH_HEIGHT + NEXT_PATH_GAP) * 2);
  });

  // 使い始めた後も、もう 1 つ画面を考える・PRD へ戻る入口として 3 つとも残す（メンバーの指摘、12/15）。
  it("使い始めた道の札も消さず、3 つとも残す", () => {
    expect(nextPathTags(rim).map((tag) => tag.key)).toEqual([
      "take",
      "mockup",
      "prd",
    ]);
  });

  it("台紙の右に物が置かれていたら、札の列を台紙の左へ移して隠さない", () => {
    const screens = [{ x: 820, y: 0, width: 400, height: 800 }];
    const tags = nextPathTags(rim, screens);
    expect(tags.map((tag) => tag.key)).toEqual(["take", "mockup", "prd"]);
    expect(tags[0]?.bounds.x).toBe(-NEXT_PATH_OFFSET - NEXT_PATH_WIDTH);
    expect(tags[0]?.bounds.y).toBe(0);
  });

  it("左右どちらもふさがっていたら、台紙の下に横に並べる", () => {
    const tags = nextPathTags(rim, [
      { x: 820, y: 0, width: 400, height: 800 },
      { x: -700, y: 0, width: 600, height: 800 },
    ]);
    expect(tags.map((tag) => tag.bounds.y)).toEqual([
      500 + NEXT_PATH_OFFSET,
      500 + NEXT_PATH_OFFSET,
      500 + NEXT_PATH_OFFSET,
    ]);
    expect(tags[1]?.bounds.x).toBe(NEXT_PATH_WIDTH + NEXT_PATH_GAP);
  });
});

describe("areaFitBounds", () => {
  const tags = nextPathTags({ x: 0, y: 0, width: 800, height: 600 });
  it("区画のすぐ左に次の道の札があれば、札も含めて寄せる（札を画面の端で半分に切らない）", () => {
    const area = { x: 1200, y: 0, width: 900, height: 700 };
    expect(areaFitBounds(area, tags)).toEqual({
      x: 800 + NEXT_PATH_OFFSET,
      y: 0,
      width: 1200 + 900 - (800 + NEXT_PATH_OFFSET),
      height: 700,
    });
  });
  it("札から離れた区画や、札が無いときは、区画だけに寄せる", () => {
    const far = { x: 4000, y: 0, width: 900, height: 700 };
    expect(areaFitBounds(far, tags)).toEqual(far);
    const below = { x: 1200, y: 2000, width: 900, height: 700 };
    expect(areaFitBounds(below, tags)).toEqual(below);
    const area = { x: 1200, y: 0, width: 900, height: 700 };
    expect(areaFitBounds(area, [])).toEqual(area);
  });
});
