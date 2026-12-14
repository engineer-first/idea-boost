"use client";

import { useEffect, useRef } from "react";
import {
  type BoardImageSource,
  boardImageSourcesFromClipboard,
  boardImageSourcesFromFiles,
} from "./board-image-input";

// 書いている欄。ここへの貼り付けは、画像でも奪わない。
const EDITABLE =
  'input, textarea:not([data-note-key-target]), select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]:not([data-note-key-target])';

function isEditable(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(EDITABLE) !== null;
}

function hasFiles(data: DataTransfer | null): boolean {
  return data !== null && [...data.types].includes("Files");
}

export type UseBoardImageInputOptions = {
  /** フリーボードで、つながっているときだけ true。 */
  enabled: boolean;
  /** via は貼った（paste）か、落とした（drop）か。 */
  onSources: (sources: BoardImageSource[], via: "paste" | "drop") => void;
  /** 受けられない形式のファイルがあったとき。 */
  onRejected: (via: "drop") => void;
  /** Figma 用のコピーを貼ったとき（ここでは描けない）。 */
  onFigma?: () => void;
};

/**
 * フリーボードで ⌘V / Ctrl+V の貼り付けと、ファイルを落とすのを受ける（ADR 0046）。
 * 画像と画面のコードだけを受け、書いている欄への貼り付けとふつうの文は今までどおりにする。
 */
export function useBoardImageInput({
  enabled,
  onSources,
  onRejected,
  onFigma,
}: UseBoardImageInputOptions): void {
  const handlers = useRef({ onSources, onRejected, onFigma });
  handlers.current = { onSources, onRejected, onFigma };

  useEffect(() => {
    if (!enabled) return;
    const handlePaste = (event: ClipboardEvent) => {
      if (event.defaultPrevented || isEditable(event.target)) return;
      if (!event.clipboardData) return;
      const sources = boardImageSourcesFromClipboard(event.clipboardData);
      if (!sources) return;
      event.preventDefault();
      if (sources === "figma") handlers.current.onFigma?.();
      else handlers.current.onSources(sources, "paste");
    };
    const handleDragOver = (event: DragEvent) => {
      if (!hasFiles(event.dataTransfer)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const handleDrop = (event: DragEvent) => {
      if (!hasFiles(event.dataTransfer)) return;
      event.preventDefault();
      const files = [...(event.dataTransfer?.files ?? [])];
      void boardImageSourcesFromFiles(files).then(({ sources, rejected }) => {
        if (sources.length > 0) handlers.current.onSources(sources, "drop");
        if (rejected) handlers.current.onRejected("drop");
      });
    };
    document.addEventListener("paste", handlePaste);
    document.addEventListener("dragover", handleDragOver);
    document.addEventListener("drop", handleDrop);
    return () => {
      document.removeEventListener("paste", handlePaste);
      document.removeEventListener("dragover", handleDragOver);
      document.removeEventListener("drop", handleDrop);
    };
  }, [enabled]);
}
