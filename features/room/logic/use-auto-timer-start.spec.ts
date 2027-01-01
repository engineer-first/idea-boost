import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SharingState } from "@/contracts/room-protocol";
import { useAutoTimerStart } from "./use-auto-timer-start";

type Input = Parameters<typeof useAutoTimerStart>[0];

const sharing = {
  revision: "3",
  status: "ready",
  startsAt: null,
  durationMs: 90_000,
} as unknown as SharingState;

function setup(overrides: Partial<Input> = {}) {
  const input: Input = {
    roomKey: "ABC123",
    phase: { kind: "step", phase: 1, step: 3 },
    phaseRevision: 2,
    guidePhaseKey: "1-3",
    startPhase: 1,
    members: [{ userId: "a" }, { userId: "b" }],
    connectedUserIds: ["b", "a"],
    currentUserId: "a",
    isDisconnected: false,
    blocked: false,
    timerIdle: true,
    stepMinutes: {},
    sharing: null,
    onTimerStart: vi.fn(),
    onSharingStart: vi.fn(),
    ...overrides,
  };
  const view = renderHook((props: Input) => useAutoTimerStart(props), {
    initialProps: input,
  });
  return {
    input,
    ...view,
    update: (next: Partial<Input>) => view.rerender({ ...input, ...next }),
  };
}

describe("useAutoTimerStart", () => {
  it("つながっている人のうち 1 人だけが、同じステップで 1 回だけ始める", () => {
    const { input, update } = setup();
    update({ members: [{ userId: "a" }] });
    expect(input.onTimerStart).toHaveBeenCalledOnce();

    const other = setup({ currentUserId: "b" });
    expect(other.input.onTimerStart).not.toHaveBeenCalled();
  });

  it("人を外している・進む途中・成果の公開後は始めず、解けたら始める", () => {
    const { input, update } = setup({ blocked: true });
    expect(input.onTimerStart).not.toHaveBeenCalled();
    update({ blocked: false });
    expect(input.onTimerStart).toHaveBeenCalledOnce();
  });

  it("切れている間は始めず、つながり直したときにまだ始まっていなければ送り直す", () => {
    const { input, update } = setup();
    update({ isDisconnected: true });
    expect(input.onTimerStart).toHaveBeenCalledOnce();
    update({ isDisconnected: false });
    expect(input.onTimerStart).toHaveBeenCalledTimes(2);
  });

  it("最初のステップは、案内を閉じてから始める", () => {
    const { input, result } = setup({
      phase: { kind: "step", phase: 1, step: 1 },
      guidePhaseKey: "1-1",
    });
    expect(input.onTimerStart).not.toHaveBeenCalled();
    act(() => result.current());
    expect(input.onTimerStart).toHaveBeenCalledOnce();
  });

  it("共有は、順番が決まったら発表を 1 回だけ始め、タイマーは始めない", () => {
    const { input, update } = setup({
      phase: { kind: "step", phase: 1, step: 2 },
      guidePhaseKey: "1-2",
      sharing,
    });
    update({ sharing: { ...sharing } });
    expect(input.onSharingStart).toHaveBeenCalledOnce();
    expect(input.onSharingStart).toHaveBeenCalledWith(90_000);
    expect(input.onTimerStart).not.toHaveBeenCalled();
  });

  it.each([
    { name: "始まる時刻が決まっている", next: { startsAt: 1_000 } },
    { name: "もう発表している", next: { status: "active" as const } },
  ])("共有で$nameときは送らない", ({ next }) => {
    const { input } = setup({
      phase: { kind: "step", phase: 1, step: 2 },
      guidePhaseKey: "1-2",
      sharing: { ...sharing, ...next },
    });
    expect(input.onSharingStart).not.toHaveBeenCalled();
  });
});
