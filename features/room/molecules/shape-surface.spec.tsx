import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ShapeSurface, type ShapeSurfaceProps } from "./shape-surface";

function setup(overrides: Partial<ShapeSurfaceProps> = {}) {
  const handlers = { onPlaceShape: vi.fn(), onPlaceText: vi.fn() };
  render(
    <ShapeSurface
      camera={{ x: 0, y: 0, zoom: 1 }}
      mode="shape"
      shapeKind="rect"
      color="black"
      fill="none"
      {...handlers}
      {...overrides}
    />,
  );
  return { handlers, surface: screen.getByTestId("shape-surface") };
}

describe("図形を置く面", () => {
  it("引いた範囲で四角を置き、引いている間は形を見せる", () => {
    const { handlers, surface } = setup();
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(surface, {
      pointerId: 1,
      clientX: 220,
      clientY: 160,
    });
    expect(screen.getByTestId("shape-draft")).toBeInTheDocument();
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 220, clientY: 160 });
    expect(handlers.onPlaceShape).toHaveBeenCalledWith({
      kind: "rect",
      x: 100,
      y: 100,
      width: 120,
      height: 60,
    });
    expect(screen.queryByTestId("shape-draft")).toBeNull();
  });

  it("押しただけなら、押した所を中心に既定の大きさで置く", () => {
    const { handlers, surface } = setup({ shapeKind: "ellipse" });
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      clientX: 300,
      clientY: 200,
    });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 301, clientY: 200 });
    const placed = handlers.onPlaceShape.mock.calls[0][0];
    expect(placed.kind).toBe("ellipse");
    expect(placed.x + placed.width / 2).toBeCloseTo(300);
    expect(placed.y + placed.height / 2).toBeCloseTo(200);
  });

  it("矢印は押した所から離した所へ引く。盤面の拡大と位置を板の座標に直す", () => {
    const { handlers, surface } = setup({
      shapeKind: "arrow",
      camera: { x: 50, y: 20, zoom: 2 },
    });
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 50, clientY: 20 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 250, clientY: 120 });
    expect(handlers.onPlaceShape).toHaveBeenCalledWith({
      kind: "arrow",
      x1: 0,
      y1: 0,
      x2: 100,
      y2: 50,
    });
  });

  it("2 本目の指が触れたら引きかけの図形を捨てる", () => {
    const { handlers, surface } = setup();
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      clientX: 0,
      clientY: 0,
    });
    fireEvent.pointerDown(surface, {
      pointerId: 2,
      pointerType: "touch",
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 60, clientY: 60 });
    fireEvent.pointerUp(surface, { pointerId: 2, clientX: 60, clientY: 60 });
    expect(handlers.onPlaceShape).not.toHaveBeenCalled();
  });

  it("Esc で引きかけの図形をやめる", () => {
    const { handlers, surface } = setup();
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(surface, { pointerId: 1, clientX: 80, clientY: 80 });
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 80, clientY: 80 });
    expect(handlers.onPlaceShape).not.toHaveBeenCalled();
  });

  it("文字の道具では押した所で打ち始める", () => {
    const { handlers, surface } = setup({ mode: "text" });
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 40, clientY: 30 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 40, clientY: 30 });
    expect(handlers.onPlaceText).toHaveBeenCalledWith({ x: 40, y: 30 });
    expect(handlers.onPlaceShape).not.toHaveBeenCalled();
  });

  it("使えない間は置かない", () => {
    const { handlers, surface } = setup({ disabled: true });
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 90, clientY: 90 });
    expect(handlers.onPlaceShape).not.toHaveBeenCalled();
  });
});
