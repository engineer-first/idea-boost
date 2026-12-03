import { describe, expect, it } from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { buildSharingState } from "@/contracts/room-protocol.fixture";
import { canRestartWriting } from "./back-actions";

describe("canRestartWriting", () => {
  it.each([
    [1, 3],
    [3, 3],
  ] as const)("%d-%d では書き足しへ戻れる", (phase, step) => {
    expect(canRestartWriting(buildPhaseStep(step, phase), null)).toBe(true);
  });

  it.each([
    [1, 1],
    [1, 2],
    [2, 2],
    [2, 3],
    [1, 4],
    [1, 5],
    [3, 4],
  ] as const)(
    "%d-%d（共有していない）では書き足しへ戻れない",
    (phase, step) => {
      expect(canRestartWriting(buildPhaseStep(step, phase), null)).toBe(false);
    },
  );

  it.each([1, 2, 3] as const)(
    "%d-2 の共有中は戻れず、一巡したら戻れる",
    (phaseNumber) => {
      const phase = buildPhaseStep(2, phaseNumber);
      expect(
        canRestartWriting(
          phase,
          buildSharingState({ status: "active", startsAt: null }),
        ),
      ).toBe(false);
      expect(
        canRestartWriting(
          phase,
          buildSharingState({
            status: "complete",
            currentIndex: null,
            results: ["done", "done", "done"],
          }),
        ),
      ).toBe(true);
    },
  );
});
