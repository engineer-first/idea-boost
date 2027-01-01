import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";

vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: vi.fn(),
}));

import { useBoardActivity } from "./use-board-activity";

type Input = Parameters<typeof useBoardActivity>[0];

function setup(overrides: Partial<Input> = {}) {
  const props: Input = {
    phase: { kind: "free" },
    investing: false,
    drawingAvailable: true,
    isPhoneBoard: false,
    isBusy: () => false,
    onToolChange: vi.fn(),
    onEnterComment: vi.fn(),
    onDeselectNotes: vi.fn(),
    ...overrides,
  };
  const view = renderHook((input: Input) => useBoardActivity(input), {
    initialProps: props,
  });
  return { ...view, props };
}

/** いましていることの一覧。2 つ以上が並んだら、同時に持っている。 */
function doing(activity: ReturnType<typeof useBoardActivity>): string[] {
  return [
    activity.isFreeVoting && "投票",
    activity.isFreeDeciding && "決定",
    activity.isCommenting && "コメント",
    activity.tool !== "select" && activity.tool,
  ].filter((name) => name !== false);
}

describe("useBoardActivity", () => {
  it("フリーボードの投票・決定・コメント・ペンは、後から選んだ 1 つだけを持つ", () => {
    const { result } = setup();
    const choose = {
      投票: () => result.current.toggleFreeVote(),
      決定: () => result.current.toggleFreeDecide(),
      コメント: () => result.current.toggleComment(),
      pen: () => void result.current.changeTool("pen"),
    };
    const names = Object.keys(choose) as (keyof typeof choose)[];
    for (const before of names) {
      for (const after of names) {
        if (before === after) continue;
        act(choose[before]);
        expect(doing(result.current)).toEqual([before]);
        act(choose[after]);
        expect(doing(result.current)).toEqual([after]);
        // 次の組のために、何もしていない状態へ戻す。
        act(() => void result.current.changeTool("select"));
        if (result.current.isFreeVoting) act(choose.投票);
        if (result.current.isFreeDeciding) act(choose.決定);
        expect(doing(result.current)).toEqual([]);
      }
    }
  });

  it("書けないステップへ移ったら、コメントを書くモードと開いたコメントを閉じ、戻っても開き直さない", () => {
    const { result, rerender, props } = setup({ phase: buildPhaseStep(3) });
    act(() => result.current.toggleComment());
    act(() => result.current.openNoteComment("note-1", true));
    expect(result.current.isCommenting).toBe(true);
    expect(result.current.openComment).toEqual({
      noteId: "note-1",
      write: true,
    });

    rerender({ ...props, phase: buildPhaseStep(2) });
    expect(result.current.isCommenting).toBe(false);
    expect(result.current.openComment).toBeNull();

    rerender({ ...props, phase: buildPhaseStep(3) });
    expect(result.current.isCommenting).toBe(false);
    expect(result.current.openComment).toBeNull();
  });
});
