// 画面閲覧以外のイベントは、選んだ項目の種類だけを送る。本文・名前・ID になりうる自由な文は送らない。
import { afterEach, describe, expect, it, vi } from "vitest";

const capture = vi.fn();
const posthog = { __loaded: true, capture };
vi.mock("posthog-js", () => ({ default: posthog }));
const started = vi.hoisted(() => ({
  wait: (): Promise<unknown> => Promise.resolve(null),
}));
vi.mock("./start-analytics", () => ({
  analyticsStarted: () => started.wait(),
}));

import { captureAnalyticsEvent, pickEventProperties } from "./capture-event";

afterEach(() => {
  vi.unstubAllEnvs();
  capture.mockClear();
  posthog.__loaded = true;
  started.wait = () => Promise.resolve(null);
});

describe("pickEventProperties", () => {
  it("英小文字・数字・ハイフンの短い値だけを残す", () => {
    expect(
      pickEventProperties({
        purpose: "business-plan",
        service: "chatgpt",
        text: "空きコマ掲示板",
        spaced: "two words",
        long: "a".repeat(41),
      }),
    ).toEqual({ purpose: "business-plan", service: "chatgpt" });
  });
});

describe("pickEventProperties の動画 ID", () => {
  it("video だけは YouTube の動画 ID の形（大文字・下線を含む 11 文字）を通す", () => {
    expect(
      pickEventProperties({ video: "Yc__CdOQe3g", other: "Yc__CdOQe3g" }),
    ).toEqual({ video: "Yc__CdOQe3g" });
    expect(pickEventProperties({ video: "動画のタイトル" })).toEqual({});
    expect(pickEventProperties({ video: "Yc__CdOQe3gX" })).toEqual({});
  });
});

describe("captureAnalyticsEvent", () => {
  it("本番でキーがあり計測が始まっていれば、整えた項目だけを送る", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
    await captureAnalyticsEvent("ai_handoff_opened", {
      service: "gemini",
      text: "本文",
    });
    expect(capture).toHaveBeenCalledWith("ai_handoff_opened", {
      service: "gemini",
    });
  });

  it("キーが無いビルドでは送らない", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "");
    await captureAnalyticsEvent("ai_handoff_opened", { service: "gemini" });
    expect(capture).not.toHaveBeenCalled();
  });

  it("計測が始まっていない（Do Not Track など）ときは送らない", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
    posthog.__loaded = false;
    await captureAnalyticsEvent("ai_handoff_opened", { service: "gemini" });
    expect(capture).not.toHaveBeenCalled();
  });

  it("計測の読み込み（ページの load か 3 秒後）より前に起きた操作は、読み込みを待ってから送る", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
    posthog.__loaded = false;
    const load = Promise.withResolvers<unknown>();
    started.wait = () => load.promise;
    const sending = captureAnalyticsEvent("login_method_chosen", {
      method: "guest",
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(capture).not.toHaveBeenCalled();
    posthog.__loaded = true;
    load.resolve(posthog);
    await sending;
    expect(capture).toHaveBeenCalledWith("login_method_chosen", {
      method: "guest",
    });
  });
});
