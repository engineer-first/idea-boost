import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BOARD_STROKE_MAX_POINTS } from "@/contracts/board-stroke";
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
      kind="pen"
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

  it("速く動かしてブラウザが 1 回にまとめて届けた途中の点も、線に入れる（丸が角張らない）", () => {
    const { surface, onCommit } = setup();
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      button: 0,
      clientX: 60,
      clientY: 30,
    });
    const move = createEvent.pointerMove(surface, {
      pointerId: 1,
      clientX: 160,
      clientY: 130,
    });
    Object.assign(move, {
      getCoalescedEvents: () => [
        { clientX: 110, clientY: 30 },
        { clientX: 160, clientY: 80 },
        { clientX: 160, clientY: 130 },
      ],
    });
    fireEvent(surface, move);
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 160, clientY: 130 });
    expect(onCommit).toHaveBeenCalledExactlyOnceWith([
      0, 0, 25, 0, 50, 25, 50, 50,
    ]);
  });

  it("長く描いた線も、板が受ける点の数に収めて送る（断られて消えない）", () => {
    const { surface, onCommit } = setup({ camera: { x: 0, y: 0, zoom: 1 } });
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      button: 0,
      clientX: 10,
      clientY: 10,
    });
    for (let i = 1; i <= 1200; i++)
      fireEvent.pointerMove(surface, {
        pointerId: 1,
        clientX: 10 + (i % 300) * 1.5,
        clientY: 10 + Math.floor(i / 300) * 20,
      });
    fireEvent.pointerUp(surface, { pointerId: 1 });
    const points = onCommit.mock.calls[0][0] as number[];
    expect(points.length / 2).toBeLessThanOrEqual(BOARD_STROKE_MAX_POINTS);
  });

  it("蛍光ペンは下が透ける太い線で描く", () => {
    const { surface } = setup({ kind: "highlighter", color: "yellow" });
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      button: 0,
      clientX: 60,
      clientY: 30,
    });
    fireEvent.pointerMove(surface, { pointerId: 1, clientX: 160, clientY: 30 });
    const path = screen.getByTestId("pen-draft").querySelector("path");
    expect(Number(path?.getAttribute("stroke-opacity"))).toBeLessThan(1);
    expect(Number(path?.getAttribute("stroke-width"))).toBeGreaterThan(4);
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
        kind="pen"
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
