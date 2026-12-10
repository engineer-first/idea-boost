import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ClientMessage } from "@/contracts/room-protocol";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { useFreeBoardRewrite } from "./use-free-board-rewrite";

const note = buildNote({ content: "最初", contentRevision: 2 });

function setup(send = vi.fn((_: ClientMessage) => true)) {
  const hook = renderHook(
    ({ phaseRevision }: { phaseRevision: number }) =>
      useFreeBoardRewrite({
        send,
        phaseRevision,
        noteOf: (id) => (id === note.id ? note : undefined),
      }),
    { initialProps: { phaseRevision: 7 } },
  );
  return { send, hook };
}

describe("useFreeBoardRewrite", () => {
  it("確定した本文を、今見ている版の続きとして送り、返事が来るまで画面に出しておく", () => {
    const { send, hook } = setup();
    act(() => hook.result.current.commit(note.id, "直した"));
    expect(send).toHaveBeenCalledWith({
      type: "note:update-content",
      noteId: note.id,
      content: "直した",
      operationId: expect.any(String),
      expectedContentRevision: 2,
      expectedPhaseRevision: 7,
    });
    expect(hook.result.current.draftValue(note.id)).toBe("直した");
  });

  it("本文が変わっていなければ送らない", () => {
    const { send, hook } = setup();
    act(() => hook.result.current.commit(note.id, "最初"));
    expect(send).not.toHaveBeenCalled();
  });

  it("保存の返事か断りが届いたら、画面に出しておいた本文をやめて板の本文に戻す", () => {
    const { send, hook } = setup();
    act(() => hook.result.current.commit(note.id, "直した"));
    const [first] = send.mock.calls[0] ?? [];
    const operationId = (first as { operationId: string }).operationId;
    act(() =>
      hook.result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "",
        operationId,
      }),
    );
    expect(hook.result.current.draftValue(note.id)).toBeUndefined();

    act(() => hook.result.current.commit(note.id, "もう一度"));
    const [secondCall] = send.mock.calls[1] ?? [];
    const second = secondCall as { operationId: string };
    act(() =>
      hook.result.current.applyMessage({
        type: "note:content-saved",
        operationId: second.operationId,
        noteId: note.id,
        contentRevision: 3,
      }),
    );
    expect(hook.result.current.draftValue(note.id)).toBeUndefined();
  });

  it("送れなかったときは画面に残さない", () => {
    const { hook } = setup(vi.fn(() => false));
    act(() => hook.result.current.commit(note.id, "直した"));
    expect(hook.result.current.draftValue(note.id)).toBeUndefined();
  });

  it("返事を待つ間に元の本文へ書き戻したら、その確定も送る", () => {
    const { send, hook } = setup();
    act(() => hook.result.current.commit(note.id, "直した"));
    act(() => hook.result.current.commit(note.id, "最初"));
    expect(send).toHaveBeenCalledTimes(2);
    expect(hook.result.current.draftValue(note.id)).toBe("最初");
  });

  it("進行が変わったら、返事を待っていた本文を画面に残さない", () => {
    const { hook } = setup();
    act(() => hook.result.current.commit(note.id, "直した"));
    hook.rerender({ phaseRevision: 8 });
    expect(hook.result.current.draftValue(note.id)).toBeUndefined();
  });
});
