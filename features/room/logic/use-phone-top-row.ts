import { type RefObject, useEffect, useLayoutEffect } from "react";

/** 上の段（ステップの帯・操作欄・現在地・ヒント・決定事項の札）。この下端から、発表の案内とマイ付箋の欄を始める。 */
const TOP_ROW =
  '[data-testid="board-phone-step-bar"], [data-testid="board-control-hud"], [data-testid="board-location-trigger"], [data-testid="board-hint-button"], [data-testid="board-context-references"] > *';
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
      root.style.removeProperty("--board-header-row-top");
      root.style.removeProperty("--board-timer-row-bottom");
      root.style.removeProperty("--board-mobile-announcement-space");
    };
  }, [ref]);
}

const STEP_BAR_BOTTOM = "--board-phone-step-bar-bottom";

/**
 * スマホ縦の上の帯（ステップの並びと「→」）の下端を文書の根元に書く。通知（Toaster）はボードの外に描くので、
 * この変数で帯の下に出す。タイマーが無い間（共有を終えた後など）も帯はあるので、ゲージとは別に測る。
 */
export function usePhoneStepBarBottom(ref: RefObject<HTMLElement | null>) {
  // ゲージの有無で帯が上下に動くので、描き直すたびに測る。
  useLayoutEffect(() => {
    const bar = ref.current;
    const root = bar?.closest<HTMLElement>(
      '[data-testid="room-board-view-root"]',
    );
    const page = document.documentElement;
    if (!bar || !root) {
      page.style.removeProperty(STEP_BAR_BOTTOM);
      return;
    }
    const bottom =
      bar.getBoundingClientRect().bottom - root.getBoundingClientRect().top;
    page.style.setProperty(STEP_BAR_BOTTOM, `${Math.ceil(bottom)}px`);
  });
  useEffect(
    () => () => {
      document.documentElement.style.removeProperty(STEP_BAR_BOTTOM);
    },
    [],
  );
}
