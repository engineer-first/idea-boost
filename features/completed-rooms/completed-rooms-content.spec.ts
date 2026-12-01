import { describe, expect, it } from "vitest";
import appJa from "@/messages/ja/app.json";
import {
  formatCompletedDate,
  formatDeletedDate,
} from "./completed-rooms-content";

const SCENE_STATUS = appJa.completedRoomDetail.sceneStatus;

describe("formatCompletedDate", () => {
  it.each([
    [Date.UTC(2026, 9, 1, 4, 54), "2026年10月1日 13:54"],
    [Date.UTC(2026, 9, 31, 15, 5), "2026年11月1日 00:05"],
  ])("%iを日付と時刻が区別できる日本時間へ変換する", (value, expected) => {
    expect(formatCompletedDate(value, "ja")).toBe(expected);
  });
  it("英語表示では英語の日付にする", () => {
    expect(formatCompletedDate(Date.UTC(2026, 9, 1, 4, 54), "en")).toBe(
      "October 1, 2026 01:54 PM",
    );
  });
});

describe("SCENE_STATUS", () => {
  it("保存の失敗は反映待ちと別の文言で、失敗と分かるように示す", () => {
    expect(SCENE_STATUS.failed).not.toBe(SCENE_STATUS.pending);
    expect(SCENE_STATUS.failed).toContain("失敗");
  });
});

describe("formatDeletedDate", () => {
  it.each([
    ["ja", Date.UTC(2026, 10, 30, 15, 5), "2026年12月1日"],
    ["en", Date.UTC(2026, 10, 30, 15, 5), "December 1, 2026"],
  ])("%sでは日本時間の日付だけにする", (locale, value, expected) => {
    expect(formatDeletedDate(value, locale)).toBe(expected);
  });
});
