import { type RefObject, useEffect, useLayoutEffect } from "react";
import type { RoomScreenConnectionStatus } from "./connection-status";

// 見出しは CSS 変数で、ほかの部品（書く欄・付箋の一覧・左の列）へ自分の大きさを伝える。
const headerOf = (area: HTMLElement | null) =>
  area?.closest<HTMLElement>('[data-testid="board-header-row"]') ?? null;
const boardOf = (header: HTMLElement) =>
  header.closest<HTMLElement>('[data-testid="room-board-view-root"]');
const observe = (onResize: () => void) =>
  typeof ResizeObserver === "undefined" ? null : new ResizeObserver(onResize);

/** 接続・失敗の案内と現在地の札の大きさを測り、下の部品が重ならないよう高さを伝える。 */
export function useBoardHeaderOffsets(
  controlsAreaRef: RefObject<HTMLElement | null>,
  connectionStatus: RoomScreenConnectionStatus,
  failureNotice: object | null | undefined,
): void {
  useEffect(() => {
    const area = controlsAreaRef.current;
    const header = headerOf(area);
    const board = header && boardOf(header);
    if (!area || !header) return;
    function updateBoardLayoutOffsets(): void {
      const notice =
        connectionStatus === "open" && !failureNotice
          ? null
          : area?.querySelector<HTMLElement>(
              '[data-testid="board-connection-status"],[data-testid="board-failure-notice"]',
            );
      if (!header) return;
      const bottom = notice
        ? notice.getBoundingClientRect().bottom -
          header.getBoundingClientRect().top +
          8
        : 0;
      header.style.setProperty("--board-connection-guide-top", `${bottom}px`);
      // 付箋一覧にも案内の実寸を予約し、一覧の上端やスクロールを覆わない。
      const dockTop =
        notice && board
          ? notice.getBoundingClientRect().bottom -
            board.getBoundingClientRect().top +
            8
          : 0;
      board?.style.setProperty(
        "--board-connection-notice-bottom",
        `${dockTop}px`,
      );
      const location = header.querySelector<HTMLElement>(
        '[data-testid="board-location-card"]',
      );
      if (location) {
        header.style.setProperty(
          "--board-location-top",
          `${location.getBoundingClientRect().top}px`,
        );
        // 一覧はスロットの上に展開するため、周辺配置には常設部分の高さだけを使う。
        header.style.setProperty(
          "--board-location-height",
          `${location.parentElement?.getBoundingClientRect().height ?? 80}px`,
        );
      }
    }
    updateBoardLayoutOffsets();
    const observer = observe(updateBoardLayoutOffsets);
    observer?.observe(area);
    const location = header.querySelector<HTMLElement>(
      '[data-testid="board-location-card"]',
    );
    if (location?.parentElement) observer?.observe(location.parentElement);
    window.addEventListener("resize", updateBoardLayoutOffsets);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateBoardLayoutOffsets);
      header.style.removeProperty("--board-connection-guide-top");
      header.style.removeProperty("--board-location-top");
      header.style.removeProperty("--board-location-height");
      board?.style.removeProperty("--board-connection-notice-bottom");
    };
  }, [controlsAreaRef, connectionStatus, failureNotice]);
}

/**
 * 広い画面の発表者の案内は中央のステップの部品の真下に置き、左の列（決定事項・ヒント・左上の
 * ヒントくん）にかかるときは右へずらす（#1680）。案内と左の列はどちらも見出しが持つので、ここで測る。
 */
export function useSharingAnnouncementPlacement(
  controlsAreaRef: RefObject<HTMLElement | null>,
  isWideBoard: boolean,
  announcedPresenterId: string | null,
): void {
  useLayoutEffect(() => {
    const header = headerOf(controlsAreaRef.current);
    if (!header || !isWideBoard || announcedPresenterId === null) return;
    const place = () => {
      const announcement = header.querySelector<HTMLElement>(
        '[data-testid="sharing-current-presenter"]',
      );
      const column = header.querySelector<HTMLElement>(
        '[data-testid="board-context-column"]',
      );
      const bar = header.querySelector<HTMLElement>(
        '[data-testid="board-step-bar"]',
      );
      if (!announcement || !column || !bar) return;
      const headerBounds = header.getBoundingClientRect();
      const barBounds = bar.getBoundingClientRect();
      const minCenter =
        column.getBoundingClientRect().right -
        headerBounds.left +
        12 +
        announcement.offsetWidth / 2;
      // 右のマイ付箋の欄にはかけない。左右どちらにも余地が無いときは右の欄を優先して避ける。
      const dock = boardOf(header)?.querySelector<HTMLElement>(
        '[data-testid="private-notes-dock"]',
      );
      const dockBounds =
        dock && dock.getClientRects().length > 0
          ? dock.getBoundingClientRect()
          : undefined;
      const maxCenter = dockBounds
        ? dockBounds.left -
          headerBounds.left -
          12 -
          announcement.offsetWidth / 2
        : Number.POSITIVE_INFINITY;
      header.style.setProperty(
        "--board-sharing-announcement-center",
        `${Math.min(Math.max(barBounds.left - headerBounds.left + barBounds.width / 2, minCenter), maxCenter)}px`,
      );
    };
    place();
    const observer = observe(place);
    observer?.observe(header);
    // 案内の幅は、文字が遅れて届くと案内だけが広がる。案内とマイ付箋の欄の大きさが変わったときも
    // 置き直さないと、広がった案内が欄に重なったまま残る。
    for (const selector of [
      '[data-testid="board-step-bar"]',
      '[data-testid="sharing-current-presenter"]',
    ]) {
      const element = header.querySelector<HTMLElement>(selector);
      if (element) observer?.observe(element);
    }
    const dock = boardOf(header)?.querySelector<HTMLElement>(
      '[data-testid="private-notes-dock"]',
    );
    if (dock) observer?.observe(dock);
    return () => {
      observer?.disconnect();
      header.style.removeProperty("--board-sharing-announcement-center");
    };
  }, [controlsAreaRef, isWideBoard, announcedPresenterId]);
}
