import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Note } from "@/features/notes";
import { useBoardDemo } from "./use-board-demo";

type Input = Parameters<typeof useBoardDemo>[0];
type State = Input["state"];

const decidedIdea: Partial<State> = {
  phase: { kind: "step", phase: 3, step: 5 },
  decision: { noteId: "n" } as unknown as State["decision"],
};

function setup(state: Partial<State> = {}, blocked = false) {
  const send = vi.fn();
  const onNext = vi.fn();
  const { result } = renderHook(() =>
    useBoardDemo({
      state: {
        demo: { theme: "lunch", isFacilitator: true },
        phase: { kind: "step", phase: 1, step: 3 },
        phaseRevision: 4,
        continuation: null,
        completedVoterIds: [],
        decision: null,
        outcomePublished: false,
        advanceNotice: { notice: null },
        ...state,
      } as State,
      roomId: "room-1",
      notes: [] as Note[],
      currentUserId: "me",
      blocked,
      send,
      onNext,
    }),
  );
  return { send, onNext, demo: result.current };
}

describe("useBoardDemo", () => {
  it("書く・投票のステップでは見本を入れ、そのほかのステップは次へ進む", () => {
    const write = setup({ phase: { kind: "step", phase: 1, step: 1 } });
    expect(write.demo.bar?.action).toBe("fill");
    write.demo.bar?.onAction("fill");
    expect(write.send).toHaveBeenCalledWith({
      type: "demo:fill",
      expectedPhaseRevision: 4,
    });

    const group = setup();
    expect(group.demo.bar?.action).toBe("next");
    group.demo.bar?.onAction("next");
    expect(group.onNext).toHaveBeenCalledOnce();
    expect(group.send).not.toHaveBeenCalled();
  });

  it("アイデアが決まったら、最後に成果を公開する", () => {
    const { demo, send } = setup(decidedIdea);
    expect(demo.bar?.action).toBe("publish");
    demo.bar?.onAction("publish");
    expect(send).toHaveBeenCalledWith({ type: "outcome:publish" });
  });

  it("切れている間と予告の間は押せない", () => {
    expect(setup().demo.bar?.disabled).toBe(false);
    expect(setup({}, true).demo.bar?.disabled).toBe(true);
    expect(
      setup({
        advanceNotice: {
          notice: { noticeId: "x" },
        } as unknown as State["advanceNotice"],
      }).demo.bar?.disabled,
    ).toBe(true);
  });

  it("成果を公開した後とデモでないルームでは、帯を出さず、ほかの部品にもデモの決まりを配らない", () => {
    for (const state of [{ outcomePublished: true }, { demo: null }]) {
      const { demo } = setup(state);
      expect(demo.bar).toBeNull();
      expect(demo.frame.leadsNext).toBe(false);
    }
  });

  it("来た人の画面の帯には、押すことを出さない", () => {
    const { demo } = setup({
      demo: { theme: "lunch", isFacilitator: false },
    } as Partial<State>);
    expect(demo.bar?.action).toBeNull();
    expect(demo.frame.leadsNext).toBe(false);
  });
});
