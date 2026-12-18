import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { usePenHistory } from "./use-pen-history";

function setup() {
  const erase = vi.fn<(ids: string[]) => void>();
  const restore = vi.fn<(ids: string[]) => void>();
  const view = renderHook(() => usePenHistory({ erase, restore }));
  return { ...view, erase, restore };
}

describe("ペンの取り消し・やり直し", () => {
  it("1 なぞりで消した線は、1 回の取り消しで全部戻り、やり直すとまた消える", () => {
    const { result, erase, restore } = setup();
    expect(result.current.canUndo).toBe(false);
    act(() => result.current.recordErase(["a", "b", "c"]));
    expect(result.current.canUndo).toBe(true);
    act(() => result.current.undo());
    expect(restore).toHaveBeenCalledWith(["a", "b", "c"]);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(true);
    act(() => result.current.redo());
    expect(erase).toHaveBeenCalledWith(["a", "b", "c"]);
    expect(result.current.canRedo).toBe(false);
    expect(result.current.canUndo).toBe(true);
  });

  it("描いた線と消した線を、新しい操作から順に戻す", () => {
    const { result, erase, restore } = setup();
    act(() => result.current.recordDraw("line"));
    act(() => result.current.recordErase(["x"]));
    act(() => result.current.undo());
    expect(restore).toHaveBeenLastCalledWith(["x"]);
    act(() => result.current.undo());
    expect(erase).toHaveBeenLastCalledWith(["line"]);
    act(() => result.current.redo());
    expect(restore).toHaveBeenLastCalledWith(["line"]);
  });

  it("戻した後に新しく描いたら、やり直しは捨てる", () => {
    const { result } = setup();
    act(() => result.current.recordErase(["x"]));
    act(() => result.current.undo());
    act(() => result.current.recordDraw("line"));
    expect(result.current.canRedo).toBe(false);
  });

  it("何も消していないなぞりは履歴に積まない", () => {
    const { result } = setup();
    act(() => result.current.recordErase([]));
    expect(result.current.canUndo).toBe(false);
  });

  it("消しゴムで一緒に消した線と図形は、1 回の取り消しでどちらも戻る", () => {
    const erase = vi.fn<(ids: string[]) => void>();
    const restore = vi.fn<(ids: string[]) => void>();
    const eraseShapes = vi.fn<(ids: string[]) => void>();
    const restoreShapes = vi.fn<(ids: string[]) => void>();
    const { result } = renderHook(() =>
      usePenHistory({ erase, restore, eraseShapes, restoreShapes }),
    );
    act(() => result.current.recordErase(["line"], ["box"]));
    act(() => result.current.undo());
    expect(restore).toHaveBeenCalledWith(["line"]);
    expect(restoreShapes).toHaveBeenCalledWith(["box"]);
    act(() => result.current.redo());
    expect(erase).toHaveBeenCalledWith(["line"]);
    expect(eraseShapes).toHaveBeenCalledWith(["box"]);
  });

  it("図形だけを消したなぞりも履歴に積む", () => {
    const { result } = setup();
    act(() => result.current.recordErase([], ["box"]));
    expect(result.current.canUndo).toBe(true);
  });
});
