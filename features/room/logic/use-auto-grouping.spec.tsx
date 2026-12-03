import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { RoomPhase } from "@/contracts/phase";
import type { ClientMessage, ProtocolNote } from "@/contracts/room-protocol";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { useAutoGrouping } from "./use-auto-grouping";

const STEP_1_3: RoomPhase = { kind: "step", phase: 1, step: 3 };
const STEP_1_4: RoomPhase = { kind: "step", phase: 1, step: 4 };
const notes = ["a", "b", "c"].map((id) =>
  buildNote({ id, content: `付箋 ${id}`, visibility: "shared" }),
);

function setup(
  initial: {
    phase?: RoomPhase;
    notes?: ProtocolNote[];
    connected?: boolean;
  } = {},
) {
  const send = vi.fn<(message: ClientMessage) => boolean | undefined>();
  const hook = renderHook(
    (props) =>
      useAutoGrouping({
        send,
        createId: () => "op-1",
        phaseRevision: 7,
        ...props,
      }),
    {
      initialProps: {
        phase: initial.phase ?? STEP_1_3,
        notes: initial.notes ?? notes,
        connected: initial.connected ?? true,
      },
    },
  );
  return { ...hook, send };
}

describe("AI でグループ分けのボタン", () => {
  it("1-3 に来て接続していれば、準備の要求を1回だけ送る", () => {
    const { send, rerender } = setup({ connected: false });
    expect(send).not.toHaveBeenCalled();
    rerender({ phase: STEP_1_3, notes, connected: true });
    rerender({ phase: STEP_1_3, notes: [...notes], connected: true });
    expect(send.mock.calls).toEqual([[{ type: "group:auto:prepare" }]]);
  });

  it("つなぎ直したら準備の要求を送り直す（計算はサーバーが重ねない）", () => {
    const { send, rerender } = setup();
    rerender({ phase: STEP_1_3, notes, connected: false });
    rerender({ phase: STEP_1_3, notes, connected: true });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("1-3 以外や、文のある共有付箋が3枚未満なら出さず、要求も送らない", () => {
    const other = setup({ phase: STEP_1_4 });
    expect(other.result.current.visible).toBe(false);
    expect(other.send).not.toHaveBeenCalled();
    const few = setup({ notes: notes.slice(0, 2) });
    expect(few.result.current.visible).toBe(false);
    expect(few.send).not.toHaveBeenCalled();
  });

  it("サーバーの状態をボタンに出す", () => {
    const { result } = setup();
    expect(result.current.status).toBe("idle");
    act(() => {
      result.current.applyMessage({
        type: "group:auto:state",
        status: "computing",
      });
    });
    expect(result.current.status).toBe("computing");
    act(() => {
      result.current.applyMessage({
        type: "group:auto:state",
        status: "unavailable",
        reason: "disabled",
      });
    });
    expect(result.current.status).toBe("unavailable");
    expect(result.current.disabled).toBe(true);
  });

  it("押すと当てはめを送り、結果が届くまで二重に送らない", () => {
    const { result, send } = setup();
    send.mockClear();
    act(() => result.current.apply());
    act(() => result.current.apply());
    expect(send.mock.calls).toEqual([
      [
        {
          type: "group:auto:apply",
          operationId: "op-1",
          expectedPhaseRevision: 7,
        },
      ],
    ]);
    expect(result.current.pending).toBe(true);
    act(() => {
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "op-1",
        status: "accepted",
      });
    });
    expect(result.current.pending).toBe(false);
    expect(result.current.failure).toBeNull();
  });

  it("自分の当てはめが通ったときだけ、全体を表示する合図を進める", () => {
    const { result } = setup();
    expect(result.current.appliedCount).toBe(0);
    act(() => {
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "someone-else",
        status: "accepted",
      });
    });
    expect(result.current.appliedCount).toBe(0);
    act(() => result.current.apply());
    act(() => {
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "op-1",
        status: "accepted",
      });
    });
    expect(result.current.appliedCount).toBe(1);
  });

  it("断られたときは、全体を表示する合図を進めない", () => {
    const { result } = setup();
    act(() => result.current.apply());
    act(() => {
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "op-1",
        status: "rejected",
        reason: "だめ",
      });
    });
    expect(result.current.appliedCount).toBe(0);
  });

  it("断られたら理由を返し、もう一度押せる", () => {
    const { result } = setup();
    act(() => result.current.apply());
    act(() => {
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "op-1",
        status: "rejected",
        reason: "AI でグループに分けられませんでした。",
      });
    });
    expect(result.current.pending).toBe(false);
    expect(result.current.failure).toEqual({
      operationId: "op-1",
      message: "AI でグループに分けられませんでした。",
    });
    expect(result.current.disabled).toBe(false);
  });

  it("操作の前に断られた（error）ときも、待ちを解いて理由を返す", () => {
    const { result } = setup();
    act(() => result.current.apply());
    act(() => {
      result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "今はこの操作を行えません。",
        operationId: "op-1",
      });
    });
    expect(result.current.pending).toBe(false);
    expect(result.current.failure?.message).toBe("今はこの操作を行えません。");
  });

  it("送れなかったら押せる状態に戻す", () => {
    const { result, send } = setup();
    send.mockReturnValue(false);
    act(() => result.current.apply());
    expect(result.current.pending).toBe(false);
  });
});
