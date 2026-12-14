// LP の A/B テストで見せた変種を、計測のイベントに載せて変種ごとに比べられるようにする。
import { describe, expect, it } from "vitest";
import type { LandingTest } from "@/contracts/landing-test";
import { landingTestProperties } from "./landing-test-properties";

const RUNNING: LandingTest = { id: "hero-copy-1", variants: ["control", "b"] };

describe("landingTestProperties", () => {
  it("Worker が Cookie で覚えた変種を、テストの名前と一緒に返す", () => {
    expect(landingTestProperties("x=1; ib_lp=hero-copy-1.b", RUNNING)).toEqual({
      lp_test: "hero-copy-1",
      lp_variant: "b",
    });
  });

  it("LP を見ていない・前のテストの Cookie なら何も載せない", () => {
    expect(landingTestProperties("", RUNNING)).toEqual({});
    expect(landingTestProperties("ib_lp=old.b", RUNNING)).toEqual({});
  });
});
