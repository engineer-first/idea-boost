// room feature（ルーム内のリアルタイム体験）の公開境界。
// ロビー画面（RoomLobby）とボード画面（RoomBoard）の 2 つのコンテナを
// ページ（app/rooms/[id]/**）へ公開する。view・reducer・通知などの内部実装は
// feature 内に閉じる。

export { OutcomeFollowThrough } from "./containers/outcome-follow-through";
export { OutcomeGraph } from "./containers/outcome-graph";
export {
  type OutcomeHistoryRequest,
  useOutcomeHistoryRequest,
} from "./containers/outcome-history-request";
export { OutcomeMockup } from "./containers/outcome-mockup";
export { OutcomeReflection } from "./containers/outcome-reflection";
export { RoomBoard } from "./containers/room-board";
export { RoomLobby } from "./containers/room-lobby";
export {
  RoomFlowBuilder,
  SavedRoomFlowBase,
  SavedRoomFlows,
} from "./containers/saved-room-flows";
export {
  localizeIdeaMapSettings,
  resolveIdeaMapAxisLabels,
} from "./logic/idea-map-axis";
export {
  alternativesFromBoard,
  type OutcomeMapAlternatives,
  type OutcomeMapLevel,
} from "./logic/outcome-map";
export { getRoomPageMetadata } from "./logic/room-page-metadata";
export { roomSetupOf } from "./logic/room-setup";
export { loadSavedRoomFlows } from "./logic/saved-room-flow-actions";
export { useOutcomeMapAlternatives } from "./logic/use-outcome-map-alternatives";
export { OutcomeCanvasEntry } from "./molecules/outcome-canvas-entry";
export type { OutcomeMapAlternativesState } from "./molecules/outcome-map";
export {
  OUTCOME_STEP_PARAM,
  RoomOutcomeView,
} from "./molecules/room-outcome-view";
export { RoomRecipePicker } from "./molecules/room-recipe-picker";
export { RoomSetupBuilder } from "./molecules/room-setup-builder";
export { RoomStartChoiceProvider } from "./molecules/room-start-choice-provider";
export { RoomStartSample } from "./molecules/room-start-sample";
export { OutcomeFollowThroughView } from "./organisms/outcome-follow-through-view";

export { RoomEntryPreview } from "./templates/room-entry-preview";
