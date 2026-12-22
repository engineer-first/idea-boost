// ライト表示の通知。表示位置だけを呼び出し側で変更できる。
"use client";

import { type CSSProperties, useEffect, useSyncExternalStore } from "react";
import { Toaster as SonnerToaster } from "sonner";

// sonner の richColors の文字色は淡い背景に対して 4.5:1 に届かないため、
// DESIGN.md の文字用の色に差し替える (背景・枠線は sonner のまま)。
const richTextColors = {
  "--success-text": "var(--ib-color-state-decided-text)",
  "--error-text": "var(--ib-color-danger-text)",
  "--warning-text": "var(--ib-color-warning)",
  "--info-text": "var(--ib-color-primary-strong)",
} as CSSProperties;

// 閉じるボタンの位置。sonner の既定は札の左上の角の外。右の内側・上下の真ん中に寄せる。
const closeInsideStyle = {
  "--toast-close-button-start": "unset",
  "--toast-close-button-end": "0.75rem",
  "--toast-close-button-transform": "translateY(-50%)",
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

type ToasterPosition = NonNullable<ToasterProps["position"]>;

// 画面が右下に主な操作を置くとき、その画面にいる間だけ通知の位置を替える。
// 最後に替えた画面の位置を使い、画面を離れると前の位置へ戻す。
// Toaster は app/layout.tsx に1つだけで、ページから props を渡せないため、
// 位置と上の余白をモジュールの変数で持つ。替えている間は Toaster の position より優先する。
type PositionOverride = {
  position: ToasterPosition;
  // 上に出すときの画面の上端からの余白。画面の上端に固定の部品があるときに渡す。
  offsetTop?: string;
  // 閉じるボタンを札の右の内側に置く。画面の端まで使う幅で、角からはみ出させない。
  closeInside?: boolean;
};
let positionOverrides: readonly PositionOverride[] = [];
const positionListeners = new Set<() => void>();

function subscribePosition(listener: () => void): () => void {
  positionListeners.add(listener);
  return () => positionListeners.delete(listener);
}

function currentPositionOverride(): PositionOverride | undefined {
  return positionOverrides.at(-1);
}

function setPositionOverrides(next: readonly PositionOverride[]): void {
  positionOverrides = next;
  for (const listener of positionListeners) listener();
}

// null のときは替えない（画面の幅などで替えるかを決める呼び出し側のため）。
// 幅が変わると替え直すので、その画面が積み直されていちばん上になる。
export function useToasterPosition(
  position: ToasterPosition | null,
  options: { offsetTop?: string; closeInside?: boolean } = {},
): void {
  const { offsetTop, closeInside } = options;
  useEffect(() => {
    if (position === null) return;
    const entry: PositionOverride = { position, offsetTop, closeInside };
    setPositionOverrides([...positionOverrides, entry]);
    return () =>
      setPositionOverrides(positionOverrides.filter((item) => item !== entry));
  }, [position, offsetTop, closeInside]);
}

export function Toaster({ position = "bottom-right" }: ToasterProps = {}) {
  const override = useSyncExternalStore(
    subscribePosition,
    currentPositionOverride,
    () => undefined,
  );
  return (
    <SonnerToaster
      theme="light"
      position={override?.position ?? position}
      // sonner は 600px 以下だけ mobileOffset を使うので、幅を問わず同じ余白になるよう両方に渡す。
      offset={override?.offsetTop ? { top: override.offsetTop } : undefined}
      mobileOffset={
        override?.offsetTop ? { top: override.offsetTop } : undefined
      }
      style={
        override?.closeInside
          ? { ...richTextColors, ...closeInsideStyle }
          : richTextColors
      }
      // sonner の既定スタイルは shadcn 風に調整
      toastOptions={{
        classNames: {
          closeButton: override?.closeInside ? "!top-1/2 !size-7" : undefined,
          // × の分の余白は札に付け、「元に戻す」などの操作のボタンも × の左に収める。
          toast: `group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-tool ${
            override?.closeInside ? "!pr-12" : ""
          }`,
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
