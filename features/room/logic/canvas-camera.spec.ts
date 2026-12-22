import { act, renderHook } from "@testing-library/react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  cameraRevealingBounds,
  clampCanvasZoom,
  fitCanvasCamera,
  getCanvasGridStep,
  isCanvasBoundsVisible,
  screenToWorld,
  steppedCanvasZoom,
  worldToScreen,
  zoomAtScreenPoint,
} from "./canvas-camera";
import { useCanvasCamera } from "./use-canvas-camera";

function createViewport() {
  const element = document.createElement("div");
  Object.defineProperty(element, "getBoundingClientRect", {
    value: () => ({
      left: 10,
      top: 20,
      right: 510,
      bottom: 420,
      width: 500,
      height: 400,
    }),
  });
  element.setPointerCapture = vi.fn();
  element.hasPointerCapture = vi.fn(() => true);
  element.releasePointerCapture = vi.fn();
  return element;
}

function pointerEvent(
  element: HTMLDivElement,
  overrides: Partial<ReactPointerEvent<HTMLDivElement>> = {},
) {
  return {
    button: 0,
    buttons: 1,
    pointerId: 1,
    clientX: 100,
    clientY: 100,
    target: element,
    currentTarget: element,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    ...overrides,
  } as unknown as ReactPointerEvent<HTMLDivElement>;
}

describe("canvas-camera", () => {
  it("screen/world変換を倍率込みで往復できる", () => {
    const camera = { x: 120, y: -40, zoom: 2 };
    const world = { x: -30, y: 70 };
    const screen = worldToScreen(world, camera);

    expect(screen).toEqual({ x: 60, y: 100 });
    expect(screenToWorld(screen, camera)).toEqual(world);
  });

  it("カーソル位置の世界座標を固定したままズームする", () => {
    const camera = { x: 100, y: 60, zoom: 1 };
    const pointer = { x: 300, y: 260 };
    const worldBefore = screenToWorld(pointer, camera);
    const zoomed = zoomAtScreenPoint(camera, 2, pointer);

    expect(screenToWorld(pointer, zoomed)).toEqual(worldBefore);
    expect(zoomed).toEqual({ x: -100, y: -140, zoom: 2 });
  });

  it("倍率を1%〜400%に制限する", () => {
    expect(clampCanvasZoom(0)).toBe(0.01);
    expect(clampCanvasZoom(0.5)).toBe(0.5);
    expect(clampCanvasZoom(9)).toBe(4);
  });

  it("付箋の範囲を安全余白付きで全体表示する", () => {
    const camera = fitCanvasCamera(
      { x: -100, y: -50, width: 400, height: 300 },
      { width: 800, height: 600 },
    );

    expect(camera.zoom).toBe(1);
    expect(worldToScreen({ x: -100, y: -50 }, camera)).toEqual({
      x: 200,
      y: 150,
    });
    expect(worldToScreen({ x: 300, y: 250 }, camera)).toEqual({
      x: 600,
      y: 450,
    });
  });

  it("倍率に応じてドット間隔を読みやすい画面幅へ調整する", () => {
    expect(getCanvasGridStep(1)).toBe(40);
    expect(getCanvasGridStep(0.01)).toBeGreaterThan(40);
    expect(getCanvasGridStep(4)).toBeLessThan(40);
  });

  it("新100%基準の1%まで安全領域にフィットできる", () => {
    const camera = fitCanvasCamera(
      { x: 0, y: 0, width: 45000, height: 300 },
      { width: 500, height: 400 },
      undefined,
      { top: 0, right: 0, bottom: 0, left: 0 },
      0.75,
      0.75,
    );
    expect(camera).not.toBeNull();
    expect(camera?.zoom).toBeCloseTo(372 / 45000);
  });

  it("手のひらの空白dragでカメラを1:1にパンする", () => {
    const viewport = createViewport();
    const raf = vi
      .spyOn(window, "requestAnimationFrame")
      .mockImplementation((callback) => {
        callback(0);
        return 1;
      });
    const { result } = renderHook(() =>
      useCanvasCamera({ viewportRef: { current: viewport }, notes: [] }),
    );
    const start = result.current.camera;
    act(() => result.current.setInteractionTool("hand"));

    act(() => {
      result.current.handlePointerDown(pointerEvent(viewport));
      result.current.handlePointerMove(
        pointerEvent(viewport, { clientX: 140, clientY: 130 }),
      );
    });

    expect(result.current.camera).toEqual({
      ...start,
      x: start.x + 40,
      y: start.y + 30,
    });
    expect(result.current.isPanning).toBe(true);

    act(() => {
      result.current.handlePointerEnd(
        pointerEvent(viewport, { clientX: 140, clientY: 130 }),
      );
    });
    expect(result.current.isPanning).toBe(false);
    expect(viewport.setPointerCapture).toHaveBeenCalledWith(1);
    expect(viewport.releasePointerCapture).toHaveBeenCalledWith(1);
    raf.mockRestore();
  });

  it("window がない環境のフォールバックを unmount 時に停止する", () => {
    vi.useFakeTimers();
    const viewport = createViewport();
    const browserWindow = window;
    const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");
    const cancelAnimationFrameSpy = vi.spyOn(
      browserWindow,
      "cancelAnimationFrame",
    );
    const { result, unmount } = renderHook(() =>
      useCanvasCamera({ viewportRef: { current: viewport }, notes: [] }),
    );
    const cameraBeforeSchedule = result.current.camera;

    try {
      vi.stubGlobal("window", undefined);
      act(() => {
        result.current.handleWheel({
          clientX: 100,
          clientY: 100,
          deltaX: 10,
          deltaY: 20,
          ctrlKey: false,
          metaKey: false,
          shiftKey: false,
          preventDefault: vi.fn(),
        } as unknown as Parameters<typeof result.current.handleWheel>[0]);
      });
      vi.stubGlobal("window", browserWindow);

      expect(result.current.camera).toEqual(cameraBeforeSchedule);
      unmount();

      expect(clearTimeoutSpy).toHaveBeenCalled();
      expect(cancelAnimationFrameSpy).not.toHaveBeenCalled();

      act(() => {
        vi.runOnlyPendingTimers();
      });
      expect(result.current.camera).toEqual(cameraBeforeSchedule);
    } finally {
      vi.stubGlobal("window", browserWindow);
      clearTimeoutSpy.mockRestore();
      cancelAnimationFrameSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it("フォーカスを失うとSpace押下状態を解除する", () => {
    const viewport = createViewport();
    const note = document.createElement("div");
    const { result } = renderHook(() =>
      useCanvasCamera({ viewportRef: { current: viewport }, notes: [] }),
    );

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
      window.dispatchEvent(new Event("blur"));
      result.current.handlePointerDown(
        pointerEvent(viewport, { target: note }),
      );
    });

    expect(result.current.isPanning).toBe(false);
    expect(viewport.setPointerCapture).not.toHaveBeenCalled();
  });

  it("Ctrl/Cmdホイールでカーソル位置を固定してズームする", () => {
    const viewport = createViewport();
    const addEventListener = vi.spyOn(viewport, "addEventListener");
    const removeEventListener = vi.spyOn(viewport, "removeEventListener");
    const raf = vi
      .spyOn(window, "requestAnimationFrame")
      .mockImplementation((callback) => {
        callback(0);
        return 1;
      });
    const { result, unmount } = renderHook(() =>
      useCanvasCamera({ viewportRef: { current: viewport }, notes: [] }),
    );
    const pointer = { x: 250, y: 200 };
    const zoomBefore = result.current.camera.zoom;
    const worldBefore = screenToWorld(pointer, result.current.camera);
    const wheelEvent = new WheelEvent("wheel", {
      cancelable: true,
      clientX: 260,
      clientY: 220,
      deltaX: 0,
      deltaY: -100,
      ctrlKey: true,
      metaKey: false,
      shiftKey: false,
    });
    const preventDefault = vi.spyOn(wheelEvent, "preventDefault");

    act(() => {
      viewport.dispatchEvent(wheelEvent);
    });

    expect(addEventListener).toHaveBeenCalledWith(
      "wheel",
      expect.any(Function),
      { passive: false },
    );
    // トラックパッドのピンチ（deltaY -100）で、約 35% 拡大する。
    expect(result.current.camera.zoom).toBeCloseTo(zoomBefore * Math.exp(0.3));
    expect(screenToWorld(pointer, result.current.camera)).toEqual(worldBefore);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(wheelEvent.defaultPrevented).toBe(true);

    unmount();
    expect(removeEventListener).toHaveBeenCalledWith(
      "wheel",
      addEventListener.mock.calls.find(([type]) => type === "wheel")?.[1],
    );
    raf.mockRestore();
  });
});

describe("HUDを避ける本人fit", () => {
  it("CSS px insetを引いた安全矩形の原点と中央に配置する", () => {
    const camera = fitCanvasCamera(
      { x: 100, y: 200, width: 400, height: 300 },
      { width: 1280, height: 720 },
      16,
      { top: 240, right: 20, bottom: 160, left: 20 },
    );
    expect(camera).not.toBeNull();
    expect(camera).toEqual({ x: 352, y: 64, zoom: 0.96 });
  });
  it("安全領域が消える/最小倍率でも入らない場合はfit成功を返さない", () => {
    expect(
      fitCanvasCamera(
        { x: 0, y: 0, width: 400, height: 300 },
        { width: 390, height: 844 },
        16,
        { top: 500, right: 0, bottom: 350, left: 0 },
      ),
    ).toBeNull();
    expect(
      fitCanvasCamera(
        { x: 0, y: 0, width: 100000, height: 100000 },
        { width: 390, height: 844 },
        16,
        { top: 400, right: 0, bottom: 200, left: 0 },
      ),
    ).toBeNull();
  });
});

describe("書いた付箋が見えているか", () => {
  const viewport = { width: 390, height: 700 };
  const insets = { top: 60, right: 0, bottom: 160, left: 0 };
  const camera = { x: 0, y: 0, zoom: 1 };

  it("道具や書く欄に隠れない所に付箋がすべて入っていれば見えている", () => {
    expect(
      isCanvasBoundsVisible(
        { x: 20, y: 80, width: 200, height: 150 },
        camera,
        viewport,
        insets,
      ),
    ).toBe(true);
  });

  it("画面の外や、下の書く欄に隠れる所にはみ出していれば見えていない", () => {
    expect(
      isCanvasBoundsVisible(
        { x: 400, y: 80, width: 200, height: 150 },
        camera,
        viewport,
        insets,
      ),
    ).toBe(false);
    expect(
      isCanvasBoundsVisible(
        { x: 20, y: 450, width: 200, height: 150 },
        camera,
        viewport,
        insets,
      ),
    ).toBe(false);
  });

  it("拡大縮小と視点の位置を入れて見る", () => {
    expect(
      isCanvasBoundsVisible(
        { x: 400, y: 300, width: 200, height: 150 },
        { x: -100, y: -50, zoom: 0.5 },
        viewport,
        insets,
      ),
    ).toBe(true);
  });
});

describe("cameraRevealingBounds", () => {
  const viewport = { width: 1000, height: 800 };
  const camera = { x: 0, y: 0, zoom: 1 };

  it("もう見えている付箋では、カメラを動かさない", () => {
    expect(
      cameraRevealingBounds(
        { x: 100, y: 100, width: 150, height: 120 },
        camera,
        viewport,
      ),
    ).toBeNull();
  });

  it("右にはみ出した付箋は、余白を残して見える所まで最小限だけ寄せる", () => {
    const next = cameraRevealingBounds(
      { x: 950, y: 100, width: 150, height: 120 },
      camera,
      viewport,
      undefined,
      40,
    );
    // 右端 1100 が 1000 - 40 に来る。縦は動かさない。
    expect(next).toEqual({ x: -140, y: 0, zoom: 1 });
  });

  it("上にはみ出した付箋は下へ寄せ、パネルの分の余白（insets）を避ける", () => {
    const next = cameraRevealingBounds(
      { x: 100, y: -300, width: 150, height: 120 },
      { x: 0, y: 0, zoom: 0.5 },
      viewport,
      { top: 60, right: 0, bottom: 0, left: 0 },
      20,
    );
    // 上端 -150（画面）が 60 + 20 に来る。
    expect(next).toEqual({ x: 0, y: 230, zoom: 0.5 });
  });

  describe("一緒に見せたい周りがあるとき", () => {
    const phone = { width: 400, height: 700 };
    const insets = { top: 200, right: 0, bottom: 60, left: 0 };
    const note = { x: 100, y: 300, width: 200, height: 160 };

    it("今の倍率で入るなら、倍率を変えずに周りまで見える所へ寄せる", () => {
      expect(
        cameraRevealingBounds(
          note,
          { x: 0, y: -100, zoom: 1 },
          phone,
          insets,
          8,
          {
            x: 90,
            y: 260,
            width: 120,
            height: 32,
          },
        ),
      ).toEqual({ x: 0, y: -52, zoom: 1 });
    });

    it("今の倍率で入らなければ、両方が見える所まで引く", () => {
      const next = cameraRevealingBounds(note, camera, phone, insets, 8, {
        x: -200,
        y: 260,
        width: 120,
        height: 32,
      });
      if (!next) throw new Error("寄せていない");
      // 幅 500 を、左右 8 を空けた 384 に収める。
      expect(next.zoom).toBeCloseTo(384 / 500);
      expect(next.x + -200 * next.zoom).toBeCloseTo(8);
      expect(next.x + 300 * next.zoom).toBeCloseTo(392);
      expect(next.y + 260 * next.zoom).toBeGreaterThanOrEqual(208 - 0.001);
      expect(next.y + 460 * next.zoom).toBeLessThanOrEqual(632 + 0.001);
    });

    it("ピンチで寄っていても、字が読める大きさまでなら引いて両方を見せる", () => {
      const next = cameraRevealingBounds(
        note,
        { x: -100, y: -200, zoom: 1.6 },
        phone,
        insets,
        8,
        { x: -200, y: 260, width: 120, height: 32 },
      );
      expect(next?.zoom).toBeCloseTo(384 / 500);
    });

    it("もう小さく見ているときは、それ以上引かない", () => {
      const small = { x: 0, y: 0, zoom: 0.4 };
      const next = cameraRevealingBounds(note, small, phone, insets, 8, {
        x: -900,
        y: 260,
        width: 120,
        height: 32,
      });
      expect(next?.zoom).toBe(0.4);
    });

    it("付箋の字が読めないほど引くことになるなら、周りをあきらめて範囲だけを見せる", () => {
      const far = { x: -900, y: 260, width: 120, height: 32 };
      expect(
        cameraRevealingBounds(note, camera, phone, insets, 8, far),
      ).toBeNull();
    });
  });
});

describe("steppedCanvasZoom（＋／−で寄せるきりのいい倍率）", () => {
  it("半端な倍率から＋を押すと、すぐ上のきりのいい段へ寄せる", () => {
    expect(steppedCanvasZoom(0.79, "in")).toBe(0.8);
    expect(steppedCanvasZoom(0.8, "in")).toBe(1);
    expect(steppedCanvasZoom(1, "in")).toBe(1.25);
  });

  it("半端な倍率から−を押すと、すぐ下のきりのいい段へ寄せる", () => {
    expect(steppedCanvasZoom(0.79, "out")).toBe(0.65);
    expect(steppedCanvasZoom(1, "out")).toBe(0.8);
  });

  it("表示が丸めて同じ数字なら、その段は飛ばして次へ進む", () => {
    // 79.6% は「80%」と出るので、＋で 80% に止まると動かないように見える。
    expect(steppedCanvasZoom(0.796, "in")).toBe(1);
  });

  it("段はどれも 5 の倍数の百分率で、端では倍率の上限・下限に止まる", () => {
    let zoom = 0.0123;
    const seen: number[] = [];
    for (let i = 0; i < 40; i += 1) {
      zoom = steppedCanvasZoom(zoom, "in");
      seen.push(zoom);
    }
    expect(seen.at(-1)).toBe(4);
    for (const value of seen) expect(Math.round(value * 100) % 5).toBe(0);
    expect(steppedCanvasZoom(0.05, "out")).toBe(0.01);
  });
});
