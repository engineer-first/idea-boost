import { describe, expect, it } from "vitest";
import {
  PRD_CARD_HEIGHT,
  PRD_CARD_MAX_WIDTH,
  PRD_CARD_MIN_WIDTH,
  PRD_CARD_WIDTH,
} from "@/contracts/canvas-continuation";
import {
  prdCardHeadRect,
  prdCardRect,
  prdCardRevealRect,
  prdCardScale,
  resizePrdCard,
} from "./prd-card-size";

const rect = { x: 100, y: 200, width: 360, height: 900 };

describe("resizePrdCard", () => {
  it("右下の角を外へ引くと、左上を止めたまま縦横の比を保って大きくする", () => {
    expect(resizePrdCard(rect, "se", 360, 900)).toEqual({
      x: 100,
      y: 200,
      width: 720,
      height: 1800,
    });
  });

  it("横か縦のどちらかだけ外へ引いても、引いた向きに合わせて大きくする", () => {
    expect(resizePrdCard(rect, "se", 180, 0).width).toBe(540);
    expect(resizePrdCard(rect, "se", 0, 450).width).toBe(540);
  });

  it("左上の角を外へ引くと、右下を止めたまま大きくする", () => {
    expect(resizePrdCard(rect, "nw", -360, -900)).toEqual({
      x: -260,
      y: -700,
      width: 720,
      height: 1800,
    });
  });

  it("右上の角は左下を、左下の角は右上を止める", () => {
    expect(resizePrdCard(rect, "ne", 360, -900)).toMatchObject({
      x: 100,
      y: -700,
    });
    expect(resizePrdCard(rect, "sw", -360, 900)).toMatchObject({
      x: -260,
      y: 200,
    });
  });

  it("内へ引いても下限の幅より小さくせず、外へ引いても上限の幅より大きくしない", () => {
    const small = resizePrdCard(rect, "nw", 340, 850);
    expect(small.width).toBe(PRD_CARD_MIN_WIDTH);
    // 止めた右下の角は動かない。
    expect(small.x + small.width).toBe(460);
    expect(small.y + small.height).toBeCloseTo(1100);
    expect(resizePrdCard(rect, "se", 9000, 9000).width).toBe(
      PRD_CARD_MAX_WIDTH,
    );
  });
});

describe("prdCardRect", () => {
  it("幅を変えていない札は決まった幅、測る前の高さは見込みの高さにする", () => {
    expect(prdCardRect({ x: 1, y: 2 }, null)).toEqual({
      x: 1,
      y: 2,
      width: PRD_CARD_WIDTH,
      height: PRD_CARD_HEIGHT,
    });
  });

  it("高さは、測った中身の高さに幅の比を掛ける", () => {
    expect(prdCardScale(720)).toBe(2);
    expect(prdCardRect({ x: 1, y: 2, width: 720 }, 500)).toEqual({
      x: 1,
      y: 2,
      width: 720,
      height: 1000,
    });
  });
});

describe("prdCardHeadRect", () => {
  it("縦に長い札は、頭から決まった比の高さまでを返す", () => {
    expect(prdCardHeadRect({ x: 1, y: 2, width: 720, height: 5000 })).toEqual({
      x: 1,
      y: 2,
      width: 720,
      height: 840,
    });
  });

  it("短い札はそのまま返す", () => {
    const short = { x: 1, y: 2, width: 360, height: 200 };
    expect(prdCardHeadRect(short)).toEqual(short);
  });
});

describe("prdCardRevealRect", () => {
  const long = { x: 1, y: 2, width: 360, height: 1500 };

  it("札の上で読み書きする画面では、縦に長い札の頭へ寄る", () => {
    expect(prdCardRevealRect(long, true)).toEqual(prdCardHeadRect(long));
  });

  it("札の上では読まない画面（スマホ縦）では、札を丸ごと入れる", () => {
    expect(prdCardRevealRect(long, false)).toEqual(long);
  });
});
