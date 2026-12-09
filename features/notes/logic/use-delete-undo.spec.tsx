import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NOTE_UNDELETE_WINDOW_MS } from "@/contracts/note-undelete";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { useDeleteUndo } from "./use-delete-undo";

const ONE = "11111111-1111-4111-8111-111111111111";
const TWO = "22222222-2222-4222-8222-222222222222";

function setup(
  options: { enabled?: boolean; connected?: boolean; now?: () => number } = {},
) {
  const send = vi.fn();
  const onDeleted = vi.fn();
  const hook = renderHook(
    (props: { enabled: boolean; connected: boolean }) =>
      useDeleteUndo({ send, onDeleted, now: options.now, ...props }),
    {
      initialProps: {
        enabled: options.enabled ?? true,
        connected: options.connected ?? true,
      },
    },
  );
  const remove = (...ids: string[]) =>
    act(() => {
      for (const noteId of ids)
        hook.result.current.observeOutgoing({ type: "note:delete", noteId });
      for (const noteId of ids)
        hook.result.current.applyMessage({ type: "note:deleted", noteId });
    });
  return { send, onDeleted, hook, remove };
}

describe("useDeleteUndo", () => {
  it("自分が消した付箋を、元に戻すで消した本人として戻す", () => {
    const { send, onDeleted, hook, remove } = setup();
    expect(hook.result.current.canUndo).toBe(false);
    remove(ONE);
    expect(onDeleted).toHaveBeenCalledWith(1, expect.any(Number));
    expect(hook.result.current.canUndo).toBe(true);
    act(() => hook.result.current.undo());
    expect(send).toHaveBeenCalledWith({ type: "note:undelete", noteId: ONE });
    expect(hook.result.current.canUndo).toBe(false);
  });

  it("まとめて消した付箋は、1 回の元に戻すでまとめて戻す", () => {
    const { send, onDeleted, hook, remove } = setup();
    remove(ONE, TWO);
    expect(onDeleted).toHaveBeenLastCalledWith(2, expect.any(Number));
    act(() => hook.result.current.undo());
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith({ type: "note:undelete", noteId: ONE });
    expect(send).toHaveBeenCalledWith({ type: "note:undelete", noteId: TWO });
  });

  it("間をあけて消したときは、あとから消した方から 1 回ずつ戻す", () => {
    let now = 1_000;
    const { send, hook, remove } = setup({ now: () => now });
    remove(ONE);
    now += 5_000;
    remove(TWO);
    act(() => hook.result.current.undo());
    expect(send).toHaveBeenLastCalledWith({
      type: "note:undelete",
      noteId: TWO,
    });
    act(() => hook.result.current.undo());
    expect(send).toHaveBeenLastCalledWith({
      type: "note:undelete",
      noteId: ONE,
    });
  });

  it("通知のボタンは、その通知の消しだけを戻す。もう戻っていれば何もしない", () => {
    let now = 1_000;
    const { send, onDeleted, hook, remove } = setup({ now: () => now });
    remove(ONE);
    const first = onDeleted.mock.calls[0][1];
    now += 5_000;
    remove(TWO);
    act(() => hook.result.current.undo());
    expect(send).toHaveBeenLastCalledWith({
      type: "note:undelete",
      noteId: TWO,
    });
    const second = onDeleted.mock.calls[1][1];
    let restored = 0;
    act(() => {
      restored = hook.result.current.undo(second);
    });
    expect(restored).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
    act(() => {
      restored = hook.result.current.undo(first);
    });
    expect(restored).toBe(1);
    expect(send).toHaveBeenLastCalledWith({
      type: "note:undelete",
      noteId: ONE,
    });
  });

  it("ほかの人が消した付箋は、元に戻すに入れない", () => {
    const { onDeleted, hook } = setup();
    act(() =>
      hook.result.current.applyMessage({ type: "note:deleted", noteId: ONE }),
    );
    expect(onDeleted).not.toHaveBeenCalled();
    expect(hook.result.current.canUndo).toBe(false);
  });

  it("フリーボードでなければ、消しても元に戻すに入れない", () => {
    const { onDeleted, hook, remove } = setup({ enabled: false });
    remove(ONE);
    expect(onDeleted).not.toHaveBeenCalled();
    expect(hook.result.current.canUndo).toBe(false);
  });

  it("板に戻った付箋は、元に戻すから外す", () => {
    const { hook, remove } = setup();
    remove(ONE);
    act(() =>
      hook.result.current.applyMessage({
        type: "note:inserted",
        note: buildNote({ id: ONE }),
      }),
    );
    expect(hook.result.current.canUndo).toBe(false);
  });

  it("つながっていないときは戻せない", () => {
    const { send, hook, remove } = setup();
    remove(ONE);
    hook.rerender({ enabled: true, connected: false });
    expect(hook.result.current.canUndo).toBe(false);
    act(() => hook.result.current.undo());
    expect(send).not.toHaveBeenCalled();
  });

  it("戻せる時間を過ぎた消しは、元に戻すから外す", () => {
    let now = 1_000;
    const { send, hook, remove } = setup({ now: () => now });
    remove(ONE);
    now += NOTE_UNDELETE_WINDOW_MS + 1;
    act(() => hook.result.current.undo());
    expect(send).not.toHaveBeenCalled();
  });

  it("板を読み直したら、元に戻すを空にする", () => {
    const { hook, remove } = setup();
    remove(ONE);
    act(() =>
      hook.result.current.applyMessage({
        type: "phase:updated",
      } as never),
    );
    expect(hook.result.current.canUndo).toBe(false);
  });

  it("いちばん新しい戻せる消しの時刻を出す（画面のカードの操作と、どちらを先に戻すかに使う）", () => {
    let now = 1_000;
    const { hook, remove } = setup({ now: () => now });
    expect(hook.result.current.latestAt).toBeNull();
    remove(ONE);
    now = 5_000;
    remove(TWO);
    expect(hook.result.current.latestAt).toBe(5_000);
    act(() => hook.result.current.undo());
    expect(hook.result.current.latestAt).toBe(1_000);
  });
});
