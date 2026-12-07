// 部屋を作るときに選ぶ流れの見本。どれも「課題 → 問い → アイデア」の 3 フェーズのまま、
// 外すステップと各ステップの時間だけを変える。作った後は開始待ちの設定（外したステップ・
// ステップの時間）として RoomDO に入り、そこから先は開始待ちで 1 つずつ変えられる。
// 場面との対応は、始める画面の絞り込みと案内ページ（/guides）で同じものを使う。
import { z } from "zod";
import { listFlowSteps } from "./room-flow";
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

// 部屋を作るときの選び方。流れの見本のどれかか、流れを決めずに始めるフリーボード。
export const ROOM_START_FREE_BOARD = "free-board";
export const RoomStartChoiceSchema = z.union([
  RoomRecipeIdSchema,
  z.literal(ROOM_START_FREE_BOARD),
]);
export type RoomStartChoice = z.infer<typeof RoomStartChoiceSchema>;

// 時間で絞るときの区切り（分）。
export const ROOM_RECIPE_TIME_LIMITS = [15, 30, 60] as const;

// 日常の言葉で選べる場面。ハッカソン・授業・会議のふりかえり・新しい企画・文化祭。
export const ROOM_SCENES = [
  "hackathon",
  "class",
  "retro",
  "planning",
  "festival",
] as const;
export type RoomScene = (typeof ROOM_SCENES)[number];

export type RoomRecipe = {
  id: RoomRecipeId;
  skippedSteps: SkippedSteps;
  // 残るステップすべての時間（分）。外したステップは持たない。共有ステップは開始待ちと同じく
  // 発表 1 人あたり「分 × 30 秒」になる（workers/room/step-minutes.ts）ので、2 分（1 人 1 分）以上にする。
  stepMinutes: Partial<Record<StepKey, number>>;
  scenes: readonly RoomScene[];
};

// 長い順に並べる。じっくりは進行ガイドの既定の時間と同じ。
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
    scenes: ["hackathon", "planning"],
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
    scenes: ["hackathon", "planning", "festival"],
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
    scenes: ["class", "retro", "festival"],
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
    scenes: ["class", "retro"],
  },
];

export function getRoomRecipe(id: RoomRecipeId): RoomRecipe {
  const recipe = ROOM_RECIPES.find((candidate) => candidate.id === id);
  if (!recipe) throw new Error(`流れの見本 ${id} がありません`);
  return recipe;
}

export function roomRecipeTotalMinutes(recipe: RoomRecipe): number {
  return listFlowSteps(recipe.skippedSteps).reduce(
    (total, step) => total + (recipe.stepMinutes[stepKeyOf(step)] ?? 0),
    0,
  );
}

// 時間と場面で絞った見本を長い順に返す。
export function listRoomRecipes({
  maxMinutes,
  scene,
}: {
  maxMinutes?: number;
  scene?: RoomScene;
}): RoomRecipe[] {
  return ROOM_RECIPES.filter(
    (recipe) =>
      (maxMinutes === undefined ||
        roomRecipeTotalMinutes(recipe) <= maxMinutes) &&
      (scene === undefined || recipe.scenes.includes(scene)),
  );
}
