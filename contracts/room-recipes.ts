// 流れの見本。どれも「課題 → 問い → アイデア」の 3 フェーズのまま、
// 外すステップと各ステップの時間だけを変える。作った後は開始待ちの設定（外したステップ・
// ステップの時間）として RoomDO に入り、そこから先は開始待ちで 1 つずつ変えられる。
// ホームの「自分でカスタマイズ」はこのうちのプリセットだけを並べ、開始待ちの「AI に相談」はすべてから選ぶ。
// 見本とは別に、課題・問いのフェーズを通らない「アイデアだけ出す」と、流れを決めないフリーボードがある。
import { z } from "zod";
import { listFlowSteps, type PhaseNumber } from "./room-flow";
import type { SkippedSteps } from "./skipped-steps";
import { type StepKey, stepKeyOf } from "./step-minutes";

export const ROOM_RECIPE_IDS = [
  "thorough",
  "balanced",
  "quick",
  "express",
] as const;
export const RoomRecipeIdSchema = z.enum(ROOM_RECIPE_IDS);
export type RoomRecipeId = z.infer<typeof RoomRecipeIdSchema>;

// 部屋を作るときの選び方。流れの見本のどれか、テーマに対するアイデアのフェーズから始める
// 「アイデアだけ出す」（contracts/start-phase.ts）、流れを決めずに始めるフリーボード。
export const ROOM_START_FREE_BOARD = "free-board";
export const ROOM_START_IDEAS_ONLY = "ideas-only";
// マインドマップは、フリーボードをテーマの付箋から枝を伸ばして始める形（専用のボードは作らない）。
export const ROOM_START_MIND_MAP = "mind-map";
export const RoomStartChoiceSchema = z.union([
  RoomRecipeIdSchema,
  z.literal(ROOM_START_IDEAS_ONLY),
  z.literal(ROOM_START_FREE_BOARD),
  z.literal(ROOM_START_MIND_MAP),
]);
export type RoomStartChoice = z.infer<typeof RoomStartChoiceSchema>;

export type RoomRecipe = {
  id: RoomRecipeId;
  skippedSteps: SkippedSteps;
  // 残るステップすべての時間（分）。外したステップは持たない。共有ステップは開始待ちと同じく
  // 発表 1 人あたり「分 × 30 秒」になる（workers/room/step-minutes.ts）ので、2 分（1 人 1 分）以上にする。
  stepMinutes: Partial<Record<StepKey, number>>;
};

// 長い順に並べる。thorough は進行ガイドの既定の時間と同じ。
export const ROOM_RECIPES: readonly RoomRecipe[] = [
  {
    id: "thorough",
    skippedSteps: [],
    stepMinutes: {
      "1-1": 3,
      "1-2": 6,
      "1-3": 4,
      "1-4": 3,
      "1-5": 10,
      "2-1": 3,
      "2-2": 6,
      "2-3": 4,
      "2-4": 10,
      "3-1": 5,
      "3-2": 6,
      "3-3": 7,
      "3-4": 3,
      "3-5": 10,
    },
  },
  {
    id: "balanced",
    skippedSteps: [],
    stepMinutes: {
      "1-1": 3,
      "1-2": 5,
      "1-3": 3,
      "1-4": 2,
      "1-5": 7,
      "2-1": 2,
      "2-2": 5,
      "2-3": 3,
      "2-4": 8,
      "3-1": 4,
      "3-2": 5,
      "3-3": 5,
      "3-4": 2,
      "3-5": 6,
    },
  },
  {
    // 仲間分けと 2軸マップを外し、投票は残す。授業の 1 コマに収まる。
    id: "quick",
    skippedSteps: ["1-3", "3-3"],
    stepMinutes: {
      "1-1": 2,
      "1-2": 3,
      "1-4": 2,
      "1-5": 3,
      "2-1": 2,
      "2-2": 3,
      "2-3": 2,
      "2-4": 3,
      "3-1": 2,
      "3-2": 3,
      "3-4": 2,
      "3-5": 3,
    },
  },
  {
    // 外せるステップをすべて外し、書く・共有・決定だけにする。投票なしで話して決める。
    id: "express",
    skippedSteps: ["1-3", "1-4", "2-3", "3-3", "3-4"],
    stepMinutes: {
      "1-1": 2,
      "1-2": 2,
      "1-5": 1,
      "2-1": 1,
      "2-2": 2,
      "2-4": 2,
      "3-1": 2,
      "3-2": 2,
      "3-5": 1,
    },
  },
];

export function getRoomRecipe(id: RoomRecipeId): RoomRecipe {
  const recipe = ROOM_RECIPES.find((candidate) => candidate.id === id);
  if (!recipe) throw new Error(`流れの見本 ${id} がありません`);
  return recipe;
}

// 見本の全体の時間。始めるフェーズを渡すと、それより前のフェーズのステップは数えない。
export function roomRecipeTotalMinutes(
  recipe: RoomRecipe,
  startPhase: PhaseNumber = 1,
): number {
  return listFlowSteps(recipe.skippedSteps, startPhase).reduce(
    (total, step) => total + (recipe.stepMinutes[stepKeyOf(step)] ?? 0),
    0,
  );
}
