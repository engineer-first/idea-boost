import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { useDecisionMode } from "./use-decision-mode";

type Input = Parameters<typeof useDecisionMode>[0];

function setup(overrides: Partial<Input> = {}) {
  const props: Input = {
    phase: buildPhaseStep(5),
    phaseKey: "1-5",
    decidedNoteId: null,
    notes: [
      buildNote({ id: "a", content: "案A" }),
      buildNote({ id: "b", content: "案B" }),
      buildNote({ id: "c", content: "案C" }),
    ],
    permissions: { canDecide: true, canExcludeNote: true },
    commenting: false,
    freeDeciding: false,
    blocked: false,
    connected: true,
    candidatePending: false,
    controlsDisabled: false,
    outcomePublished: false,
    hasActiveGesture: () => false,
    onLeaveFreeDecide: vi.fn(),
    onStopCommenting: vi.fn(),
    onDeselectNotes: vi.fn(),
    onNoteDecide: vi.fn(),
    onRunoff: vi.fn(),
    onDecisionClear: vi.fn(),
    ...overrides,
  };
  const view = renderHook((input: Input) => useDecisionMode(input), {
    initialProps: props,
  });
  return { ...view, props };
}

describe("useDecisionMode", () => {
  it("決選投票の予告の間は付箋を選び替えられず、止めたら選んでいた付箋のまま続けられる", () => {
    const { result, rerender, props } = setup();
    act(() => result.current.runoffEntry?.onStart());
    act(() => result.current.runoffPicks?.onToggle("b"));
    expect([...(result.current.runoffPicks?.picked ?? [])]).toEqual(["a", "c"]);

    rerender({ ...props, controlsDisabled: true });
    expect(result.current.runoffPicks?.disabled).toBe(true);

    rerender({ ...props, controlsDisabled: false });
    expect(result.current.runoffPicks?.disabled).toBe(false);
    expect([...(result.current.runoffPicks?.picked ?? [])]).toEqual(["a", "c"]);
    act(() => result.current.runoffPicking?.onStart());
    expect(props.onRunoff).toHaveBeenCalledExactlyOnceWith(["a", "c"]);
  });

  it("決選投票の付箋を選んでいる間に決定が届いたら、選ぶのをやめる", () => {
    const { result, rerender, props } = setup();
    act(() => result.current.runoffEntry?.onStart());
    rerender({ ...props, decidedNoteId: "a" });
    expect(result.current.runoffPicks).toBeNull();
    rerender({ ...props, decidedNoteId: null });
    expect(result.current.runoffPicks).toBeNull();
    expect(result.current.isAdopting).toBe(true);
  });

  it.each([
    ["切断", { connected: false }],
    ["一時停止", { blocked: true }],
    ["コメント", { commenting: true }],
  ] as const)(
    "除外のはんこは、%sの間は押せず、明けたら持ったまま続けられる",
    (_name, stopped) => {
      const { result, rerender, props } = setup();
      act(() => result.current.tray.onModeChange("exclude"));
      expect(result.current.isExcluding).toBe(true);
      rerender({ ...props, ...stopped });
      expect(result.current.isExcluding).toBe(false);
      rerender(props);
      expect(result.current.isExcluding).toBe(true);
    },
  );

  it("除外のはんこは、ほかの人が決めて取り消した後も持ったまま", () => {
    const { result, rerender, props } = setup();
    act(() => result.current.tray.onModeChange("exclude"));
    rerender({ ...props, decidedNoteId: "a" });
    expect(result.current.isExcluding).toBe(false);
    rerender(props);
    expect(result.current.isExcluding).toBe(true);
  });

  it("除外・戻すの応答を待っている間は、付箋を押しても決めない", () => {
    const { result, rerender, props } = setup({ candidatePending: true });
    act(() => result.current.adoptNote("a"));
    expect(props.onNoteDecide).not.toHaveBeenCalled();
    rerender({ ...props, candidatePending: false });
    act(() => result.current.adoptNote("a"));
    expect(props.onNoteDecide).toHaveBeenCalledExactlyOnceWith("a");
  });

  it("決定の返事を待つ間に切れたら、つなぎ直した後にもう一度押せる", () => {
    const { result, rerender, props } = setup();
    act(() => result.current.adoptNote("a"));
    expect(result.current.isAdopting).toBe(false);
    rerender({ ...props, connected: false });
    expect(result.current.isAdopting).toBe(false);
    rerender(props);
    expect(result.current.isAdopting).toBe(true);
  });

  it("返事を待っていないときに断りが届いても、選んでいるモードは変えない", () => {
    const { result, rerender, props } = setup();
    act(() => result.current.leave());
    rerender({ ...props, refusalCount: 1 });
    expect(result.current.isAdopting).toBe(false);
  });

  it.each([
    ["決定のステップ", buildPhaseStep(5), true],
    ["フリーボード", { kind: "free" }, true],
    ["決定の後に続く共有", buildPhaseStep(2), false],
  ] as const)("決定の取り消しを出すか：%s", (_name, phase, shown) => {
    const { result } = setup({ phase, decidedNoteId: "a" });
    expect(result.current.clear !== undefined).toBe(shown);
  });
});
