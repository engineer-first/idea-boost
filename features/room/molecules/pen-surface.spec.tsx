import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BoardStroke } from "@/contracts/board-stroke";
import { PenSurface, type PenSurfaceProps } from "./pen-surface";

const line: BoardStroke = {
  id: "33333333-3333-4333-8333-333333333333",
  authorId: "11111111-1111-4111-8111-111111111111",
  color: "black",
  width: 4,
  points: [0, 0, 100, 0],
};

function setup(props: Partial<PenSurfaceProps> = {}) {
  const onCommit = vi.fn();
  const onErase = vi.fn();
  render(
    <PenSurface
      camera={{ x: 50, y: 20, zoom: 2 }}
      erasing={false}
      color="black"
      width={4}
      strokes={[line]}
      onCommit={onCommit}
      onErase={onErase}
      {...props}
    />,
  );
  const surface = screen.getByTestId("pen-surface");
  surface.getBoundingClientRect = () => new DOMRect(10, 10, 800, 600);
  return { surface, onCommit, onErase };
}

describe("ペンで描く面", () => {
  it("画面の位置を盤面の座標（視点と拡大率を戻した値）にして、描き終えたら 1 本送る", () => {
    const { surface, onCommit } = setup();
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      button: 0,
      clientX: 60,
      clientY: 30,
    });
    fireEvent.pointerMove(surface, { pointerId: 1, clientX: 160, clientY: 30 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 160, clientY: 30 });
    expect(onCommit).toHaveBeenCalledExactlyOnceWith([0, 0, 50, 0]);
  });

  it("押しただけ（動かさない）では線を送らない", () => {
    const { surface, onCommit } = setup();
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      button: 0,
      clientX: 60,
      clientY: 30,
    });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 60, clientY: 30 });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("消しゴムでなぞると当たった線を 1 回だけ消し、線は描かない", () => {
    const { surface, onCommit, onErase } = setup({ erasing: true });
    // 盤面の (25, 2) と (40, -1)。どちらも線の上。
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      button: 0,
      clientX: 110,
      clientY: 34,
    });
    fireEvent.pointerMove(surface, { pointerId: 1, clientX: 140, clientY: 28 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 140, clientY: 28 });
    expect(onErase).toHaveBeenCalledExactlyOnceWith(line.id);
    expect(onCommit).not.toHaveBeenCalled();
  });
});
