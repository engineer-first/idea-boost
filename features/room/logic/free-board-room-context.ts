"use client";

import { createContext, useContext } from "react";

// フリーボードで始めた部屋か。フリーボードから投票・決定へ進んだ後も、付箋は書いた場所のまま
// 見せ、2軸マップ（アイデアのフェーズの評価）には置かない。真実は RoomDO の進め方（boardMode）。
export const FreeBoardRoomContext = createContext(false);

export function useFreeBoardRoom(): boolean {
  return useContext(FreeBoardRoomContext);
}
