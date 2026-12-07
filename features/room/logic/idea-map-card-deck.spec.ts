import { describe, expect, it } from "vitest";
import {
  isFlickDown,
  mapPointToScreen,
  moveGhost,
  nextCardId,
  quadrantOf,
} from "./idea-map-card-deck";

const plane = { left: 20, top: 100, right: 220, bottom: 300 };

describe("mapPointToScreen", () => {
  it("実現のしやすさを左右、価値を下から上の位置にする", () => {
    expect(mapPointToScreen({ feasibility: 0, value: 0 }, plane)).toEqual({
      x: 20,
      y: 300,
    });
    expect(mapPointToScreen({ feasibility: 75, value: 100 }, plane)).toEqual({
      x: 170,
      y: 100,
    });
  });

  it("0〜100 の外の点はマップ面の端に寄せる", () => {
    expect(mapPointToScreen({ feasibility: 140, value: -10 }, plane)).toEqual({
      x: 220,
      y: 300,
    });
  });
});

describe("moveGhost", () => {
  it("指を動かした距離だけ影を同じ向きに動かす", () => {
    expect(moveGhost({ x: 100, y: 200 }, { dx: 30, dy: -40 }, plane)).toEqual({
      x: 130,
      y: 160,
    });
  });

  it("マップ面の外へ動かしても影は端で止まる", () => {
    expect(moveGhost({ x: 100, y: 200 }, { dx: 500, dy: -500 }, plane)).toEqual(
      { x: 220, y: 100 },
    );
  });
});

describe("quadrantOf", () => {
  it("右上を価値が高くしやすい、左下を価値が低くしにくいとする", () => {
    expect(quadrantOf({ x: 200, y: 120 }, plane)).toBe("high-easy");
    expect(quadrantOf({ x: 40, y: 280 }, plane)).toBe("low-hard");
    expect(quadrantOf({ x: 40, y: 120 }, plane)).toBe("high-hard");
    expect(quadrantOf({ x: 200, y: 280 }, plane)).toBe("low-easy");
  });
});

describe("isFlickDown", () => {
  it("下へ素早く 40px 以上動かして離すと、はらったとみなす", () => {
    expect(
      isFlickDown(
        [
          { y: 500, time: 0 },
          { y: 520, time: 30 },
          { y: 600, time: 90 },
        ],
        500,
      ),
    ).toBe(true);
  });

  it("ゆっくり下へ動かしたときは、はらったとみなさない", () => {
    expect(
      isFlickDown(
        [
          { y: 500, time: 0 },
          { y: 560, time: 400 },
          { y: 600, time: 800 },
        ],
        500,
      ),
    ).toBe(false);
  });

  it("素早くても下へ 40px 未満なら、はらったとみなさない", () => {
    expect(
      isFlickDown(
        [
          { y: 500, time: 0 },
          { y: 530, time: 10 },
        ],
        500,
      ),
    ).toBe(false);
  });

  it("上へ素早く動かしたときは、はらったとみなさない", () => {
    expect(
      isFlickDown(
        [
          { y: 500, time: 0 },
          { y: 400, time: 50 },
        ],
        500,
      ),
    ).toBe(false);
  });
});

describe("nextCardId", () => {
  it("次のカードを返し、最後の次は最初へ戻る", () => {
    expect(nextCardId(["a", "b", "c"], "a")).toBe("b");
    expect(nextCardId(["a", "b", "c"], "c")).toBe("a");
  });

  it("今のカードが一覧に無いときは最初、一覧が空なら null を返す", () => {
    expect(nextCardId(["a", "b"], "gone")).toBe("a");
    expect(nextCardId([], "a")).toBeNull();
  });
});
