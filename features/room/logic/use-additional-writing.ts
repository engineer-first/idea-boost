"use client";

import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { isPersonalWritingStep, type RoomPhase } from "@/contracts/phase";

// 共有の後に個人へ戻って書き足すステップ。書く欄は下にたたんで置き、開いている間は盤面を隠す。
// たたんでいる間は、盤面の付箋を押して読める（previewNoteId）。
export function useAdditionalWriting({
  phase,
  isAdditionalWriting,
  panelRef,
}: {
  phase: RoomPhase;
  isAdditionalWriting: boolean;
  /** 書く欄。開いている間に、この外の盤面を押すとたたむ。 */
  panelRef: RefObject<HTMLElement | null>;
}) {
  const active = isAdditionalWriting && isPersonalWritingStep(phase);
  const [expanded, setExpanded] = useState(false);
  const [previewNoteId, setPreviewNoteId] = useState<string | null>(null);
  const writingKey = active && phase.kind === "step" ? phase.phase : null;
  const previousWritingKeyRef = useRef(writingKey);
  useLayoutEffect(() => {
    if (previousWritingKeyRef.current === writingKey) return;
    previousWritingKeyRef.current = writingKey;
    setExpanded(false);
    setPreviewNoteId(null);
  }, [writingKey]);
  useEffect(() => {
    if (!active || !expanded) return;
    const panel = panelRef.current;
    const boardFrame = panel?.closest<HTMLElement>(
      "[data-testid='board-frame']",
    );
    if (!panel || !boardFrame) return;

    const closeOnBoardPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        !(target instanceof Node) ||
        !boardFrame.contains(target) ||
        panel.contains(target)
      )
        return;
      setExpanded(false);
      event.preventDefault();
      event.stopPropagation();
    };

    document.addEventListener("pointerdown", closeOnBoardPointerDown, true);
    return () => {
      document.removeEventListener(
        "pointerdown",
        closeOnBoardPointerDown,
        true,
      );
    };
  }, [active, panelRef, expanded]);

  return {
    active,
    expanded,
    setExpanded,
    /** 書き足しのステップで、書く欄をたたんでいる。 */
    collapsed: active && !expanded,
    previewNoteId,
    setPreviewNoteId,
  };
}
