// カードについての自分の AI への依頼。待っている物と、何も変えずに終わった物を見分ける。
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ServerMessage } from "@/contracts/room-protocol";
import { useCardRequests } from "./use-card-requests";

const cardId = "61111111-1111-4111-8111-111111111111";
const edit = (status: string, undo: unknown[] = []) => ({
  id: crypto.randomUUID(),
  kind: "touch-edit",
  cardId,
  partId: "c1",
  message: "短く",
  status,
  undo,
  reply: null,
  createdAt: 1,
});

describe("useCardRequests", () => {
  it("待っている直しと、いちばん新しい直しが何も変えなかったことを返す", () => {
    const { result } = renderHook(() =>
      useCardRequests({ send: vi.fn(() => true) }),
    );
    const receive = (requests: unknown[]) =>
      act(
        () =>
          void result.current.applyMessage({
            type: "card-requests:updated",
            requests,
          } as ServerMessage),
      );
    receive([edit("working")]);
    expect(result.current.pendingEdits(cardId)).toHaveLength(1);
    expect(result.current.lastEdit(cardId)).toBeNull();
    receive([edit("answered")]);
    expect(result.current.pendingEdits(cardId)).toHaveLength(0);
    expect(result.current.lastEdit(cardId)).toEqual({
      partId: "c1",
      changed: false,
    });
    receive([
      edit("answered", [{ op: "remove", partId: "a1" }]),
      edit("answered"),
    ]);
    expect(result.current.lastEdit(cardId)?.changed).toBe(true);
    // 続けて頼んだ依頼がまだ待っていても、先に終わった直しの結果を返す。
    receive([edit("waiting"), edit("answered")]);
    expect(result.current.lastEdit(cardId)).toEqual({
      partId: "c1",
      changed: false,
    });
    // やめた依頼より前の結果は、もう出さない。
    receive([edit("canceled"), edit("answered")]);
    expect(result.current.lastEdit(cardId)).toBeNull();
    act(
      () =>
        void result.current.applyMessage({ type: "snapshot" } as ServerMessage),
    );
    expect(result.current.pendingCard(cardId)).toBeNull();
  });
});
