// 運営チームの端末に印を付け、流入の数字からメンバー自身のアクセスを除けるようにする。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const posthog = {
  init: vi.fn(),
  register: vi.fn(),
  unregister: vi.fn(),
  setPersonProperties: vi.fn(),
  is_capturing: vi.fn(() => true),
};
vi.mock("posthog-js", () => ({ default: posthog }));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  posthog.is_capturing.mockReturnValue(true);
});

describe("setTeamDevice", () => {
  it("覚えると、以後のイベントと person の両方に is_team: true を付ける", async () => {
    const { setTeamDevice } = await import("./team-device");
    await expect(setTeamDevice(true)).resolves.toBe("saved");
    expect(posthog.register).toHaveBeenCalledWith({ is_team: true });
    expect(posthog.setPersonProperties).toHaveBeenCalledWith({
      is_team: true,
    });
  });

  it("外すと、以後のイベントから印を外し、person を is_team: false にする", async () => {
    const { setTeamDevice } = await import("./team-device");
    await expect(setTeamDevice(false)).resolves.toBe("saved");
    expect(posthog.unregister).toHaveBeenCalledWith("is_team");
    expect(posthog.setPersonProperties).toHaveBeenCalledWith({
      is_team: false,
    });
  });

  it("計測を読み込んでいた画面でも、初期化は 1 回だけにする", async () => {
    const { startAnalytics } = await import("./start-analytics");
    const { setTeamDevice } = await import("./team-device");
    void startAnalytics();
    await setTeamDevice(true);
    expect(posthog.init).toHaveBeenCalledTimes(1);
  });

  it("キーが無いビルドでは何もせず、計測していないと返す", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "");
    const { setTeamDevice } = await import("./team-device");
    await expect(setTeamDevice(true)).resolves.toBe("not-measured");
    expect(posthog.register).not.toHaveBeenCalled();
    expect(posthog.setPersonProperties).not.toHaveBeenCalled();
  });

  it("Do Not Track などで送らない端末では、person を作らない", async () => {
    posthog.is_capturing.mockReturnValue(false);
    const { setTeamDevice } = await import("./team-device");
    await expect(setTeamDevice(true)).resolves.toBe("not-measured");
    expect(posthog.setPersonProperties).not.toHaveBeenCalled();
  });
});
