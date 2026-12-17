import { useRef } from "react";

/**
 * DialogTrigger を使わず state で開く欄を閉じたとき、開いたボタンへフォーカスを戻す。
 * Radix は Trigger の無い欄を閉じるとフォーカスを body へ落とすので、開く前にあった所を自分で覚える。
 * 返り値は DialogContent へ渡す。
 */
export function useDialogReturnFocus(
  /** 開いたボタンへ戻せないとき（ほかの欄の中から開いて、その欄ごと消えたなど）の戻し先。 */
  fallback?: () => HTMLElement | null,
) {
  const openerRef = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: () => {
      const active = document.activeElement;
      // ほかの欄の中のボタンは、その欄と一緒に消えるので戻し先にしない。
      openerRef.current =
        active instanceof HTMLElement &&
        active !== document.body &&
        !active.closest('[role="dialog"]')
          ? active
          : null;
    },
    onCloseAutoFocus: (event: Event) => {
      const opener = openerRef.current;
      openerRef.current = null;
      const target = opener?.isConnected ? opener : (fallback?.() ?? null);
      if (!target) return;
      event.preventDefault();
      // 盤面のボタンへ戻すときに、画面の位置を動かさない。
      target.focus({ preventScroll: true });
    },
  };
}
