import type { SyntheticEvent } from "react";

const stop = (event: SyntheticEvent) => event.stopPropagation();

/**
 * 盤面の React の木の中から portal で外に出した欄（PRD の横の欄・全画面）に付ける。
 * portal の中の操作は React の上で盤面へ伝わるので、盤面のパン（data-board-native-control で抜ける）、
 * カーソル位置の送信、付箋の選び直しに渡さない。
 * pointerup は止めない（枝の線を引く操作などは window で離したことを知るため）。
 */
export const boardEventBoundary = {
  "data-board-native-control": "",
  onPointerDown: stop,
  onPointerMove: stop,
  onClick: stop,
  onDoubleClick: stop,
  onContextMenu: stop,
  onWheel: stop,
} as const;
