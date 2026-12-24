"use client";

import { createContext, useContext, useState } from "react";
import {
  ROOM_START_FREE_BOARD,
  ROOM_START_IDEAS_ONLY,
  ROOM_START_MIND_MAP,
  type RoomStartChoice,
} from "@/contracts/room-start-choice";

// ルームを作るときの既定の流れ。主ボタンだけで作ると、課題・問い・アイデアのすべてのステップになる。
export const ROOM_START_DEFAULT = "thorough" satisfies RoomStartChoice;

// ホームの「自分でカスタマイズ」に並べるプリセット。やること（ステップ）で選べるものだけを並べ、
// 残りの見本（balanced・express）は開始待ちの「AI に相談」だけで使う。
export const ROOM_START_PRESETS = [
  ROOM_START_DEFAULT,
  ROOM_START_IDEAS_ONLY,
  "quick",
  ROOM_START_FREE_BOARD,
  ROOM_START_MIND_MAP,
] as const satisfies readonly RoomStartChoice[];

export type RoomStartChoiceState = {
  choice: RoomStartChoice;
  setChoice: (choice: RoomStartChoice) => void;
};

// ルームを作成の欄（選ぶ所）と、できあがりの例（絵）が同じ選択を見るための入れ物。
export const RoomStartChoiceContext =
  createContext<RoomStartChoiceState | null>(null);

// 入れ物の外（単体の stories など）では、その部品だけで選択を持つ。
export function useRoomStartChoice(): RoomStartChoiceState {
  const shared = useContext(RoomStartChoiceContext);
  const [choice, setChoice] = useState<RoomStartChoice>(ROOM_START_DEFAULT);
  return shared ?? { choice, setChoice };
}
