// LP の A/B テストで、訪問者ごとに決めた変種を Worker・画面・計測で同じに読む。
import { describe, expect, it } from "vitest";
import {
  isLandingTestRunning,
  isRetiredLandingVariantCookie,
  type LandingTest,
  landingTestCookieValue,
  pickLandingVariant,
  readLandingTestCookie,
  readLandingVariant,
} from "./landing-test";

const RUNNING: LandingTest = { id: "hero-copy-1", variants: ["control", "b"] };
const CONTROL_ONLY: LandingTest = { id: "hero-copy-1", variants: ["control"] };

describe("isLandingTestRunning", () => {
  it("変種が 2 つあれば走らせ、対照だけなら走らせない", () => {
    expect(isLandingTestRunning(RUNNING)).toBe(true);
    expect(isLandingTestRunning(CONTROL_ONLY)).toBe(false);
  });
});

describe("pickLandingVariant", () => {
  it("乱数（0 以上 1 未満）で変種を半々に選ぶ", () => {
    expect(pickLandingVariant(RUNNING, 0)).toBe("control");
    expect(pickLandingVariant(RUNNING, 0.49)).toBe("control");
    expect(pickLandingVariant(RUNNING, 0.5)).toBe("b");
    expect(pickLandingVariant(RUNNING, 0.999)).toBe("b");
  });
});

describe("pickLandingVariant（4 変種）", () => {
  it("対照と挑戦者 3 つを同じ割合で選ぶ", () => {
    const four: LandingTest = {
      id: "hero-copy-1",
      variants: ["control", "a", "b", "c"],
    };
    expect(
      [0, 0.25, 0.5, 0.75, 0.999].map((r) => pickLandingVariant(four, r)),
    ).toEqual(["control", "a", "b", "c", "c"]);
  });
});

describe("isRetiredLandingVariantCookie", () => {
  it("今のテストの Cookie で、一覧から外した変種を覚えているときだけ true", () => {
    expect(
      isRetiredLandingVariantCookie("ib_lp=hero-copy-1.zzz", RUNNING),
    ).toBe(true);
    expect(isRetiredLandingVariantCookie("ib_lp=hero-copy-1.b", RUNNING)).toBe(
      false,
    );
    expect(isRetiredLandingVariantCookie("ib_lp=old-test.zzz", RUNNING)).toBe(
      false,
    );
    expect(isRetiredLandingVariantCookie(null, RUNNING)).toBe(false);
  });
});

describe("readLandingTestCookie", () => {
  it("今のテストの変種を覚えた Cookie なら、その変種を返す", () => {
    const cookie = `a=1; ib_lp=${landingTestCookieValue(RUNNING, "b")}; c=2`;
    expect(readLandingTestCookie(cookie, RUNNING)).toBe("b");
  });

  it.each([
    [null],
    [""],
    ["ib_lp=old-test.b"],
    ["ib_lp=hero-copy-1.zzz"],
    ["ib_lp=hero-copy-1"],
    ["xib_lp=hero-copy-1.b"],
  ])("Cookie が無い・前のテスト・一覧にない変種なら null（%s）", (cookie) => {
    expect(readLandingTestCookie(cookie, RUNNING)).toBeNull();
  });

  it("テストが走っていないときは、Cookie があっても null", () => {
    expect(
      readLandingTestCookie("ib_lp=hero-copy-1.control", CONTROL_ONLY),
    ).toBeNull();
  });
});

describe("readLandingVariant", () => {
  it("Worker が渡したヘッダーの値を、一覧にある変種のときだけ受け取る", () => {
    expect(readLandingVariant("b", RUNNING)).toBe("b");
    expect(readLandingVariant("zzz", RUNNING)).toBeNull();
    expect(readLandingVariant(null, RUNNING)).toBeNull();
    expect(readLandingVariant("control", CONTROL_ONLY)).toBeNull();
  });
});
