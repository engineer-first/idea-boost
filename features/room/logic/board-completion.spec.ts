import { describe, expect, it } from "vitest";
import { boardFlowStepsOf, defaultFlowSteps } from "@/contracts/flow-steps";
import { boardCompletionOf } from "./board-completion";

describe("板の完了（成果を残す）", () => {
  const preset = boardFlowStepsOf(null, [], 1);

  it("並べ替えていないルームは今と同じく、3-5 でアイデアを決めたら完了できる", () => {
    const phase = { kind: "step", phase: 3, step: 5 } as const;
    expect(
      boardCompletionOf({
        phase,
        flowSteps: preset,
        ideaDecided: false,
        candidateCount: 1,
      }),
    ).toEqual({ isFinalStep: true, canComplete: false });
    expect(
      boardCompletionOf({
        phase,
        flowSteps: preset,
        ideaDecided: true,
        candidateCount: 1,
      }),
    ).toEqual({ isFinalStep: true, canComplete: true });
    expect(
      boardCompletionOf({
        phase: { kind: "step", phase: 3, step: 4 },
        flowSteps: preset,
        ideaDecided: true,
        candidateCount: 1,
      }).isFinalStep,
    ).toBe(false);
  });

  it("自由に並べたルームは、流れの最後のステップで、アイデアの決定が無くても完了できる（ADR 0045）", () => {
    const steps = boardFlowStepsOf(
      [...defaultFlowSteps([], 1).filter((step) => step.id !== "3-5")].filter(
        (step) => step.phase !== 2,
      ),
      [],
      1,
    );
    const lastVote = {
      kind: "step",
      phase: 3,
      step: 4,
      stepKind: "vote",
      stepId: "3-4",
    } as const;
    expect(
      boardCompletionOf({
        phase: lastVote,
        flowSteps: steps,
        ideaDecided: false,
        candidateCount: 2,
      }),
    ).toEqual({ isFinalStep: true, canComplete: true });
  });

  it("自由に並べたルームで最後が候補のある決定なら、決めるまで完了できない", () => {
    const steps = boardFlowStepsOf(
      [
        { id: "3-1", phase: 3, kind: "write" },
        { id: "3-5", phase: 3, kind: "decide" },
        { id: "3-2", phase: 3, kind: "share" },
        { id: "xd3", phase: 3, kind: "decide" },
      ],
      [],
      3,
    );
    const phase = {
      kind: "step",
      phase: 3,
      step: 4,
      stepKind: "decide",
      stepId: "xd3",
    } as const;
    expect(
      boardCompletionOf({
        phase,
        flowSteps: steps,
        ideaDecided: false,
        candidateCount: 1,
      }),
    ).toEqual({ isFinalStep: true, canComplete: false });
    expect(
      boardCompletionOf({
        phase,
        flowSteps: steps,
        ideaDecided: false,
        candidateCount: 0,
      }),
    ).toEqual({ isFinalStep: true, canComplete: true });
  });
});
