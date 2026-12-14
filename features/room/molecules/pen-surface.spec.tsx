import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildBoxShape, buildTextShape } from "@/contracts/board-shape.fixture";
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

// 薄くしている（消す予定の）線と、離して消している途中の線の id。
function markedIds(): string[] {
  return idsIn("eraser-marks");
}
function hiddenIds(): string[] {
  return idsIn("eraser-erased");
}
function idsIn(testId: string): string[] {
  const text = screen.queryByTestId(testId)?.textContent ?? "";
  return [
    ...new Set(
      [...text.matchAll(/data-stroke-id="([^"]+)"/g)].map((m) => m[1]),
    ),
  ];
}

// 盤面の (25, 2) から (40, -1) へなぞる。どちらも既定の線の上。
function eraseAcross(
  surface: HTMLElement,
  pointerType: "mouse" | "touch" = "mouse",
): void {
  fireEvent.pointerDown(surface, {
    pointerId: 1,
    button: 0,
    pointerType,
    clientX: 110,
    clientY: 34,
  });
  fireEvent.pointerMove(surface, {
    pointerId: 1,
    pointerType,
    clientX: 140,
    clientY: 28,
  });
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

  it("消しゴムでなぞると線は描かず、離すまでは消さない。離すと当たった線を 1 回で消す", () => {
    const { surface, onCommit, onErase } = setup({ erasing: true });
    // 盤面の (25, 2) と (40, -1)。どちらも線の上。
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      button: 0,
      clientX: 110,
      clientY: 34,
    });
    fireEvent.pointerMove(surface, { pointerId: 1, clientX: 140, clientY: 28 });
    expect(onErase).not.toHaveBeenCalled();
    expect(markedIds()).toEqual([line.id]);
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 140, clientY: 28 });
    expect(onErase).toHaveBeenCalledExactlyOnceWith([line.id], []);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("図形の縁と文字もなぞると薄くなり、離すと線と一緒に 1 回で消す", () => {
    // 盤面の (0, -10) から右下へ 100×60 の四角。上の縁は既定の線から 10 だけ上。
    const box = buildBoxShape({ x: 0, y: -10, width: 100, height: 60 });
    const label = buildTextShape({ x: 200, y: 200, text: "見出し" });
    const { surface, onErase } = setup({
      erasing: true,
      shapes: [box, label],
    });
    // 盤面の (25, 2) から (25, -12)：線と四角の上の縁を横切る。
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      button: 0,
      clientX: 110,
      clientY: 34,
    });
    fireEvent.pointerMove(surface, { pointerId: 1, clientX: 110, clientY: 6 });
    expect(screen.getByTestId("eraser-marks").textContent).toContain(
      `[data-shape-id="${box.id}"]`,
    );
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 110, clientY: 6 });
    expect(onErase).toHaveBeenCalledExactlyOnceWith([line.id], [box.id]);
  });

  it("塗らない四角の中をなぞっても、四角は消さない", () => {
    const box = buildBoxShape({ x: -100, y: -100, width: 400, height: 400 });
    const { surface, onErase } = setup({
      erasing: true,
      strokes: [],
      shapes: [box],
    });
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      button: 0,
      clientX: 110,
      clientY: 34,
    });
    fireEvent.pointerMove(surface, { pointerId: 1, clientX: 140, clientY: 28 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 140, clientY: 28 });
    expect(onErase).not.toHaveBeenCalled();
  });

  it("速くなぞって、前の位置と今の位置の間で横切った線もまとめて消す", () => {
    const crossing = buildStroke({
      id: "55555555-5555-4555-8555-555555555555",
      points: [60, -50, 60, 50],
    });
    const { surface, onErase } = setup({
      erasing: true,
      strokes: [line, crossing],
    });
    // 盤面の (0, 40) から (100, -40)。2 本とも間で横切る。
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      button: 0,
      clientX: 60,
      clientY: 110,
    });
    fireEvent.pointerMove(surface, {
      pointerId: 1,
      clientX: 260,
      clientY: -50,
    });
    expect(markedIds().sort()).toEqual([line.id, crossing.id].sort());
    fireEvent.pointerUp(surface, { pointerId: 1 });
    expect(onErase).toHaveBeenCalledOnce();
    expect(onErase.mock.calls[0][0].sort()).toEqual(
      [line.id, crossing.id].sort(),
    );
  });

  it("押しただけ（動かさない）なら、その下のいちばん上の線を 1 本だけ消す", () => {
    const over = buildStroke({
      id: "55555555-5555-4555-8555-555555555555",
      points: [0, 0, 100, 0],
    });
    const { surface, onErase } = setup({
      erasing: true,
      strokes: [line, over],
    });
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      button: 0,
      clientX: 110,
      clientY: 30,
    });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 110, clientY: 30 });
    expect(onErase).toHaveBeenCalledExactlyOnceWith([over.id], []);
  });

  it("Esc を押すと印を外し、離しても何も消さない", () => {
    const { surface, onErase } = setup({ erasing: true });
    eraseAcross(surface);
    expect(markedIds()).toEqual([line.id]);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(markedIds()).toEqual([]);
    fireEvent.pointerUp(surface, { pointerId: 1 });
    expect(onErase).not.toHaveBeenCalled();
  });

  it("Alt を押しながらなぞり直すと、印の付いた線から印を外す", () => {
    const { surface, onErase } = setup({ erasing: true });
    eraseAcross(surface);
    fireEvent.pointerMove(surface, {
      pointerId: 1,
      clientX: 110,
      clientY: 34,
      altKey: true,
    });
    expect(markedIds()).toEqual([]);
    fireEvent.pointerUp(surface, { pointerId: 1 });
    expect(onErase).not.toHaveBeenCalled();
  });

  it("2 本目の指が触れたら（拡大・移動）、そのなぞりは捨てて何も消さない", () => {
    const { surface, onErase } = setup({ erasing: true });
    eraseAcross(surface, "touch");
    fireEvent.pointerDown(surface, {
      pointerId: 2,
      button: 0,
      pointerType: "touch",
      clientX: 300,
      clientY: 300,
    });
    expect(markedIds()).toEqual([]);
    // 2 本目の指で線の上をなぞっても、消しゴムは始めない（拡大・移動の途中）。
    fireEvent.pointerMove(surface, {
      pointerId: 2,
      pointerType: "touch",
      clientX: 140,
      clientY: 28,
    });
    expect(markedIds()).toEqual([]);
    fireEvent.pointerUp(surface, { pointerId: 1 });
    fireEvent.pointerUp(surface, { pointerId: 2 });
    expect(onErase).not.toHaveBeenCalled();
  });

  it("盤面が 2 本目の指を先に受けて止めても、そのなぞりは捨てて何も消さない", () => {
    const onErase = vi.fn();
    render(
      // 盤面は、押している間の 2 本目の指を捕捉の段で止める（拡大・移動に回す）。
      <div
        onPointerDownCapture={(event) => {
          if (event.pointerId === 2) event.stopPropagation();
        }}
      >
        <PenSurface
          camera={{ x: 50, y: 20, zoom: 2 }}
          erasing
          kind="pen"
          color="black"
          width={4}
          strokes={[line]}
          onCommit={vi.fn()}
          onErase={onErase}
        />
      </div>,
    );
    const surface = screen.getByTestId("pen-surface");
    surface.getBoundingClientRect = () => new DOMRect(10, 10, 800, 600);
    eraseAcross(surface, "touch");
    fireEvent.pointerDown(surface, {
      pointerId: 2,
      button: 0,
      pointerType: "touch",
      clientX: 300,
      clientY: 300,
    });
    expect(markedIds()).toEqual([]);
    fireEvent.pointerUp(surface, { pointerId: 1 });
    expect(onErase).not.toHaveBeenCalled();
  });

  it("マウスでなぞっている間に、ほかの所を指で押しても、なぞりは続く", () => {
    const { surface, onErase } = setup({ erasing: true });
    eraseAcross(surface);
    fireEvent.pointerDown(window, { pointerId: 2, pointerType: "touch" });
    expect(markedIds()).toEqual([line.id]);
    fireEvent.pointerUp(surface, { pointerId: 1 });
    expect(onErase).toHaveBeenCalledExactlyOnceWith([line.id], []);
  });

  it("なぞりが途中で切れたら（pointercancel）、何も消さない", () => {
    const { surface, onErase } = setup({ erasing: true });
    eraseAcross(surface);
    fireEvent.pointerCancel(surface, { pointerId: 1 });
    expect(markedIds()).toEqual([]);
    expect(onErase).not.toHaveBeenCalled();
  });

  it("印を付けている間にほかの人が消した線は、印から静かに外し、送らない", () => {
    const { surface, onErase, view } = setup({ erasing: true });
    eraseAcross(surface);
    view.rerender(
      <PenSurface
        camera={{ x: 50, y: 20, zoom: 2 }}
        erasing
        kind="pen"
        color="black"
        width={4}
        strokes={[]}
        onCommit={vi.fn()}
        onErase={onErase}
      />,
    );
    expect(markedIds()).toEqual([]);
    fireEvent.pointerUp(surface, { pointerId: 1 });
    expect(onErase).not.toHaveBeenCalled();
  });

  it("離した後、板から消えるまでは消した線を見せない（離した瞬間に濃く戻らない）", () => {
    const { surface } = setup({ erasing: true });
    eraseAcross(surface);
    fireEvent.pointerUp(surface, { pointerId: 1 });
    expect(hiddenIds()).toEqual([line.id]);
  });

  it("板から消える前に続けて消しても、前に消した線を見せ直さない", () => {
    const other = buildStroke({
      id: "55555555-5555-4555-8555-555555555555",
      points: [0, 60, 100, 60],
    });
    const { surface } = setup({ erasing: true, strokes: [line, other] });
    eraseAcross(surface);
    fireEvent.pointerUp(surface, { pointerId: 1 });
    // 盤面の (50, 60)：2 本目の線の上を押す。
    fireEvent.pointerDown(surface, {
      pointerId: 2,
      button: 0,
      clientX: 160,
      clientY: 150,
    });
    fireEvent.pointerUp(surface, { pointerId: 2 });
    expect(hiddenIds().sort()).toEqual([line.id, other.id].sort());
  });

  it("消す予定の線は、ペンは 2 割、蛍光ペンはもとの薄さの 3 割ほどに下げ、どちらも元の線と見分けられる", () => {
    const { surface } = setup({ erasing: true });
    eraseAcross(surface);
    const rule = screen.getByTestId("eraser-marks").textContent ?? "";
    expect(rule).toContain(`[data-stroke-id="${line.id}"]{stroke-opacity:0.2}`);
    expect(rule).toContain(
      `[data-stroke-id="${line.id}"][data-stroke-kind="highlighter"]{stroke-opacity:0.12}`,
    );
    expect(rule).not.toMatch(/(^|[{;])opacity:/);
  });

  it("指では、マウスより離れた所からでも線に当たる", () => {
    // 盤面の (50, 9)：線から 9 離れる（線の太さの半分は 2）。
    for (const [pointerType, hit] of [
      ["mouse", false],
      ["touch", true],
    ] as const) {
      const { surface, view } = setup({ erasing: true });
      fireEvent.pointerDown(surface, {
        pointerId: 1,
        button: 0,
        pointerType,
        clientX: 160,
        clientY: 48,
      });
      expect(markedIds().length > 0).toBe(hit);
      view.unmount();
    }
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
