// 部屋を作るときの選び方の ID。zod を読まない画面（公開ページなど）からも使えるよう、スキーマと分けて置く。
export const ROOM_RECIPE_IDS = [
  "thorough",
  "balanced",
  "quick",
  "express",
] as const;
export type RoomRecipeId = (typeof ROOM_RECIPE_IDS)[number];

// 部屋を作るときの選び方。流れの見本のどれか、テーマに対するアイデアのフェーズから始める
// 「アイデアだけ出す」（contracts/start-phase.ts）、流れを決めずに始めるフリーボード。
export const ROOM_START_FREE_BOARD = "free-board";
export const ROOM_START_IDEAS_ONLY = "ideas-only";
// マインドマップは、フリーボードをテーマの付箋から枝を伸ばして始める形（専用のボードは作らない）。
export const ROOM_START_MIND_MAP = "mind-map";
export const ROOM_START_CHOICES = [
  ...ROOM_RECIPE_IDS,
  ROOM_START_IDEAS_ONLY,
  ROOM_START_FREE_BOARD,
  ROOM_START_MIND_MAP,
] as const;
export type RoomStartChoice = (typeof ROOM_START_CHOICES)[number];

export function isRoomStartChoice(value: unknown): value is RoomStartChoice {
  return ROOM_START_CHOICES.some((choice) => choice === value);
}
