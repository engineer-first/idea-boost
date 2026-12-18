// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  judgeExpectationRewrites,
  judgeTestCount,
  rewrittenExpectations,
  testCountDelta,
} from "./check-test-count.mts";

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

describe("rewrittenExpectations", () => {
  it("同じ expect の期待値だけを書き換えた行を拾う", () => {
    expect(
      rewrittenExpectations(
        diff([
          "-    expect(total(items)).toBe(3);",
          "+    expect(total(items)).toBe(4);",
        ]),
      ),
    ).toEqual(["x.spec.ts: expect(total(items)).toBe: 3 → 4"]);
  });

  it("not・resolves の付いた matcher と await も同じ expect として比べる", () => {
    expect(
      rewrittenExpectations(
        diff([
          "-    await expect(load()).resolves.not.toEqual({ a: 1 });",
          "+    await expect(load()).resolves.not.toEqual({ a: 2 });",
        ]),
      ),
    ).toHaveLength(1);
  });

  it("新しい expect を足しただけ、対象や matcher を変えただけ、期待値が同じなら拾わない", () => {
    expect(
      rewrittenExpectations(
        diff([
          "+    expect(total(items)).toBe(4);",
          "-    expect(count(items)).toBe(3);",
          "+    expect(count(other)).toBe(4);",
          "-    expect(a).toBe(1);",
          "+    expect(a).toEqual(2);",
          "-    expect(b).toBe(1);",
          "+    expect(b).toBe(1);",
        ]),
      ),
    ).toEqual([]);
  });

  it("同じ expect が並んでいても、値が変わった行だけを拾う（字下げの変更を含む）", () => {
    expect(
      rewrittenExpectations(
        diff([
          "@@ -1,2 +1,2 @@",
          "-  expect(a).toBe(1);",
          "-  expect(a).toBe(2);",
          "+    expect(a).toBe(5);",
          "+    expect(a).toBe(2);",
        ]),
      ),
    ).toEqual(["x.spec.ts: expect(a).toBe: 1 → 5"]);
  });

  it("別の hunk で消したテストと足したテストは組にしない", () => {
    expect(
      rewrittenExpectations(
        diff([
          "@@ -10 +9,0 @@",
          "-    expect(res.status).toBe(200);",
          "@@ -40,0 +40 @@",
          "+    expect(res.status).toBe(403);",
        ]),
      ),
    ).toEqual([]);
  });

  it("行末のコメントがあっても拾う", () => {
    expect(
      rewrittenExpectations(
        diff([
          "-    expect(a).toBe(1); // 前",
          "+    expect(a).toBe(2); // 後",
        ]),
      ),
    ).toEqual(["x.spec.ts: expect(a).toBe: 1 → 2"]);
  });

  it("別のファイルの同じ形の expect は組にしない", () => {
    expect(
      rewrittenExpectations(
        [
          "diff --git a/a.spec.ts b/a.spec.ts",
          "--- a/a.spec.ts",
          "+++ b/a.spec.ts",
          "-    expect(a).toBe(1);",
          "diff --git a/b.spec.ts b/b.spec.ts",
          "--- a/b.spec.ts",
          "+++ b/b.spec.ts",
          "+    expect(a).toBe(2);",
        ].join("\n"),
      ),
    ).toEqual([]);
  });
});

describe("judgeExpectationRewrites", () => {
  it("書き換えが無ければ通す", () => {
    expect(judgeExpectationRewrites([], "").ok).toBe(true);
  });

  it("書き換えたのに理由の行が無ければ、書き換えた場所を出して落とす", () => {
    const result = judgeExpectationRewrites(
      ["x.spec.ts: expect(a).toBe: 1 → 2"],
      "直す\n",
    );
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Tests-changed:");
    expect(result.message).toContain("x.spec.ts: expect(a).toBe: 1 → 2");
  });

  it("commit に Tests-changed: と理由があれば、理由を出して通す", () => {
    const result = judgeExpectationRewrites(
      ["x.spec.ts: expect(a).toBe: 1 → 2"],
      "文言を変える\n\nTests-changed: 画面の文言を変えた\n",
    );
    expect(result.ok).toBe(true);
    expect(result.message).toContain("画面の文言を変えた");
  });

  it("理由が空の Tests-changed: は認めない", () => {
    expect(
      judgeExpectationRewrites(
        ["x.spec.ts: expect(a).toBe: 1 → 2"],
        "Tests-changed:  \n",
      ).ok,
    ).toBe(false);
  });
});
