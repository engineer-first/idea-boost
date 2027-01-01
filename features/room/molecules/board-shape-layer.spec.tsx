import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  BOARD_TEXT_MAX_LENGTH,
  type BoardShape,
} from "@/contracts/board-shape";
import {
  buildBoxShape,
  buildLineShape,
  buildTextShape,
} from "@/contracts/board-shape.fixture";
import type { BoardTextEditing } from "../logic/use-board-shape-tools";
import { BoardShapeLayer } from "./board-shape-layer";

const box = buildBoxShape({ x: 100, y: 50, z: 1 });
const arrow = buildLineShape({ x1: 0, y1: 300, x2: 200, y2: 300, z: 2 });
const text = buildTextShape({ x: 400, y: 40, text: "見出し", z: 3 });

function setup(
  options: {
    shapes?: BoardShape[];
    selected?: string[];
    editing?: BoardTextEditing | null;
    interactive?: boolean;
    zoom?: number;
  } = {},
) {
  const handlers = {
    onSelect: vi.fn(),
    onClearSelection: vi.fn(),
    onUpdate: vi.fn(),
    onDelete: vi.fn(),
    onEditText: vi.fn(),
    onCommitText: vi.fn(),
    onDraggingChange: vi.fn(),
  };
  const props = (shapes: BoardShape[]) => (
    <BoardShapeLayer
      shapes={shapes}
      selectedIds={new Set(options.selected ?? [])}
      interactive={options.interactive ?? true}
      zoom={options.zoom ?? 1}
      editing={options.editing ?? null}
      {...handlers}
    />
  );
  const view = render(
    <div>
      <button type="button">板の外</button>
      {props(options.shapes ?? [box, arrow, text])}
    </div>,
  );
  const rerender = (shapes: BoardShape[]) =>
    view.rerender(
      <div>
        <button type="button">板の外</button>
        {props(shapes)}
      </div>,
    );
  return { handlers, rerender };
}

function shapeElement(id: string): Element {
  const element = document.querySelector(`[data-shape-id="${id}"]`);
  if (!element) throw new Error(`no shape ${id}`);
  return element;
}

function pointer(
  type: "pointermove" | "pointerup",
  clientX: number,
  clientY: number,
  pointerId = 1,
) {
  act(() => {
    window.dispatchEvent(
      new PointerEvent(type, { clientX, clientY, pointerId, bubbles: true }),
    );
  });
}

describe("図形と文字の層", () => {
  it("重なり順のとおりに描く", () => {
    setup();
    const ids = [
      ...screen.getByTestId("board-shapes").querySelectorAll("[data-shape-id]"),
    ].map((element) => element.getAttribute("data-shape-id"));
    expect(ids).toEqual([box.id, arrow.id, text.id]);
  });

  it("押すと選び、引きずると動かした所を 1 回だけ送る", () => {
    const { handlers } = setup();
    fireEvent.pointerDown(shapeElement(box.id), {
      pointerId: 1,
      clientX: 10,
      clientY: 10,
    });
    expect(handlers.onSelect).toHaveBeenCalledWith(box.id, false);
    pointer("pointermove", 30, 50);
    pointer("pointermove", 50, 70);
    expect(handlers.onUpdate).not.toHaveBeenCalled();
    pointer("pointerup", 50, 70);
    expect(handlers.onUpdate).toHaveBeenCalledTimes(1);
    expect(handlers.onUpdate).toHaveBeenCalledWith([
      expect.objectContaining({ id: box.id, x: 140, y: 110 }),
    ]);
  });

  it("拡大中は画面の動きを板の座標に直す", () => {
    const { handlers } = setup({ zoom: 2 });
    fireEvent.pointerDown(shapeElement(box.id), {
      pointerId: 1,
      clientX: 0,
      clientY: 0,
    });
    pointer("pointermove", 40, 20);
    pointer("pointerup", 40, 20);
    expect(handlers.onUpdate).toHaveBeenCalledWith([
      expect.objectContaining({ id: box.id, x: 120, y: 60 }),
    ]);
  });

  it("押しただけなら動かさない", () => {
    const { handlers } = setup();
    fireEvent.pointerDown(shapeElement(box.id), {
      pointerId: 1,
      clientX: 10,
      clientY: 10,
    });
    pointer("pointerup", 11, 11);
    expect(handlers.onUpdate).not.toHaveBeenCalled();
  });

  it("引きずっている間に Esc を押すとやめる", () => {
    const { handlers } = setup();
    fireEvent.pointerDown(shapeElement(box.id), {
      pointerId: 1,
      clientX: 0,
      clientY: 0,
    });
    pointer("pointermove", 80, 80);
    fireEvent.keyDown(window, { key: "Escape" });
    pointer("pointerup", 80, 80);
    expect(handlers.onUpdate).not.toHaveBeenCalled();
  });

  it("動かしている物がほかの人に消されても落ちず、離しても何も送らない", () => {
    const { handlers, rerender } = setup();
    fireEvent.pointerDown(shapeElement(box.id), {
      pointerId: 1,
      clientX: 0,
      clientY: 0,
    });
    pointer("pointermove", 80, 80);
    rerender([arrow, text]);
    pointer("pointermove", 90, 90);
    pointer("pointerup", 90, 90);
    expect(handlers.onUpdate).not.toHaveBeenCalled();
  });

  it("選んだ物を動かすと、選んだ物すべてを一緒に動かす", () => {
    const { handlers } = setup({ selected: [box.id, arrow.id] });
    fireEvent.pointerDown(shapeElement(arrow.id), {
      pointerId: 1,
      clientX: 0,
      clientY: 0,
    });
    expect(handlers.onSelect).not.toHaveBeenCalled();
    pointer("pointermove", 10, 0);
    pointer("pointerup", 10, 0);
    expect(handlers.onUpdate).toHaveBeenCalledWith([
      expect.objectContaining({ id: box.id, x: 110 }),
      expect.objectContaining({ id: arrow.id, x1: 10, x2: 210 }),
    ]);
  });

  it("四角の角を引くと大きさを変える", () => {
    const { handlers } = setup({ selected: [box.id] });
    const corner = document.querySelector('[data-handle="se"]');
    if (!corner) throw new Error("no handle");
    fireEvent.pointerDown(corner, { pointerId: 2, clientX: 0, clientY: 0 });
    pointer("pointermove", 40, 20, 2);
    pointer("pointerup", 40, 20, 2);
    expect(handlers.onUpdate).toHaveBeenCalledWith([
      expect.objectContaining({ id: box.id, width: 200, height: 120 }),
    ]);
  });

  it("矢印は両端を別々に動かせる", () => {
    const { handlers } = setup({ selected: [arrow.id] });
    expect(document.querySelectorAll("[data-handle]")).toHaveLength(2);
    const start = document.querySelector('[data-handle="start"]');
    if (!start) throw new Error("no handle");
    fireEvent.pointerDown(start, { pointerId: 3, clientX: 0, clientY: 0 });
    pointer("pointermove", 0, -100, 3);
    pointer("pointerup", 0, -100, 3);
    expect(handlers.onUpdate).toHaveBeenCalledWith([
      expect.objectContaining({ x1: 0, y1: 200, x2: 200, y2: 300 }),
    ]);
  });

  it("Delete で選んだ物を消し、Esc で選びを外す", () => {
    const { handlers } = setup({ selected: [box.id] });
    fireEvent.keyDown(window, { key: "Delete" });
    expect(handlers.onDelete).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(handlers.onClearSelection).toHaveBeenCalledTimes(1);
  });

  it("物の外を押すと選びを外す", () => {
    const { handlers } = setup({ selected: [box.id] });
    fireEvent.pointerDown(screen.getByRole("button", { name: "板の外" }));
    expect(handlers.onClearSelection).toHaveBeenCalledTimes(1);
  });

  it("文字をダブルクリックすると直し始める。図形では始めない", () => {
    const { handlers } = setup();
    fireEvent.doubleClick(shapeElement(box.id));
    expect(handlers.onEditText).not.toHaveBeenCalled();
    fireEvent.doubleClick(shapeElement(text.id));
    expect(handlers.onEditText).toHaveBeenCalledWith(text.id);
  });

  it("1 本目の指で図形を押さえたまま 2 本目の指が別の図形に触れても、どちらも動かさない", () => {
    const { handlers } = setup();
    fireEvent.pointerDown(shapeElement(box.id), {
      pointerId: 1,
      pointerType: "touch",
      clientX: 0,
      clientY: 0,
    });
    handlers.onSelect.mockClear();
    fireEvent.pointerDown(shapeElement(text.id), {
      pointerId: 2,
      pointerType: "touch",
      clientX: 100,
      clientY: 100,
    });
    expect(handlers.onSelect).not.toHaveBeenCalled();
    pointer("pointermove", 200, 200, 2);
    pointer("pointermove", 60, 60, 1);
    pointer("pointerup", 200, 200, 2);
    pointer("pointerup", 60, 60, 1);
    expect(handlers.onUpdate).not.toHaveBeenCalled();
  });

  it("選択の道具でない間は押しても選ばない", () => {
    const { handlers } = setup({ interactive: false });
    fireEvent.pointerDown(shapeElement(box.id), { pointerId: 1 });
    expect(handlers.onSelect).not.toHaveBeenCalled();
  });
});

describe("板の上で文字を打つ", () => {
  const editing: BoardTextEditing = {
    id: null,
    x: 10,
    y: 20,
    size: "m",
    color: "black",
    text: "",
  };

  it("欄にすぐ打てて、Enter で打ち終える", () => {
    const { handlers } = setup({ editing });
    const field = screen.getByRole("textbox", { name: "文字" });
    expect(field).toHaveFocus();
    fireEvent.change(field, { target: { value: "あいうえお" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(handlers.onCommitText).toHaveBeenCalledWith("あいうえお", editing);
  });

  it("日本語の変換を確定する Enter では打ち終えない", () => {
    const { handlers } = setup({ editing });
    const field = screen.getByRole("textbox", { name: "文字" });
    fireEvent.change(field, { target: { value: "かんじ" } });
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });
    fireEvent.keyDown(field, { key: "Enter", keyCode: 229 });
    expect(handlers.onCommitText).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "漢字" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(handlers.onCommitText).toHaveBeenCalledWith("漢字", editing);
  });

  it(`${BOARD_TEXT_MAX_LENGTH} 字より長くは打てない（送れない長さの文字を失わない）`, () => {
    setup({ editing });
    expect(screen.getByRole("textbox", { name: "文字" })).toHaveAttribute(
      "maxlength",
      String(BOARD_TEXT_MAX_LENGTH),
    );
  });

  it("打ち終えられなかった（つながっていない）ときは欄を残し、もう一度 Enter で打ち終える", () => {
    const { handlers } = setup({ editing });
    handlers.onCommitText.mockReturnValueOnce(false);
    const field = screen.getByRole("textbox", { name: "文字" });
    fireEvent.change(field, { target: { value: "のこす" } });
    fireEvent.keyDown(field, { key: "Enter" });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(handlers.onCommitText).toHaveBeenCalledTimes(2);
    expect(handlers.onCommitText).toHaveBeenLastCalledWith(
      "のこす",
      expect.objectContaining({ id: null }),
    );
  });

  it("Shift＋Enter では打ち終えない", () => {
    const { handlers } = setup({ editing });
    const field = screen.getByRole("textbox", { name: "文字" });
    fireEvent.keyDown(field, { key: "Enter", shiftKey: true });
    expect(handlers.onCommitText).not.toHaveBeenCalled();
  });

  it("欄の外へ移ると打ち終え、2 度は送らない", () => {
    const { handlers } = setup({ editing: { ...editing, text: "ある" } });
    const field = screen.getByRole("textbox", { name: "文字" });
    fireEvent.keyDown(field, { key: "Escape" });
    fireEvent.blur(field);
    expect(handlers.onCommitText).toHaveBeenCalledTimes(1);
    expect(handlers.onCommitText).toHaveBeenCalledWith(
      "ある",
      expect.objectContaining({ text: "ある" }),
    );
  });

  it("直している文字は層に重ねて描かない", () => {
    setup({ editing: { ...editing, id: text.id, text: text.text } });
    expect(document.querySelector(`[data-shape-id="${text.id}"]`)).toBeNull();
    expect(screen.getByRole("textbox", { name: "文字" })).toHaveValue("見出し");
  });
});
