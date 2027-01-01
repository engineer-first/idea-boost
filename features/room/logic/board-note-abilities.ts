import { isResultStep, type RoomPhase } from "@/contracts/phase";
import type { Note } from "@/features/notes";
import {
  type BoardPermissions,
  canDeleteBoardNote,
  canRewriteBoardNote,
} from "./board-permissions";
import type { CanvasTool } from "./use-canvas-selection";

/** 盤面の今の様子。付箋 1 枚に何ができるかは、これと付箋だけで決まる。 */
export type BoardNoteMode = {
  phase: RoomPhase;
  permissions: BoardPermissions;
  currentUserId: string | undefined;
  decidedNoteId: string | null;
  disconnected: boolean;
  /** タイマーが始まる前・一時停止中で、盤面の操作を止めている。 */
  blocked: boolean;
  tool: CanvasTool;
  commentToolActive: boolean;
  /** 付箋を 2 枚以上選んでいる。 */
  multiSelected: boolean;
  /** 付箋を、その場（付箋の中）で直せる画面か。 */
  inlineEditing: boolean;
  /** フリーボードの投票モード。 */
  freeVoting: boolean;
  /** 決定する付箋を選んでいる。 */
  adopting: boolean;
  /** 除外のはんこを手に取っている。 */
  excluding: boolean;
  /** 決選投票に使う付箋を選んでいる。 */
  pickingRunoff: boolean;
};

/** 板の付箋 1 枚に、今できること。最後の判定は RoomDO がする（画面は出す・出さないを決める）。 */
export function boardNoteAbilities(
  note: Pick<
    Note,
    | "id"
    | "authorId"
    | "excluded"
    | "visibility"
    | "contentLocked"
    | "aiAuthored"
  >,
  mode: BoardNoteMode,
) {
  const { phase, permissions, blocked, decidedNoteId } = mode;
  const isFree = phase.kind === "free";
  const isResult = isResultStep(phase);
  const isShared = note.visibility === "shared";
  const selecting = mode.tool === "select";
  // フリーボードで決めた付箋は、決定を取り消すまで書き直さず消さない（成果は決めた本文で組み立てる）。
  const lockedByDecision = isFree && decidedNoteId === note.id;
  // 付箋全体を押して決める・除外する間の条件。
  const canPressWhole =
    !blocked &&
    !mode.commentToolActive &&
    selecting &&
    !mode.disconnected &&
    decidedNoteId === null;
  const canToggleCandidate =
    !blocked &&
    !mode.excluding &&
    !mode.pickingRunoff &&
    !mode.multiSelected &&
    selecting;
  return {
    /** 押すと、この付箋に決める。 */
    isAdoptTarget:
      canPressWhole &&
      mode.adopting &&
      (isResult || isFree) &&
      isShared &&
      !note.excluded,
    /** 除外のはんこを押せる。除外した付箋は戻す。 */
    isExcludeTarget:
      canPressWhole &&
      mode.excluding &&
      isResult &&
      isShared &&
      (note.excluded ? permissions.canRestoreNote : permissions.canExcludeNote),
    /** 決選投票に使うかを選べる。 */
    isRunoffPickTarget:
      mode.pickingRunoff && isResult && isShared && !mode.commentToolActive,
    editingDisabled: isResult || lockedByDecision,
    canEdit:
      mode.inlineEditing &&
      !blocked &&
      permissions.canEditNote &&
      canRewriteBoardNote(phase, note, mode.currentUserId, {
        voting: mode.freeVoting,
        decidedNoteId,
      }),
    canDelete:
      !blocked &&
      permissions.canDeleteNote &&
      canDeleteBoardNote(phase, note, mode.currentUserId) &&
      !lockedByDecision,
    canMove: !blocked && permissions.canMoveNote,
    canExclude:
      canToggleCandidate && permissions.canExcludeNote && !note.excluded,
    canRestore:
      canToggleCandidate && permissions.canRestoreNote && note.excluded,
    canVote: !blocked && permissions.canVote && !note.excluded,
  };
}
