import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BoardBranch } from "@/contracts/board-branch";
import type { ClientMessage, ProtocolNote } from "@/contracts/room-protocol";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { useMindMapHistory } from "./use-mind-map-history";

const ROOT = "11111111-1111-4111-8111-111111111111";
const A = "22222222-2222-4222-8222-222222222222";
const B = "33333333-3333-4333-8333-333333333333";
const C = "44444444-4444-4444-8444-444444444444";
const OP = "55555555-5555-4555-8555-555555555555";
const NEW = "66666666-6666-4666-8666-666666666666";

function setup(initial: { branches?: BoardBranch[]; notes?: ProtocolNote[] }) {
  const send = vi.fn((_: ClientMessage) => true);
  const state = {
    branches: initial.branches ?? [],
    notes: initial.notes ?? [],
    phaseRevision: 3,
  };
  let time = 1_000;
  const hook = renderHook(
    (props: { enabled: boolean }) =>
      useMindMapHistory({
        send,
        enabled: props.enabled,
        read: () => state,
        now: () => time,
      }),
    { initialProps: { enabled: true } },
  );
  const out = (message: ClientMessage) =>
    act(() => {
      time += 10;
      hook.result.current.observeOutgoing(message);
    });
  const undo = () => act(() => hook.result.current.undo());
  const redo = () => act(() => hook.result.current.redo());
  return { send, state, hook, out, undo, redo };
}

const sent = (send: ReturnType<typeof vi.fn>) =>
  send.mock.calls.map(([message]) => message);

describe("マインドマップの元に戻す", () => {
  it("つないだ枝は外し、やり直すでまたつなぐ", () => {
    const { send, hook, out, undo, redo } = setup({});
    out({ type: "branch:connect", parentId: ROOT, childId: A });
    expect(hook.result.current.canUndo).toBe(true);
    undo();
    expect(sent(send)).toEqual([{ type: "branch:disconnect", childId: A }]);
    expect(hook.result.current.canUndo).toBe(false);
    expect(hook.result.current.canRedo).toBe(true);
    redo();
    expect(sent(send).at(-1)).toEqual({
      type: "branch:connect",
      parentId: ROOT,
      childId: A,
    });
  });

  it("つなぎ直した枝は、元の親の元の位置へ戻す", () => {
    const { send, out, undo } = setup({
      branches: [
        { parentId: ROOT, childId: A },
        { parentId: ROOT, childId: B },
        { parentId: ROOT, childId: C },
      ],
    });
    out({
      type: "branch:connect",
      parentId: C,
      childId: B,
      beforeChildId: null,
    });
    undo();
    expect(sent(send)).toEqual([
      { type: "branch:connect", parentId: ROOT, childId: B, beforeChildId: C },
    ]);
  });

  it("兄弟の並べ替えは、元の位置へ戻す（最後にいた子は最後へ）", () => {
    const { send, out, undo } = setup({
      branches: [
        { parentId: ROOT, childId: A },
        { parentId: ROOT, childId: B },
      ],
    });
    out({
      type: "branch:connect",
      parentId: ROOT,
      childId: B,
      beforeChildId: A,
    });
    undo();
    expect(sent(send)).toEqual([
      {
        type: "branch:connect",
        parentId: ROOT,
        childId: B,
        beforeChildId: null,
      },
    ]);
  });

  it("並びが変わらないつなぎは履歴に入れない", () => {
    const { hook, out } = setup({
      branches: [
        { parentId: ROOT, childId: A },
        { parentId: ROOT, childId: B },
      ],
    });
    out({
      type: "branch:connect",
      parentId: ROOT,
      childId: A,
      beforeChildId: B,
    });
    out({ type: "branch:connect", parentId: ROOT, childId: A });
    expect(hook.result.current.canUndo).toBe(false);
  });

  it("外した枝は元の親の元の位置へつなぎ直す", () => {
    const { send, out, undo } = setup({
      branches: [
        { parentId: ROOT, childId: A },
        { parentId: ROOT, childId: B },
      ],
    });
    out({ type: "branch:disconnect", childId: A });
    undo();
    expect(sent(send)).toEqual([
      { type: "branch:connect", parentId: ROOT, childId: A, beforeChildId: B },
    ]);
  });

  it("枝を伸ばして書いた付箋は、届いてから履歴に入り、消して戻し、やり直すで戻す", () => {
    const { send, hook, out, undo, redo } = setup({});
    out({
      type: "branch:grow",
      parentId: ROOT,
      content: "歌",
      operationId: OP,
    });
    expect(hook.result.current.canUndo).toBe(false);
    act(() =>
      hook.result.current.applyMessage({
        type: "note:inserted",
        note: buildNote({ id: NEW, content: "歌" }),
        operationId: OP,
      }),
    );
    expect(hook.result.current.canUndo).toBe(true);
    undo();
    expect(sent(send)).toEqual([{ type: "note:delete", noteId: NEW }]);
    redo();
    expect(sent(send).at(-1)).toEqual({ type: "note:undelete", noteId: NEW });
  });

  it("断られた付箋の書き足しは履歴に入れない", () => {
    const { hook, out } = setup({});
    out({
      type: "branch:grow",
      parentId: ROOT,
      content: "歌",
      operationId: OP,
    });
    act(() =>
      hook.result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "x",
        operationId: OP,
      }),
    );
    act(() =>
      hook.result.current.applyMessage({
        type: "note:inserted",
        note: buildNote({ id: NEW }),
        operationId: OP,
      }),
    );
    expect(hook.result.current.canUndo).toBe(false);
  });

  it("書き換えは保存されてから履歴に入り、元の本文へ今の版の続きとして戻す", () => {
    const note = buildNote({ id: A, content: "前", contentRevision: 2 });
    const { send, state, hook, out, undo, redo } = setup({ notes: [note] });
    out({
      type: "note:update-content",
      noteId: A,
      content: "後",
      operationId: OP,
      expectedContentRevision: 2,
      expectedPhaseRevision: 3,
    });
    expect(hook.result.current.canUndo).toBe(false);
    act(() =>
      hook.result.current.applyMessage({
        type: "note:content-saved",
        operationId: OP,
        noteId: A,
        contentRevision: 3,
      }),
    );
    state.notes = [{ ...note, content: "後", contentRevision: 3 }];
    undo();
    expect(sent(send)).toEqual([
      expect.objectContaining({
        type: "note:update-content",
        noteId: A,
        content: "前",
        expectedContentRevision: 3,
        expectedPhaseRevision: 3,
      }),
    ]);
    // 戻した送信そのものは、履歴に積み直さない。
    act(() => hook.result.current.observeOutgoing(sent(send)[0]));
    expect(hook.result.current.canRedo).toBe(true);
    state.notes = [{ ...note, content: "前", contentRevision: 4 }];
    redo();
    expect(sent(send).at(-1)).toEqual(
      expect.objectContaining({ content: "後", expectedContentRevision: 4 }),
    );
  });

  it("新しい操作でやり直しを捨て、新しいものから順に戻す", () => {
    const { send, hook, out, undo } = setup({});
    out({ type: "branch:connect", parentId: ROOT, childId: A });
    out({ type: "branch:connect", parentId: ROOT, childId: B });
    undo();
    out({ type: "branch:connect", parentId: ROOT, childId: C });
    expect(hook.result.current.canRedo).toBe(false);
    undo();
    undo();
    expect(sent(send)).toEqual([
      { type: "branch:disconnect", childId: B },
      { type: "branch:disconnect", childId: C },
      { type: "branch:disconnect", childId: A },
    ]);
  });

  it("次に戻る操作の時刻を出し、読み直し・切った後は空にする", () => {
    const { hook, out } = setup({});
    expect(hook.result.current.undoAt).toBeNull();
    out({ type: "branch:connect", parentId: ROOT, childId: A });
    expect(hook.result.current.undoAt).toBe(1_010);
    act(() =>
      hook.result.current.applyMessage({ type: "phase:updated" } as never),
    );
    expect(hook.result.current.canUndo).toBe(false);
    out({ type: "branch:connect", parentId: ROOT, childId: A });
    hook.rerender({ enabled: false });
    expect(hook.result.current.canUndo).toBe(false);
    expect(hook.result.current.undoAt).toBeNull();
  });
});
