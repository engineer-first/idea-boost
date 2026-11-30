// ライト表示の通知。表示位置だけを呼び出し側で変更できる。
"use client";

import type { CSSProperties } from "react";
import { Toaster as SonnerToaster } from "sonner";

// sonner の richColors の文字色は淡い背景に対して 4.5:1 に届かないため、
// DESIGN.md の文字用の色に差し替える (背景・枠線は sonner のまま)。
const richTextColors = {
  "--success-text": "var(--ib-color-state-decided-text)",
  "--error-text": "var(--ib-color-danger-text)",
  "--warning-text": "var(--ib-color-warning)",
  "--info-text": "var(--ib-color-primary-strong)",
} as CSSProperties;

export type ToasterProps = {
  // 位置。既定は右下 (next.js での読みやすさを考慮)
  position?:
    | "top-left"
    | "top-right"
    | "top-center"
    | "bottom-left"
    | "bottom-right"
    | "bottom-center";
};

export function Toaster({ position = "bottom-right" }: ToasterProps = {}) {
  return (
    <SonnerToaster
      theme="light"
      position={position}
      style={richTextColors}
      // sonner の既定スタイルは shadcn 風に調整
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-tool",
          description: "group-[.toast]:text-muted-foreground",
          actionButton:
            "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton:
            "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      richColors
      closeButton
    />
  );
}
