// 押すとページごと離れるボタンの記録。計測の読み込み前に離れても、次のページが送る。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const posthog = {
  __loaded: false,
  init: vi.fn(() => {
    posthog.__loaded = true;
  }),
  capture: vi.fn(),
};
vi.mock("posthog-js", () => ({ default: posthog }));

/** ページを 1 つ開く。読み込んだモジュールの状態は、ページごとに別になる。 */
async function openPage() {
  vi.resetModules();
  posthog.__loaded = false;
  const { captureAnalyticsEvent } = await import("./capture-event");
  const { startAnalytics } = await import("./start-analytics");
  return { captureAnalyticsEvent, startAnalytics };
}
const ctaCalls = () =>
  posthog.capture.mock.calls.filter(([event]) => event === "cta_clicked");

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
  sessionStorage.clear();
  posthog.capture.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("計測の読み込み前に押された cta_clicked", () => {
  it("押した直後にページごと離れても、次のページが押した時刻のまま 1 回だけ送る", async () => {
    const landing = await openPage();
    const pressedAt = Date.now();
    void landing.captureAnalyticsEvent("cta_clicked", {
      cta: "hero",
      page: "top",
    });
    // 計測が始まる前に離れ、ログインの画面が開く。
    const login = await openPage();
    await login.startAnalytics();
    expect(ctaCalls()).toEqual([
      [
        "cta_clicked",
        { cta: "hero", page: "top" },
        { timestamp: expect.any(Date) },
      ],
    ]);
    const sentAt: Date = ctaCalls()[0]?.[2].timestamp;
    expect(Math.abs(sentAt.getTime() - pressedAt)).toBeLessThan(1_000);

    // 「戻る」で前のページが続きから動いても、もう一度送らない。
    await landing.startAnalytics();
    await new Promise((resolve) => setTimeout(resolve, 10));
    await (await openPage()).startAnalytics();
    expect(ctaCalls()).toHaveLength(1);
  });

  it("同じページに居続けたら、計測が始まったときに 1 回だけ送る", async () => {
    const page = await openPage();
    const sending = page.captureAnalyticsEvent("cta_clicked", {
      cta: "header",
      page: "top",
    });
    await page.startAnalytics();
    await sending;
    expect(ctaCalls()).toHaveLength(1);
  });

  it("端末の控えには種類だけを残し、書いた文は残さない", async () => {
    const page = await openPage();
    void page.captureAnalyticsEvent("cta_clicked", {
      cta: "hero-issue",
      text: "空きコマに困っている",
    });
    const held = JSON.stringify({ ...sessionStorage });
    expect(held).toContain("hero-issue");
    expect(held).not.toContain("空きコマ");
  });

  it("控えを保存できないブラウザでも、同じページに居れば送る", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    const page = await openPage();
    const sending = page.captureAnalyticsEvent("cta_clicked", {
      cta: "header",
      page: "top",
    });
    await page.startAnalytics();
    await sending;
    expect(ctaCalls()).toHaveLength(1);
  });

  it("控えの形が崩れていても、計測を始められる", async () => {
    sessionStorage.setItem("idea-boost:held-events", '{"broken":true}');
    const page = await openPage();
    expect(await page.startAnalytics()).not.toBeNull();
    expect(ctaCalls()).toHaveLength(0);
  });
});
