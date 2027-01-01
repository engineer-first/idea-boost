import { type RefObject, useEffect } from "react";
import type { CanvasPoint } from "./canvas-camera";
import { viewportSize } from "./canvas-fit";

// 選んだ付箋の、打ち始めを待つ本文の欄（data-note-key-target）は文字の入力欄として扱わない。
// その欄にいる間も、Space の一時パンなど盤面のキーを受ける。
export function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    target.dataset.noteKeyTarget === undefined &&
    (target.isContentEditable ||
      target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.tagName === "SELECT")
  );
}

/**
 * 盤面を動かすキー。盤面か拡大縮小の欄にいる間の ＋／−・Shift+数字、Space を押している間の一時パン、
 * 拡大縮小の欄にいる間の矢印・PageUp・PageDown。付箋・投票・メニュー・入力欄のキーは横取りしない。
 */
export function useCanvasCameraKeys({
  viewportRef,
  isViewportEnabled,
  gestureBlockedRef,
  panRef,
  spacePressedRef,
  fitAll,
  canFitSelection,
  fitToSelection,
  zoomBy,
  resetZoom,
  panBy,
  endPan,
}: {
  viewportRef: RefObject<HTMLDivElement | null>;
  isViewportEnabled: boolean;
  /** ほかの操作（付箋の移動など）が盤面を使っている間は true。 */
  gestureBlockedRef: RefObject<boolean>;
  /** 手で盤面を動かしている間だけ入る。その間は拡大縮小のキーを受けない。 */
  panRef: RefObject<unknown>;
  spacePressedRef: RefObject<boolean>;
  fitAll: () => void;
  canFitSelection: () => boolean;
  fitToSelection: () => boolean;
  zoomBy: (direction: "in" | "out") => void;
  resetZoom: () => void;
  panBy: (delta: CanvasPoint) => void;
  endPan: () => void;
}): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // 選んだ付箋の待っている欄では、日本語入力がオンでも Space は一時パンにする
      // （変換の印 229 で届く。空白は付箋の側で欄に入れない）。
      const imeSpaceOnNoteKeyTarget =
        !event.isComposing &&
        event.code === "Space" &&
        event.target instanceof HTMLElement &&
        event.target.dataset.noteKeyTarget !== undefined;
      if (
        ((event.isComposing || event.keyCode === 229) &&
          !imeSpaceOnNoteKeyTarget) ||
        isEditableTarget(event.target) ||
        gestureBlockedRef.current
      )
        return;
      const target = event.target;
      const viewport = viewportRef.current;
      const isCanvasTarget =
        target instanceof HTMLElement &&
        viewport?.contains(target) &&
        (target === viewport ||
          target.dataset.canvasBackground === "true" ||
          target.dataset.canvasNoteSurface === "true" ||
          target.dataset.noteKeyTarget !== undefined);
      if (event.defaultPrevented && !(event.code === "Space" && isCanvasTarget))
        return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const isHudTarget =
        target instanceof HTMLElement &&
        target.closest("[data-testid='canvas-zoom-controls']") &&
        (
          viewport?.closest("[data-testid='board-frame']") ??
          viewport?.parentElement
        )?.contains(target);
      // 文字キーで編集できる付箋表面では、本文入力の操作を優先する。
      const isZoomTarget =
        isViewportEnabled &&
        (isHudTarget ||
          (isCanvasTarget &&
            target instanceof HTMLElement &&
            target.dataset.canvasNoteSurface !== "true" &&
            target.dataset.noteKeyTarget === undefined));
      if (isZoomTarget && !panRef.current) {
        const fit =
          event.shiftKey && (event.code === "Digit1" || event.key === "1");
        const selection =
          event.shiftKey && (event.code === "Digit2" || event.key === "2");
        const reset =
          event.shiftKey && (event.code === "Digit0" || event.key === "0");
        if (fit || selection || reset || ["+", "=", "-"].includes(event.key)) {
          if (selection && !canFitSelection()) return;
          event.preventDefault();
          if (fit) fitAll();
          else if (selection) fitToSelection();
          else if (reset) resetZoom();
          else zoomBy(event.key === "-" ? "out" : "in");
          return;
        }
      }
      if (event.code === "Space" && isCanvasTarget) {
        event.preventDefault();
        spacePressedRef.current = true;
        return;
      }
      // このボードの表示操作にフォーカスした場合だけ読書用のキー操作を受ける。
      // 付箋・投票・メニュー・入力欄のキー操作を横取りしない。
      if (!viewport || !isHudTarget) return;
      const size = viewportSize(viewport);
      const step = 80;
      const pageStep = (size?.height ?? step) * 0.8;
      const offsets: Partial<Record<string, CanvasPoint>> = {
        ArrowLeft: { x: step, y: 0 },
        ArrowRight: { x: -step, y: 0 },
        ArrowUp: { x: 0, y: step },
        ArrowDown: { x: 0, y: -step },
        PageUp: { x: 0, y: pageStep },
        PageDown: { x: 0, y: -pageStep },
      };
      const delta = offsets[event.key];
      if (!delta) return;
      event.preventDefault();
      panBy(delta);
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        spacePressedRef.current = false;
        endPan();
      }
    };
    const handleWindowBlur = () => {
      spacePressedRef.current = false;
      endPan();
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleWindowBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, [
    canFitSelection,
    endPan,
    fitAll,
    fitToSelection,
    gestureBlockedRef,
    isViewportEnabled,
    panBy,
    panRef,
    resetZoom,
    spacePressedRef,
    viewportRef,
    zoomBy,
  ]);
}
