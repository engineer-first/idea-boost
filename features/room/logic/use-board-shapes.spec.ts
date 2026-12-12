import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  type BoardShape,
  type BoardShapeDraft,
  type BoardShapeUpdate,
  toBoardShapeUpdate,
} from "@/contracts/board-shape";
import { buildBoxShape, buildTextShape } from "@/contracts/board-shape.fixture";
import { useBoardShapes } from "./use-board-shapes";

const box = buildBoxShape({ z: 1 });
type BoxUpdate = Extract<BoardShapeUpdate, { width: number }>;
const boxUpdate = toBoardShapeUpdate(box) as BoxUpdate;
const label = buildTextShape({ z: 2 });

function setup(shapes: BoardShape[] = [box, label], connected = true) {
  const send = vi.fn();
  let clock = 1000;
  const hook = renderHook(
    (props: { shapes: BoardShape[]; connected: boolean }) =>
      useBoardShapes({
        shapes: props.shapes,
        send,
        connected: props.connected,
        enabled: true,
        now: () => clock++,
      }),
    { initialProps: { shapes, connected } },
  );
  return { send, hook };
}

const draft: BoardShapeDraft = {
  id: "77777777-7777-4777-8777-777777777777",
  kind: "ellipse",
  color: "red",
  opacity: 100,
  fill: "light",
  x: 0,
  y: 0,
  width: 120,
  height: 120,
};

describe("useBoardShapes", () => {
  it("置いた物を選び、取り消しで消し、やり直しで控えから戻す", () => {
    const { send, hook } = setup();
    act(() => hook.result.current.add(draft));
    expect(send).toHaveBeenLastCalledWith({ type: "shape:add", shape: draft });
    expect([...hook.result.current.chosenIds]).toEqual([draft.id]);
    expect(hook.result.current.canUndo).toBe(true);
    act(() => hook.result.current.undo());
    expect(send).toHaveBeenLastCalledWith({
      type: "shape:delete",
      shapeIds: [draft.id],
    });
    expect(hook.result.current.canRedo).toBe(true);
    act(() => hook.result.current.redo());
    expect(send).toHaveBeenLastCalledWith({
      type: "shape:restore",
      shapeIds: [draft.id],
    });
  });

  it("動かした物は、取り消しで前の形に、やり直しで動かした形に戻る", () => {
    const { send, hook } = setup();
    const moved = { ...boxUpdate, x: 300 };
    act(() => hook.result.current.update([moved]));
    expect(send).toHaveBeenLastCalledWith({
      type: "shape:update",
      shapes: [moved],
    });
    act(() => hook.result.current.undo());
    expect(send).toHaveBeenLastCalledWith({
      type: "shape:update",
      shapes: [toBoardShapeUpdate(box)],
    });
    act(() => hook.result.current.redo());
    expect(send).toHaveBeenLastCalledWith({
      type: "shape:update",
      shapes: [moved],
    });
  });

  it("形の変わらない書き換えは送らず、履歴にも残さない", () => {
    const { send, hook } = setup();
    act(() => hook.result.current.update([toBoardShapeUpdate(box)]));
    expect(send).not.toHaveBeenCalled();
    expect(hook.result.current.canUndo).toBe(false);
  });

  it("前へは板でいちばん前に、後ろへはいちばん後ろに順を変える", () => {
    const { send, hook } = setup();
    act(() => hook.result.current.bringToFront([box.id]));
    expect(send).toHaveBeenLastCalledWith({
      type: "shape:update",
      shapes: [{ ...toBoardShapeUpdate(box), z: 3 }],
    });
    act(() => hook.result.current.sendToBack([label.id]));
    expect(send).toHaveBeenLastCalledWith({
      type: "shape:update",
      shapes: [{ ...toBoardShapeUpdate(label), z: 0 }],
    });
  });

  it("消した物は取り消しで戻り、選びから外れる", () => {
    const { send, hook } = setup();
    act(() => hook.result.current.select(box.id, false));
    act(() => hook.result.current.remove());
    expect(send).toHaveBeenLastCalledWith({
      type: "shape:delete",
      shapeIds: [box.id],
    });
    expect(hook.result.current.chosenIds.size).toBe(0);
    act(() => hook.result.current.undo());
    expect(send).toHaveBeenLastCalledWith({
      type: "shape:restore",
      shapeIds: [box.id],
    });
  });

  it("ほかの人が消した物は選びから外れ、その物の書き換えは送らない", () => {
    const { send, hook } = setup();
    act(() => hook.result.current.select(box.id, false));
    hook.rerender({ shapes: [label], connected: true });
    expect(hook.result.current.selectedIds.size).toBe(0);
    act(() => hook.result.current.update([{ ...boxUpdate, x: 9 }]));
    expect(send).not.toHaveBeenCalled();
  });

  it("文字を直すと書き換え、空にすると消す。新しい文字が空なら何も置かない", () => {
    const { send, hook } = setup();
    act(() => hook.result.current.commitText(label.id, "設定画面"));
    expect(send).toHaveBeenLastCalledWith({
      type: "shape:update",
      shapes: [{ ...toBoardShapeUpdate(label), text: "設定画面" }],
    });
    act(() => hook.result.current.commitText(label.id, "  "));
    expect(send).toHaveBeenLastCalledWith({
      type: "shape:delete",
      shapeIds: [label.id],
    });
    send.mockClear();
    act(() =>
      hook.result.current.commitNewText(
        { x: 0, y: 0, size: "m", color: "black" },
        " \n",
      ),
    );
    expect(send).not.toHaveBeenCalled();
  });

  it("新しい順に戻し、戻した後に新しく操作したら、やり直しを捨てる", () => {
    const { hook } = setup();
    act(() => hook.result.current.add(draft));
    const first = hook.result.current.undoAt;
    act(() => hook.result.current.update([{ ...boxUpdate, x: 1 }]));
    expect(hook.result.current.undoAt).toBeGreaterThan(first ?? 0);
    act(() => hook.result.current.undo());
    expect(hook.result.current.undoAt).toBe(first);
    act(() => hook.result.current.remove([label.id]));
    expect(hook.result.current.canRedo).toBe(false);
  });

  it("つながっていない間は送らず、戻せない", () => {
    const { send, hook } = setup([box, label], false);
    act(() => hook.result.current.add(draft));
    expect(send).not.toHaveBeenCalled();
    expect(hook.result.current.canUndo).toBe(false);
  });
});
