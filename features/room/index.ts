// room feature（ルーム内のリアルタイム体験）の公開境界。
// ロビー画面（RoomLobby）とボード画面（RoomBoard）の 2 つのコンテナを
// ページ（app/rooms/[id]/**）へ公開する。view・reducer・通知などの内部実装は
// feature 内に閉じる。

export { OutcomeFollowThrough } from "./containers/outcome-follow-through";
export { OutcomeGraph } from "./containers/outcome-graph";
export { OutcomePrd } from "./containers/outcome-prd";
export { OutcomeReflection } from "./containers/outcome-reflection";
export { RoomBoard } from "./containers/room-board";
export { RoomLobby } from "./containers/room-lobby";
export { localizeIdeaMapSettings } from "./logic/idea-map-axis";
export { getRoomPageMetadata } from "./logic/room-page-metadata";
export { FlowStepTrack } from "./molecules/flow-step-track";
export { OutcomeCanvasEntry } from "./molecules/outcome-canvas-entry";
export {
  OUTCOME_STEP_PARAM,
  RoomOutcomeView,
} from "./molecules/room-outcome-view";
export { RoomRecipePicker } from "./molecules/room-recipe-picker";
export { OutcomeFollowThroughView } from "./organisms/outcome-follow-through-view";

export { RoomEntryPreview } from "./templates/room-entry-preview";
