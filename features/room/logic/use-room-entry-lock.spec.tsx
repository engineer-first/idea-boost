import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { useRoomEntryLock } from "./use-room-entry-lock";

function snapshot(entryLocked?: boolean): ServerMessage {
  return {
    type: "snapshot",
    notes: [],
    members: [],
    phase: { kind: "lobby" },
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 0,
    ...(entryLocked === undefined ? {} : { entryLocked }),
  };
}

describe("入室の締め切り", () => {
  it("snapshot の状態を出し、切り替えを送り、結果が届くまで二重に送らない", () => {
    const send = vi.fn((_message: ClientMessage) => true);
    const { result } = renderHook(() =>
      useRoomEntryLock({ connected: true, blocked: false, send }),
    );
    expect(result.current.disabled).toBe(true);
    act(() => {
      result.current.applyMessage(snapshot(false));
    });
    expect(result.current.locked).toBe(false);
    expect(result.current.disabled).toBe(false);

    act(() => {
      result.current.setLocked(true);
      result.current.setLocked(true);
    });
    expect(send).toHaveBeenCalledOnce();
    const sent = send.mock.calls[0]?.[0] as Extract<
      ClientMessage,
      { type: "room:entry-lock" }
    >;
    expect(sent).toMatchObject({ type: "room:entry-lock", locked: true });
    expect(result.current.pending).toBe(true);

    act(() => {
      result.current.applyMessage({
        type: "room:entry-lock-changed",
        locked: true,
        operationId: sent.operationId,
      });
    });
    expect(result.current.locked).toBe(true);
    expect(result.current.pending).toBe(false);
  });

  it("ほかの参加者の切り替えも反映する", () => {
    const send = vi.fn((_message: ClientMessage) => true);
    const { result } = renderHook(() =>
      useRoomEntryLock({ connected: true, blocked: false, send }),
    );
    act(() => {
      result.current.applyMessage(snapshot(false));
      result.current.applyMessage({
        type: "room:entry-lock-changed",
        locked: true,
        operationId: crypto.randomUUID(),
      });
    });
    expect(result.current.locked).toBe(true);
  });

  it("締め切りを知らない旧サーバーでは切り替えを出さない", () => {
    const send = vi.fn((_message: ClientMessage) => true);
    const { result } = renderHook(() =>
      useRoomEntryLock({ connected: true, blocked: false, send }),
    );
    act(() => {
      result.current.applyMessage(snapshot());
    });
    expect(result.current.supported).toBe(false);
  });

  it("拒否されたら状態を戻し、理由を出す", () => {
    const send = vi.fn((_message: ClientMessage) => true);
    const { result } = renderHook(() =>
      useRoomEntryLock({ connected: true, blocked: false, send }),
    );
    act(() => {
      result.current.applyMessage(snapshot(false));
    });
    act(() => {
      result.current.setLocked(true);
    });
    const sent = send.mock.calls[0]?.[0] as Extract<
      ClientMessage,
      { type: "room:entry-lock" }
    >;
    let handled = false;
    act(() => {
      handled = result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "この操作を行う権限がありません。",
        operationId: sent.operationId,
      });
    });
    expect(handled).toBe(true);
    expect(result.current.locked).toBe(false);
    expect(result.current.pending).toBe(false);
    expect(result.current.error).toBe("この操作を行う権限がありません。");
  });
});
