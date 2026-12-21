// 計測を始めるとき、LP の A/B テストで見せた変種を最初の $pageview から載せる。
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LANDING_TEST } from "@/contracts/landing-test";

const posthog = { init: vi.fn(), register: vi.fn() };
vi.mock("posthog-js", () => ({ default: posthog }));
vi.mock("./landing-test-properties", () => ({
  landingTestProperties: () => ({ lp_test: LANDING_TEST.id, lp_variant: "b" }),
}));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("初期化が終わったとき（最初の $pageview の前）に、LP で見せた変種を super property にする", async () => {
  const { startAnalytics } = await import("./start-analytics");
  await startAnalytics();
  const options = posthog.init.mock.calls[0]?.[1];
  expect(options?.api_host).toBeDefined();
  options.loaded(posthog);
  expect(posthog.register).toHaveBeenCalledWith({
    lp_test: LANDING_TEST.id,
    lp_variant: "b",
  });
});

it("管理の画面（admin.ideaboost.dev）では計測を読み込まない", async () => {
  vi.stubGlobal("location", { hostname: "admin.ideaboost.dev" });
  try {
    const { startAnalytics } = await import("./start-analytics");
    expect(await startAnalytics()).toBeNull();
    expect(posthog.init).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
