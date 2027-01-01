import { act, renderHook, waitFor } from "@testing-library/react";
import type { PointerEvent } from "react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { NOTE_HEIGHT, NOTE_WIDTH } from "@/contracts/board";
import { buildNotes } from "@/contracts/room-protocol.fixture";
import { groupNameLabelRect } from "@/features/notes";
import {
  DEFAULT_CANVAS_ZOOM,
  fitCanvasCamera,
  MAX_CANVAS_ZOOM,
  MIN_CANVAS_ZOOM,
  steppedCanvasZoom,
} from "./canvas-camera";
import { CANVAS_READABLE_MARGIN, IDEA_MAP_FIT_PADDING } from "./canvas-fit";
import { getIdeaMapWorldLayout } from "./idea-value-feasibility-map";
import { PINCH_ZOOM_BOOST, useCanvasCamera } from "./use-canvas-camera";

describe("useCanvasCamera", () => {
  it("通常ボードはカメラ倍率0.75を表示倍率100%とし、倍率指定・リセットで視野の中心を保つ", () => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 720);
    const { result } = renderHook(() =>
      useCanvasCamera({ viewportRef: { current: viewport }, notes: [] }),
    );
    expect(result.current.camera.zoom).toBe(0.75);
    expect(result.current.displayZoom).toBe(1);
    const center = result.current.worldPointFromClient(640, 360);
    act(() => result.current.setDisplayZoom(2));
    expect(result.current.cameraRef.current.zoom).toBe(1.5);
    expect(result.current.worldPointFromClient(640, 360)).toEqual(center);
    act(() => result.current.resetZoom());
    expect(result.current.cameraRef.current.zoom).toBe(0.75);
    expect(result.current.worldPointFromClient(640, 360)).toEqual(center);
  });

  it("付箋の無い続きのルームでも、引き継いだ札が入るように合わせる（スマホ縦の幅でも）", () => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 390, 700);
    const cards = [
      { x: 152, y: 300, height: 150 },
      { x: 152, y: 474, height: 150 },
      { x: 152, y: 648, height: 150 },
    ];
    const { result } = renderHook(() =>
      useCanvasCamera({
        viewportRef: { current: viewport },
        notes: [],
        extraFitAreas: cards,
      }),
    );
    const topLeft = result.current.worldPointFromClient(0, 0) ?? {
      x: Number.NaN,
      y: Number.NaN,
    };
    const bottomRight = result.current.worldPointFromClient(390, 700) ?? {
      x: Number.NaN,
      y: Number.NaN,
    };
    expect(topLeft.x).toBeLessThanOrEqual(152);
    expect(topLeft.y).toBeLessThanOrEqual(300);
    expect(bottomRight.x).toBeGreaterThanOrEqual(352);
    expect(bottomRight.y).toBeGreaterThanOrEqual(798);
    // 全体表示でも札を含める。
    act(() => result.current.fitToNotes());
    expect(result.current.worldPointFromClient(0, 0)?.x).toBeLessThanOrEqual(
      152,
    );
  });

  it("入った直後に合わせる範囲を決めたときは、その範囲だけを見せ、決まるまでは合わせない", () => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 720);
    const far = { x: 6000, y: 0, width: 600, height: 400 };
    const outcome = [{ x: 0, y: 0, width: 600, height: 400 }];
    const { result, rerender } = renderHook(
      ({ initial }: { initial: typeof outcome | null }) =>
        useCanvasCamera({
          viewportRef: { current: viewport },
          notes: [],
          extraFitAreas: [...outcome, far],
          initialFitAreas: initial,
        }),
      { initialProps: { initial: null as typeof outcome | null } },
    );
    // まだ決まっていない間は、遠くの物まで含めて合わせたりしない。
    const before = result.current.cameraRef.current;
    rerender({ initial: outcome });
    expect(result.current.cameraRef.current).not.toBe(before);
    const bottomRight = result.current.worldPointFromClient(1280, 720);
    expect(bottomRight?.x).toBeGreaterThanOrEqual(600);
    expect(bottomRight?.x).toBeLessThan(6000);
    // 全体を表示は、今までどおりすべての物を入れる。
    act(() => result.current.fitToNotes());
    expect(
      result.current.worldPointFromClient(1280, 720)?.x,
    ).toBeGreaterThanOrEqual(6600);
  });

  it("全体表示には、幅を持つ物（AI のカード・成果の札）の右端まで入れる", () => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 720);
    const { result } = renderHook(() =>
      useCanvasCamera({
        viewportRef: { current: viewport },
        notes: [],
        extraFitAreas: [
          { x: 0, y: 0, height: 150 },
          { x: 2000, y: 0, width: 1000, height: 400 },
        ],
      }),
    );
    act(() => result.current.fitToNotes());
    expect(
      result.current.worldPointFromClient(1280, 720)?.x,
    ).toBeGreaterThanOrEqual(3000);
  });

  // 4 列 × 3 段の付箋と、1440×800 で上の帯・右のマイ付箋・下の道具が占める幅。
  const boardOfTwelve = buildNotes(12).map((note, i) => ({
    ...note,
    content: "短い案",
    x: 380 + (i % 4) * 280,
    y: 380 + Math.floor(i / 4) * 240,
  }));
  const hud = { top: 90, right: 300, bottom: 70, left: 80 };

  it.each([
    ["最初の表示", (_camera: ReturnType<typeof useCanvasCamera>) => {}],
    [
      "全体表示",
      (camera: ReturnType<typeof useCanvasCamera>) => {
        camera.setDisplayZoom(2);
        camera.fitToNotes();
      },
    ],
  ])(
    "%sは、余白を二重に取らずに付箋を大きく見せ、付箋を操作欄に隠さない",
    (_name, show) => {
      const viewport = document.createElement("div");
      viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1440, 800);
      const { result } = renderHook(() =>
        useCanvasCamera({
          viewportRef: { current: viewport },
          notes: boardOfTwelve,
          getFitInsets: () => hud,
        }),
      );
      act(() => show(result.current));
      const { x, y, zoom } = result.current.cameraRef.current;
      // 余白を 64 ずつ 2 つ重ねていたときは 0.90。
      expect(zoom / DEFAULT_CANVAS_ZOOM).toBeGreaterThan(0.95);
      const right =
        Math.max(...boardOfTwelve.map((note) => note.x)) + NOTE_WIDTH;
      const bottom =
        Math.max(...boardOfTwelve.map((note) => note.y)) + NOTE_HEIGHT;
      expect(380 * zoom + x).toBeGreaterThanOrEqual(hud.left + 16);
      expect(right * zoom + x).toBeLessThanOrEqual(1440 - hud.right - 16);
      expect(bottom * zoom + y).toBeLessThanOrEqual(800 - hud.bottom - 16);
    },
  );

  it.each([
    ["1 行・低い画面", 632, "移動"],
    ["1 行・ふつうの画面", 800, "移動"],
    [
      "2 行・低い画面",
      632,
      "移動と持ち物の困りごとを、まとめて考えるための長い名前",
    ],
    [
      "2 行・大きい画面",
      1080,
      "移動と持ち物の困りごとを、まとめて考えるための長い名前",
    ],
  ])(
    "一番上のグループの名前が、全体表示で上の帯に掛からない（%s）",
    (_name, height, name) => {
      const viewport = document.createElement("div");
      viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1920, height);
      const { result } = renderHook(() =>
        useCanvasCamera({
          viewportRef: { current: viewport },
          notes: boardOfTwelve,
          getFitInsets: () => hud,
        }),
      );
      act(() => result.current.fitToNotes());
      const { y, zoom } = result.current.cameraRef.current;
      const label = groupNameLabelRect({
        x: 380 - 16,
        y: 380 - 16,
        width: NOTE_WIDTH + 32,
        height: NOTE_HEIGHT + 32,
        name,
      });
      expect(label.y * zoom + y).toBeGreaterThanOrEqual(hud.top);
    },
  );

  it("地図で選んだ区画へ移るときは、その範囲が収まるように合わせ、100% より大きくはしない", () => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 720);
    const { result } = renderHook(() =>
      useCanvasCamera({
        viewportRef: { current: viewport },
        notes: [],
        extraFitAreas: [{ x: 0, y: 0, height: 150 }],
      }),
    );
    // 大きな範囲は丸ごと見えるように縮める。
    act(() =>
      result.current.fitBounds({ x: 5000, y: 3000, width: 4000, height: 2000 }),
    );
    const topLeft = result.current.worldPointFromClient(0, 0);
    const bottomRight = result.current.worldPointFromClient(1280, 720);
    expect(topLeft?.x).toBeLessThanOrEqual(5000);
    expect(topLeft?.y).toBeLessThanOrEqual(3000);
    expect(bottomRight?.x).toBeGreaterThanOrEqual(9000);
    expect(bottomRight?.y).toBeGreaterThanOrEqual(5000);
    // 小さな範囲でも拡大しすぎない。
    act(() =>
      result.current.fitBounds({ x: 100, y: 100, width: 50, height: 50 }),
    );
    expect(result.current.cameraRef.current.zoom).toBe(0.75);
    expect(result.current.worldPointFromClient(640, 360)).toEqual({
      x: 125,
      y: 125,
    });
  });

  it("寄せた範囲が地図などの物に隠れるときだけ、縮めてその上に収める", () => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1100, 800);
    const { result } = renderHook(() =>
      useCanvasCamera({
        viewportRef: { current: viewport },
        notes: [],
        getFitInsets: () => ({ top: 72, right: 550, bottom: 72, left: 66 }),
      }),
    );
    const bounds = { x: 0, y: 0, width: 560, height: 664 };
    const shown = () => {
      const { x, y, zoom } = result.current.cameraRef.current;
      return { right: x + 560 * zoom, bottom: y + 664 * zoom, zoom };
    };
    const map = { x: 399, y: 500, width: 237, height: 208 };
    act(() => result.current.fitBounds(bounds));
    const plain = shown();
    expect(plain.right).toBeGreaterThan(map.x);
    expect(plain.bottom).toBeGreaterThan(map.y);
    act(() => result.current.fitBounds(bounds, { clearOf: map }));
    expect(shown().bottom).toBeLessThan(map.y);
    expect(shown().zoom).toBeLessThan(plain.zoom);
    // かからない所にあれば、大きさを変えない。
    act(() =>
      result.current.fitBounds(bounds, { clearOf: { ...map, x: 700 } }),
    );
    expect(shown()).toEqual(plain);
  });

  it("地図で指した点を、今の倍率のまま画面の真ん中にする", async () => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 720);
    const { result } = renderHook(() =>
      useCanvasCamera({ viewportRef: { current: viewport }, notes: [] }),
    );
    const zoom = result.current.cameraRef.current.zoom;
    act(() => result.current.centerOn({ x: 2400, y: -800 }));
    await waitFor(() =>
      expect(result.current.worldPointFromClient(640, 360)).toEqual({
        x: 2400,
        y: -800,
      }),
    );
    expect(result.current.cameraRef.current.zoom).toBe(zoom);
  });

  it("初期フィットより選択フィットで拡大でき、表示倍率を1%〜400%に制限する", () => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 720);
    const notes = buildNotes(2).map((note, i) => ({
      ...note,
      x: i * 4000,
      y: 0,
    }));
    const original = structuredClone(notes);
    const { result } = renderHook(() =>
      useCanvasCamera({
        viewportRef: { current: viewport },
        notes,
        selectedNoteIds: [notes[0].id],
      }),
    );
    const initialZoom = result.current.camera.zoom;
    act(() => result.current.fitToSelection());
    expect(result.current.cameraRef.current.zoom).toBe(1.5);
    expect(result.current.cameraRef.current.zoom).toBeGreaterThan(initialZoom);
    expect(notes).toEqual(original);
    act(() => result.current.setDisplayZoom(0));
    expect(result.current.cameraRef.current.zoom).toBe(0.0075);
    act(() => result.current.setDisplayZoom(10));
    expect(result.current.cameraRef.current.zoom).toBe(3);
  });

  it("背景のShift+1/2/0と±で表示を変え、本文・IME・他の画面では奪わない", () => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 720);
    viewport.tabIndex = 0;
    document.body.append(viewport);
    const notes = buildNotes(2).map((note, i) => ({
      ...note,
      x: i * 4000,
      y: 0,
    }));
    const { result, unmount } = renderHook(() =>
      useCanvasCamera({
        viewportRef: { current: viewport },
        notes,
        selectedNoteIds: [notes[0].id],
      }),
    );
    const key = (options: KeyboardEventInit) =>
      act(() => {
        viewport.dispatchEvent(
          new KeyboardEvent("keydown", {
            bubbles: true,
            cancelable: true,
            ...options,
          }),
        );
      });
    try {
      key({ key: "@", code: "Digit2", shiftKey: true });
      expect(result.current.cameraRef.current.zoom).toBe(1.5);
      key({ key: "+", code: "Equal" });
      expect(result.current.cameraRef.current.zoom).toBe(1.875);
      key({ key: "-", code: "Minus" });
      expect(result.current.cameraRef.current.zoom).toBe(1.5);
      key({ key: "!", code: "Digit1", shiftKey: true });
      expect(result.current.cameraRef.current.zoom).toBeLessThan(0.75);
      key({ key: ")", code: "Digit0", shiftKey: true });
      expect(result.current.cameraRef.current.zoom).toBe(0.75);
      key({ key: "+", isComposing: true });
      const input = document.createElement("textarea");
      viewport.append(input);
      act(() =>
        input.dispatchEvent(
          new KeyboardEvent("keydown", { key: "+", bubbles: true }),
        ),
      );
      act(() =>
        window.dispatchEvent(
          new KeyboardEvent("keydown", { key: "+", bubbles: true }),
        ),
      );
      expect(result.current.cameraRef.current.zoom).toBe(0.75);
      act(() => result.current.setGestureBlocked(true));
      key({ key: "+" });
      expect(result.current.cameraRef.current.zoom).toBe(0.75);
    } finally {
      unmount();
      viewport.remove();
    }
  });

  it.each([
    ["付箋を選んでいない", { selectedNoteIds: [] }],
    ["2軸マップ", { selectedNoteIds: ["note-1"], fitViewport: true }],
  ])("%sときの Shift+2 は、表示を変えずブラウザへ渡す", (_name, options) => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 720);
    document.body.append(viewport);
    onTestFinished(() => viewport.remove());
    const { result } = renderHook(() =>
      useCanvasCamera({
        viewportRef: { current: viewport },
        notes: [],
        ...options,
      }),
    );
    const before = result.current.cameraRef.current;
    const event = new KeyboardEvent("keydown", {
      key: "@",
      code: "Digit2",
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      viewport.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
    expect(result.current.cameraRef.current).toBe(before);
  });

  it("日本語入力がオンでも、選んだ付箋の打ち始めを待つ欄の Space は一時パンにする", () => {
    const viewport = document.createElement("div");
    const target = document.createElement("textarea");
    target.dataset.noteKeyTarget = "true";
    viewport.append(target);
    document.body.append(viewport);
    onTestFinished(() => viewport.remove());
    renderHook(() =>
      useCanvasCamera({ viewportRef: { current: viewport }, notes: [] }),
    );
    const event = new KeyboardEvent("keydown", {
      key: "Process",
      code: "Space",
      keyCode: 229,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      target.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
  });

  it("動かした直後に盤面が隠れても、camera は今の位置へそろう", async () => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 600, 400);
    const viewportRef = { current: viewport };
    const { result, rerender } = renderHook(
      ({ isViewportEnabled }) =>
        useCanvasCamera({ viewportRef, notes: [], isViewportEnabled }),
      { initialProps: { isViewportEnabled: true } },
    );
    act(() => result.current.centerOn({ x: 900, y: 600 }));
    rerender({ isViewportEnabled: false });
    await waitFor(() =>
      expect(result.current.camera).toEqual(result.current.cameraRef.current),
    );
  });

  it("2軸マップの100%基準は実寸のまま維持する", () => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 720);
    const { result } = renderHook(() =>
      useCanvasCamera({
        viewportRef: { current: viewport },
        notes: [],
        fitViewport: true,
      }),
    );
    act(() => result.current.setDisplayZoom(2));
    expect(result.current.cameraRef.current.zoom).toBe(2);
    act(() => result.current.resetZoom());
    expect(result.current.cameraRef.current.zoom).toBe(1);
  });

  it("非表示の間はviewport操作を登録せず、再表示時にwheel操作を有効にする", () => {
    const viewport = document.createElement("div");
    viewport.hidden = true;
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 600, 400);
    const viewportRef = { current: viewport };
    const { result, rerender } = renderHook(
      ({ isViewportEnabled }) =>
        useCanvasCamera({ viewportRef, notes: [], isViewportEnabled }),
      { initialProps: { isViewportEnabled: false } },
    );

    const hiddenCamera = result.current.cameraRef.current;
    act(() =>
      viewport.dispatchEvent(
        new WheelEvent("wheel", {
          deltaY: 80,
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    expect(result.current.cameraRef.current).toEqual(hiddenCamera);

    viewport.hidden = false;
    rerender({ isViewportEnabled: true });
    const visibleCamera = result.current.cameraRef.current;
    act(() =>
      viewport.dispatchEvent(
        new WheelEvent("wheel", {
          deltaY: 80,
          bubbles: true,
          cancelable: true,
        }),
      ),
    );

    expect(result.current.cameraRef.current.y).toBe(visibleCamera.y - 80);
  });

  it("pointerupが届かなくてもボタンを離した移動でパンを終了する", () => {
    const viewport = document.createElement("div");
    const { result } = renderHook(() =>
      useCanvasCamera({ viewportRef: { current: viewport }, notes: [] }),
    );
    const event = {
      target: viewport,
      currentTarget: viewport,
      button: 0,
      buttons: 1,
      pointerId: 1,
      pointerType: "touch",
      clientX: 10,
      clientY: 20,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as PointerEvent<HTMLDivElement>;
    act(() => result.current.handlePointerDown(event));
    act(() => result.current.handlePointerMove({ ...event, clientX: 30 }));
    expect(result.current.cameraRef.current.x).toBe(20);
    const cameraBeforeRelease = result.current.cameraRef.current;

    act(() =>
      result.current.handlePointerMove({
        ...event,
        buttons: 0,
        clientX: 80,
      }),
    );

    expect(result.current.cameraRef.current).toEqual(cameraBeforeRelease);
    expect(result.current.isPanning).toBe(false);
    act(() => result.current.handlePointerMove({ ...event, clientX: 100 }));
    expect(result.current.cameraRef.current).toEqual(cameraBeforeRelease);
  });

  it("背景をパン中に2本目の指が触れると、2本の指の間隔の変化より大きめに拡大し、指の中点の下の位置を保つ", () => {
    const viewport = document.createElement("div");
    const { result } = renderHook(() =>
      useCanvasCamera({ viewportRef: { current: viewport }, notes: [] }),
    );
    const touch = (pointerId: number, clientX: number, clientY: number) =>
      ({
        target: viewport,
        currentTarget: viewport,
        button: 0,
        buttons: 1,
        pointerId,
        pointerType: "touch",
        clientX,
        clientY,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
      }) as unknown as PointerEvent<HTMLDivElement>;
    act(() => result.current.handlePointerDown(touch(1, 100, 100)));
    const before = result.current.cameraRef.current;
    const second = touch(2, 200, 100);
    act(() => result.current.handlePointerDown(second));
    // 2本目の指は付箋の上でも、付箋の掴みへ届けない。
    expect(second.stopPropagation).toHaveBeenCalled();

    act(() => result.current.handlePointerMove(touch(2, 225, 100)));

    const after = result.current.cameraRef.current;
    // 指の間隔が1.25倍になると、1.25の4.5乗（1.5乗の3倍の効き）だけ拡大する。
    expect(after.zoom).toBeCloseTo(before.zoom * 1.25 ** 4.5);
    // 指を開き始めた中点（150, 100）の下にあった位置が、今の中点（162.5, 100）の下に来る。
    const worldBefore = {
      x: (150 - before.x) / before.zoom,
      y: (100 - before.y) / before.zoom,
    };
    expect((162.5 - after.x) / after.zoom).toBeCloseTo(worldBefore.x);
    expect((100 - after.y) / after.zoom).toBeCloseTo(worldBefore.y);

    // 片方の指を離したら拡大を終え、残った指の動きでは視野を動かさない。
    act(() => result.current.handlePointerEnd(touch(2, 225, 100)));
    act(() => result.current.handlePointerMove(touch(1, 160, 160)));
    expect(result.current.cameraRef.current).toEqual(after);
    expect(result.current.isPanning).toBe(false);
  });

  it("パン中のほかの押下は、拡大縮小に使わないものも付箋へ届けない", () => {
    const viewport = document.createElement("div");
    const { result } = renderHook(() =>
      useCanvasCamera({ viewportRef: { current: viewport }, notes: [] }),
    );
    const press = (pointerId: number, pointerType: string) =>
      ({
        target: viewport,
        currentTarget: viewport,
        button: 0,
        buttons: 1,
        pointerId,
        pointerType,
        clientX: 100 + pointerId * 40,
        clientY: 100,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
      }) as unknown as PointerEvent<HTMLDivElement>;
    // ペンでパン中に指が触れても、拡大縮小にはせず付箋の掴みへも届けない。
    act(() => result.current.handlePointerDown(press(1, "pen")));
    const finger = press(2, "touch");
    act(() => result.current.handlePointerDown(finger));
    expect(finger.stopPropagation).toHaveBeenCalled();
    act(() => result.current.handlePointerEnd(press(1, "pen")));

    // 2本の指で拡大縮小中の3本目の指も届けない。
    act(() => result.current.handlePointerDown(press(3, "touch")));
    act(() => result.current.handlePointerDown(press(4, "touch")));
    const third = press(5, "touch");
    act(() => result.current.handlePointerDown(third));
    expect(third.stopPropagation).toHaveBeenCalled();
  });

  it("ウィンドウがフォーカスを失ったらパンを終了する", () => {
    const viewport = document.createElement("div");
    const { result } = renderHook(() =>
      useCanvasCamera({ viewportRef: { current: viewport }, notes: [] }),
    );
    const event = {
      target: viewport,
      currentTarget: viewport,
      button: 0,
      buttons: 1,
      pointerId: 1,
      pointerType: "touch",
      clientX: 10,
      clientY: 20,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as PointerEvent<HTMLDivElement>;
    act(() => result.current.handlePointerDown(event));
    expect(result.current.isPanning).toBe(true);

    act(() => window.dispatchEvent(new Event("blur")));
    act(() => result.current.handlePointerMove({ ...event, clientX: 80 }));

    expect(result.current.isPanning).toBe(false);
    expect(result.current.cameraRef.current.x).toBe(0);
  });

  it("表示操作にフォーカスした方向キーとPageDownで視野を移動し、パン時だけフォローを解除する", async () => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 600, 400);

    const frame = document.createElement("div");
    frame.dataset.testid = "board-frame";

    const canvasLayer = document.createElement("div");
    const controls = document.createElement("fieldset");
    controls.dataset.testid = "canvas-zoom-controls";

    const button = document.createElement("button");
    controls.append(button);
    canvasLayer.append(viewport);
    frame.append(canvasLayer, controls);
    document.body.append(frame);

    const input = document.createElement("textarea");
    viewport.append(input);

    const onManualPanStart = vi.fn();

    const { result, unmount } = renderHook(() =>
      useCanvasCamera({
        viewportRef: { current: viewport },
        notes: [],
        onManualPanStart,
      }),
    );

    const original = result.current.camera;

    try {
      // ArrowDownによるパン
      act(() =>
        button.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "ArrowDown",
            bubbles: true,
          }),
        ),
      );

      await waitFor(() =>
        expect(result.current.camera.y).toBeLessThan(original.y),
      );

      expect(onManualPanStart).toHaveBeenCalledTimes(1);

      // PageDownによるパン
      const afterArrow = result.current.camera;

      act(() =>
        button.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "PageDown",
            bubbles: true,
          }),
        ),
      );

      await waitFor(() =>
        expect(result.current.camera.y).toBeLessThan(afterArrow.y),
      );

      expect(onManualPanStart).toHaveBeenCalledTimes(2);

      // ズームではフォロー解除コールバックを呼ばない。
      const afterPage = result.current.camera;

      act(() =>
        button.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "+",
            bubbles: true,
          }),
        ),
      );

      await waitFor(() =>
        expect(result.current.camera.zoom).toBeGreaterThan(afterPage.zoom),
      );

      expect(onManualPanStart).toHaveBeenCalledTimes(2);

      // 入力欄での方向キーはパンにもフォロー解除にも使わない。
      const afterZoom = result.current.camera;

      act(() =>
        input.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "ArrowDown",
            bubbles: true,
          }),
        ),
      );

      expect(result.current.camera).toEqual(afterZoom);
      expect(onManualPanStart).toHaveBeenCalledTimes(2);

      expect(result.current.camera.x).not.toBe(original.x);
    } finally {
      unmount();
      frame.remove();
    }
  });
});

it("ボード上の2軸マップは付箋座標ではなく、軸まで含めたマップ全体を初期表示する", () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 800);
  const viewportRef = { current: viewport };
  const { result } = renderHook(() =>
    useCanvasCamera({
      viewportRef,
      notes: buildNotes(2),
      fitViewport: true,
    }),
  );
  const { bounds } = getIdeaMapWorldLayout(0);
  expect(result.current.camera).toEqual(
    fitCanvasCamera(bounds, { width: 1000, height: 800 }, IDEA_MAP_FIT_PADDING),
  );
});

it("スマホ縦の盤面は、全体表示で付箋が読めないほど小さくなるとき、読める倍率で付箋の左上から見せる", () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 402, 700);
  const insets = { top: 120, right: 0, bottom: 80, left: 0 };
  // 横に広く並んだ付箋。全体を入れると付箋の幅が 160px を大きく下回る。
  const notes = buildNotes(6).map((note, index) => ({
    ...note,
    x: index * 260,
    y: 0,
  }));
  const { result } = renderHook(() =>
    useCanvasCamera({
      viewportRef: { current: viewport },
      notes,
      readableZoom: 0.8,
      getFitInsets: () => insets,
    }),
  );
  const camera = result.current.camera;
  expect(camera.zoom).toBe(0.8);
  // 一番左上の付箋が、余白を残して見えている範囲の左上に来る。上はグループの名前が入る分を空ける。
  expect(camera.x + 0 * camera.zoom).toBeCloseTo(CANVAS_READABLE_MARGIN);
  expect(camera.y + 0 * camera.zoom).toBeGreaterThanOrEqual(
    insets.top + CANVAS_READABLE_MARGIN + 32,
  );
  expect(camera.y + 0 * camera.zoom).toBeLessThanOrEqual(insets.top + 64);
});

describe("フェーズが変わって別の盤面になったとき", () => {
  // スマホ縦で、横に並んだ 4 枚の課題の右の付箋まで寄せた後に、1 枚だけの問いの盤面へ移る。
  const issues = buildNotes(4).map((note, index) => ({
    ...note,
    x: 400 + index * 224,
    y: 300,
  }));
  const questions = buildNotes(1).map((note) => ({ ...note, x: 400, y: 300 }));
  const phone = { width: 402, height: 700 };
  const renderBoard = () => {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () =>
      new DOMRect(0, 0, phone.width, phone.height);
    const viewportRef = { current: viewport };
    return renderHook(
      (props: {
        boardKey?: string;
        notes: typeof issues;
        isViewportEnabled?: boolean;
      }) => useCanvasCamera({ viewportRef, readableZoom: 0.8, ...props }),
      {
        initialProps: { boardKey: "1", notes: issues } as {
          boardKey?: string;
          notes: typeof issues;
          isViewportEnabled?: boolean;
        },
      },
    );
  };
  const lookAt = (
    result: ReturnType<typeof renderBoard>["result"],
    index: number,
  ) =>
    act(() =>
      result.current.centerOn({
        x: issues[index].x + NOTE_WIDTH / 2,
        y: issues[index].y + NOTE_HEIGHT / 2,
      }),
    );
  const screenX = (
    result: ReturnType<typeof renderBoard>["result"],
    x: number,
  ) =>
    result.current.cameraRef.current.x +
    x * result.current.cameraRef.current.zoom;

  it("前の盤面で寄った位置に付箋が 1 枚も無ければ、新しい盤面の付箋が見える所から始める", () => {
    const { result, rerender } = renderBoard();
    lookAt(result, 3);
    // 個人で書く間は盤面を出さない。その後の共有で付箋が届く。
    rerender({ boardKey: "2", notes: [], isViewportEnabled: false });
    rerender({ boardKey: "2", notes: questions, isViewportEnabled: true });
    expect(screenX(result, 400)).toBeGreaterThanOrEqual(0);
    expect(screenX(result, 400 + NOTE_WIDTH)).toBeLessThanOrEqual(phone.width);
  });

  it("新しい盤面の付箋がもう見えていれば、カメラを動かさない", () => {
    const { result, rerender } = renderBoard();
    lookAt(result, 0);
    const before = { ...result.current.cameraRef.current };
    rerender({ boardKey: "2", notes: questions });
    expect(result.current.cameraRef.current).toEqual(before);
  });

  it("同じ盤面の間は、付箋の無い所を見ていても、付箋が増減してもカメラを動かさない", () => {
    const { result, rerender } = renderBoard();
    lookAt(result, 3);
    const before = { ...result.current.cameraRef.current };
    rerender({ boardKey: "1", notes: issues.slice(0, 1) });
    rerender({ boardKey: "1", notes: issues.slice(0, 2) });
    expect(result.current.cameraRef.current).toEqual(before);
  });

  it("新しい盤面で自分で動かした後は、付箋が届いても引き戻さない", () => {
    const { result, rerender } = renderBoard();
    rerender({ boardKey: "2", notes: [] });
    act(() => result.current.setDisplayZoom(2));
    lookAt(result, 3);
    const before = { ...result.current.cameraRef.current };
    rerender({ boardKey: "2", notes: questions });
    expect(result.current.cameraRef.current).toEqual(before);
  });
});

it("スマホ縦では、背景をダブルタップするとそこへ寄り、寄っている間にもう一度ダブルタップすると全体を表示する", () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 402, 700);
  viewport.setPointerCapture = vi.fn();
  viewport.hasPointerCapture = vi.fn(() => true);
  viewport.releasePointerCapture = vi.fn();
  const notes = buildNotes(6).map((note, index) => ({
    ...note,
    x: index * 260,
    y: 0,
  }));
  const { result } = renderHook(() =>
    useCanvasCamera({
      viewportRef: { current: viewport },
      notes,
      readableZoom: 0.8,
    }),
  );
  const tap = (pointerId: number, clientX: number, clientY: number) => {
    const event = {
      target: viewport,
      currentTarget: viewport,
      button: 0,
      buttons: 1,
      pointerId,
      pointerType: "touch",
      clientX,
      clientY,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as PointerEvent<HTMLDivElement>;
    act(() => result.current.handlePointerDown(event));
    act(() => result.current.handlePointerEnd({ ...event, buttons: 0 }));
  };
  const point = { x: 200, y: 300 };
  const worldBefore = result.current.worldPointFromClient(point.x, point.y);
  tap(1, point.x, point.y);
  act(() => vi.advanceTimersByTime(150));
  tap(2, point.x + 4, point.y + 3);
  act(() => vi.advanceTimersByTime(1000));
  // 押した所を中心に、読める倍率より大きく寄る。
  expect(result.current.cameraRef.current.zoom).toBeGreaterThan(0.8);
  const worldAfter = result.current.worldPointFromClient(point.x, point.y);
  expect(worldAfter?.x).toBeCloseTo(worldBefore?.x ?? Number.NaN, 0);
  expect(worldAfter?.y).toBeCloseTo(worldBefore?.y ?? Number.NaN, 0);

  act(() => vi.advanceTimersByTime(1000));
  tap(3, point.x, point.y);
  act(() => vi.advanceTimersByTime(150));
  tap(4, point.x, point.y);
  act(() => vi.advanceTimersByTime(1000));
  // 全体表示（付箋がすべて入る倍率）になる。
  expect(result.current.cameraRef.current.zoom).toBeLessThan(0.8);
});

it("ダブルタップの寄りは、間が空いた 2 回のタップや、離れた所の 2 回のタップでは起きない", () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 402, 700);
  viewport.setPointerCapture = vi.fn();
  viewport.hasPointerCapture = vi.fn(() => true);
  viewport.releasePointerCapture = vi.fn();
  const { result } = renderHook(() =>
    useCanvasCamera({
      viewportRef: { current: viewport },
      notes: buildNotes(2),
      readableZoom: 0.8,
    }),
  );
  const tap = (pointerId: number, clientX: number, clientY: number) => {
    const event = {
      target: viewport,
      currentTarget: viewport,
      button: 0,
      buttons: 1,
      pointerId,
      pointerType: "touch",
      clientX,
      clientY,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as PointerEvent<HTMLDivElement>;
    act(() => result.current.handlePointerDown(event));
    act(() => result.current.handlePointerEnd({ ...event, buttons: 0 }));
  };
  const before = { ...result.current.cameraRef.current };
  tap(1, 200, 300);
  act(() => vi.advanceTimersByTime(600));
  tap(2, 200, 300);
  tap(3, 100, 100);
  act(() => vi.advanceTimersByTime(100));
  tap(4, 300, 500);
  act(() => vi.advanceTimersByTime(1000));
  expect(result.current.cameraRef.current).toEqual(before);
});

it("スマホ縦の2軸マップは、軸の名前と付箋の位置が読めるようマップ全体から見せる", () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 402, 700);
  const insets = { top: 120, right: 0, bottom: 80, left: 0 };
  const { result } = renderHook(() =>
    useCanvasCamera({
      viewportRef: { current: viewport },
      notes: buildNotes(2),
      fitViewport: true,
      readableZoom: 0.8,
      getFitInsets: () => insets,
    }),
  );
  const whole = fitCanvasCamera(
    getIdeaMapWorldLayout(0).bounds,
    { width: 402, height: 700 },
    IDEA_MAP_FIT_PADDING,
    insets,
  );
  expect(result.current.camera).toEqual(whole);
  act(() => result.current.fitToNotes());
  expect(result.current.camera).toEqual(whole);
});

it("読める倍率より全体表示のほうが大きい画面では、全体表示のまま見せる", () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1454, 900);
  const { result } = renderHook(() =>
    useCanvasCamera({
      viewportRef: { current: viewport },
      notes: buildNotes(1),
      fitViewport: true,
      readableZoom: 0.5,
    }),
  );
  expect(result.current.camera).toEqual(
    fitCanvasCamera(
      getIdeaMapWorldLayout(0).bounds,
      { width: 1454, height: 900 },
      IDEA_MAP_FIT_PADDING,
    ),
  );
});

it("通常のカメラ付きマップでは初期表示と全体フィットで周辺UIの余白を確保する", () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1454, 900);
  const { result } = renderHook(() =>
    useCanvasCamera({
      viewportRef: { current: viewport },
      notes: buildNotes(1),
      fitViewport: true,
      getFitInsets: () => ({ top: 350, right: 0, bottom: 100, left: 0 }),
    }),
  );

  const { bounds } = getIdeaMapWorldLayout(0);
  const expectedZoom =
    (900 - 350 - 100 - IDEA_MAP_FIT_PADDING * 2) / bounds.height;
  expect(result.current.camera.zoom).toBeCloseTo(expectedZoom);
  act(() => result.current.fitToNotes());
  expect(result.current.camera.zoom).toBeCloseTo(expectedZoom);
});

it("初期表示後にユーザーが付箋を動かした場合、最初の共有付箋でカメラを自動移動しない", () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 500, 400);
  const note = document.createElement("div");
  note.dataset.testid = "note-card";
  const surface = document.createElement("button");
  surface.dataset.canvasNoteSurface = "true";
  note.append(surface);
  const { result, rerender } = renderHook(
    ({ notes }) =>
      useCanvasCamera({ viewportRef: { current: viewport }, notes }),
    { initialProps: { notes: [] as ReturnType<typeof buildNotes> } },
  );
  const cameraBeforeDrag = result.current.camera;

  act(() => {
    result.current.handlePointerDown({
      target: surface,
      currentTarget: viewport,
      button: 0,
      pointerId: 1,
      clientX: 120,
      clientY: 130,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as PointerEvent<HTMLDivElement>);
  });
  act(() => rerender({ notes: buildNotes(1) }));

  expect(result.current.camera).toEqual(cameraBeforeDrag);
});

it("初期スナップショットとして後から届いた付箋には一度だけ自動フィットする", () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 500, 400);
  const { result, rerender } = renderHook(
    ({ notes }) =>
      useCanvasCamera({ viewportRef: { current: viewport }, notes }),
    { initialProps: { notes: [] as ReturnType<typeof buildNotes> } },
  );
  const defaultCamera = result.current.camera;

  act(() => rerender({ notes: buildNotes(1) }));

  expect(result.current.camera).not.toEqual(defaultCamera);
});

it("初期化されたサイズ段階の実寸で2軸マップを全体表示する", () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 500, 400);
  const viewportRef = { current: viewport };
  const { result } = renderHook(() =>
    useCanvasCamera({
      viewportRef,
      notes: [],
      fitViewport: true,
      ideaMapSizeLevel: 2,
      ideaMapSizeInitialized: true,
    }),
  );

  expect(result.current.camera).toEqual(
    fitCanvasCamera(
      getIdeaMapWorldLayout(2).bounds,
      { width: 500, height: 400 },
      IDEA_MAP_FIT_PADDING,
    ),
  );
});

it("広さが変わったとき、全体表示のままなら合わせ直し、自分で動かした後は個人カメラを保つ", async () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 500, 400);
  const viewportRef = { current: viewport };
  const { result, rerender } = renderHook(
    ({ ideaMapSizeLevel }) =>
      useCanvasCamera({
        viewportRef,
        notes: [],
        fitViewport: true,
        ideaMapSizeLevel,
        ideaMapSizeInitialized: true,
      }),
    { initialProps: { ideaMapSizeLevel: 0 } },
  );
  const fitFor = (level: number) =>
    fitCanvasCamera(
      getIdeaMapWorldLayout(level).bounds,
      { width: 500, height: 400 },
      IDEA_MAP_FIT_PADDING,
    );

  rerender({ ideaMapSizeLevel: 3 });
  await waitFor(() => expect(result.current.camera).toEqual(fitFor(3)));

  act(() => result.current.zoomIn());
  await waitFor(() =>
    expect(result.current.camera.zoom).toBeCloseTo(
      steppedCanvasZoom(fitFor(3).zoom, "in"),
    ),
  );
  const personalCamera = result.current.camera;
  rerender({ ideaMapSizeLevel: 5 });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(result.current.camera).toEqual(personalCamera);

  act(() => result.current.fitToNotes());
  expect(result.current.camera).toEqual(fitFor(5));
});

it("発表の順番が変わって上の案内が入れ替わったら、まだ動かしていなければ合わせ直す", async () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 800);
  let top = 0;
  const { result, rerender } = renderHook(
    ({ ideaMapRefitKey }) =>
      useCanvasCamera({
        viewportRef: { current: viewport },
        notes: [],
        fitViewport: true,
        getFitInsets: () => ({ top, right: 0, bottom: 0, left: 0 }),
        ideaMapRefitKey,
      }),
    { initialProps: { ideaMapRefitKey: "ready" } },
  );
  const fitWithTop = (value: number) =>
    fitCanvasCamera(
      getIdeaMapWorldLayout(0).bounds,
      { width: 1280, height: 800 },
      IDEA_MAP_FIT_PADDING,
      { top: value, right: 0, bottom: 0, left: 0 },
    );
  expect(result.current.camera).toEqual(fitWithTop(0));

  top = 220;
  rerender({ ideaMapRefitKey: "active:0" });
  await waitFor(() => expect(result.current.camera).toEqual(fitWithTop(220)));

  act(() => result.current.zoomIn());
  await waitFor(() =>
    expect(result.current.camera).not.toEqual(fitWithTop(220)),
  );
  const personalCamera = result.current.camera;
  top = 0;
  rerender({ ideaMapRefitKey: "active:1" });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(result.current.camera).toEqual(personalCamera);
});

it("2軸マップのステップが変わると、自分で動かした後でも全体表示に合わせ直す", async () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 500, 400);
  const viewportRef = { current: viewport };
  const { result, rerender } = renderHook(
    ({ ideaMapFitKey }) =>
      useCanvasCamera({
        viewportRef,
        notes: [],
        fitViewport: true,
        ideaMapFitKey,
      }),
    { initialProps: { ideaMapFitKey: "3-2" } },
  );
  const fitted = result.current.camera;
  act(() => result.current.zoomIn());
  await waitFor(() => expect(result.current.camera).not.toEqual(fitted));

  rerender({ ideaMapFitKey: "3-3" });
  await waitFor(() => expect(result.current.camera).toEqual(fitted));
});

it("3-1の書き足しから同じステップへ戻ると、書き足し前の拡大・位置を全体表示で上書きしない", async () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 500, 400);
  const viewportRef = { current: viewport };
  const { result, rerender } = renderHook(
    ({ ideaMapFitKey, temporaryView }) =>
      useCanvasCamera({
        viewportRef,
        notes: [],
        fitViewport: true,
        ideaMapFitKey,
        temporaryView,
      }),
    {
      initialProps: {
        ideaMapFitKey: "3-3" as string | undefined,
        temporaryView: false,
      },
    },
  );
  const fitted = result.current.camera;
  act(() => result.current.zoomIn());
  await waitFor(() => expect(result.current.camera).not.toEqual(fitted));
  const personalCamera = result.current.camera;

  // 書き足し中（3-1）は2軸マップのステップではない。
  rerender({ ideaMapFitKey: undefined, temporaryView: true });
  rerender({ ideaMapFitKey: "3-3", temporaryView: false });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(result.current.camera).toEqual(personalCamera);
});

it("動かさずに3-1の書き足しへ入り、その間に広さが変わったら、戻ったときに全体表示し直す", async () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 500, 400);
  const viewportRef = { current: viewport };
  const { result, rerender } = renderHook(
    ({ ideaMapFitKey, temporaryView, ideaMapSizeLevel }) =>
      useCanvasCamera({
        viewportRef,
        notes: [],
        fitViewport: true,
        ideaMapFitKey,
        temporaryView,
        ideaMapSizeLevel,
      }),
    {
      initialProps: {
        ideaMapFitKey: "3-3" as string | undefined,
        temporaryView: false,
        ideaMapSizeLevel: 0,
      },
    },
  );
  rerender({
    ideaMapFitKey: undefined,
    temporaryView: true,
    ideaMapSizeLevel: 0,
  });
  rerender({
    ideaMapFitKey: undefined,
    temporaryView: true,
    ideaMapSizeLevel: 3,
  });
  rerender({ ideaMapFitKey: "3-3", temporaryView: false, ideaMapSizeLevel: 3 });
  await waitFor(() =>
    expect(result.current.camera).toEqual(
      fitCanvasCamera(
        getIdeaMapWorldLayout(3).bounds,
        { width: 500, height: 400 },
        IDEA_MAP_FIT_PADDING,
      ),
    ),
  );
});

// jsdomにないResizeObserverを、表示領域の大きさの変化を手で知らせられる形で用意する。
function stubViewportResizeObserver() {
  const callbacks = new Set<() => void>();
  class TestResizeObserver {
    private readonly notify: () => void;
    constructor(callback: ResizeObserverCallback) {
      this.notify = () => callback([], this as unknown as ResizeObserver);
    }
    observe(): void {
      callbacks.add(this.notify);
    }
    unobserve(): void {}
    disconnect(): void {
      callbacks.delete(this.notify);
    }
  }
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  return () => {
    for (const callback of callbacks) callback();
  };
}

it("表示領域の大きさが変わったら、まだ動かしていなければ2軸マップを全体表示し直す", async () => {
  const resize = stubViewportResizeObserver();
  try {
    const viewport = document.createElement("div");
    let size = { width: 1289, height: 948 };
    viewport.getBoundingClientRect = () =>
      new DOMRect(0, 0, size.width, size.height);
    const onZoomChange = vi.fn();
    const { result } = renderHook(() =>
      useCanvasCamera({
        viewportRef: { current: viewport },
        notes: [],
        fitViewport: true,
        ideaMapFitKey: "3-4",
        ideaMapSizeLevel: 3,
        ideaMapSizeInitialized: true,
        onZoomChange,
        getFitInsets: () => ({ top: 0, right: 0, bottom: 120, left: 0 }),
      }),
    );
    const fitFor = (width: number, height: number) =>
      fitCanvasCamera(
        getIdeaMapWorldLayout(3).bounds,
        { width, height },
        IDEA_MAP_FIT_PADDING,
        { top: 0, right: 0, bottom: 120, left: 0 },
      );
    expect(result.current.camera).toEqual(fitFor(1289, 948));

    size = { width: 1280, height: 800 };
    act(() => resize());
    await waitFor(() =>
      expect(result.current.camera).toEqual(fitFor(1280, 800)),
    );
    expect(onZoomChange).toHaveBeenLastCalledWith(fitFor(1280, 800)?.zoom);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("自分でカメラを動かした後は、表示領域の大きさが変わってもカメラを変えない", async () => {
  const resize = stubViewportResizeObserver();
  try {
    const onZoomChange = vi.fn();
    const viewport = document.createElement("div");
    let size = { width: 1289, height: 948 };
    viewport.getBoundingClientRect = () =>
      new DOMRect(0, 0, size.width, size.height);
    const { result } = renderHook(() =>
      useCanvasCamera({
        viewportRef: { current: viewport },
        notes: [],
        fitViewport: true,
        ideaMapFitKey: "3-4",
        onZoomChange,
      }),
    );
    const fitted = result.current.camera;
    act(() => result.current.zoomIn());
    await waitFor(() => expect(result.current.camera).not.toEqual(fitted));
    const personalCamera = result.current.camera;

    size = { width: 1280, height: 800 };
    onZoomChange.mockClear();
    act(() => resize());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(result.current.camera).toEqual(personalCamera);
    expect(onZoomChange).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("全体表示のまま3-1の書き足しへ入り、その間に大きさが変わったら、戻ったときに全体表示し直す", async () => {
  const resize = stubViewportResizeObserver();
  try {
    const viewport = document.createElement("div");
    let size = { width: 1289, height: 948 };
    viewport.getBoundingClientRect = () =>
      new DOMRect(0, 0, size.width, size.height);
    const { result, rerender } = renderHook(
      ({ ideaMapFitKey, temporaryView }) =>
        useCanvasCamera({
          viewportRef: { current: viewport },
          notes: [],
          fitViewport: true,
          ideaMapFitKey,
          temporaryView,
          ideaMapSizeLevel: 3,
          ideaMapSizeInitialized: true,
        }),
      {
        initialProps: {
          ideaMapFitKey: "3-3" as string | undefined,
          temporaryView: false,
        },
      },
    );
    const fitFor = (width: number, height: number) =>
      fitCanvasCamera(
        getIdeaMapWorldLayout(3).bounds,
        { width, height },
        IDEA_MAP_FIT_PADDING,
      );
    expect(result.current.camera).toEqual(fitFor(1289, 948));

    rerender({ ideaMapFitKey: undefined, temporaryView: true });
    size = { width: 1280, height: 800 };
    act(() => resize());
    rerender({ ideaMapFitKey: "3-3", temporaryView: false });
    await waitFor(() =>
      expect(result.current.camera).toEqual(fitFor(1280, 800)),
    );
  } finally {
    vi.unstubAllGlobals();
  }
});

it("2軸マップでもホイールでパンでき、全体表示は周りの操作欄を避ける", () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 800);
  const insets = { top: 120, right: 240, bottom: 90, left: 0 };
  const { result } = renderHook(() =>
    useCanvasCamera({
      viewportRef: { current: viewport },
      notes: [],
      fitViewport: true,
      getFitInsets: () => insets,
    }),
  );
  expect(result.current.camera).toEqual(
    fitCanvasCamera(
      getIdeaMapWorldLayout(0).bounds,
      { width: 1280, height: 800 },
      IDEA_MAP_FIT_PADDING,
      insets,
    ),
  );
  const before = result.current.cameraRef.current;
  act(() =>
    result.current.handleWheel(
      new WheelEvent("wheel", { deltaX: 0, deltaY: 40, cancelable: true }),
    ),
  );
  expect(result.current.cameraRef.current.y).toBe(before.y - 40);
});

it("付箋全体表示は長文で伸びた実高まで画面内へ収める", () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 600, 400);
  const viewportRef = { current: viewport };
  const short = renderHook(() =>
    useCanvasCamera({
      viewportRef,
      notes: buildNotes(1),
    }),
  );
  const long = renderHook(() =>
    useCanvasCamera({
      viewportRef,
      notes: [
        {
          ...buildNotes(1)[0],
          content: "あ".repeat(2_000),
          fontSize: 24,
        },
      ],
    }),
  );

  act(() => short.result.current.fitToNotes());
  act(() => long.result.current.fitToNotes());

  expect(long.result.current.camera.zoom).toBeLessThan(
    short.result.current.camera.zoom,
  );
});

it("中ボタンのパンは付箋に伝播せず、通常の付箋ドラッグはパンしない", () => {
  const viewport = document.createElement("div");
  const { result } = renderHook(() =>
    useCanvasCamera({ viewportRef: { current: viewport }, notes: [] }),
  );
  const stopPropagation = vi.fn();
  const event = {
    target: document.createElement("button"),
    currentTarget: viewport,
    button: 0,
    pointerId: 1,
    clientX: 10,
    clientY: 20,
    preventDefault: vi.fn(),
    stopPropagation,
  } as unknown as PointerEvent<HTMLDivElement>;
  act(() => result.current.handlePointerDown(event));
  expect(result.current.isPanning).toBe(false);
  act(() => result.current.handlePointerDown({ ...event, button: 1 }));
  expect(result.current.isPanning).toBe(true);
  expect(stopPropagation).toHaveBeenCalledOnce();
});

it("HUD変更は本人視野を変えず、明示fitと初期fitだけ最新insetsを使い安全領域なしなら視野を保つ", () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 720);
  const viewportRef = { current: viewport };
  let top = 240;
  const getFitInsets = () => ({ top, left: 0, right: 0, bottom: 160 });
  const notes = buildNotes(1);
  const { result, rerender } = renderHook(() =>
    useCanvasCamera({ viewportRef, notes, getFitInsets }),
  );
  const initial = result.current.camera;
  expect(initial.y + notes[0].y * initial.zoom).toBeGreaterThanOrEqual(top);
  act(() => result.current.zoomTo(2));
  const before = result.current.cameraRef.current;
  top = 300;
  rerender();
  expect(result.current.cameraRef.current).toEqual(before);
  act(() => result.current.fitToNotes());
  expect(
    result.current.camera.y + notes[0].y * result.current.camera.zoom,
  ).toBeGreaterThanOrEqual(top);
  const fitted = result.current.camera;
  top = 600;
  act(() => expect(result.current.fitToNotes()).toBe(false));
  expect(result.current.camera).toEqual(fitted);
});

it("Shift縦wheelは水平だけを移動する", () => {
  const viewport = document.createElement("div");
  const { result } = renderHook(() =>
    useCanvasCamera({ viewportRef: { current: viewport }, notes: [] }),
  );
  const before = result.current.cameraRef.current;
  act(() =>
    result.current.handleWheel(
      new WheelEvent("wheel", { deltaY: 80, shiftKey: true }),
    ),
  );
  expect(result.current.cameraRef.current.x).toBe(before.x - 80);
  expect(result.current.cameraRef.current.y).toBe(before.y);
});

it("selectのmouse空白押下はカメラを移動しない", () => {
  const viewport = document.createElement("div");
  const { result } = renderHook(() =>
    useCanvasCamera({ viewportRef: { current: viewport }, notes: [] }),
  );
  act(() =>
    result.current.handlePointerDown({
      target: viewport,
      currentTarget: viewport,
      button: 0,
      pointerType: "mouse",
      pointerId: 1,
      clientX: 0,
      clientY: 0,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as PointerEvent<HTMLDivElement>),
  );
  expect(result.current.isPanning).toBe(false);
});

it("取得済みpanは別pointerの押下・upで奪われず、handの付箋上パンだけが動く", () => {
  const viewport = document.createElement("div");
  const card = document.createElement("div");
  card.dataset.testid = "note-card";
  const surface = document.createElement("button");
  surface.dataset.canvasNoteSurface = "true";
  card.append(surface);
  viewport.append(card);
  const viewportRef = { current: viewport };
  const { result } = renderHook(() =>
    useCanvasCamera({ viewportRef, notes: [] }),
  );
  const event = {
    target: surface,
    currentTarget: viewport,
    button: 0,
    buttons: 1,
    pointerId: 1,
    clientX: 10,
    clientY: 10,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  } as unknown as PointerEvent<HTMLDivElement>;
  act(() => result.current.setInteractionTool("hand"));
  act(() => result.current.handlePointerDown(event));
  act(() =>
    result.current.handlePointerDown({ ...event, pointerId: 2, clientX: 100 }),
  );
  act(() => result.current.handlePointerEnd({ ...event, pointerId: 2 }));
  act(() => result.current.handlePointerMove({ ...event, clientX: 50 }));
  expect(result.current.cameraRef.current.x).toBe(40);
  expect(result.current.isPanning).toBe(true);
});

it("native button Spaceはパン保持にせず、付箋Spaceは一時パンとして処理する", () => {
  const viewport = document.createElement("div");
  const card = document.createElement("div");
  card.dataset.testid = "note-card";
  const surface = document.createElement("button");
  surface.dataset.canvasNoteSurface = "true";
  card.append(surface);
  viewport.append(card);
  const native = document.createElement("button");
  viewport.append(native);
  document.body.append(viewport);
  const viewportRef = { current: viewport };
  const { result, unmount } = renderHook(() =>
    useCanvasCamera({ viewportRef, notes: [] }),
  );
  const event = {
    target: surface,
    currentTarget: viewport,
    button: 0,
    buttons: 1,
    pointerId: 1,
    clientX: 10,
    clientY: 10,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  } as unknown as PointerEvent<HTMLDivElement>;
  try {
    act(() =>
      native.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: " ",
          code: "Space",
          bubbles: true,
        }),
      ),
    );
    act(() => result.current.handlePointerDown(event));
    expect(result.current.isPanning).toBe(false);
    act(() =>
      surface.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: " ",
          code: "Space",
          bubbles: true,
        }),
      ),
    );
    act(() => result.current.handlePointerDown(event));
    expect(result.current.isPanning).toBe(true);
    act(() =>
      window.dispatchEvent(
        new KeyboardEvent("keyup", { key: " ", code: "Space" }),
      ),
    );
    expect(result.current.isPanning).toBe(false);
  } finally {
    unmount();
    viewport.remove();
  }
});

it("Shift二軸wheelもY不変で、gesture所有中はwheelとzoomを処理しない", () => {
  const viewport = document.createElement("div");
  const viewportRef = { current: viewport };
  const { result } = renderHook(() =>
    useCanvasCamera({ viewportRef, notes: [] }),
  );
  const original = result.current.cameraRef.current;
  act(() =>
    result.current.handleWheel(
      new WheelEvent("wheel", { deltaX: 30, deltaY: 80, shiftKey: true }),
    ),
  );
  expect(result.current.cameraRef.current).toEqual({
    ...original,
    x: original.x - 30,
  });
  const before = result.current.cameraRef.current;
  act(() => result.current.setGestureBlocked(true));
  const wheel = new WheelEvent("wheel", { deltaY: 80, cancelable: true });
  act(() => result.current.handleWheel(wheel));
  act(() => result.current.zoomIn());
  expect(result.current.cameraRef.current).toEqual(before);
  expect(wheel.defaultPrevented).toBe(false);
});

it("空白で選択操作を始めた後の他者追加はカメラを自動fitしない", () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 500, 400);
  const viewportRef = { current: viewport };
  const { result, rerender } = renderHook(
    ({ notes }) => useCanvasCamera({ viewportRef, notes }),
    { initialProps: { notes: [] as ReturnType<typeof buildNotes> } },
  );
  const before = result.current.camera;
  act(() =>
    result.current.handlePointerDown({
      target: viewport,
      currentTarget: viewport,
      button: 0,
      pointerType: "mouse",
      pointerId: 1,
      clientX: 10,
      clientY: 10,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as PointerEvent<HTMLDivElement>),
  );
  rerender({ notes: buildNotes(1) });
  expect(result.current.camera).toEqual(before);
});

it("note内nativeシールbuttonのSpaceはdefaultを防がずパン保持にしない", () => {
  const viewport = document.createElement("div");
  const card = document.createElement("div");
  card.dataset.testid = "note-card";
  const sticker = document.createElement("button");
  card.append(sticker);
  viewport.append(card);
  document.body.append(viewport);
  const { result, unmount } = renderHook(() =>
    useCanvasCamera({ viewportRef: { current: viewport }, notes: [] }),
  );
  const key = new KeyboardEvent("keydown", {
    key: " ",
    code: "Space",
    bubbles: true,
    cancelable: true,
  });
  act(() => sticker.dispatchEvent(key));
  expect(key.defaultPrevented).toBe(false);
  const down = {
    target: viewport,
    currentTarget: viewport,
    pointerId: 81,
    pointerType: "mouse",
    button: 0,
    buttons: 1,
    clientX: 0,
    clientY: 0,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  } as unknown as PointerEvent<HTMLDivElement>;
  act(() => result.current.handlePointerDown(down));
  expect(result.current.isPanning).toBe(false);
  unmount();
  viewport.remove();
});

it("追加執筆中だけの視点変更を終えると、既存の共有ボードの視点へ戻す", () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 720);
  const viewportRef = { current: viewport };
  const notes = buildNotes(1);
  const { result, rerender } = renderHook(
    ({ temporaryView }) =>
      useCanvasCamera({ viewportRef, notes, temporaryView }),
    { initialProps: { temporaryView: false } },
  );
  act(() => result.current.zoomTo(1.5));
  const sharedCamera = { ...result.current.cameraRef.current };
  rerender({ temporaryView: true });
  expect(result.current.cameraRef.current).toEqual(sharedCamera);
  act(() => result.current.zoomTo(2));
  expect(result.current.cameraRef.current).not.toEqual(sharedCamera);
  rerender({ temporaryView: false });
  expect(result.current.cameraRef.current).toEqual(sharedCamera);
});

it("追加執筆中のパンの途中で閲覧を終えても、復元した視点をパンで上書きしない", () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 720);
  viewport.hasPointerCapture = () => true;
  viewport.setPointerCapture = vi.fn();
  viewport.releasePointerCapture = vi.fn();
  const viewportRef = { current: viewport };
  const notes = buildNotes(1);
  const { result, rerender } = renderHook(
    ({ temporaryView }) =>
      useCanvasCamera({
        viewportRef,
        notes,
        temporaryView,
        panOnBackground: temporaryView,
      }),
    { initialProps: { temporaryView: false } },
  );
  const sharedCamera = { ...result.current.cameraRef.current };
  rerender({ temporaryView: true });
  const event = {
    target: viewport,
    currentTarget: viewport,
    button: 0,
    buttons: 1,
    pointerId: 1,
    pointerType: "mouse",
    clientX: 10,
    clientY: 20,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  } as unknown as PointerEvent<HTMLDivElement>;
  act(() => result.current.handlePointerDown(event));
  act(() => result.current.handlePointerMove({ ...event, clientX: 60 }));
  expect(result.current.isPanning).toBe(true);
  rerender({ temporaryView: false });
  expect(result.current.isPanning).toBe(false);
  expect(viewport.releasePointerCapture).toHaveBeenCalledWith(1);
  act(() => result.current.handlePointerMove({ ...event, clientX: 120 }));
  expect(result.current.cameraRef.current).toEqual(sharedCamera);
});

it("発表者の視点に追従したあとで最初の付箋が届いても、自動フィットで追従先から外れない", () => {
  vi.stubGlobal("requestAnimationFrame", undefined);
  try {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 800);
    const { result, rerender } = renderHook(
      ({ notes }) =>
        useCanvasCamera({ viewportRef: { current: viewport }, notes }),
      { initialProps: { notes: [] as ReturnType<typeof buildNotes> } },
    );

    act(() => result.current.followWorldCenter({ x: 900, y: 600 }, 0.75));
    const followed = result.current.camera;
    expect(followed).toEqual({
      x: 640 - 900 * 0.75,
      y: 400 - 600 * 0.75,
      zoom: 0.75,
    });

    act(() =>
      rerender({
        notes: buildNotes(1).map((note) => ({ ...note, x: 2000, y: 1500 })),
      }),
    );

    expect(result.current.camera).toEqual(followed);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("盤面の描画を分けるときは、パンの途中は描き直さず表示中のカメラだけを進め、止まってから camera をそろえる", () => {
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "requestAnimationFrame",
      "cancelAnimationFrame",
    ],
  });
  try {
    const viewport = document.createElement("div");
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useCanvasCamera({
        viewportRef: { current: viewport },
        notes: [],
        deferCameraRender: true,
      });
    });
    const before = result.current.camera;
    const seen: number[] = [];
    const unsubscribe = result.current.liveCamera.subscribe(() =>
      seen.push(result.current.liveCamera.get().x),
    );
    const rendersBefore = renders;
    for (let i = 0; i < 5; i += 1) {
      act(() => {
        result.current.handleWheel(
          new WheelEvent("wheel", { deltaX: 10, cancelable: true }),
        );
        vi.advanceTimersByTime(16);
      });
    }
    // 操作のたびに表示中のカメラは進むが、React の描画は起きない。
    expect(seen).toEqual([
      before.x - 10,
      before.x - 20,
      before.x - 30,
      before.x - 40,
      before.x - 50,
    ]);
    expect(renders).toBe(rendersBefore);
    expect(result.current.camera).toEqual(before);
    // 操作が止まったら、camera を表示中のカメラにそろえる。
    act(() => vi.advanceTimersByTime(500));
    expect(result.current.camera).toEqual({ ...before, x: before.x - 50 });
    expect(result.current.liveCamera.get()).toEqual(result.current.camera);
    unsubscribe();
  } finally {
    vi.useRealTimers();
  }
});

it("盤面の描画を分けないときも、表示中のカメラは camera と同じ値を通知する", () => {
  const viewport = document.createElement("div");
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 720);
  const { result } = renderHook(() =>
    useCanvasCamera({ viewportRef: { current: viewport }, notes: [] }),
  );
  const listener = vi.fn();
  const unsubscribe = result.current.liveCamera.subscribe(listener);
  act(() => {
    result.current.fitToNotes();
  });
  expect(listener).toHaveBeenCalled();
  expect(result.current.liveCamera.get()).toEqual(result.current.camera);
  unsubscribe();
});

describe("ボタン・キーの拡大縮小を滑らかにする", () => {
  function setup(
    reducedMotion = false,
    options: {
      deferCameraRender?: boolean;
      notes?: ReturnType<typeof buildNotes>;
      onZoomChange?: (zoom: number) => void;
    } = {},
  ) {
    vi.useFakeTimers({
      toFake: [
        "setTimeout",
        "clearTimeout",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "performance",
      ],
    });
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query.includes("prefers-reduced-motion") && reducedMotion,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 720);
    viewport.tabIndex = 0;
    document.body.append(viewport);
    onTestFinished(() => viewport.remove());
    const hook = renderHook(() =>
      useCanvasCamera({
        viewportRef: { current: viewport },
        notes: options.notes ?? [],
        deferCameraRender: options.deferCameraRender ?? true,
        smoothZoom: true,
        onZoomChange: options.onZoomChange,
      }),
    );
    const seen: number[] = [];
    hook.result.current.liveCamera.subscribe(() =>
      seen.push(hook.result.current.liveCamera.get().zoom),
    );
    return { ...hook, seen, viewport };
  }

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("＋を押すと、途中の倍率を通り減速して目標に着き、画面の中央を保つ", () => {
    const { result, seen } = setup();
    const start = result.current.cameraRef.current.zoom;
    const center = result.current.worldPointFromClient(640, 360);
    act(() => result.current.zoomIn());
    act(() => {
      vi.advanceTimersByTime(16);
    });
    const early = result.current.cameraRef.current.zoom;
    expect(early).toBeGreaterThan(start);
    expect(early).toBeLessThan(start * 1.25);
    const mid = result.current.worldPointFromClient(640, 360);
    expect(mid?.x).toBeCloseTo(center?.x ?? 0, 6);
    expect(mid?.y).toBeCloseTo(center?.y ?? 0, 6);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(result.current.cameraRef.current.zoom).toBe(start * 1.25);
    // 表示中のカメラ（倍率の数字が読む値）も、途中の値を何度か通る。
    const between = seen.filter((zoom) => zoom > start && zoom < start * 1.25);
    expect(between.length).toBeGreaterThan(3);
  });

  it("動きの途中で＋をもう一度押すと、止まらずに次の目標へ向かう", () => {
    const { result } = setup();
    const start = result.current.cameraRef.current.zoom;
    act(() => result.current.zoomIn());
    act(() => {
      vi.advanceTimersByTime(48);
    });
    const before = result.current.cameraRef.current.zoom;
    act(() => result.current.zoomIn());
    act(() => {
      vi.advanceTimersByTime(16);
    });
    expect(result.current.cameraRef.current.zoom).toBeGreaterThan(before);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    // 100% → 125% → 150% と、きりのいい段を 2 つ進む。
    expect(result.current.cameraRef.current.zoom).toBeCloseTo(start * 1.5, 10);
  });

  it("動きの途中でホイールを回したら、動きをやめてホイールに従う", () => {
    const { result } = setup();
    act(() => result.current.zoomIn());
    act(() => {
      vi.advanceTimersByTime(32);
    });
    act(() => {
      result.current.handleWheel(
        new WheelEvent("wheel", {
          deltaY: 100,
          ctrlKey: true,
          cancelable: true,
        }),
      );
    });
    const afterWheel = result.current.cameraRef.current.zoom;
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(result.current.cameraRef.current.zoom).toBe(afterWheel);
  });

  it("盤面の上で書ける札（PRD）の入力欄の上でも、ピンチ・Ctrl+ホイールは盤面を拡大する", () => {
    const { result } = setup();
    const card = document.createElement("section");
    card.dataset.boardZoomThrough = "";
    const editor = document.createElement("textarea");
    card.append(editor);
    document.body.append(card);
    editor.addEventListener("wheel", (event) =>
      result.current.handleWheel(event),
    );
    const start = result.current.cameraRef.current.zoom;
    const event = new WheelEvent("wheel", {
      deltaY: -100,
      ctrlKey: true,
      cancelable: true,
      bubbles: true,
    });
    act(() => {
      editor.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(result.current.cameraRef.current.zoom).toBeGreaterThan(start);
    card.remove();
  });

  it("中が動かない札（PRD）の入力欄や上の帯の上でも、ホイールは盤面を動かす", () => {
    const { result } = setup();
    const card = document.createElement("section");
    card.dataset.boardZoomThrough = "";
    card.dataset.boardWheelThrough = "";
    const editor = document.createElement("textarea");
    const bar = document.createElement("div");
    bar.dataset.boardNativeControl = "";
    card.append(bar, editor);
    document.body.append(card);
    for (const target of [editor, bar]) {
      target.addEventListener("wheel", (event) =>
        result.current.handleWheel(event as WheelEvent),
      );
      const before = result.current.cameraRef.current.y;
      const event = new WheelEvent("wheel", {
        deltaY: 100,
        cancelable: true,
        bubbles: true,
      });
      act(() => {
        target.dispatchEvent(event);
      });
      expect(event.defaultPrevented).toBe(true);
      expect(result.current.cameraRef.current.y).not.toBe(before);
    }
    card.remove();
  });

  it("中を動かせるほかの札の入力欄や帯の上では、ホイールで盤面を動かさない", () => {
    const { result } = setup();
    const card = document.createElement("section");
    card.dataset.boardZoomThrough = "";
    const editor = document.createElement("textarea");
    const bar = document.createElement("div");
    bar.dataset.boardNativeControl = "";
    card.append(bar, editor);
    document.body.append(card);
    for (const target of [editor, bar]) {
      target.addEventListener("wheel", (event) =>
        result.current.handleWheel(event as WheelEvent),
      );
      const before = result.current.cameraRef.current.y;
      const event = new WheelEvent("wheel", {
        deltaY: 100,
        cancelable: true,
        bubbles: true,
      });
      act(() => {
        target.dispatchEvent(event);
      });
      expect(event.defaultPrevented).toBe(false);
      expect(result.current.cameraRef.current.y).toBe(before);
    }
    card.remove();
  });

  it("100%に戻すも滑らかに寄せ、視差効果を減らす設定ではすぐに変える", () => {
    const smooth = setup();
    act(() => smooth.result.current.resetZoom());
    act(() => smooth.result.current.setDisplayZoom(3));
    const startZoom = smooth.result.current.cameraRef.current.zoom;
    act(() => smooth.result.current.resetZoom());
    expect(smooth.result.current.cameraRef.current.zoom).toBe(startZoom);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(smooth.result.current.cameraRef.current.zoom).toBe(0.75);
    smooth.unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();

    const reduced = setup(true);
    act(() => reduced.result.current.zoomIn());
    expect(reduced.result.current.cameraRef.current.zoom).toBe(0.75 * 1.25);
  });
  it("全体表示は、すぐに合わせた時と同じカメラへ滑らかに寄せる", () => {
    const notes = buildNotes(3).map((note, i) => ({
      ...note,
      x: i * 900,
      y: i * 300,
    }));
    const { result } = setup(false, { notes });
    act(() => {
      result.current.fitToNotes();
    });
    const fitted = result.current.cameraRef.current;
    act(() => result.current.setDisplayZoom(3));
    const startZoom = result.current.cameraRef.current.zoom;
    act(() => {
      result.current.fitToNotes(undefined, { smooth: true });
    });
    act(() => {
      vi.advanceTimersByTime(32);
    });
    const mid = result.current.cameraRef.current.zoom;
    expect(mid).toBeLessThan(startZoom);
    expect(mid).toBeGreaterThan(fitted.zoom);
    // 大きく引くときは、目に見えない最後の 1px 未満を詰めるまで少し長くかかる。
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.cameraRef.current).toEqual(fitted);
  });

  it("描画を分けない画面でも、＋で途中の倍率を通って目標に着く", () => {
    const { result } = setup(false, { deferCameraRender: false });
    const start = result.current.camera.zoom;
    act(() => result.current.zoomIn());
    act(() => {
      vi.advanceTimersByTime(32);
    });
    expect(result.current.camera.zoom).toBeGreaterThan(start);
    expect(result.current.camera.zoom).toBeLessThan(start * 1.25);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.camera.zoom).toBe(start * 1.25);
  });

  it("動きの途中で矢印キーで動かしたら、動きをやめてその位置と倍率を保つ", () => {
    const onZoomChange = vi.fn();
    const { result, viewport } = setup(false, { onZoomChange });
    const startX = result.current.cameraRef.current.x;
    act(() => result.current.zoomIn());
    act(() => {
      vi.advanceTimersByTime(32);
    });
    // 矢印キーのパンは、拡大縮小の欄にフォーカスがあるときに効く。
    const controls = document.createElement("button");
    controls.dataset.testid = "canvas-zoom-controls";
    viewport.after(controls);
    onTestFinished(() => controls.remove());
    act(() => {
      controls.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowLeft",
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    act(() => {
      vi.advanceTimersByTime(16);
    });
    const afterKey = { ...result.current.cameraRef.current };
    expect(afterKey.x).not.toBe(startX);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.cameraRef.current).toEqual(afterKey);
    // 押した時に伝えた行き先の倍率ではなく、止まった倍率を伝え直す（発表者の追従の比率がずれない）。
    expect(onZoomChange).toHaveBeenLastCalledWith(afterKey.zoom);
  });
  it("発表者を追っている途中で矢印キーで動かしたら、追うのをやめてその位置を保つ", () => {
    const { result, viewport } = setup();
    act(() => result.current.followWorldCenter({ x: 3000, y: 2000 }, 0.75));
    act(() => {
      vi.advanceTimersByTime(32);
    });
    const controls = document.createElement("button");
    controls.dataset.testid = "canvas-zoom-controls";
    viewport.after(controls);
    onTestFinished(() => controls.remove());
    const followed = result.current.cameraRef.current.x;
    act(() => {
      controls.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }),
      );
      vi.advanceTimersByTime(500);
    });
    expect(result.current.cameraRef.current.x).toBe(followed + 80);
  });

  it("発表者を追っている途中で＋を押したら、追うのをやめて拡大する", () => {
    const { result } = setup();
    act(() => result.current.followWorldCenter({ x: 3000, y: 2000 }, 0.75));
    act(() => {
      vi.advanceTimersByTime(32);
    });
    const zoom = result.current.cameraRef.current.zoom;
    act(() => result.current.zoomIn());
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(result.current.cameraRef.current.zoom).toBeGreaterThan(zoom);
    const settled = result.current.cameraRef.current;
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.cameraRef.current).toBe(settled);
  });

  it("発表者を追っている途中で手で動かし始めたら、手の位置を保つ", () => {
    const { result, viewport } = setup();
    act(() => result.current.setInteractionTool("hand"));
    act(() => result.current.followWorldCenter({ x: 3000, y: 2000 }, 0.75));
    act(() => {
      vi.advanceTimersByTime(32);
    });
    const held = { ...result.current.cameraRef.current };
    act(() =>
      result.current.handlePointerDown({
        target: viewport,
        currentTarget: viewport,
        button: 0,
        buttons: 1,
        pointerId: 1,
        pointerType: "mouse",
        clientX: 100,
        clientY: 100,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
      } as unknown as PointerEvent<HTMLDivElement>),
    );
    expect(result.current.isPanning).toBe(true);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.cameraRef.current).toEqual(held);
  });

  it("手で動かし終えたら、待たずに camera を今の位置へそろえる", () => {
    const { result, viewport } = setup();
    act(() => result.current.setInteractionTool("hand"));
    const pointer = (clientX: number) =>
      ({
        target: viewport,
        currentTarget: viewport,
        button: 0,
        buttons: 1,
        pointerId: 1,
        pointerType: "mouse",
        clientX,
        clientY: 100,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
      }) as unknown as PointerEvent<HTMLDivElement>;
    act(() => result.current.handlePointerDown(pointer(100)));
    act(() => result.current.handlePointerMove(pointer(160)));
    expect(result.current.camera).not.toEqual(result.current.cameraRef.current);
    act(() => result.current.handlePointerEnd(pointer(160)));
    expect(result.current.camera).toEqual(result.current.cameraRef.current);
  });

  it("動きの途中で発表者の追従が来たら、途中の倍率を追従へ伝え直さない", () => {
    const onZoomChange = vi.fn();
    const { result } = setup(false, { onZoomChange });
    const goalZoom = result.current.cameraRef.current.zoom * 1.25;
    act(() => result.current.zoomIn());
    expect(onZoomChange).toHaveBeenLastCalledWith(goalZoom);
    act(() => {
      vi.advanceTimersByTime(32);
    });
    act(() => result.current.followWorldCenter({ x: 0, y: 0 }, goalZoom));
    for (const [zoom] of onZoomChange.mock.calls) expect(zoom).toBe(goalZoom);
  });
});

it("開いた直後に成果へ合わせた後、まだ動かしていなければ、表示領域の大きさが変わったときに合わせ直す（スマホ縦の幅でも収める）", async () => {
  const resize = stubViewportResizeObserver();
  try {
    const viewport = document.createElement("div");
    let size = { width: 1280, height: 800 };
    viewport.getBoundingClientRect = () =>
      new DOMRect(0, 0, size.width, size.height);
    const outcome = [{ x: 0, y: 0, width: 1100, height: 700 }];
    const { result } = renderHook(() =>
      useCanvasCamera({
        viewportRef: { current: viewport },
        notes: [],
        extraFitAreas: outcome,
        initialFitAreas: outcome,
      }),
    );
    expect(result.current.worldPointFromClient(1280, 800)?.x).toBeGreaterThan(
      1100,
    );
    size = { width: 390, height: 844 };
    act(() => resize());
    await waitFor(() =>
      expect(
        result.current.worldPointFromClient(390, 844)?.x,
      ).toBeGreaterThanOrEqual(1100),
    );
    expect(result.current.worldPointFromClient(0, 0)?.x).toBeLessThanOrEqual(0);

    // 自分で動かした後は、大きさが変わっても合わせ直さない。
    const fitted = result.current.cameraRef.current;
    act(() => result.current.zoomIn());
    await waitFor(() =>
      expect(result.current.cameraRef.current.zoom).toBeGreaterThan(
        fitted.zoom,
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
    const moved = result.current.cameraRef.current;
    size = { width: 1280, height: 800 };
    act(() => resize());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(result.current.cameraRef.current).toBe(moved);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("幅に合わせる指定では、縦に長い範囲でも画面の幅いっぱいに出して上端から見せ、指定が外れたまま大きさが変われば全体を収め直す", async () => {
  const resize = stubViewportResizeObserver();
  try {
    const viewport = document.createElement("div");
    let size = { width: 390, height: 844 };
    viewport.getBoundingClientRect = () =>
      new DOMRect(0, 0, size.width, size.height);
    const sheet = [{ x: 100, y: 200, width: 560, height: 3000 }];
    const whole = [{ x: 100, y: 200, width: 900, height: 3000 }];
    const { result, rerender } = renderHook(
      ({ phone }: { phone: boolean }) =>
        useCanvasCamera({
          viewportRef: { current: viewport },
          notes: [],
          extraFitAreas: whole,
          initialFitAreas: phone ? sheet : whole,
          initialFitToWidth: phone,
        }),
      { initialProps: { phone: true } },
    );
    const { zoom } = result.current.cameraRef.current;
    expect(560 * zoom).toBeGreaterThan(390 * 0.9);
    expect(560 * zoom).toBeLessThanOrEqual(390);
    const topLeft = result.current.worldPointFromClient(0, 0);
    expect(topLeft?.x).toBeLessThanOrEqual(100);
    expect(topLeft?.y).toBeLessThanOrEqual(200);
    expect(topLeft?.y).toBeGreaterThan(150);

    size = { width: 1280, height: 800 };
    rerender({ phone: false });
    act(() => resize());
    await waitFor(() =>
      expect(
        result.current.worldPointFromClient(1280, 800)?.y,
      ).toBeGreaterThanOrEqual(3200),
    );
  } finally {
    vi.unstubAllGlobals();
  }
});

describe("2本指のピンチの拡大縮小の効き", () => {
  function setup() {
    const viewport = document.createElement("div");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 720);
    const hook = renderHook(() =>
      useCanvasCamera({ viewportRef: { current: viewport }, notes: [] }),
    );
    const wheel = (init: WheelEventInit) =>
      act(() =>
        hook.result.current.handleWheel(
          new WheelEvent("wheel", {
            clientX: 640,
            clientY: 360,
            cancelable: true,
            ...init,
          }),
        ),
      );
    return { ...hook, wheel };
  }

  it("ピンチの効きは以前の3倍にする", () => {
    expect(PINCH_ZOOM_BOOST).toBe(3);
  });

  it("トラックパッドのピンチ（Ctrl つきの小さな deltaY）は、deltaY 1 あたり対数で 0.009 拡大し、指の位置を保つ", () => {
    const { result, wheel } = setup();
    const start = result.current.cameraRef.current.zoom;
    const anchor = result.current.worldPointFromClient(640, 360);
    wheel({ deltaY: -10, ctrlKey: true });
    expect(result.current.cameraRef.current.zoom).toBeCloseTo(
      start * Math.exp(10 * 0.009),
      10,
    );
    const after = result.current.worldPointFromClient(640, 360);
    expect(after?.x).toBeCloseTo(anchor?.x ?? Number.NaN, 6);
    expect(after?.y).toBeCloseTo(anchor?.y ?? Number.NaN, 6);
    wheel({ deltaY: 10, ctrlKey: true });
    expect(result.current.cameraRef.current.zoom).toBeCloseTo(start, 10);
  });

  it("マウスのホイールの1段（deltaY 100）を Ctrl つきで回したときの効きは変えない", () => {
    const { result, wheel } = setup();
    const start = result.current.cameraRef.current.zoom;
    wheel({ deltaY: 100, ctrlKey: true });
    expect(result.current.cameraRef.current.zoom).toBeCloseTo(
      start * Math.exp(-100 * 0.003),
      10,
    );
  });

  it("1回の deltaY が大きいほど大きく変わり、強めた効きはホイールの1段分で頭打ちにする", () => {
    const factor = (deltaY: number) => {
      const { result, wheel, unmount } = setup();
      const start = result.current.cameraRef.current.zoom;
      wheel({ deltaY, ctrlKey: true });
      const ratio = result.current.cameraRef.current.zoom / start;
      unmount();
      return ratio;
    };
    // 33 までは3倍、そこから100までは1段分（対数で0.3）、それより大きければ今の効き。
    expect(factor(-30)).toBeCloseTo(Math.exp(30 * 0.009), 10);
    expect(factor(-60)).toBeCloseTo(Math.exp(0.3), 10);
    expect(factor(-200)).toBeCloseTo(Math.exp(200 * 0.003), 10);
    const sizes = [10, 30, 34, 50, 99, 100, 101, 150];
    const factors = sizes.map((size) => factor(-size));
    for (let index = 1; index < factors.length; index += 1)
      expect(factors[index]).toBeGreaterThanOrEqual(factors[index - 1]);
  });

  it("行単位で届くホイールは、小さな値でもピンチとして強めない", () => {
    const { result, wheel } = setup();
    const start = result.current.cameraRef.current.zoom;
    wheel({ deltaY: -3, ctrlKey: true, deltaMode: WheelEvent.DOM_DELTA_LINE });
    expect(result.current.cameraRef.current.zoom).toBeCloseTo(
      start * Math.exp(3 * 0.003),
      10,
    );
  });

  it("速く広げ続けても最大の倍率で、すぼめ続けても最小の倍率で止まる", () => {
    const { result, wheel } = setup();
    // 通常ボードはカメラ倍率0.75が100%で、上限・下限もその比で決まる。
    for (let index = 0; index < 200; index += 1)
      wheel({ deltaY: -40, ctrlKey: true });
    expect(result.current.cameraRef.current.zoom).toBe(
      MAX_CANVAS_ZOOM * DEFAULT_CANVAS_ZOOM,
    );
    for (let index = 0; index < 400; index += 1)
      wheel({ deltaY: 40, ctrlKey: true });
    expect(result.current.cameraRef.current.zoom).toBe(
      MIN_CANVAS_ZOOM * DEFAULT_CANVAS_ZOOM,
    );
  });
});
