import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ServerMessage } from "@/contracts/room-protocol";
import type { Note } from "@/features/notes";
import { useGroupEdits } from "./use-group-edits";

const notes = [
  { id: "a", x: 0, y: 0, content: "", fontSize: undefined },
  { id: "b", x: 300, y: 40, content: "", fontSize: undefined },
  { id: "far", x: 9_000, y: 9_000, content: "", fontSize: undefined },
] as unknown as Note[];

function setup(isFreeBoard: boolean) {
  const send = vi.fn(
    (_message: { type: string; operationId?: string }) => true,
  );
  const onRevealBounds = vi.fn();
  const { result } = renderHook(() =>
    useGroupEdits({
      isFreeBoard,
      groups: { createGroup: vi.fn(), deleteGroup: vi.fn() },
      notes,
      onRevealBounds,
      send,
    }),
  );
  const arrange = () => {
    act(() => result.current.arrange("group", ["a", "b"]));
    return send.mock.calls[0]?.[0].operationId;
  };
  const reply = (operationId: string | undefined, status: string) =>
    act(() =>
      result.current.applyMessage({
        type: "note:move:result",
        operationId,
        status,
      } as ServerMessage),
    );
  return { onRevealBounds, arrange, reply };
}

describe("useGroupEdits", () => {
  it("フリーボードで寄せたら、寄せた付箋だけが入る範囲へ、押した人の視点を 1 回動かす", () => {
    const { onRevealBounds, arrange, reply } = setup(true);
    const operationId = arrange();
    reply("ほかの操作", "accepted");
    expect(onRevealBounds).not.toHaveBeenCalled();
    reply(operationId, "accepted");
    reply(operationId, "accepted");
    expect(onRevealBounds).toHaveBeenCalledOnce();
    expect(onRevealBounds.mock.calls[0]?.[0]).toMatchObject({ x: 0, y: 0 });
    expect(onRevealBounds.mock.calls[0]?.[0].width).toBeLessThan(1_000);
  });

  it("寄せられなかったとき・本流の整理では、視点を動かさない", () => {
    const refused = setup(true);
    refused.reply(refused.arrange(), "conflict");
    expect(refused.onRevealBounds).not.toHaveBeenCalled();

    const flow = setup(false);
    flow.reply(flow.arrange(), "accepted");
    expect(flow.onRevealBounds).not.toHaveBeenCalled();
  });
});
