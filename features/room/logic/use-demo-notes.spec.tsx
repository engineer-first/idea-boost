import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DEMO_NOTE_SETS } from "@/contracts/demo-notes";
import type { RoomPhase } from "@/contracts/phase";
import type { ClientMessage, ProtocolNote } from "@/contracts/room-protocol";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { useDemoNotes, useDemoNotesRequested } from "./use-demo-notes";

const STEP_1_3: RoomPhase = { kind: "step", phase: 1, step: 3 };

function setup(
  initial: {
    requested?: boolean;
    phase?: RoomPhase;
    notes?: ProtocolNote[];
  } = {},
) {
  const send = vi.fn<(message: ClientMessage) => boolean | undefined>(
    () => true,
  );
  const hook = renderHook((props) => useDemoNotes({ send, ...props }), {
    initialProps: {
      requested: initial.requested ?? true,
      phase: initial.phase ?? STEP_1_3,
      notes: initial.notes ?? [],
    },
  });
  return { ...hook, send };
}

describe("デモの付箋の入口", () => {
  it("URL で頼まれていなければ出さない", () => {
    const { result } = setup({ requested: false });
    expect(result.current.visible).toBe(false);
  });

  it("整理のステップ（1-3）以外では出さない", () => {
    for (const phase of [
      { kind: "lobby" },
      { kind: "step", phase: 1, step: 2 },
      { kind: "step", phase: 1, step: 4 },
      { kind: "free" },
    ] as const satisfies readonly RoomPhase[])
      expect(setup({ phase }).result.current.visible).toBe(false);
  });

  it("選んだセットを送る。付箋が届くまでは入れたことにしない（断られたら選び直せる）", () => {
    const { result, send } = setup();
    expect(result.current.visible).toBe(true);
    act(() => result.current.add("hackathon"));
    expect(send.mock.calls).toEqual([
      [{ type: "demo:notes:add", set: "hackathon" }],
    ]);
    expect(result.current.added).toEqual([]);
  });

  it("盤面にセットの付箋が届いたら、そのセットを入れたことにする", () => {
    const { result, send } = setup({
      notes: [
        buildNote({
          id: "a",
          visibility: "shared",
          content: DEMO_NOTE_SETS["class-retro"][0] ?? "",
        }),
      ],
    });
    expect(result.current.added).toEqual(["class-retro"]);
    act(() => result.current.add("class-retro"));
    expect(send).not.toHaveBeenCalled();
  });
});

describe("URL の ?demo", () => {
  it("付いていれば入口を頼む", () => {
    window.history.replaceState(null, "", "/rooms/x?demo");
    expect(renderHook(() => useDemoNotesRequested()).result.current).toBe(true);
    window.history.replaceState(null, "", "/rooms/x");
    expect(renderHook(() => useDemoNotesRequested()).result.current).toBe(
      false,
    );
  });
});
