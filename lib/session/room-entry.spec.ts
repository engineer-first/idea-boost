// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  entersWithoutTicket,
  freshEntrySeconds,
  hasRoomEntryTime,
} from "./room-entry";

const user = {
  sub: "11111111-1111-4111-8111-111111111111",
  email: "owner@example.test",
  exp: 20000,
};
describe("入室に必要な残り時間", () => {
  afterEach(() => vi.unstubAllEnvs());
  it.each([
    [1999, true],
    [2000, true],
    [2001, false],
  ])("時刻 %s の境界", (now, expected) => {
    expect(hasRoomEntryTime(user, now)).toBe(expected);
  });
  it("未認証は認証を要求する", () =>
    expect(hasRoomEntryTime(null, 0)).toBe(false));
  it("PreviewではAccessで検証済みの1時間セッションで入室できる", () => {
    vi.stubEnv("PREVIEW_ENABLED", "true");
    expect(hasRoomEntryTime({ ...user, exp: 3600 }, 0)).toBe(true);
  });
  it.each([3599, 3600, 3601])("Previewの期限境界 %s", (now) => {
    vi.stubEnv("PREVIEW_ENABLED", "true");
    expect(hasRoomEntryTime({ ...user, exp: 3600 }, now)).toBe(now < 3600);
    expect(hasRoomEntryTime(null, now)).toBe(false);
  });
  it.each([undefined, "false"])(
    "Previewを有効にしなければ短いセッションで入室できない (%s)",
    (enabled) => {
      vi.stubEnv("PREVIEW_ENABLED", enabled);
      expect(hasRoomEntryTime({ ...user, exp: 3600 }, 0)).toBe(false);
    },
  );
});

describe("控えなしで入れる残り時間", () => {
  afterEach(() => vi.unstubAllEnvs());
  // 画面が開くまでの余裕（60 秒）を引いても 5 時間以上残るときだけ、控えを省ける。
  it.each([
    [1939, true],
    [1940, true],
    [1941, false],
    [2000, false],
  ])("時刻 %s の境界", (now, expected) => {
    expect(entersWithoutTicket(user, now)).toBe(expected);
  });
  it("未認証は省けない", () =>
    expect(entersWithoutTicket(null, 0)).toBe(false));
  // 開始待ちへ渡す残り時間は、控えを省ける時間と同じ境目で 0 になる。
  it.each([
    [1000, 940],
    [1940, 0],
    [1941, 0],
  ])("時刻 %s に開いた画面へ渡す残りは %s 秒", (now, seconds) => {
    expect(freshEntrySeconds(user, now)).toBe(seconds);
    if (seconds > 0)
      expect(hasRoomEntryTime(user, now + seconds + 59)).toBe(true);
  });
  it("未認証へ渡す残りは 0 秒", () =>
    expect(freshEntrySeconds(null, 0)).toBe(0));
  it("Previewでは期限の 60 秒前まで省ける", () => {
    vi.stubEnv("PREVIEW_ENABLED", "true");
    expect(entersWithoutTicket({ ...user, exp: 3600 }, 3539)).toBe(true);
    expect(entersWithoutTicket({ ...user, exp: 3600 }, 3540)).toBe(false);
    expect(freshEntrySeconds({ ...user, exp: 3600 }, 3000)).toBe(540);
  });
});
