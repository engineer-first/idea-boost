import { describe, expect, it } from "vitest";
import {
  FEEDBACK_TARGETS,
  FeedbackTargetSchema,
  feedbackTargetOf,
} from "./feedback";
import {
  type FlowStepItem,
  firstFlowPhase,
  nextFlowPhase,
  recommendedFlowSteps,
} from "./flow-steps";
import { getRoomPhaseLabel, type RoomPhase } from "./phase";

const labelOf = (target: string) =>
  FEEDBACK_TARGETS.find((item) => item.value === target)?.label;

function walk(steps: readonly FlowStepItem[]): RoomPhase[] {
  const phases = [firstFlowPhase(steps)];
  while (phases.length < steps.length)
    phases.push(nextFlowPhase(phases[phases.length - 1], steps));
  return phases;
}

describe("ルームの進行状態から選ぶ意見の対象", () => {
  it.each(
    walk(recommendedFlowSteps(1)).map(
      (phase) => [getRoomPhaseLabel(phase), phase] as const,
    ),
  )("既定の流れの %s では、同じ番号と名前の対象を選ぶ", (label, phase) => {
    expect(labelOf(feedbackTargetOf(phase))).toBe(label);
  });

  it("問いのグループ化がある流れでも、投票と決定は保存済みの意見と同じ値で記録する", () => {
    const targets = walk(recommendedFlowSteps(1)).map(feedbackTargetOf);
    expect(targets.slice(5, 10)).toEqual([
      "2-1",
      "2-2",
      "xgroup2",
      "2-3",
      "2-4",
    ]);
  });

  it.each([
    [{ kind: "step", phase: 2, step: 3 }, "2-3"],
    [{ kind: "step", phase: 2, step: 4 }, "2-4"],
    [{ kind: "step", phase: 1, step: 3 }, "1-3"],
  ] as const)("並びを持たないルームの %o では %s を選ぶ", (phase, target) => {
    expect(feedbackTargetOf(phase)).toBe(target);
  });

  it("足した2回目の投票では、同じフェーズの投票を選ぶ", () => {
    expect(
      feedbackTargetOf({
        kind: "step",
        phase: 2,
        step: 6,
        stepKind: "vote",
        stepId: "xsecondvote",
      }),
    ).toBe("2-3");
  });

  it.each([
    { kind: "lobby" },
    { kind: "free" },
    { kind: "step", phase: 3, step: 3, stepKind: "group", stepId: "xgroup3" },
  ] as const)("対象の一覧に無い %o では「ステップ不明」を選ぶ", (phase) => {
    expect(feedbackTargetOf(phase)).toBe("unknown");
  });

  it.each(["2-5", "xgroup3", "", "2-3 投票"])(
    "一覧に無い対象「%s」は受け付けない",
    (target) => {
      expect(FeedbackTargetSchema.safeParse(target).success).toBe(false);
    },
  );
});
