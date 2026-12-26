import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BOARD_SHAPE_LIMIT,
  type BoardShape,
  type BoardShapeDraft,
  type BoardShapeUpdate,
  toBoardShapeUpdate,
} from "@/contracts/board-shape";
import { buildBoxShape, buildTextShape } from "@/contracts/board-shape.fixture";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { useBoardShapes } from "./use-board-shapes";

vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: vi.fn(),
}));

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
    // 前へ出した四角（z 3）を手元に重ねたまま、文字をいちばん後ろ（今のいちばん後ろの 2 より後ろ）へ。
    act(() => hook.result.current.sendToBack([label.id]));
    expect(send).toHaveBeenLastCalledWith({
      type: "shape:update",
      shapes: [{ ...toBoardShapeUpdate(label), z: 1 }],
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

  it("送った形を、届くまで手元の板に見せる。届いた後はほかの人の書き換えに従う", () => {
    const { hook } = setup();
    act(() => hook.result.current.update([{ ...boxUpdate, x: 300 }]));
    expect(
      hook.result.current.shapes.find((s) => s.id === box.id),
    ).toMatchObject({ x: 300 });
    const echoed = { ...box, x: 300 };
    hook.rerender({ shapes: [echoed, label], connected: true });
    expect(hook.result.current.shapes.find((s) => s.id === box.id)).toBe(
      echoed,
    );
    const others = { ...box, x: 500 };
    hook.rerender({ shapes: [others, label], connected: true });
    expect(hook.result.current.shapes.find((s) => s.id === box.id)).toBe(
      others,
    );
  });

  it("届く前に続けた操作は、前の操作の上に重ねて送る", () => {
    const { send, hook } = setup();
    act(() => hook.result.current.update([{ ...boxUpdate, x: 300 }]));
    const shown = hook.result.current.shapes.find((s) => s.id === box.id);
    if (!shown) throw new Error("no box");
    act(() =>
      hook.result.current.update([
        { ...(toBoardShapeUpdate(shown) as BoxUpdate), color: "red" },
      ]),
    );
    expect(send).toHaveBeenLastCalledWith({
      type: "shape:update",
      shapes: [{ ...boxUpdate, x: 300, color: "red" }],
    });
    act(() => hook.result.current.bringToFront([box.id]));
    expect(send).toHaveBeenLastCalledWith({
      type: "shape:update",
      shapes: [{ ...boxUpdate, x: 300, color: "red", z: 3 }],
    });
    // 取り消しは、ひとつ前の操作の後の形へ戻す。
    act(() => hook.result.current.undo());
    expect(send).toHaveBeenLastCalledWith({
      type: "shape:update",
      shapes: [{ ...boxUpdate, x: 300, color: "red" }],
    });
  });

  it("置いた物は届くまで手元の板に見せ、消した物は届くまで隠す", () => {
    const { hook } = setup();
    act(() => hook.result.current.add(draft));
    expect(hook.result.current.shapes.map((s) => s.id)).toContain(draft.id);
    act(() => hook.result.current.remove([label.id]));
    expect(hook.result.current.shapes.map((s) => s.id)).not.toContain(label.id);
  });

  describe("受け付けられなかった操作", () => {
    afterEach(() => {
      vi.useRealTimers();
    });
    it("しばらく届かなければ、手元の形を捨てて板の形に戻す", () => {
      vi.useFakeTimers();
      const { hook } = setup();
      act(() => hook.result.current.update([{ ...boxUpdate, x: 300 }]));
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(hook.result.current.shapes.find((s) => s.id === box.id)).toBe(box);
    });
  });

  it("板がいっぱいのときに置こうとした物は、選ばず履歴にも積まない", () => {
    const full = Array.from({ length: BOARD_SHAPE_LIMIT }, (_, index) =>
      buildBoxShape({
        id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
        z: index,
      }),
    );
    const { send, hook } = setup(full);
    act(() => hook.result.current.add(draft));
    // 送ってサーバーの知らせ（いっぱいです）は出すが、手元には置かない。
    expect(send).toHaveBeenLastCalledWith({ type: "shape:add", shape: draft });
    expect(hook.result.current.canUndo).toBe(false);
    expect(hook.result.current.chosenIds.size).toBe(0);
    expect(hook.result.current.shapes).toHaveLength(BOARD_SHAPE_LIMIT);
  });

  it("消しゴムで消した物についての操作は、図形の履歴から外す（ペンの取り消しで戻す）", () => {
    const { hook } = setup();
    act(() => hook.result.current.add(draft));
    act(() => hook.result.current.update([{ ...boxUpdate, x: 1 }]));
    act(() => hook.result.current.erase([draft.id]));
    act(() => hook.result.current.undo());
    expect(hook.result.current.canUndo).toBe(false);
  });
});

describe("置いた物の計測", () => {
  it("図形・線・矢印・文字を置いたら種類だけを送る（色・位置・文字は送らない）", () => {
    vi.mocked(captureAnalyticsEvent).mockClear();
    const { hook } = setup();
    act(() => hook.result.current.add(draft));
    act(() =>
      hook.result.current.add({
        id: "77777777-7777-4777-8777-777777777778",
        kind: "arrow",
        color: "blue",
        opacity: 100,
        x1: 0,
        y1: 0,
        x2: 100,
        y2: 50,
      } as BoardShapeDraft),
    );
    act(() =>
      hook.result.current.commitNewText(
        { x: 10, y: 20, color: "black", size: "m" },
        "ひみつのメモ",
      ),
    );
    expect(vi.mocked(captureAnalyticsEvent).mock.calls).toEqual([
      ["free_board_shape_added", { kind: "ellipse" }],
      ["free_board_shape_added", { kind: "arrow" }],
      ["free_board_shape_added", { kind: "text" }],
    ]);
  });

  it("板がいっぱいで置かれないときは数えない", () => {
    vi.mocked(captureAnalyticsEvent).mockClear();
    const full = Array.from({ length: BOARD_SHAPE_LIMIT }, (_, index) =>
      buildBoxShape({
        id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
        z: index,
      }),
    );
    const { hook } = setup(full);
    act(() => hook.result.current.add(draft));
    expect(captureAnalyticsEvent).not.toHaveBeenCalled();
  });
});

describe("閉じた後", () => {
  it("届く前の操作を捨てるタイマーを残さない", () => {
    vi.useFakeTimers();
    const { hook } = setup();
    act(() => hook.result.current.add(draft));
    hook.unmount();
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });
});
