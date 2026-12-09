import type { BoardFeatures } from "@/contracts/board-features";
import type { BoardMode } from "@/contracts/board-mode";
import type { IdeaMapSettings } from "@/contracts/idea-map-settings";
import type { NoteStyle } from "@/contracts/note-style";
import {
  getRoomRecipe,
  ROOM_START_FREE_BOARD,
  ROOM_START_IDEAS_ONLY,
  ROOM_START_MIND_MAP,
  type RoomStartChoice,
} from "@/contracts/room-recipes";
import { DEFAULT_ROOM_SETUP, type RoomSetup } from "@/contracts/room-setup";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import type { StartPhase } from "@/contracts/start-phase";
import type { StepKey, StepMinutesMap } from "@/contracts/step-minutes";
import { applyRoomRecipe } from "./room-recipe";

type Setting<T> = { value: T; change: (value: T) => void };

export type RoomSetupTargets = {
  boardMode: Setting<BoardMode>;
  startPhase: Setting<StartPhase>;
  ideaMapSettings: Setting<IdeaMapSettings>;
  boardFeatures: Setting<BoardFeatures>;
  noteStyle: Setting<NoteStyle>;
  skippedSteps: SkippedSteps;
  stepMinutes: StepMinutesMap;
  replaceSkippedSteps: (skippedSteps: SkippedSteps) => void;
  changeStepMinutes: (step: StepKey, minutes: number) => void;
};

// 自分で組み立てた流れの設定一式を、開始待ちの設定として送る。今と同じ設定は送らない。
// どれも開始待ちで 1 つずつ変えられる設定なので、当てた後は誰でも 1 つずつ変えられる（ADR 0025）。
export function applyRoomSetup(
  setup: RoomSetup,
  targets: RoomSetupTargets,
): void {
  sendIfChanged(targets.startPhase, setup.startPhase);
  sendIfChanged(targets.boardMode, setup.boardMode);
  sendIfChanged(targets.boardFeatures, setup.boardFeatures);
  sendIfChanged(targets.noteStyle, setup.noteStyle);
  sendIfChanged(targets.ideaMapSettings, setup.ideaMapSettings);
  applyRoomRecipe(
    { skippedSteps: setup.skippedSteps, stepMinutes: setup.stepMinutes },
    targets,
  );
}

function sendIfChanged<T>({ value, change }: Setting<T>, next: T): void {
  if (JSON.stringify(value) !== JSON.stringify(next)) change(next);
}

// ホームで選んでいたプリセットを、組み立てのもとにする設定一式にする。
export function roomSetupOf(choice: RoomStartChoice): RoomSetup {
  if (choice === ROOM_START_FREE_BOARD)
    return { ...DEFAULT_ROOM_SETUP, boardMode: "free" };
  // マインドマップはフリーボードで、枝の道具を必ず使う。テーマの付箋を置くのは、ホームのプリセットで
  // 作ったときだけ（流れを組み立てる画面から作ったときは置かない）。
  if (choice === ROOM_START_MIND_MAP)
    return {
      ...DEFAULT_ROOM_SETUP,
      boardMode: "free",
      boardFeatures: { ...DEFAULT_ROOM_SETUP.boardFeatures, branch: true },
    };
  const ideasOnly = choice === ROOM_START_IDEAS_ONLY;
  const recipe = getRoomRecipe(ideasOnly ? "thorough" : choice);
  return {
    ...DEFAULT_ROOM_SETUP,
    startPhase: ideasOnly ? 3 : 1,
    skippedSteps: recipe.skippedSteps,
    stepMinutes: recipe.stepMinutes,
  };
}
