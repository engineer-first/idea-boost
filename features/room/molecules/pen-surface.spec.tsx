import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildStroke } from "@/contracts/board-stroke.fixture";
import { PenSurface, type PenSurfaceProps } from "./pen-surface";

const line = buildStroke();

function setup(props: Partial<PenSurfaceProps> = {}) {
  const onCommit = vi.fn();
  const onErase = vi.fn();
  const view = render(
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
  return { surface, onCommit, onErase, view };
}

function draw(surface: HTMLElement): void {
  fireEvent.pointerDown(surface, {
    pointerId: 1,
    button: 0,
    clientX: 60,
    clientY: 30,
  });
  fireEvent.pointerMove(surface, { pointerId: 1, clientX: 160, clientY: 30 });
  fireEvent.pointerUp(surface, { pointerId: 1, clientX: 160, clientY: 30 });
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

  it("描き終えた線は、板に届くまで手元の線を残し、届いたら手元の線を外す（離した瞬間に消えない）", () => {
    const onCommit = vi.fn(() => "44444444-4444-4444-8444-444444444444");
    const { surface, view } = setup({ onCommit });
    draw(surface);
    expect(screen.getByTestId("pen-draft")).toBeInTheDocument();
    view.rerender(
      <PenSurface
        camera={{ x: 50, y: 20, zoom: 2 }}
        erasing={false}
        color="black"
        width={4}
        strokes={[
          line,
          buildStroke({ id: "44444444-4444-4444-8444-444444444444" }),
        ]}
        onCommit={onCommit}
        onErase={vi.fn()}
      />,
    );
    expect(screen.queryByTestId("pen-draft")).not.toBeInTheDocument();
  });

  it("送れなかった線は手元に残さず、届かない線も少し待って手元から外す", () => {
    vi.useFakeTimers();
    try {
      const onCommit = vi
        .fn<PenSurfaceProps["onCommit"]>()
        .mockReturnValueOnce(null)
        .mockReturnValueOnce("55555555-5555-4555-8555-555555555555");
      const { surface } = setup({ onCommit });
      draw(surface);
      expect(screen.queryByTestId("pen-draft")).not.toBeInTheDocument();
      draw(surface);
      expect(screen.getByTestId("pen-draft")).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(5000));
      expect(screen.queryByTestId("pen-draft")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("届かない線は、あとから描いた線に関わらず、送ってから 4 秒で外す", () => {
    vi.useFakeTimers();
    try {
      const onCommit = vi
        .fn<PenSurfaceProps["onCommit"]>()
        .mockReturnValueOnce("66666666-6666-4666-8666-666666666666")
        .mockReturnValueOnce("77777777-7777-4777-8777-777777777777");
      const { surface } = setup({ onCommit });
      draw(surface);
      act(() => vi.advanceTimersByTime(3000));
      draw(surface);
      act(() => vi.advanceTimersByTime(1500));
      // 1 本目は外れ、2 本目（まだ 1.5 秒）だけが残る。
      expect(
        screen.getByTestId("pen-draft").querySelectorAll("path"),
      ).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
