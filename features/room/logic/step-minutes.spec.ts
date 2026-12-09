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

describe("並べ替えた並び（ADR 0045）の時間は、位置でなくステップの識別子で引く", () => {
  // 課題の3番目に投票（1-4）を置いた並び。位置は 1-3 だが、時間と目安は投票のもの。
  const moved = {
    kind: "step",
    phase: 1,
    step: 3,
    stepKind: "vote",
    stepId: "1-4",
  } as const;

  it("変えた時間は、そのステップの識別子の時間を使う", () => {
    expect(getStepTimerDurationMs(moved, { "1-3": 9, "1-4": 4 })).toBe(
      4 * 60_000,
    );
  });

  it("変えていなければ、そのステップの識別子の進行ガイドの目安を使う", () => {
    expect(getStepTimerDurationMs(moved, {})).toBe(
      getStepTimerDurationMs(buildPhaseStep(4, 1), {}),
    );
  });

  it("足したステップ（x の識別子）は、変えた時間を持たず、その位置の種類の進行ガイドの目安を使う", () => {
    const added = {
      kind: "step",
      phase: 3,
      step: 1,
      stepKind: "write",
      stepId: "x1",
    } as const;
    expect(getStepTimerDurationMs(added, { "3-1": 9 })).toBe(
      getStepTimerDurationMs(buildPhaseStep(1, 3), {}),
    );
  });
});
