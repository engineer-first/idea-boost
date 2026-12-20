import { beforeEach, describe, expect, it } from "vitest";
import {
  isDemoSession,
  markDemoSession,
  SOLO_DEMO_PATH,
  withDemoLinkMark,
} from "./demo-session";
import { sanitizeBeforeSend } from "./posthog-options";

const open = (url: string) => window.history.replaceState(null, "", url);

beforeEach(() => {
  sessionStorage.clear();
  open("/");
});

describe("展示のデモの計測の印", () => {
  it("デモの入口・QR のリンク・そのログイン画面から、同じタブの続きに付く", () => {
    for (const url of [
      "/demo",
      "/login?next=%2Fdemo",
      SOLO_DEMO_PATH,
      `/login?next=${encodeURIComponent(SOLO_DEMO_PATH)}`,
      withDemoLinkMark("/invite/ABC234"),
      `/login?next=${encodeURIComponent(withDemoLinkMark("/invite/ABC234"))}`,
    ]) {
      sessionStorage.clear();
      open(url);
      expect(isDemoSession(), url).toBe(true);
      open("/rooms/r-1");
      expect(isDemoSession(), url).toBe(true);
    }
  });

  it("ふつうの画面には付かず、ホームへ戻るか、ふつうのルームを開くと外れる", () => {
    open("/rooms/r-1");
    expect(isDemoSession()).toBe(false);
    markDemoSession(true);
    expect(isDemoSession()).toBe(true);
    markDemoSession(false);
    expect(isDemoSession()).toBe(false);
    markDemoSession(true);
    open("/home");
    expect(isDemoSession()).toBe(false);
  });

  it("送るイベントに demo: true を付け、ふつうのときは何も足さない", () => {
    const send = () =>
      sanitizeBeforeSend({ event: "$pageview", properties: {} } as never);
    expect(send()?.properties).not.toHaveProperty("demo");
    markDemoSession(true);
    expect(send()?.properties).toMatchObject({ demo: true });
  });
});
