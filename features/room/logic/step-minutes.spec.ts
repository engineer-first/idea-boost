import { describe, expect, it } from "vitest";
import { buildLobbyPhase, buildPhaseStep } from "@/contracts/phase.fixture";
import { getStepTimerDurationMs } from "./step-minutes";

describe("getStepTimerDurationMs", () => {
  it("待機室で変えたステップは、その時間でタイマーを始める", () => {
    expect(getStepTimerDurationMs(buildPhaseStep(1, 1), { "1-1": 5 })).toBe(
      5 * 60_000,
    );
    expect(getStepTimerDurationMs(buildPhaseStep(3, 3), { "3-3": 12 })).toBe(
      12 * 60_000,
    );
  });

  it("変えていないステップは進行ガイドの目安の時間にする", () => {
    expect(getStepTimerDurationMs(buildPhaseStep(1, 1), { "2-1": 9 })).toBe(
      3 * 60_000,
    );
    expect(getStepTimerDurationMs(buildPhaseStep(5, 1), {})).toBe(10 * 60_000);
    expect(getStepTimerDurationMs(buildLobbyPhase(), { "1-1": 9 })).toBe(
      3 * 60_000,
    );
  });
});
