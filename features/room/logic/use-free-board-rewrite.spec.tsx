import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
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

const snapshot = (
  notes = [note],
  phaseRevision = 7,
): Extract<ServerMessage, { type: "snapshot" }> => ({
  type: "snapshot",
  phaseRevision,
  notes,
  branches: [],
  members: [],
  phase: { kind: "free" },
  sharing: null,
  decision: null,
  outcomePublished: false,
  carryovers: [],
  completedVoterIds: [],
  timer: { status: "idle" },
  serverNow: 0,
});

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

  it("送れなかったときは画面に残し、つなぎ直したら送る", async () => {
    const send = vi.fn((_: ClientMessage) => false);
    const { hook } = setup(send);
    act(() => hook.result.current.commit(note.id, "直した"));
    expect(hook.result.current.draftValue(note.id)).toBe("直した");
    send.mockClear();
    send.mockReturnValue(true);
    await act(async () => hook.result.current.applyMessage(snapshot()));
    expect(send.mock.calls).toMatchObject([
      [{ type: "note:update-content", content: "直した" }],
    ]);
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

describe("打っている間・返事を待つ間に切れた", () => {
  /** 打っている間に切れ、つなぎ直して snapshot が届くところまで。 */
  async function dropWhileTyping(
    reconnected: Parameters<typeof snapshot>,
    type = (rewrite: ReturnType<typeof useFreeBoardRewrite>) =>
      rewrite.change(note.id, "打った文"),
  ) {
    const { send, hook } = setup();
    act(() => type(hook.result.current));
    act(() => hook.result.current.suspend());
    const shown = hook.result.current.draftValue(note.id);
    await act(async () =>
      hook.result.current.applyMessage(snapshot(...reconnected)),
    );
    return { send, hook, shown };
  }

  it("打っている間は送らず、切れたら付箋に出したまま持ち、つなぎ直したら 1 回送る", async () => {
    const { send, hook, shown } = await dropWhileTyping([]);
    expect(shown).toBe("打った文");
    expect(send.mock.calls).toMatchObject([
      [
        {
          type: "note:update-content",
          noteId: note.id,
          content: "打った文",
          expectedContentRevision: 2,
        },
      ],
    ]);
    expect(hook.result.current.draftValue(note.id)).toBe("打った文");
    expect(hook.result.current.recoveries).toEqual([]);
  });

  it("切れている間にほかの人が直していたら、上書きせずに本人へ返す", async () => {
    const { send, hook } = await dropWhileTyping([
      [{ ...note, content: "ほかの人の文", contentRevision: 3 }],
    ]);
    expect(send).not.toHaveBeenCalled();
    expect(hook.result.current.draftValue(note.id)).toBeUndefined();
    expect(hook.result.current.recoveries).toEqual([
      { noteId: note.id, text: "打った文", reason: "conflict" },
    ]);
    // 同じ付箋を直して確定したら、知らせは片づける。
    act(() => hook.result.current.commit(note.id, "合わせた文"));
    expect(hook.result.current.recoveries).toEqual([]);
  });

  it.each([
    ["付箋が消えた", [[]], "missing"],
    ["ステップが進んだ", [[note], 8], "not-editable"],
  ] as [string, Parameters<typeof snapshot>, string][])(
    "%sときは、送らずに本人へ返す",
    async (_name, reconnected, reason) => {
      const { send, hook } = await dropWhileTyping(reconnected);
      expect(send).not.toHaveBeenCalled();
      expect(hook.result.current.recoveries).toMatchObject([
        { text: "打った文", reason },
      ]);
    },
  );

  it("変換の途中で切れた文は、自動で送らずに本人へ返す", async () => {
    const { send, hook } = await dropWhileTyping([], (rewrite) => {
      rewrite.compositionStart(note.id);
      rewrite.change(note.id, "うったぶn");
    });
    expect(send).not.toHaveBeenCalled();
    expect(hook.result.current.recoveries).toMatchObject([
      { text: "うったぶn", reason: "interrupted-composition" },
    ]);
  });

  it("確定せずに編集が終わった文は、後で切れても送らない", async () => {
    const { send, hook } = await dropWhileTyping([], (rewrite) => {
      rewrite.change(note.id, "確定しなかった文");
      rewrite.discard(note.id);
    });
    expect(send).not.toHaveBeenCalled();
    expect(hook.result.current.recoveries).toEqual([]);
  });

  it("切れて閉じた編集の文は捨てない", async () => {
    const { send } = await dropWhileTyping([], (rewrite) => {
      rewrite.change(note.id, "打った文");
      rewrite.suspend();
      rewrite.discard(note.id);
    });
    expect(send.mock.calls).toMatchObject([[{ content: "打った文" }]]);
  });

  it("続けて確定した 2 回目の文は、1 回目だけ届いて切れても送る", async () => {
    const { send, hook } = setup();
    act(() => hook.result.current.commit(note.id, "1 回目"));
    act(() => hook.result.current.commit(note.id, "2 回目"));
    act(() => hook.result.current.suspend());
    const saved = [{ ...note, content: "1 回目", contentRevision: 3 }];
    await act(async () => hook.result.current.applyMessage(snapshot(saved)));
    const second = send.mock.calls[1]?.[0] as unknown as {
      operationId: string;
    };
    send.mockClear();
    act(() =>
      hook.result.current.applyMessage({
        type: "note:content-status-result",
        operationId: second.operationId,
        status: "unknown",
      }),
    );
    expect(send.mock.calls).toMatchObject([[{ content: "2 回目" }]]);
    expect(hook.result.current.recoveries).toEqual([]);
  });

  it("取り消した文は、後で切れても送らない", async () => {
    const { send, hook } = await dropWhileTyping([], (rewrite) => {
      rewrite.change(note.id, "やめる文");
      rewrite.change(note.id, note.content);
    });
    expect(send).not.toHaveBeenCalled();
    expect(hook.result.current.recoveries).toEqual([]);
  });

  describe("送った直後に切れた", () => {
    async function dropAfterCommit() {
      const { send, hook } = setup();
      act(() => hook.result.current.commit(note.id, "直した"));
      const [sent] = send.mock.calls[0] ?? [];
      const { operationId } = sent as { operationId: string };
      send.mockClear();
      act(() => hook.result.current.suspend());
      await act(async () => hook.result.current.applyMessage(snapshot()));
      expect(send.mock.calls).toEqual([
        [{ type: "note:content-status", operationId }],
      ]);
      expect(hook.result.current.draftValue(note.id)).toBe("直した");
      send.mockClear();
      return { send, hook, operationId };
    }

    it("届いていたら、板の本文に任せる", async () => {
      const { send, hook, operationId } = await dropAfterCommit();
      act(() =>
        hook.result.current.applyMessage({
          type: "note:content-status-result",
          operationId,
          status: "accepted",
          noteId: note.id,
          contentRevision: 3,
        }),
      );
      expect(send).not.toHaveBeenCalled();
      expect(hook.result.current.draftValue(note.id)).toBeUndefined();
      expect(hook.result.current.recoveries).toEqual([]);
    });

    it("届いていなければ同じ操作として送り直し、断られたら本人へ返す", async () => {
      const { send, hook, operationId } = await dropAfterCommit();
      act(() =>
        hook.result.current.applyMessage({
          type: "note:content-status-result",
          operationId,
          status: "unknown",
        }),
      );
      expect(send.mock.calls).toMatchObject([
        [{ type: "note:update-content", operationId, content: "直した" }],
      ]);
      act(() =>
        hook.result.current.applyMessage({
          type: "error",
          code: "forbidden",
          message: "",
          operationId,
        }),
      );
      expect(hook.result.current.recoveries).toMatchObject([
        { text: "直した", reason: "not-editable" },
      ]);
    });

    it("返事を待つ間に打った続きは、前の文が届いていても送る", async () => {
      const { send, hook } = setup();
      act(() => hook.result.current.commit(note.id, "直した"));
      act(() => hook.result.current.change(note.id, "直した続き"));
      act(() => hook.result.current.suspend());
      send.mockClear();
      await act(async () =>
        hook.result.current.applyMessage(
          snapshot([{ ...note, content: "直した", contentRevision: 3 }]),
        ),
      );
      expect(send.mock.calls).toMatchObject([
        [{ type: "note:update-content", content: "直した続き" }],
      ]);
      expect(hook.result.current.recoveries).toEqual([]);
    });
  });

  it("もうつなぎ直せないときは、持っている文を本人へ返す", () => {
    const { hook } = setup();
    act(() => hook.result.current.change(note.id, "打った文"));
    act(() => hook.result.current.recoverDisconnected());
    expect(hook.result.current.recoveries).toEqual([
      { noteId: note.id, text: "打った文", reason: "not-editable" },
    ]);
  });
});
