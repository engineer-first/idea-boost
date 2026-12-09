import { z } from "zod";
import { BoardFeaturesSchema, DEFAULT_BOARD_FEATURES } from "./board-features";
import { BoardModeSchema, DEFAULT_BOARD_MODE } from "./board-mode";
import { FlowStepsSchema } from "./flow-steps";
import {
  DEFAULT_IDEA_MAP_SETTINGS,
  IdeaMapSettingsSchema,
} from "./idea-map-settings";
import { DEFAULT_NOTE_STYLE, NoteStyleSchema } from "./note-style";
import { SkippedStepsSchema } from "./skipped-steps";
import { DEFAULT_START_PHASE, StartPhaseSchema } from "./start-phase";
import { StepMinutesMapSchema } from "./step-minutes";

// 自分で組み立てた流れの設定一式（ホームの「自分でカスタム」）。どれも開始待ちで 1 つずつ変えられる
// 設定で、作った本人の開始待ちでまとめて当てる。形と範囲は開始待ちの各設定と同じものを使う。
export const RoomSetupSchema = z.strictObject({
  boardMode: BoardModeSchema,
  startPhase: StartPhaseSchema,
  skippedSteps: SkippedStepsSchema,
  stepMinutes: StepMinutesMapSchema,
  ideaMapSettings: IdeaMapSettingsSchema,
  boardFeatures: BoardFeaturesSchema,
  noteStyle: NoteStyleSchema,
  // 組み立てた並び（ADR 0045）。持たない設定は、外したステップと始めるフェーズから今と同じ並びとして読む。
  steps: FlowStepsSchema.optional(),
});
export type RoomSetup = z.infer<typeof RoomSetupSchema>;

// 作ったばかりのルームと同じ設定（課題からアイデアまで・既定の時間）。
export const DEFAULT_ROOM_SETUP: RoomSetup = {
  boardMode: DEFAULT_BOARD_MODE,
  startPhase: DEFAULT_START_PHASE,
  skippedSteps: [],
  stepMinutes: {},
  ideaMapSettings: DEFAULT_IDEA_MAP_SETTINGS,
  boardFeatures: DEFAULT_BOARD_FEATURES,
  noteStyle: DEFAULT_NOTE_STYLE,
};
