import type { BoardFeatures } from "@/contracts/board-features";
import type { BoardMode } from "@/contracts/board-mode";
import type { FlowSteps } from "@/contracts/flow-steps";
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
import type { StepMinutesKey, StepMinutesMap } from "@/contracts/step-minutes";
import { isPresetOrder } from "./flow-step-order";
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
  changeStepMinutes: (step: StepMinutesKey, minutes: number) => void;
  // ルームの並び（ADR 0045）。value が null なら並びを配らない旧サーバーなので、並びは送らない。
  flowSteps?: { value: FlowSteps | null; arrange: (steps: FlowSteps) => void };
};

// 自分で組み立てた流れの設定一式を、開始待ちの設定として送る。今と同じ設定は送らない。
// どれも開始待ちで 1 つずつ変えられる設定なので、当てた後は誰でも 1 つずつ変えられる（ADR 0025）。
export function applyRoomSetup(
  setup: RoomSetup,
  targets: RoomSetupTargets,
): void {
  // 始めるフェーズか外したステップを送ると、RoomDO は並べ替えをやめる。送ったら並びを送り直す。
  let resetArrangement = sendIfChanged(targets.startPhase, setup.startPhase);
  sendIfChanged(targets.boardMode, setup.boardMode);
  sendIfChanged(targets.boardFeatures, setup.boardFeatures);
  sendIfChanged(targets.noteStyle, setup.noteStyle);
  sendIfChanged(targets.ideaMapSettings, setup.ideaMapSettings);
  const room = targets.flowSteps?.value ? targets.flowSteps : null;
  const steps =
    setup.steps && !isPresetOrder(setup.steps, setup.startPhase)
      ? setup.steps
      : null;
  applyRoomRecipe(
    { skippedSteps: setup.skippedSteps, stepMinutes: setup.stepMinutes },
    {
      ...targets,
      // 並べ替えたルームへプリセットの順を当てるときは、外したステップが同じでも送り直す。
      arranged:
        !steps &&
        !!room?.value &&
        !isPresetOrder(room.value, targets.startPhase.value),
      replaceSkippedSteps: (skipped) => {
        resetArrangement = true;
        targets.replaceSkippedSteps(skipped);
      },
    },
  );
  // 並べ替えた並びは、外したステップを送った後に送る。
  if (
    room &&
    steps &&
    (resetArrangement || JSON.stringify(room.value) !== JSON.stringify(steps))
  )
    room.arrange(steps);
  // 足したステップ（"x" の識別子）の時間は、RoomDO が並びにあるものだけを受け付けるので、
  // 並びを送った後に送る。既定のステップの時間は applyRoomRecipe が送る。
  if (room && steps)
    for (const item of steps) {
      if (!item.id.startsWith("x")) continue;
      const minutes = setup.stepMinutes[item.id];
      if (minutes !== undefined && minutes !== targets.stepMinutes[item.id])
        targets.changeStepMinutes(item.id, minutes);
    }
}

// 今と違えば送り、送ったかを返す。
function sendIfChanged<T>({ value, change }: Setting<T>, next: T): boolean {
  if (JSON.stringify(value) === JSON.stringify(next)) return false;
  change(next);
  return true;
}
// ホームで選んでいたプリセットを、組み立てのもとにする設定一式にする。
export function roomSetupOf(choice: RoomStartChoice): RoomSetup {
  if (choice === ROOM_START_FREE_BOARD)
    return { ...DEFAULT_ROOM_SETUP, boardMode: "free" };
  // マインドマップはフリーボードで、枝の道具を必ず使い、吹き出しで書いて枝の形で自動に並べる。
  // テーマの付箋を置くのは、ホームのプリセットで作ったときだけ（流れを組み立てる画面から作ったときは置かない）。
  if (choice === ROOM_START_MIND_MAP)
    return {
      ...DEFAULT_ROOM_SETUP,
      boardMode: "free",
      boardFeatures: {
        ...DEFAULT_ROOM_SETUP.boardFeatures,
        branch: true,
        autoLayout: true,
      },
      noteStyle: "bubble",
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
