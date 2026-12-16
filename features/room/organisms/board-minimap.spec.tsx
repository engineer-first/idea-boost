import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CanvasCamera } from "../logic/canvas-camera";
import type { LiveCamera } from "../logic/live-camera";
import { BoardMinimap, type BoardMinimapProps } from "./board-minimap";

function liveCameraOf(initial: CanvasCamera) {
  let current = initial;
  const listeners = new Set<() => void>();
  const live: LiveCamera = {
    get: () => current,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    toDisplayZoom: (zoom) => zoom / 0.75,
  };
  return {
    live,
    move(next: CanvasCamera) {
      current = next;
      for (const listener of listeners) listener();
    },
  };
}

function setup(overrides: Partial<BoardMinimapProps> = {}) {
  const camera = liveCameraOf({ x: 0, y: 0, zoom: 0.75 });
  const props = {
    areas: [
      {
        key: "outcome",
        bounds: { x: 0, y: 0, width: 400, height: 400 },
        empty: false,
      },
      {
        key: "ai",
        bounds: { x: 600, y: 0, width: 400, height: 800 },
        empty: false,
      },
      {
        key: "prd",
        bounds: { x: 1200, y: 0, width: 400, height: 400 },
        empty: false,
      },
    ],
    items: [{ x: 0, y: 900, width: 200, height: 100 }],
    camera: camera.live.get(),
    liveCamera: camera.live,
    getViewportSize: () => ({ width: 1200, height: 750 }),
    onAreaSelect: vi.fn(),
    onCenter: vi.fn(),
    onZoomIn: vi.fn(),
    onZoomOut: vi.fn(),
    onResetZoom: vi.fn(),
    onFitAll: vi.fn(),
    ...overrides,
  } satisfies BoardMinimapProps;
  const view = render(<BoardMinimap {...props} />);
  return { props, camera, view };
}

describe("BoardMinimap", () => {
  it("中に物がある区画だけを名前付きで出し、押すとその区画へ移る", () => {
    const { props } = setup();
    expect(screen.getByRole("button", { name: "成果へ移る" })).toBeVisible();
    expect(screen.getByRole("button", { name: "AIへ移る" })).toBeVisible();
    expect(screen.getByRole("button", { name: "PRDへ移る" })).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "モックアップへ移る" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "AIへ移る" }));
    expect(props.onAreaSelect).toHaveBeenCalledWith(
      expect.objectContaining({
        key: "ai",
        bounds: { x: 600, y: 0, width: 400, height: 800 },
      }),
    );
  });

  it("物の無い区画は点線で出し、押すとその区画へ移る", () => {
    const empty = {
      key: "mockup" as const,
      bounds: { x: 1800, y: 0, width: 400, height: 400 },
      empty: true,
    };
    const { props } = setup({
      areas: [
        {
          key: "outcome",
          bounds: { x: 0, y: 0, width: 400, height: 400 },
          empty: false,
        },
        empty,
      ],
    });
    const button = screen.getByRole("button", { name: "モックアップへ移る" });
    expect(button).toHaveAttribute("data-empty", "true");
    expect(button).toHaveClass("border-dashed");
    expect(
      screen.getByRole("button", { name: "成果へ移る" }),
    ).not.toHaveAttribute("data-empty");
    fireEvent.click(button);
    expect(props.onAreaSelect).toHaveBeenCalledWith(empty);
  });

  it("狭い区画では、名前を区画の外にはみ出させず印にする", () => {
    const area = (key: "outcome" | "mockup" | "ai" | "prd", x: number) => ({
      key,
      bounds: { x, y: 0, width: 960, height: 640 },
      empty: key !== "outcome",
    });
    setup({
      areas: [
        area("outcome", 0),
        area("mockup", 1120),
        area("ai", 2240),
        area("prd", 3360),
      ],
      items: [],
    });
    const label = (name: string) =>
      screen
        .getByRole("button", { name })
        .querySelector("[data-area-label]")
        ?.getAttribute("data-area-label");
    expect(label("成果へ移る")).toBe("text");
    // 「AI」は印と並べても入る。
    expect(label("AIへ移る")).toBe("both");
    expect(label("PRDへ移る")).toBe("text");
    // 「モックアップ」は区画の幅に入らないので印にし、指すと名前が出る。
    expect(label("モックアップへ移る")).toBe("icon");
    expect(
      screen.getByRole("button", { name: "モックアップへ移る" }),
    ).toHaveAccessibleDescription("モックアップ");
  });

  it("広い区画は印と名前を並べ、まだ物の無い区画はうっすら出す", () => {
    const area = (key: "outcome" | "mockup" | "ai" | "prd", x: number) => ({
      key,
      bounds: { x, y: 0, width: 960, height: 640 },
      empty: key !== "outcome",
    });
    setup({ areas: [area("outcome", 0), area("ai", 1120)], items: [] });
    const outcome = screen.getByRole("button", { name: "成果へ移る" });
    const ai = screen.getByRole("button", { name: "AIへ移る" });
    expect(
      outcome
        .querySelector("[data-area-label]")
        ?.getAttribute("data-area-label"),
    ).toBe("both");
    expect(outcome.querySelector("svg")).not.toBeNull();
    expect(outcome).toHaveTextContent("成果");
    expect(outcome).not.toHaveClass("opacity-50");
    expect(ai).toHaveClass("opacity-50");
  });

  it("今見えている範囲は青い枠で示す", () => {
    setup();
    expect(screen.getByTestId("board-minimap-view")).toHaveClass(
      "border-primary",
    );
  });

  it("今見えている範囲の枠を、盤面を動かすたびに付いていかせる", () => {
    const { camera } = setup();
    const frame = screen.getByTestId("board-minimap-view");
    const before = frame.style.transform;
    act(() => camera.move({ x: -600, y: 0, zoom: 0.75 }));
    expect(frame.style.transform).not.toBe(before);
  });

  it("地図を引きずると、指した所を真ん中にして見る所を動かす（区画は押したことにしない）", () => {
    const { props } = setup();
    const map = screen.getByTestId("board-minimap-map");
    map.getBoundingClientRect = () => new DOMRect(0, 0, 224, 140);
    const target = screen.getByRole("button", { name: "AIへ移る" });
    fireEvent.pointerDown(target, { pointerId: 1, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(target, { pointerId: 1, clientX: 60, clientY: 40 });
    fireEvent.pointerUp(target, { pointerId: 1, clientX: 60, clientY: 40 });
    fireEvent.click(target);
    expect(props.onCenter).toHaveBeenCalledWith({
      x: expect.any(Number),
      y: expect.any(Number),
    });
    expect(props.onAreaSelect).not.toHaveBeenCalled();
  });

  it("地図のそばに、縮小・倍率・拡大・全体を表示を並べる", () => {
    const { props } = setup();
    expect(
      screen.getByRole("button", { name: "100% ズームを100%に戻す" }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "全体を表示" }));
    expect(props.onFitAll).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "キャンバスを拡大" }));
    expect(props.onZoomIn).toHaveBeenCalled();
  });

  it("板に物が無いときは地図を描かず、ズームの列だけを出す", () => {
    setup({ areas: [], items: [] });
    expect(screen.queryByTestId("board-minimap-map")).toBeNull();
    expect(screen.getByRole("button", { name: "全体を表示" })).toBeVisible();
  });
});
