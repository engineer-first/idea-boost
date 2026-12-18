import { describe, expect, it } from "vitest";
import {
  BOARD_AREA_PADDING,
  boardAreas,
  cameraViewRect,
  minimapFrame,
  minimapLabelFit,
  minimapLabelWidth,
  minimapToWorld,
  worldToMinimap,
} from "./board-minimap";

describe("boardAreas", () => {
  it("区画は、中の物の広がりを少し広げた範囲にし、決まった順で返す", () => {
    const areas = boardAreas({
      prd: [{ x: 1000, y: 0, width: 360, height: 420 }],
      outcome: [
        { x: 0, y: 0, width: 100, height: 100 },
        { x: 200, y: 300, width: 100, height: 50 },
      ],
      mockup: [],
      ai: [{ x: 400, y: 600, width: 280, height: 120 }],
    });
    expect(areas.filter((area) => !area.empty).map((area) => area.key)).toEqual(
      ["outcome", "ai", "prd"],
    );
    expect(areas[0]?.bounds).toEqual({
      x: -BOARD_AREA_PADDING,
      y: -BOARD_AREA_PADDING,
      width: 300 + BOARD_AREA_PADDING * 2,
      height: 350 + BOARD_AREA_PADDING * 2,
    });
  });

  it("板に何も無ければ、区画を出さない", () => {
    expect(boardAreas({ outcome: [], mockup: [], ai: [], prd: [] })).toEqual(
      [],
    );
  });

  it("物が無い区画は、物のある区画の右に、空きの区画として決まった順に並べる", () => {
    const areas = boardAreas({
      outcome: [{ x: 0, y: 0, width: 400, height: 900 }],
      mockup: [],
      ai: [{ x: 600, y: 0, width: 280, height: 120 }],
      prd: [],
    });
    expect(areas.map((area) => [area.key, area.empty])).toEqual([
      ["outcome", false],
      ["mockup", true],
      ["ai", false],
      ["prd", true],
    ]);
    const filledRight = 880 + BOARD_AREA_PADDING;
    const mockup = areas[1]?.bounds;
    const prd = areas[3]?.bounds;
    if (!mockup || !prd) throw new Error("空きの区画がありません");
    // 物のある区画と重ならず、右に順に並ぶ。高さは成果の区画にそろえる。
    expect(mockup.x).toBeGreaterThan(filledRight);
    expect(prd.x).toBeGreaterThan(mockup.x + mockup.width);
    expect(mockup.y).toBe(-BOARD_AREA_PADDING);
    expect(mockup.height).toBe(900 + BOARD_AREA_PADDING * 2);
    expect(prd.width).toBe(mockup.width);
  });
});

describe("boardAreas の空きの区画", () => {
  const outcome = [{ x: 0, y: 0, width: 400, height: 600 }];
  const empty = boardAreas({ outcome, mockup: [], ai: [], prd: [] });
  const slot = (key: string) => {
    const bounds = empty.find((area) => area.key === key)?.bounds;
    if (!bounds) throw new Error(`${key} の区画がありません`);
    return bounds;
  };
  const overlaps = (
    a: { x: number; y: number; width: number; height: number },
    b: { x: number; y: number; width: number; height: number },
  ) =>
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height;

  it("ほかの区画に物を置いても、空きの区画は待っていた所から動かない", () => {
    const prdSlot = slot("prd");
    const areas = boardAreas({
      outcome,
      mockup: [],
      ai: [],
      prd: [
        {
          x: prdSlot.x + BOARD_AREA_PADDING,
          y: prdSlot.y + BOARD_AREA_PADDING,
          width: 360,
          height: 420,
        },
      ],
    });
    expect(areas.find((area) => area.key === "mockup")?.bounds).toEqual(
      slot("mockup"),
    );
    expect(areas.find((area) => area.key === "ai")?.bounds).toEqual(slot("ai"));
  });

  it("人が置いた物が待っている所にかかっても、空きの区画はその物と重ならない所へずれる", () => {
    const mockupSlot = slot("mockup");
    const areas = boardAreas({
      outcome,
      // PRD の札を、モックアップの空きの区画の所に置いた。
      prd: [
        {
          x: mockupSlot.x + 100,
          y: mockupSlot.y + 100,
          width: 360,
          height: 420,
        },
      ],
      mockup: [],
      ai: [],
    });
    for (const a of areas)
      for (const b of areas)
        if (a !== b) expect(overlaps(a.bounds, b.bounds)).toBe(false);
    // 物の無い区画どうしの順は保つ。
    const mockup = areas.find((area) => area.key === "mockup")?.bounds;
    const ai = areas.find((area) => area.key === "ai")?.bounds;
    if (!mockup || !ai) throw new Error("区画がありません");
    expect(mockup.x).toBeLessThan(ai.x);
  });
});

describe("minimapFrame", () => {
  it("板の物すべてを、縦横の比を保って地図の中に収める", () => {
    const frame = minimapFrame(
      [
        { x: 0, y: 0, width: 1000, height: 200 },
        { x: 0, y: 400, width: 100, height: 100 },
      ],
      { width: 200, height: 100 },
    );
    if (!frame) throw new Error("地図がありません");
    const topLeft = worldToMinimap({ x: 0, y: 0 }, frame);
    const bottomRight = worldToMinimap({ x: 1000, y: 500 }, frame);
    expect(topLeft.x).toBeGreaterThanOrEqual(0);
    expect(topLeft.y).toBeGreaterThanOrEqual(0);
    expect(bottomRight.x).toBeLessThanOrEqual(200);
    expect(bottomRight.y).toBeLessThanOrEqual(100);
    // 縦長の範囲なので高さいっぱい（内側の余白を除く）、横は真ん中に寄せる。
    expect(bottomRight.y - topLeft.y).toBeGreaterThan(85);
    expect((topLeft.x + bottomRight.x) / 2).toBeCloseTo(100, 0);
  });

  it("地図の点を板の点に戻せる", () => {
    const frame = minimapFrame([{ x: -300, y: 50, width: 600, height: 600 }], {
      width: 160,
      height: 120,
    });
    if (!frame) throw new Error("地図がありません");
    const world = { x: 120, y: 410 };
    const back = minimapToWorld(worldToMinimap(world, frame), frame);
    expect(back.x).toBeCloseTo(world.x);
    expect(back.y).toBeCloseTo(world.y);
  });

  it("物が無ければ地図を描かない", () => {
    expect(minimapFrame([], { width: 200, height: 100 })).toBeNull();
  });
});

describe("cameraViewRect", () => {
  it("今見えている範囲を板の座標で返す", () => {
    expect(
      cameraViewRect({ x: -200, y: 100, zoom: 2 }, { width: 800, height: 600 }),
    ).toEqual({ x: 100, y: -50, width: 400, height: 300 });
  });
});

describe("minimapLabelFit", () => {
  it("印と名前が両方入る区画では、印と名前を並べて出す", () => {
    expect(minimapLabelFit("PRD", { width: 80, height: 40 })).toBe("both");
  });

  it("名前が区画の中に収まるときだけ文字で出す", () => {
    expect(minimapLabelFit("PRD", { width: 46, height: 40 })).toBe("text");
    expect(minimapLabelFit("モックアップ", { width: 45, height: 30 })).toBe(
      "icon",
    );
  });

  it("印も入らない小さな区画には、名前を出さない（読み上げの名前は残る）", () => {
    expect(minimapLabelFit("AI", { width: 14, height: 30 })).toBe("none");
    expect(minimapLabelFit("AI", { width: 60, height: 12 })).toBe("none");
  });
});

describe("minimapLabelWidth", () => {
  it("英字の名前も、太字の実際の幅（PRD で約 24px と札の余白 4px）より狭く見積もらない", () => {
    expect(minimapLabelWidth("PRD")).toBeGreaterThanOrEqual(29);
    expect(minimapLabelWidth("Outcome")).toBeGreaterThanOrEqual(57);
  });

  it("全角は半角より広く見積もる", () => {
    expect(minimapLabelWidth("モックアップ")).toBeGreaterThan(
      minimapLabelWidth("PRD"),
    );
  });
});
