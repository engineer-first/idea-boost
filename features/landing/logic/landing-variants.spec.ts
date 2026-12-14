// LP の A/B テストの挑戦者が、1 画面目の見出しを描ける形で書かれていること。
import { expect, it } from "vitest";
import { LANDING_TEST } from "@/contracts/landing-test";
import { getLandingVariant, LANDING_VARIANTS } from "./landing-variants";

it("挑戦者はどれも見出しを持ち、印の語は見出しのある行の頭にある", () => {
  const [, ...challengers] = LANDING_TEST.variants;
  expect(challengers.length).toBeGreaterThan(0);
  for (const id of challengers) {
    const hero = LANDING_VARIANTS[id].hero;
    expect(hero, id).toBeDefined();
    // 描く側は印の語を含む行を「行の頭が印」として描くので、含む行はすべて頭にあること。
    const marked = hero?.heading.filter((line) =>
      line.includes(hero.headingAccent),
    );
    expect(marked?.length, id).toBeGreaterThan(0);
    expect(
      marked?.every((line) => line.startsWith(hero?.headingAccent ?? "")),
      id,
    ).toBe(true);
    expect(hero?.subheading.length, id).toBeGreaterThan(0);
  }
});

it("対照は今の LP のまま（中身を替えない）", () => {
  expect(LANDING_VARIANTS[LANDING_TEST.variants[0]]).toEqual({});
});

it("Worker が付けた変種の名前から中身を引き、一覧にない値は今の LP", () => {
  const [, first] = LANDING_TEST.variants;
  expect(getLandingVariant(first ?? null)).toBe(
    LANDING_VARIANTS[first as keyof typeof LANDING_VARIANTS],
  );
  expect(getLandingVariant("zzz")).toBeNull();
});
