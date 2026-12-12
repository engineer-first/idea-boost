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
  const state = {
    branches: initial.branches ?? [],
    notes: initial.notes ?? [],
    phaseRevision: 3,
    leftBranches: new Set<string>(),
  };
  // RoomDO と同じに枝を変える（戻す時点の板の見比べに使う）。
  const apply = (message: ClientMessage) => {
    if (
      message.type !== "branch:connect" &&
      message.type !== "branch:disconnect"
    )
      return;
    const rest = state.branches.filter((b) => b.childId !== message.childId);
    const sameParent = state.branches.some(
      (b) =>
        b.childId === message.childId &&
        message.type === "branch:connect" &&
        b.parentId === message.parentId,
    );
    const left =
      message.type === "branch:connect" &&
      (message.side ??
        (sameParent && state.leftBranches.has(message.childId)
          ? "left"
          : "right")) === "left";
    state.leftBranches = new Set(
      [...state.leftBranches].filter((id) => id !== message.childId),
    );
    if (left) state.leftBranches.add(message.childId);
    if (message.type === "branch:disconnect") {
      state.branches = rest;
      return;
    }
    const branch = { parentId: message.parentId, childId: message.childId };
    const index = rest.findIndex((b) => b.childId === message.beforeChildId);
    state.branches =
      index === -1
        ? [...rest, branch]
        : [...rest.slice(0, index), branch, ...rest.slice(index)];
  };
  const send = vi.fn((message: ClientMessage) => {
    apply(message);
    return true;
  });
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
      apply(message);
    });
  // 戻した結果が届いたことにする（次の元に戻すを待たせない）。
  const settled = (run: () => void) => () =>
    act(() => {
      run();
      hook.result.current.applyMessage({
        type: "branch:deleted",
        childId: ROOT,
      });
    });
  const undo = settled(() => hook.result.current.undo());
  const redo = settled(() => hook.result.current.redo());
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
    expect(sent(send).at(-1)).toEqual(
      expect.objectContaining({
        type: "branch:connect",
        parentId: ROOT,
        childId: A,
      }),
    );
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

  it("根の反対側へ運んだ枝は、元の側の元の位置へ戻し、やり直すでまた反対側へ運ぶ", () => {
    const { send, state, out, undo, redo } = setup({
      branches: [
        { parentId: ROOT, childId: A },
        { parentId: ROOT, childId: B },
      ],
    });
    out({
      type: "branch:connect",
      parentId: ROOT,
      childId: A,
      beforeChildId: null,
      side: "left",
    });
    expect(state.leftBranches.has(A)).toBe(true);
    undo();
    expect(sent(send)).toEqual([
      {
        type: "branch:connect",
        parentId: ROOT,
        childId: A,
        beforeChildId: B,
        side: "right",
      },
    ]);
    expect(state.leftBranches.has(A)).toBe(false);
    redo();
    expect(sent(send).at(-1)).toEqual({
      type: "branch:connect",
      parentId: ROOT,
      childId: A,
      beforeChildId: null,
      side: "left",
    });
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
    const { send, state, hook, out, undo, redo } = setup({});
    out({
      type: "branch:grow",
      parentId: ROOT,
      content: "歌",
      operationId: OP,
    });
    expect(hook.result.current.canUndo).toBe(false);
    const note = buildNote({ id: NEW, content: "歌" });
    act(() =>
      hook.result.current.applyMessage({
        type: "note:inserted",
        note,
        operationId: OP,
      }),
    );
    state.notes = [note];
    expect(hook.result.current.canUndo).toBe(true);
    undo();
    expect(sent(send)).toEqual([{ type: "note:delete", noteId: NEW }]);
    state.notes = [];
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

  describe("戻す時点の板と見比べる", () => {
    it("ほかの人が後から書き換えた本文は戻さず、その履歴を捨てる", () => {
      const note = buildNote({ id: A, content: "前", contentRevision: 2 });
      const { send, state, hook, out, undo } = setup({ notes: [note] });
      out({
        type: "note:update-content",
        noteId: A,
        content: "後",
        operationId: OP,
        expectedContentRevision: 2,
        expectedPhaseRevision: 3,
      });
      act(() =>
        hook.result.current.applyMessage({
          type: "note:content-saved",
          operationId: OP,
          noteId: A,
          contentRevision: 3,
        }),
      );
      state.notes = [{ ...note, content: "ほかの人の文", contentRevision: 4 }];
      undo();
      expect(send).not.toHaveBeenCalled();
      expect(hook.result.current.canUndo).toBe(false);
      expect(hook.result.current.canRedo).toBe(false);
    });

    it("ほかの人が後からつなぎ直した子は、前の親へ引き戻さない", () => {
      const { send, state, out, undo } = setup({
        branches: [{ parentId: ROOT, childId: A }],
      });
      out({ type: "branch:connect", parentId: B, childId: A });
      state.branches = [{ parentId: C, childId: A }];
      undo();
      expect(send).not.toHaveBeenCalled();
    });

    it("票が入った・決めた付箋（本文を直せない付箋）は、消しも書き換えも枝も戻さない", () => {
      const { send, state, hook, out, undo } = setup({});
      out({
        type: "branch:grow",
        parentId: ROOT,
        content: "歌",
        operationId: OP,
      });
      act(() =>
        hook.result.current.applyMessage({
          type: "note:inserted",
          note: buildNote({ id: NEW }),
          operationId: OP,
        }),
      );
      out({ type: "branch:connect", parentId: ROOT, childId: A });
      state.branches = [{ parentId: ROOT, childId: A }];
      state.notes = [
        { ...buildNote({ id: NEW }), contentLocked: true },
        { ...buildNote({ id: A }), contentLocked: true },
      ];
      undo();
      undo();
      expect(send).not.toHaveBeenCalled();
    });

    it("書き足した付箋に後から子がついていたら、消して戻さない", () => {
      const { send, state, hook, out, undo } = setup({});
      out({
        type: "branch:grow",
        parentId: ROOT,
        content: "歌",
        operationId: OP,
      });
      const note = buildNote({ id: NEW });
      act(() =>
        hook.result.current.applyMessage({
          type: "note:inserted",
          note,
          operationId: OP,
        }),
      );
      state.notes = [note];
      state.branches = [
        { parentId: ROOT, childId: NEW },
        { parentId: NEW, childId: C },
      ];
      undo();
      expect(send).not.toHaveBeenCalled();
    });

    it("送れずに捨てたときと、送ったときを分けて返す", () => {
      const { state, hook, out } = setup({});
      out({ type: "branch:connect", parentId: ROOT, childId: A });
      out({ type: "branch:connect", parentId: ROOT, childId: B });
      state.branches = [
        { parentId: C, childId: B },
        ...state.branches.filter((b) => b.childId !== B),
      ];
      let result: unknown;
      act(() => {
        result = hook.result.current.undo();
      });
      expect(result).toBe("dropped");
      act(() => {
        result = hook.result.current.undo();
      });
      expect(result).toBe("sent");
      act(() =>
        hook.result.current.applyMessage({
          type: "branch:deleted",
          childId: A,
        }),
      );
      act(() => {
        result = hook.result.current.undo();
      });
      expect(result).toBe("none");
    });

    it("戻した結果が届かなくても、しばらくすると次を送れる", () => {
      vi.useFakeTimers();
      try {
        const { hook, out } = setup({});
        out({ type: "branch:connect", parentId: ROOT, childId: A });
        out({ type: "branch:connect", parentId: ROOT, childId: B });
        act(() => {
          hook.result.current.undo();
        });
        expect(hook.result.current.pending).toBe(true);
        act(() => {
          vi.advanceTimersByTime(3_100);
        });
        expect(hook.result.current.pending).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it("決定が変わった・成果を出したら、履歴を捨てる", () => {
      const { hook, out } = setup({});
      out({ type: "branch:connect", parentId: ROOT, childId: A });
      act(() =>
        hook.result.current.applyMessage({
          type: "decision:updated",
        } as never),
      );
      expect(hook.result.current.canUndo).toBe(false);
      out({ type: "branch:connect", parentId: ROOT, childId: B });
      act(() =>
        hook.result.current.applyMessage({
          type: "outcome:published",
        } as never),
      );
      expect(hook.result.current.canUndo).toBe(false);
    });
  });

  describe("続けて押す・ほかの操作と混ざる", () => {
    it("戻した結果が届くまでは、次の元に戻すを待たせる", () => {
      const { send, hook, out } = setup({});
      const undo = () => act(() => hook.result.current.undo());
      out({ type: "branch:connect", parentId: ROOT, childId: A });
      out({ type: "branch:connect", parentId: ROOT, childId: B });
      undo();
      expect(hook.result.current.pending).toBe(true);
      undo();
      expect(send).toHaveBeenCalledTimes(1);
      act(() =>
        hook.result.current.applyMessage({
          type: "branch:deleted",
          childId: B,
        }),
      );
      expect(hook.result.current.pending).toBe(false);
      undo();
      expect(send).toHaveBeenCalledTimes(2);
    });

    it("保存を待つ間に続けて書き換えたら、前の本文は待っている本文にする", () => {
      const note = buildNote({ id: A, content: "一", contentRevision: 1 });
      const { send, state, hook, out, undo } = setup({ notes: [note] });
      const OP2 = "77777777-7777-4777-8777-777777777777";
      const rewrite = (content: string, operationId: string) =>
        out({
          type: "note:update-content",
          noteId: A,
          content,
          operationId,
          expectedContentRevision: 1,
          expectedPhaseRevision: 3,
        });
      rewrite("二", OP);
      rewrite("三", OP2);
      for (const [operationId, contentRevision] of [
        [OP, 2],
        [OP2, 3],
      ] as const)
        act(() =>
          hook.result.current.applyMessage({
            type: "note:content-saved",
            operationId,
            noteId: A,
            contentRevision,
          }),
        );
      state.notes = [{ ...note, content: "三", contentRevision: 3 }];
      undo();
      expect(sent(send)[0]).toEqual(expect.objectContaining({ content: "二" }));
    });

    it("戻した後にほかの操作を送ったら、やり直しを捨てる", () => {
      const { hook, out, undo } = setup({});
      out({ type: "branch:connect", parentId: ROOT, childId: A });
      undo();
      act(() =>
        hook.result.current.applyMessage({
          type: "branch:deleted",
          childId: A,
        }),
      );
      out({
        type: "note:move:start",
        operationId: OP,
        targets: [],
      } as never);
      expect(hook.result.current.canRedo).toBe(false);
    });

    it("枝を伸ばして書いた付箋の時刻は、送ったとき", () => {
      const { hook, out } = setup({});
      out({
        type: "branch:grow",
        parentId: ROOT,
        content: "歌",
        operationId: OP,
      });
      out({ type: "branch:connect", parentId: ROOT, childId: A });
      act(() =>
        hook.result.current.applyMessage({
          type: "note:inserted",
          note: buildNote({ id: NEW }),
          operationId: OP,
        }),
      );
      expect(hook.result.current.undoAt).toBe(1_020);
    });

    it("切った後に入れ直しても、前の履歴は戻らない", () => {
      const { hook, out } = setup({});
      out({ type: "branch:connect", parentId: ROOT, childId: A });
      hook.rerender({ enabled: false });
      hook.rerender({ enabled: true });
      expect(hook.result.current.canUndo).toBe(false);
    });
  });
});
