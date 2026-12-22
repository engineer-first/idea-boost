import { type RefObject, useLayoutEffect } from "react";

/** 上の段（ステップの帯・操作欄・現在地・ヒント・決定事項の札）。この下端から、発表の案内とマイ付箋の欄を始める。 */
const TOP_ROW =
  '[data-testid="board-phone-step-bar"], [data-testid="board-control-hud"], [data-testid="board-location-trigger"], [data-testid="board-hint-button"], [data-testid="board-context-references"] > *';
/** 上の帯（ステップの並びと「→」）。通知はこの下に出す。 */
const STEP_BAR = '[data-testid="board-phone-step-bar"]';
const STEP_BAR_BOTTOM = "--board-phone-step-bar-bottom";
/** 共有ステップの発表者の案内。スマホ縦では上の段のすぐ下に置く。 */
const SHARING_ANNOUNCEMENT = '[data-testid="sharing-current-presenter"]';
/** 上の段と、その下に置くものとの間 */
const ROW_GAP = 12;

// スマホ縦のタイマーのゲージは上端にあり、浮いた丸いタイマーのように段を作らない。
// 丸いタイマー（use-floating-timer）が書いていた段の下端と発表の案内の高さを、上の段から測って
// ボードの root に書き、発表の案内・マイ付箋の欄・付箋を出す先の計算に同じ変数で渡す。
export function usePhoneTopRow(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const root = ref.current?.closest<HTMLElement>(
      '[data-testid="room-board-view-root"]',
    );
    if (!root) return;
    const page = root.ownerDocument.documentElement;
    const update = () => {
      const top = root.getBoundingClientRect().top;
      let bottom = 0;
      for (const node of root.querySelectorAll<HTMLElement>(TOP_ROW)) {
        if (node.offsetWidth === 0 || node.offsetHeight === 0) continue;
        bottom = Math.max(bottom, node.getBoundingClientRect().bottom - top);
      }
      // 発表の案内はヘッダーの行の中に置くので、行の上端の分を差し引いて同じ高さに合わせる。
      const headerRow = root.querySelector<HTMLElement>(
        '[data-testid="board-header-row"]',
      );
      if (headerRow)
        root.style.setProperty(
          "--board-header-row-top",
          `${Math.round(headerRow.getBoundingClientRect().top - top)}px`,
        );
      // 通知（Toaster）はボードの外に描くので、上の帯の下端を文書の根元に書いて渡す。
      const stepBar = root.querySelector<HTMLElement>(STEP_BAR);
      if (stepBar)
        page.style.setProperty(
          STEP_BAR_BOTTOM,
          `${Math.ceil(stepBar.getBoundingClientRect().bottom - top)}px`,
        );
      else page.style.removeProperty(STEP_BAR_BOTTOM);
      root.style.setProperty(
        "--board-timer-row-bottom",
        `${Math.ceil(bottom + ROW_GAP)}px`,
      );
      const announcement =
        root.querySelector<HTMLElement>(SHARING_ANNOUNCEMENT);
      root.style.setProperty(
        "--board-mobile-announcement-space",
        announcement ? `${announcement.offsetHeight + 8}px` : "0px",
      );
    };
    update();
    const resize =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    const observe = () => {
      resize?.disconnect();
      resize?.observe(root);
      for (const node of root.querySelectorAll<HTMLElement>(
        `${TOP_ROW}, ${SHARING_ANNOUNCEMENT}`,
      ))
        resize?.observe(node);
    };
    observe();
    const mutations = new MutationObserver(() => {
      observe();
      update();
    });
    mutations.observe(root, { childList: true, subtree: true });
    window.addEventListener("resize", update);
    root.addEventListener("animationend", update);
    return () => {
      root.removeEventListener("animationend", update);
      window.removeEventListener("resize", update);
      resize?.disconnect();
      mutations.disconnect();
      page.style.removeProperty(STEP_BAR_BOTTOM);
      root.style.removeProperty("--board-header-row-top");
      root.style.removeProperty("--board-timer-row-bottom");
      root.style.removeProperty("--board-mobile-announcement-space");
    };
  }, [ref]);
}
