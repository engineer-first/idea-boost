import { describe, expect, it } from "vitest";
import {
  getIdeaMapDimensions,
  getInitialIdeaMapSizeLevel,
  getNoteHeight,
  IDEA_MAP_SIZE_LEVEL_RANGE,
  IDEA_VALUE_FEASIBILITY_MAP_RANGE,
  isIdeaValueFeasibilityMapCoordinate,
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_FONT_SIZE_RANGE,
  NOTE_HEIGHT,
} from "./board";

describe("IDEA_VALUE_FEASIBILITY_MAP_RANGE", () => {
  it("連続する2軸マップの座標を0〜100の範囲に限定する", () => {
    expect(IDEA_VALUE_FEASIBILITY_MAP_RANGE).toEqual({ min: 0, max: 100 });
    expect(isIdeaValueFeasibilityMapCoordinate(0)).toBe(true);
    expect(isIdeaValueFeasibilityMapCoordinate(50.5)).toBe(true);
    expect(isIdeaValueFeasibilityMapCoordinate(100)).toBe(true);
    expect(isIdeaValueFeasibilityMapCoordinate(-0.01)).toBe(false);
    expect(isIdeaValueFeasibilityMapCoordinate(100.01)).toBe(false);
  });
});

describe("idea map size", () => {
  it("付箋数に応じた容量段階に余裕4段階を加え、初期サイズの上限を15段階とする", () => {
    expect(getInitialIdeaMapSizeLevel(0)).toBe(4);
    expect(getInitialIdeaMapSizeLevel(12)).toBe(4);
    expect(getInitialIdeaMapSizeLevel(13)).toBe(5);
    expect(getInitialIdeaMapSizeLevel(18)).toBe(7);
    expect(getInitialIdeaMapSizeLevel(56)).toBe(13);
    expect(getInitialIdeaMapSizeLevel(Number.NaN)).toBe(4);
    expect(getInitialIdeaMapSizeLevel(1_000_000)).toBe(
      IDEA_MAP_SIZE_LEVEL_RANGE.max,
    );
  });

  it("サイズ段階ごとに縦横を10%ずつ拡張し、基準寸法を維持する", () => {
    expect(getIdeaMapDimensions(0)).toEqual({ width: 1600, height: 900 });
    expect(getIdeaMapDimensions(1)).toEqual({ width: 1760, height: 990 });
    expect(getIdeaMapDimensions(IDEA_MAP_SIZE_LEVEL_RANGE.max)).toEqual({
      width: 6684,
      height: 3760,
    });
  });
});

describe("note typography", () => {
  it("句点が行頭に来ないよう折り返すと増える行数も高さへ反映する", () => {
    expect(getNoteHeight(`${"あ".repeat(15)}。`.repeat(15), 12)).toBe(322);
    const maximumContent = `${"全文を順に読む。".repeat(250).slice(0, 1998)}末尾`;
    expect(getNoteHeight(maximumContent, 12)).toBe(2446);
  });

  it("左右8pxの本文余白で折り返し、不要な行数を高さへ加えない", () => {
    // 24pxの全角7文字が1行に収まる本文幅を使う。上下の余白は 8px ずつ。
    expect(getNoteHeight("あ".repeat(28), 24)).toBe(160);
    expect(getNoteHeight("あ".repeat(29), 24)).toBe(196);
  });

  it("同じ本文でも、文字の大きさや右の余白が違えば、それぞれの高さを返す", () => {
    const content = "あ".repeat(40);
    const plain = getNoteHeight(content, 24);
    const narrower = getNoteHeight(content, 24, { extraRightSpace: 60 });
    expect(narrower).toBeGreaterThan(plain);
    expect(getNoteHeight(content, 12)).toBeLessThan(plain);
    expect(getNoteHeight(content, 24)).toBe(plain);
    expect(getNoteHeight(content, 24, { extraRightSpace: 60 })).toBe(narrower);
  });

  it("右に余白を足した本文は、狭まった幅で折り返した行数を高さへ反映する", () => {
    // 16pxの全角は余白なしで11文字、右に20px足すと10文字で折り返す。
    expect(getNoteHeight("あ".repeat(88), 16)).toBe(208);
    expect(getNoteHeight("あ".repeat(88), 16, { extraRightSpace: 20 })).toBe(
      232,
    );
    expect(getNoteHeight("あ".repeat(88), 16, { extraRightSpace: 0 })).toBe(
      208,
    );
    expect(
      getNoteHeight("あ".repeat(88), 16, { extraRightSpace: Number.NaN }),
    ).toBe(208);
  });

  it.each([14, 18, 24])(
    "%ipxで改行を増やしても高さは1行ぶんを超えて急増しない",
    (fontSize) => {
      for (let lines = 1; lines < 10; lines++) {
        const previous = getNoteHeight(
          `${"行\n".repeat(lines - 1)}行`,
          fontSize,
        );
        const next = getNoteHeight(`${"行\n".repeat(lines)}行`, fontSize);
        expect(next - previous).toBeLessThanOrEqual(Math.ceil(fontSize * 1.5));
      }
    },
  );

  it("文字サイズを12〜24pxの1px刻み、既定16pxとして共有する", () => {
    expect(NOTE_FONT_SIZE_RANGE).toEqual({ min: 12, max: 24, step: 1 });
    expect(NOTE_DEFAULT_FONT_SIZE).toBe(16);
  });

  it("不正な文字サイズの高さ計算は16pxで補完する", () => {
    expect(getNoteHeight("あ".repeat(240), Number.NaN)).toBe(
      getNoteHeight("あ".repeat(240), 16),
    );
  });

  it("短文は最小高さを使い、長文は文字サイズを保ったまま全文ぶん縦へ伸ばす", () => {
    expect(getNoteHeight("短文", 24)).toBe(NOTE_HEIGHT);

    const mediumAt14 = getNoteHeight("あ".repeat(240), 14);
    const mediumAt24 = getNoteHeight("あ".repeat(240), 24);
    const maximumAt24 = getNoteHeight("あ".repeat(2_000), 24);

    expect(mediumAt14).toBeGreaterThan(NOTE_HEIGHT);
    expect(mediumAt24).toBeGreaterThan(mediumAt14);
    expect(maximumAt24).toBeGreaterThan(mediumAt24);
  });

  it("改行と長い英数字列も内部スクロールへ切り替えず必要高へ反映する", () => {
    expect(
      getNoteHeight(Array.from({ length: 40 }, () => "行").join("\n"), 14),
    ).toBeGreaterThan(NOTE_HEIGHT);
    expect(getNoteHeight("W".repeat(500), 24)).toBeGreaterThan(NOTE_HEIGHT);
  });
});
