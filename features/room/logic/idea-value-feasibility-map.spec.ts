import { describe, expect, it } from "vitest";
import { NOTE_WIDTH } from "@/contracts/board";
import {
  getIdeaMapAxisLabelFontSize,
  getIdeaMapNoteBodyFontSize,
  getIdeaMapNoteDisplayMetrics,
  getIdeaMapNoteDisplayScale,
  getIdeaMapNoteGeometry,
  getIdeaMapNotePointFromClientPosition,
  getIdeaMapSizeLevelFromResizePointer,
  getIdeaMapViewportNotePointFromClientPosition,
  getIdeaMapViewportNotePosition,
  getIdeaMapWorldLayout,
  getIdeaMapWorldNotePosition,
  getIdeaValueFeasibilityMapDimensions,
  getIdeaValueFeasibilityMapNotePosition,
  getIdeaValueFeasibilityMapPointFromClientPosition,
  getIdeaValueFeasibilityMapPosition,
  isIdeaMapViewportStep,
} from "./idea-value-feasibility-map";

describe("getIdeaValueFeasibilityMapPosition", () => {
  it("縮小した付箋を左上へ置くと、実表示の中心をマップ全体の百分率へ保存する", () => {
    expect(
      getIdeaMapViewportNotePointFromClientPosition(
        115,
        125,
        { left: 100, top: 100, right: 500, bottom: 400 },
        { width: 100, height: 75 },
        { x: 15, y: 25 },
      ),
    ).toEqual({ feasibility: 12.5, value: 87.5 });
  });

  it("固定マップの親倍率とレスポンシブ倍率を分け、広さ変更後も付箋の中心を保つ", () => {
    const note = { content: "付箋", fontSize: 14 };
    const responsiveScale = 0.6;
    const baseMetrics = getIdeaMapNoteDisplayMetrics(note, 0, responsiveScale);
    const smallerMetrics = getIdeaMapNoteDisplayMetrics(
      note,
      4,
      responsiveScale,
    );
    expect(baseMetrics.displayScale).toBe(1);
    expect(smallerMetrics.displayScale).toBe(getIdeaMapNoteDisplayScale(4));

    for (const metrics of [baseMetrics, smallerMetrics]) {
      const grabOffset = {
        x: metrics.displayWidth * 0.35,
        y: metrics.displayHeight * 0.3,
      };
      const point = getIdeaMapViewportNotePointFromClientPosition(
        250 - metrics.displayWidth / 2 + grabOffset.x,
        150 - metrics.displayHeight / 2 + grabOffset.y,
        { left: 0, top: 0, right: 1000, bottom: 600 },
        { width: metrics.displayWidth, height: metrics.displayHeight },
        grabOffset,
      );
      expect(point?.feasibility).toBeCloseTo(25, 10);
      expect(point?.value).toBeCloseTo(75, 10);
    }
  });

  it.each([
    [0, 48],
    [2, 58],
    [4, 70],
    [15, 87],
  ])(
    "マップの広さ%iで軸ラベルを適切なサイズへ拡縮する",
    (sizeLevel, expected) => {
      expect(getIdeaMapAxisLabelFontSize(sizeLevel)).toBe(expected);
    },
  );

  it("固定マップは付箋の表示寸法に合わせて移動範囲を端まで使う", () => {
    expect(
      getIdeaMapViewportNotePosition({ feasibility: 0, value: 100 }, 150),
    ).toEqual({ left: "0%", bottom: "calc(100% - 150px)" });
    expect(
      getIdeaMapViewportNotePosition({ feasibility: 100, value: 0 }, 320),
    ).toEqual({ left: "calc(100% - 200px)", bottom: "0%" });
  });

  it("縮小倍率と実際の付箋サイズを使い、四辺で付箋の外側をマップ枠へ合わせる", () => {
    const size = { width: 100, height: 75 };
    const bounds = { left: 100, top: 100, right: 500, bottom: 300 };
    const grabOffset = { x: 50, y: 37.5 };

    expect(
      getIdeaMapViewportNotePointFromClientPosition(
        100,
        200,
        bounds,
        size,
        grabOffset,
      ),
    ).toEqual({ feasibility: 12.5, value: 50 });
    expect(
      getIdeaMapViewportNotePointFromClientPosition(
        500,
        200,
        bounds,
        size,
        grabOffset,
      ),
    ).toEqual({ feasibility: 87.5, value: 50 });
    expect(
      getIdeaMapViewportNotePointFromClientPosition(
        300,
        100,
        bounds,
        size,
        grabOffset,
      ),
    ).toEqual({ feasibility: 50, value: 81.25 });
    expect(
      getIdeaMapViewportNotePointFromClientPosition(
        300,
        300,
        bounds,
        size,
        grabOffset,
      ),
    ).toEqual({ feasibility: 50, value: 18.75 });
  });

  it("表示サイズが変わっても、マップ内の中心位置から同じ評価値へ戻す", () => {
    expect(
      getIdeaMapViewportNotePointFromClientPosition(
        300,
        200,
        { left: 100, top: 100, right: 500, bottom: 300 },
        { width: 50, height: 25 },
        { x: 25, y: 12.5 },
      ),
    ).toEqual({ feasibility: 50, value: 50 });
  });

  it("縮小表示した付箋は表示倍率と各viewportのtransform originを反映する", () => {
    expect(
      getIdeaMapViewportNotePosition({ feasibility: 100, value: 100 }, 150, {
        displayScale: 0.5,
        responsiveScale: 0.6,
        transformOriginX: 0.3,
        transformOriginY: 0.7,
      }),
    ).toEqual({
      left: "calc(100% - 90px)",
      bottom: "calc(100% - 67.5px)",
    });
  });

  it("サイズ段階でマップだけを10%ずつ拡張し、付箋寸法と座標範囲を保つ", () => {
    expect(getIdeaValueFeasibilityMapDimensions(0)).toEqual({
      width: 1600,
      height: 900,
    });
    expect(getIdeaValueFeasibilityMapDimensions(1)).toEqual({
      width: 1760,
      height: 990,
    });
    expect(getIdeaValueFeasibilityMapDimensions(99)).toEqual({
      width: 6684,
      height: 3760,
    });
    expect(
      getIdeaValueFeasibilityMapNotePosition({ feasibility: 100, value: 0 }),
    ).toEqual({
      left: "1322px",
      bottom: "0px",
    });
  });

  it("共有範囲が広がるほど固定マップ内部の表示倍率を下げる", () => {
    expect(getIdeaMapNoteDisplayScale(0)).toBe(1);
    expect(getIdeaMapNoteDisplayScale(1)).toBeCloseTo(1 / 1.1);
    expect(getIdeaMapNoteDisplayScale(2)).toBeCloseTo(1 / 1.21);
    expect(getIdeaMapNoteDisplayScale(15)).toBeLessThan(
      getIdeaMapNoteDisplayScale(2),
    );
  });

  it.each([0.5, 2])(
    "倍率%sでもパン後のポインターを同じ相対座標に変換する",
    (zoom) => {
      expect(
        getIdeaValueFeasibilityMapPointFromClientPosition(
          80 + 300 * zoom,
          40 + 100 * zoom,
          {
            left: 80,
            top: 40,
            right: 80 + 400 * zoom,
            bottom: 40 + 400 * zoom,
          },
        ),
      ).toEqual({ feasibility: 75, value: 75 });
    },
  );
  it("端付近でも付箋全体の寸法を考慮して表示位置を制限する", () => {
    expect(
      getIdeaValueFeasibilityMapNotePosition({ feasibility: 1, value: 99 }),
    ).toEqual({
      left: "13.22px",
      bottom: "665.28px",
    });
  });
  it("長文付箋は実高を使って上下端からはみ出さない", () => {
    expect(
      getIdeaValueFeasibilityMapNotePosition(
        { feasibility: 50, value: 100 },
        600,
      ),
    ).toEqual({
      left: "661px",
      bottom: "222px",
    });
  });
  it("価値と実現のしやすさの0〜100を連続座標へ変換する", () => {
    expect(
      getIdeaValueFeasibilityMapPosition({ value: 0, feasibility: 0 }),
    ).toEqual({ bottom: "0%", left: "0%" });
    expect(
      getIdeaValueFeasibilityMapPosition({ value: 80, feasibility: 65 }),
    ).toEqual({ bottom: "80%", left: "65%" });
    expect(
      getIdeaValueFeasibilityMapPosition({ value: 100, feasibility: 100 }),
    ).toEqual({ bottom: "100%", left: "100%" });
  });

  it("マップ平面上のポインター位置を価値・実現のしやすさの0〜100へ変換する", () => {
    expect(
      getIdeaValueFeasibilityMapPointFromClientPosition(300, 300, {
        left: 100,
        top: 100,
        right: 500,
        bottom: 500,
      }),
    ).toEqual({ feasibility: 50, value: 50 });
    expect(
      getIdeaValueFeasibilityMapPointFromClientPosition(50, 550, {
        left: 100,
        top: 100,
        right: 500,
        bottom: 500,
      }),
    ).toEqual({ feasibility: 0, value: 0 });
  });

  it("範囲外の座標は0〜100へ収める", () => {
    expect(
      getIdeaValueFeasibilityMapPosition({ value: -1, feasibility: 101 }),
    ).toEqual({ bottom: "0%", left: "100%" });
  });
});

it.each([0.25, 1, 2])(
  "共通投影をzoom%s/サイズ変更/長文高さでも入力へ逆変換する",
  (zoom) => {
    for (const level of [0, 3]) {
      const geometry = getIdeaMapNoteGeometry(level, [150, 450]);
      const bounds = {
        left: 80,
        top: 40,
        right: 80 + geometry.width * zoom,
        bottom: 40 + geometry.height * zoom,
      };
      for (const point of [
        { feasibility: 0, value: 0 },
        { feasibility: 5, value: 5 },
        { feasibility: 95, value: 95 },
        { feasibility: 100, value: 100 },
      ]) {
        for (const noteHeight of [150, 450]) {
          const position = getIdeaValueFeasibilityMapNotePosition(
            point,
            noteHeight,
            geometry,
          );
          const x =
            bounds.left + (Number.parseFloat(position.left) + 100) * zoom;
          const y =
            bounds.bottom -
            (Number.parseFloat(position.bottom) + noteHeight / 2) * zoom;
          const restored = getIdeaMapNotePointFromClientPosition(
            x,
            y,
            bounds,
            geometry,
          );
          expect(restored?.feasibility).toBeCloseTo(point.feasibility);
          expect(restored?.value).toBeCloseTo(point.value);
        }
      }
    }
  },
);
it("極端長文があっても短い付箋の移動域を残し、有限な入力を受理する", () => {
  const geometry = getIdeaMapNoteGeometry(0, [10000, 150]);
  expect(geometry.maxNoteHeight).toBeLessThan(geometry.height);
  expect(
    getIdeaMapNotePointFromClientPosition(
      300,
      300,
      { left: 0, top: 0, right: geometry.width, bottom: geometry.height },
      geometry,
    ),
  ).not.toBe(null);
});

describe("ボード上の2軸マップ", () => {
  it("広さの段階でマップ面だけが中心を保って広がる", () => {
    const small = getIdeaMapWorldLayout(0);
    const large = getIdeaMapWorldLayout(4);
    expect(small.plane).toEqual({
      x: -500,
      y: -281.5,
      width: 1000,
      height: 563,
    });
    expect(large.plane.width).toBe(Math.round(1600 * 1.1 ** 4 * 0.625));
    expect(large.plane.x + large.plane.width / 2).toBe(0);
    expect(large.plane.y + large.plane.height / 2).toBe(0);
  });

  it("全体表示の範囲は縦軸と横軸の欄まで含む", () => {
    const { plane, bounds } = getIdeaMapWorldLayout(0);
    expect(bounds.x).toBeLessThan(plane.x - 40);
    expect(bounds.y).toBe(plane.y);
    expect(bounds.x + bounds.width).toBe(plane.x + plane.width);
    expect(bounds.y + bounds.height).toBeGreaterThan(
      plane.y + plane.height + 40,
    );
  });

  it("付箋は大きさを変えず、評価値を中心にしてマップ面の内側へ置く", () => {
    const plane = { width: 1000, height: 563 };
    expect(
      getIdeaMapWorldNotePosition({ feasibility: 50, value: 50 }, 150, plane),
    ).toEqual({ left: 400, top: 206.5 });
    expect(
      getIdeaMapWorldNotePosition({ feasibility: 100, value: 100 }, 150, plane),
    ).toEqual({ left: 800, top: 0 });
    expect(
      getIdeaMapWorldNotePosition({ feasibility: 0, value: 0 }, 400, plane),
    ).toEqual({ left: 0, top: 563 - 220 });
  });
});

describe("getIdeaMapNoteBodyFontSize", () => {
  it("全体表示で縮小しても、付箋の本文を画面上12px以上に保つ", () => {
    expect(getIdeaMapNoteBodyFontSize(0.5)).toBe(24);
    expect(getIdeaMapNoteBodyFontSize(0.55) * 0.55).toBeCloseTo(12);
  });

  it("等倍以上と、付箋ごとの文字サイズにかかわらず同じ既定の16pxにそろえる", () => {
    expect(getIdeaMapNoteBodyFontSize(1)).toBe(16);
    expect(getIdeaMapNoteBodyFontSize(0.75)).toBe(16);
    expect(getIdeaMapNoteBodyFontSize(2)).toBe(16);
  });

  it("強く縮小しても、最小の枠（150px）に本文が1行は収まる大きさで止める", () => {
    // 本文に使える高さは 150 − 上8px − 下48px = 94px。行の高さは文字の1.5倍。
    const fontSize = getIdeaMapNoteBodyFontSize(0.05);
    expect(Math.ceil(fontSize * 1.5)).toBeLessThanOrEqual(94);
    expect(getIdeaMapNoteBodyFontSize(0.01)).toBe(fontSize);
  });

  it("壊れた倍率では既定の16pxにする", () => {
    expect(getIdeaMapNoteBodyFontSize(0)).toBe(16);
    expect(getIdeaMapNoteBodyFontSize(Number.NaN)).toBe(16);
  });
});

describe("getIdeaMapSizeLevelFromResizePointer", () => {
  // マップ面の中心がボードの原点なので、つまみの位置は中心からの距離で読む。
  const edgeOf = (level: number) => {
    const { plane } = getIdeaMapWorldLayout(level);
    return { x: plane.width / 2, y: plane.height / 2 };
  };

  it("右の端を段階6の端まで引くと段階6になり、縦の位置は見ない", () => {
    const edge = edgeOf(6);
    expect(getIdeaMapSizeLevelFromResizePointer("e", { x: edge.x, y: 0 })).toBe(
      6,
    );
    expect(
      getIdeaMapSizeLevelFromResizePointer("e", { x: edge.x, y: 99_999 }),
    ).toBe(6);
  });

  it("左・上・下の端も、中心からの距離で同じ段階を返す", () => {
    const edge = edgeOf(3);
    expect(
      getIdeaMapSizeLevelFromResizePointer("w", { x: -edge.x, y: 0 }),
    ).toBe(3);
    expect(
      getIdeaMapSizeLevelFromResizePointer("n", { x: 0, y: -edge.y }),
    ).toBe(3);
    expect(getIdeaMapSizeLevelFromResizePointer("s", { x: 0, y: edge.y })).toBe(
      3,
    );
  });

  it("段階の間では近いほうの段階に合わせる", () => {
    const four = edgeOf(4).x;
    const five = edgeOf(5).x;
    expect(
      getIdeaMapSizeLevelFromResizePointer("e", {
        x: four + (five - four) * 0.3,
        y: 0,
      }),
    ).toBe(4);
    expect(
      getIdeaMapSizeLevelFromResizePointer("e", {
        x: four + (five - four) * 0.7,
        y: 0,
      }),
    ).toBe(5);
  });

  it("角は横と縦のうち、広くなるほうに合わせる", () => {
    expect(
      getIdeaMapSizeLevelFromResizePointer("se", {
        x: edgeOf(2).x,
        y: edgeOf(7).y,
      }),
    ).toBe(7);
    expect(
      getIdeaMapSizeLevelFromResizePointer("nw", {
        x: -edgeOf(8).x,
        y: -edgeOf(1).y,
      }),
    ).toBe(8);
  });

  it("最小の段階0より内側、最大の段階15より外側へ引いても範囲の端で止まる", () => {
    expect(getIdeaMapSizeLevelFromResizePointer("e", { x: 0, y: 0 })).toBe(0);
    expect(getIdeaMapSizeLevelFromResizePointer("e", { x: -500, y: 0 })).toBe(
      0,
    );
    expect(getIdeaMapSizeLevelFromResizePointer("se", { x: 1e7, y: 1e7 })).toBe(
      15,
    );
    expect(
      getIdeaMapSizeLevelFromResizePointer("e", { x: Number.NaN, y: 0 }),
    ).toBe(0);
  });
});

describe("マップの広さを変えたときの付箋の位置", () => {
  it("評価値（0〜100）は変わらず、広げると付箋の中心どうしの間が広がる", () => {
    const small = getIdeaMapWorldLayout(4).plane;
    const large = getIdeaMapWorldLayout(9).plane;
    const points = [
      { feasibility: 30, value: 40 },
      { feasibility: 60, value: 70 },
    ];
    const centerFraction = (
      point: { feasibility: number; value: number },
      plane: { width: number; height: number },
    ) => {
      const { left, top } = getIdeaMapWorldNotePosition(point, 150, plane);
      return {
        x: left + NOTE_WIDTH / 2,
        y: top + 150 / 2,
        fx: ((left + NOTE_WIDTH / 2) / plane.width) * 100,
        fy: 100 - ((top + 150 / 2) / plane.height) * 100,
      };
    };
    for (const point of points) {
      for (const plane of [small, large]) {
        const center = centerFraction(point, plane);
        expect(center.fx).toBeCloseTo(point.feasibility, 6);
        expect(center.fy).toBeCloseTo(point.value, 6);
      }
    }
    const gap = (plane: { width: number; height: number }) =>
      centerFraction(points[1], plane).x - centerFraction(points[0], plane).x;
    expect(gap(large)).toBeGreaterThan(gap(small));
  });
});

describe("2軸の盤面を出すステップ（ADR 0045）", () => {
  it("並べ替えて課題のフェーズに置いた2軸評価でも出し、課題のほかのステップでは出さない", () => {
    expect(
      isIdeaMapViewportStep({
        kind: "step",
        phase: 1,
        step: 3,
        stepKind: "map",
        stepId: "xm1",
      }),
    ).toBe(true);
    expect(
      isIdeaMapViewportStep({
        kind: "step",
        phase: 1,
        step: 4,
        stepKind: "decide",
        stepId: "1-5",
      }),
    ).toBe(false);
  });
});
