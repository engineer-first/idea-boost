// @vitest-environment node
import { describe, expect, it } from "vitest";
import { judgeTestCount, testCountDelta } from "./check-test-count.mts";

const diff = (lines: string[]) =>
  [
    "diff --git a/x.spec.ts b/x.spec.ts",
    "--- a/x.spec.ts",
    "+++ b/x.spec.ts",
    ...lines,
  ].join("\n");

describe("testCountDelta", () => {
  it("足した it・test と消した it・test の差を数える", () => {
    expect(
      testCountDelta(
        diff([
          '+  it("a", () => {',
          '+  test.each([1])("b %s", () => {',
          '-  it("c", () => {',
        ]),
      ),
    ).toBe(1);
  });

  it("it を it.skip・it.todo に変えると、1 件減ったと数える", () => {
    expect(
      testCountDelta(diff(['-  it("a", () => {', '+  it.skip("a", () => {'])),
    ).toBe(-1);
    expect(
      testCountDelta(diff(['-  test("a", () => {', '+  test.todo("a");'])),
    ).toBe(-1);
  });

  it("describe.skip と it.skipIf・runIf への書き換えも減ったと数える", () => {
    expect(
      testCountDelta(
        diff(['-  describe("a", () => {', '+  describe.skip("a", () => {']),
      ),
    ).toBe(-1);
    expect(
      testCountDelta(
        diff(['-  it("a", () => {', '+  it.skipIf(ci)("a", () => {']),
      ),
    ).toBe(-1);
  });

  it("test.describe・test.step・test.beforeEach はテストに数えない", () => {
    expect(
      testCountDelta(
        diff([
          '-  test.describe("a", () => {',
          "-  test.beforeEach(async () => {",
          '-    await test.step("b", async () => {',
          '+  test.describe("c", () => {',
        ]),
      ),
    ).toBe(0);
  });

  it("移しただけの it は増減にしない", () => {
    expect(
      testCountDelta(
        [
          diff(['-  it("a", () => {']),
          "diff --git a/y.spec.ts b/y.spec.ts",
          "--- a/y.spec.ts",
          "+++ b/y.spec.ts",
          '+  it("a", () => {',
        ].join("\n"),
      ),
    ).toBe(0);
  });

  it("it を含む地の文や expect は数えない", () => {
    expect(
      testCountDelta(
        diff(["+  expect(items).toHaveLength(2);", "-  // it( の説明"]),
      ),
    ).toBe(0);
  });
});

describe("judgeTestCount", () => {
  it("減っていなければ通す", () => {
    expect(judgeTestCount(0, "").ok).toBe(true);
  });

  it("減ったのに理由の行が無ければ落とす", () => {
    const result = judgeTestCount(-2, "テストを整理する\n");
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Tests-removed:");
  });

  it("commit に Tests-removed: と理由があれば、理由を出して通す", () => {
    const result = judgeTestCount(
      -2,
      "機能を外す\n\nTests-removed: 消した機能のテスト\n",
    );
    expect(result.ok).toBe(true);
    expect(result.message).toContain("消した機能のテスト");
  });

  it("理由が空の Tests-removed: は認めない", () => {
    expect(judgeTestCount(-1, "Tests-removed:   \n").ok).toBe(false);
  });
});
