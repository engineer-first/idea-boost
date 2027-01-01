// notes feature（付箋の作成・編集・移動・グルーピング）の公開境界。
// ボード上の付箋 UI（カード・グループ・ツールバー）と、サーバーイベントを
// 畳み込む状態 hook を room feature へ公開する。reducer の内部実装は
// feature 内に閉じる。

export { bubbleNoteSize } from "./logic/bubble-note-size";
export type {
  DecidedNotePlacement,
  NamedGroupFrame,
} from "./logic/decided-note-placement";
export {
  DECIDED_NOTE_SCALE,
  DECISION_STAMP_TEXT_SPACE,
  DEFAULT_DECIDED_NOTE_PLACEMENT,
  decidedNoteFootprint,
  decidedNotePlacementOnBoard,
  groupNameLabelRect,
} from "./logic/decided-note-placement";
export { markNoteArrived } from "./logic/note-arrival";
export { searchRanges, searchTermsOf } from "./logic/note-search";
export type { Note } from "./logic/notes-reducer";
export { createPeerMotion } from "./logic/peer-motion";
export {
  isComposerNoteSaved,
  useComposerDraft,
} from "./logic/use-composer-draft";
export { useDeleteUndo } from "./logic/use-delete-undo";
export { useMoveHistory } from "./logic/use-move-history";
export type {
  RecoveryItem,
  RecoveryReason,
} from "./logic/use-note-autosave";
export { useNoteAutosave } from "./logic/use-note-autosave";
export { useNoteGroups } from "./logic/use-note-groups";
export {
  type MovePreviewStore,
  useMovePreviewNotes,
} from "./logic/use-peer-note-moves";
export { useRoomNotes } from "./logic/use-room-notes";
export {
  type NoteBranchKey,
  NoteCard,
} from "./molecules/note-card";
export { NoteDraftRecovery } from "./molecules/note-draft-recovery";
export { NoteGroupCard } from "./molecules/note-group-card";
export type { VoteBadgePlacement } from "./molecules/note-vote-badge";
export {
  bubbleBorderColor,
  type DecideHintKind,
  StickyNote,
} from "./molecules/sticky-note";
export { VoiceInputSettingProvider } from "./molecules/voice-input-setting";
export { PrivateNotesToolbar } from "./organisms/private-notes-toolbar";
