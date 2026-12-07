import { describe, expect, it } from "vitest";
import { DEFAULT_IDEA_MAP_SETTINGS } from "@/contracts/idea-map-settings";
import {
  getIdeaMapAxisPresets,
  matchIdeaMapAxisPreset,
  resolveIdeaMapAxisLabels,
} from "./idea-map-axis";

describe("2軸マップの軸の候補", () => {
  it("最初の候補はいまの軸（価値×実現のしやすさ）で、名前を変えない", () => {
    const [first, ...rest] = getIdeaMapAxisPresets("ja");
    expect(first).toEqual({
      id: "value-feasibility",
      axisLabels: null,
      y: "価値",
      x: "実現のしやすさ",
    });
    expect(rest.length).toBeGreaterThanOrEqual(3);
    for (const preset of rest) {
      expect(preset.axisLabels).toEqual({ y: preset.y, x: preset.x });
      expect(preset.y.length).toBeLessThanOrEqual(12);
      expect(preset.x.length).toBeLessThanOrEqual(12);
    }
  });

  it("英語の画面では英語の候補を出す", () => {
    expect(getIdeaMapAxisPresets("en")[0]).toMatchObject({
      y: "Value",
      x: "Feasibility",
    });
  });

  it("設定から選ばれている候補を見分け、どれでもなければ自分で書いたもの", () => {
    expect(matchIdeaMapAxisPreset(DEFAULT_IDEA_MAP_SETTINGS)).toBe(
      "value-feasibility",
    );
    const effect = getIdeaMapAxisPresets("ja")[1];
    expect(
      matchIdeaMapAxisPreset({
        axisLabels: effect?.axisLabels ?? null,
        background: "plain",
      }),
    ).toBe(effect?.id);
    expect(
      matchIdeaMapAxisPreset({
        axisLabels: { y: "おいしさ", x: "安さ" },
        background: "grid",
      }),
    ).toBe("custom");
  });

  it("軸の名前を変えていなければ既定の名前と端の言葉、変えていれば低・高で端を示す", () => {
    expect(resolveIdeaMapAxisLabels(DEFAULT_IDEA_MAP_SETTINGS, "ja")).toEqual({
      y: "価値",
      x: "実現のしやすさ",
      custom: false,
    });
    expect(
      resolveIdeaMapAxisLabels(
        { axisLabels: { y: "おいしさ", x: "安さ" }, background: "grid" },
        "ja",
      ),
    ).toEqual({ y: "おいしさ", x: "安さ", custom: true });
  });
});
