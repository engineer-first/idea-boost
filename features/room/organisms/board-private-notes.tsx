"use client";

import { useTranslations } from "next-intl";
import type {
  ReactNode,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from "react";
import { ViewTransition } from "react";
import {
  isIdeaMappingStep,
  isPersonalWritingStep,
  isPhaseStep,
  isResultStep,
  isSharingStep,
  type RoomPhase,
} from "@/contracts/phase";
import { type Note, PrivateNotesToolbar } from "@/features/notes";
import type { BoardPermissions } from "../logic/board-permissions";
import type { useAdditionalWriting } from "../logic/use-additional-writing";
import { PhoneOwnNotesStrip } from "../molecules/phone-own-notes-strip";
import { useBoardStartPhase } from "../molecules/skipped-steps-context";
import styles from "./board-private-notes.module.css";

/** マイ付箋の置き場だけが使うもの。盤面（RoomBoardCanvas）は中身を見ずにそのまま渡す。 */
export type BoardPrivateNotesPanelProps = {
  exampleNotes?: readonly string[];
  /** マイ付箋の書く欄の、付箋の並びの上に置くもの（ADR 0056 のインタビュー）。 */
  privateNotesWorkspaceAside?: ReactNode;
  noteCreationFocusContext?: string;
  noteCreationSupported?: boolean;
  isSavingBeforeShare?: boolean;
  canPublishPrivateNote?: boolean;
  /** 共有ステップで自分にもう番が来ない（全員の発表が終わった、自分が発表し終えた・パスされた）とき true。番を待つ案内を出さない。 */
  sharingTurnOver?: boolean;
  /** 自分の番でない人がマイ付箋を一覧の外へ運ぼうとしている間 true。 */
  privateNotePublishBlocked?: boolean;
  isPrivateNotesHandoffPending?: boolean;
  expandPrivateNotesRequest?: number;
  addPrivateNoteRequest?: number;
  privateNoteAddRef?: RefObject<((content?: string) => void) | null>;
  privateDropPlaceholder?: { noteId: string };
  onPrivateNoteContentChange: (noteId: string, content: string) => void;
  onPrivateNoteDelete: (noteId: string) => void;
  onPrivateNoteDragStart: (
    noteId: string,
    event: ReactPointerEvent<HTMLElement>,
  ) => void;
  /** スマホ縦で、選んだマイ付箋を見えている盤面の中央へ出す（B1）。 */
  onPrivateNotePublishToView?: (noteId: string) => void;
  /** 共有ステップで今が自分の発表の番のとき true（止めている間も含む）。スマホ縦の自分の付箋の帯を出す。 */
  isOwnSharingTurn?: boolean;
};

export type BoardPrivateNotesProps = BoardPrivateNotesPanelProps & {
  phase: RoomPhase;
  writing: ReturnType<typeof useAdditionalWriting>;
  isPhoneBoard: boolean;
  isDisconnected: boolean;
  boardInteractionBlocked: boolean;
  permissions: BoardPermissions;
  privateNotes: Note[];
  /** 共有した物も含む本人の付箋。 */
  ownNotes: readonly Note[];
  /** マイ付箋を運んでいる途中。最後の 1 枚は、運ぶ間だけ一覧から外れる。 */
  isDraggingNote: boolean;
  /** 下の操作の段に「元に戻す」が出ている。 */
  hasMoveHistory: boolean;
  rollbackRevision: number;
  noteCreationPending: boolean;
  noteCreationReceipt?: { operationId: string; noteId: string };
  composerDraftKey?: string;
  toolbarRef: RefObject<HTMLDivElement | null>;
  selectedNoteId: string | null;
  onSelect: (noteId: string | null) => void;
  onAddPrivateNote: (content?: string) => string | null;
  draftValue?: (noteId: string) => string | undefined;
  onDraftChange?: (noteId: string, content: string) => void;
  onDraftCompositionStart?: (noteId: string) => void;
  onDraftCompositionEnd?: (noteId: string, content: string) => void;
};

// マイ付箋を、ステップと画面の幅に合う場所へ出す。個人のステップは広い枠、共有などは右の欄、
// スマホ縦は画面の下のシートか、自分の番の 1 列の帯。
export function BoardPrivateNotes({
  exampleNotes = [],
  privateNotesWorkspaceAside,
  noteCreationFocusContext,
  noteCreationSupported = true,
  isSavingBeforeShare = false,
  canPublishPrivateNote = false,
  sharingTurnOver = false,
  privateNotePublishBlocked = false,
  isPrivateNotesHandoffPending = false,
  expandPrivateNotesRequest = 0,
  addPrivateNoteRequest = 0,
  privateNoteAddRef,
  privateDropPlaceholder,
  onPrivateNoteContentChange,
  onPrivateNoteDelete,
  onPrivateNoteDragStart,
  onPrivateNotePublishToView,
  isOwnSharingTurn = false,
  phase,
  writing,
  isPhoneBoard,
  isDisconnected,
  boardInteractionBlocked,
  permissions,
  privateNotes,
  ownNotes,
  isDraggingNote,
  hasMoveHistory,
  rollbackRevision,
  noteCreationPending,
  noteCreationReceipt,
  composerDraftKey,
  toolbarRef,
  selectedNoteId,
  onSelect,
  onAddPrivateNote,
  draftValue,
  onDraftChange,
  onDraftCompositionStart,
  onDraftCompositionEnd,
}: BoardPrivateNotesProps) {
  const canvasMessages = useTranslations("app.boardCanvas");
  const privateNotesMessages = useTranslations("app.boardPrivateNotes");
  const publishBlockedHint = canvasMessages("publishBlocked");
  const isIdeaMapWorkspaceStep =
    isPhaseStep(phase, 3, 2) || isIdeaMappingStep(phase);
  const isPersonalEntry = isPersonalWritingStep(phase);
  const startPhase = useBoardStartPhase();
  // 最初のステップは、タイマーの前でも自分の付箋を書ける（RoomDO と同じ）。
  const interactionBlocked =
    boardInteractionBlocked && !isPhaseStep(phase, startPhase, 1);
  // スマホ縦の共有・整理などでは、マイ付箋を右の欄ではなく画面下のシートにして盤面を隠さない（B1）。
  // 2 軸マップ（3-2）も、右の欄でマップを左へ押し込まないよう下のシートにする（E1）。
  const usesPrivateNotesSheet =
    isPhoneBoard && !isPersonalEntry && !writing.active;
  // スマホ縦の共有は、マイ付箋のシートを出さない。自分の番だけ、出していない付箋を下に 1 列で並べ、
  // 押す・上へはらうと出す。聞く番は自分の付箋を出さない（案 B）。2 軸マップ（3-2）は置き先を選ぶので、
  // 自分の番は今のシートのまま。
  const isPhoneSharingStep = usesPrivateNotesSheet && isSharingStep(phase);
  const showsOwnNotesStrip =
    isPhoneSharingStep && !isIdeaMapWorkspaceStep && isOwnSharingTurn;
  const hidesPrivateNotesDock =
    isPhoneSharingStep && (!isIdeaMapWorkspaceStep || !isOwnSharingTurn);
  const canPublishFromSheet =
    usesPrivateNotesSheet &&
    canPublishPrivateNote &&
    !interactionBlocked &&
    !isSavingBeforeShare;
  // 1-1・2-1・3-1の執筆エリアは上部の操作欄の直下に固定する。
  // 右のマイ付箋の欄は、接続の案内が出ている間は案内の下から始め、案内を避けて下がったタイマーの段にも重ねない。
  // 個人ステップの枠（personalWorkspacePanel）は画面を広く使うので跳ねないよう定位置に置くが、右の欄は狭く、見出しが隠れるほうが困るので下げる。
  // 個人ステップの枠は画面に固定して置くので、スマホ縦の下端の「引き上げて次へ」のつまみの高さ
  // （盤面が持つ --board-pull-advance-space）だけ上げ、つまみに隠れないようにする。
  const privateNotesContainerClassName = writing.active
    ? `${styles.personalWorkspacePanel} ${styles.additionalWritingPanel} ${writing.expanded ? styles.writingExpanded : ""} fixed inset-x-3 bottom-3 z-[39] flex min-h-0 justify-center sm:inset-x-4 lg:inset-x-5 max-[639px]:bottom-[calc(0.75rem+var(--board-pull-advance-space,0px))]`
    : isPersonalEntry
      ? `${styles.personalWorkspacePanel} fixed inset-x-3 bottom-3 z-[39] flex min-h-0 justify-center sm:inset-x-4 sm:bottom-4 lg:inset-x-5 lg:bottom-5 max-[639px]:bottom-[calc(0.75rem+var(--board-pull-advance-space,0px))]`
      : `pointer-events-none absolute right-3 ${isSharingStep(phase) ? "bottom-[5.25rem] lg:bottom-3" : "bottom-[5.25rem]"} top-[var(--board-timer-row-bottom,4.5rem)] min-[640px]:group-data-[connection-status=closed]/board:top-[max(7.5rem,var(--board-connection-notice-bottom,0px),var(--board-timer-row-bottom,0px))] min-[640px]:group-data-[connection-status=connecting]/board:top-[max(7.5rem,var(--board-connection-notice-bottom,0px),var(--board-timer-row-bottom,0px))] min-[640px]:group-data-[connection-status=reconnecting]/board:top-[max(7.5rem,var(--board-connection-notice-bottom,0px),var(--board-timer-row-bottom,0px))] min-[640px]:group-data-[connection-status=auth-required]/board:top-[max(7.5rem,var(--board-connection-notice-bottom,0px),var(--board-timer-row-bottom,0px))] min-[640px]:group-data-[connection-status=unavailable]/board:top-[max(7.5rem,var(--board-connection-notice-bottom,0px),var(--board-timer-row-bottom,0px))] min-[640px]:group-data-[board-failure-notice=true]/board:top-[max(7.5rem,var(--board-connection-notice-bottom,0px),var(--board-timer-row-bottom,0px))] z-30 flex w-[min(15rem,calc(100vw-1.5rem))] items-start max-[639px]:top-[calc(var(--board-timer-row-bottom,10rem)+var(--board-mobile-announcement-space,0px))] max-[639px]:h-[var(--board-private-dock-height,20rem)] ${hasMoveHistory ? "max-[639px]:bottom-[var(--board-private-dock-bottom)] max-[639px]:max-h-[max(0px,calc(100%-var(--board-private-dock-bottom)-16.5rem))]" : isSharingStep(phase) ? "max-[639px]:bottom-[var(--board-private-dock-bottom,11.5rem)] max-[639px]:max-h-[calc(100%-16rem)]" : "max-[639px]:bottom-[var(--board-private-dock-bottom,7.5rem)] max-[639px]:max-h-[calc(100%-12rem)]"}`;
  // 下のシートは左右いっぱいに広げ、下端は右の欄と同じく下の操作の段の上にそろえる。
  // 全部見せるときも、右の欄と同じくタイマーの段と発表の案内の下で止める。
  const privateNotesSheetContainerClassName = `pointer-events-none absolute inset-x-3 top-[calc(var(--board-timer-row-bottom,10rem)+var(--board-mobile-announcement-space,0px))] z-30 flex items-end ${hasMoveHistory ? "bottom-[var(--board-private-dock-bottom)]" : isSharingStep(phase) ? "bottom-[var(--board-private-dock-bottom,11.5rem)]" : "bottom-[var(--board-private-dock-bottom,7.5rem)]"}`;
  const waitingTurnHint = sharingTurnOver
    ? canvasMessages("sharingFinished")
    : privateNotePublishBlocked
      ? publishBlockedHint
      : canvasMessages("waitingYourTurn");
  // 自分の番で運ぶ付箋が残っていなければ、ドラッグではなく「次の人へ」へ目を向ける。
  // 最後の1枚を一覧の外へ運んでいる間は一覧から外れるが、まだ出し終えていない。
  const ownTurnHint = (shareHint: string) =>
    privateNotes.length === 0 && !isDraggingNote
      ? canvasMessages("sharedAllNotes")
      : shareHint;
  const privateNotesSharingHint = isSavingBeforeShare
    ? canvasMessages("savingBeforeShare")
    : isPhaseStep(phase, 3, 2)
      ? canPublishPrivateNote
        ? ownTurnHint(
            canvasMessages(
              usesPrivateNotesSheet ? "shareOnMapSheet" : "shareOnMap",
            ),
          )
        : waitingTurnHint
      : isSharingStep(phase)
        ? canPublishPrivateNote
          ? ownTurnHint(
              canvasMessages(
                usesPrivateNotesSheet ? "shareOnBoardSheet" : "shareOnBoard",
              ),
            )
          : waitingTurnHint
        : undefined;
  return (
    <>
      {showsOwnNotesStrip && onPrivateNotePublishToView ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30">
          <PhoneOwnNotesStrip
            notes={privateNotes}
            disabled={!canPublishFromSheet}
            onPublish={onPrivateNotePublishToView}
          />
        </div>
      ) : null}
      {permissions.showPrivateToolbar && !hidesPrivateNotesDock ? (
        <ViewTransition
          name="private-notes-area"
          default="none"
          share="private-notes-area-morph"
          update="private-notes-area-morph"
        >
          <div
            // 2-1の問いのヒントは、PC・iPad では左の空き列に重ねるので付箋欄を下まで使う。
            // スマホ幅だけは付箋欄の下に入口の高さを空ける。
            className={`${usesPrivateNotesSheet ? privateNotesSheetContainerClassName : privateNotesContainerClassName} ${isIdeaMapWorkspaceStep ? "min-[640px]:w-56" : ""} ${isPhaseStep(phase, 2, 1) && !writing.active ? "max-[639px]:bottom-[calc(7rem+var(--board-pull-advance-space,0px))]" : ""}`}
            // 2 軸マップのシートは、マップを収める高さを残すため、下の道具の段のすぐ上まで下げる。
            // 段の上に予約した操作の高さは、段の上に操作（「個人に戻って書き足す」など）が
            // 出ているときだけ空ける。
            style={
              usesPrivateNotesSheet && isIdeaMapWorkspaceStep
                ? {
                    bottom:
                      "calc(var(--board-private-dock-bottom) - var(--board-operation-height, 62px) - 0.5rem + min(calc(var(--board-operation-height, 62px) + 0.5rem), calc(var(--board-phase-hud-height, 0px) * 1000)))",
                  }
                : undefined
            }
            data-yields-to-note-search=""
            // 2軸マップの全体表示では、右のマイ付箋の欄の下へマップを入れない。
            // スマホ縦の下のシートは、全体表示と「出す」の置き先から下の占有として除く。
            data-board-fit-edge={
              usesPrivateNotesSheet
                ? "bottom"
                : isIdeaMapWorkspaceStep
                  ? "right"
                  : undefined
            }
            data-testid={
              isPersonalEntry ? "private-notes-workspace" : "private-notes-dock"
            }
          >
            <PrivateNotesToolbar
              rollbackRevision={rollbackRevision}
              notes={privateNotes}
              exampleNotes={exampleNotes}
              writesQuestion={
                isPersonalEntry && phase.kind === "step" && phase.phase === 2
              }
              workspaceAside={privateNotesWorkspaceAside}
              disabled={isDisconnected}
              canDeleteNote={!interactionBlocked && permissions.canDeleteNote}
              canCreateNote={
                !interactionBlocked &&
                permissions.canCreateNote &&
                noteCreationSupported
              }
              noteCreationPending={noteCreationPending}
              noteCreationReceipt={noteCreationReceipt}
              noteCreationFocusContext={noteCreationFocusContext}
              composerDraftKey={composerDraftKey}
              composerOwnNotes={ownNotes}
              composerDraftPhase={
                phase.kind === "step" ? phase.phase : undefined
              }
              canEditNote={!interactionBlocked && permissions.canEditNote}
              canMoveNote={
                !interactionBlocked &&
                (writing.active || permissions.canMoveNote)
              }
              sharingHint={privateNotesSharingHint}
              sharingHintEmphasized={
                privateNotesSharingHint === publishBlockedHint
              }
              presentation={isPersonalEntry ? "workspace" : "dock"}
              workspaceCollapsible={writing.active}
              workspaceExpanded={writing.expanded}
              onWorkspaceExpandedChange={writing.setExpanded}
              expandOnWorkspaceExit={isSharingStep(phase)}
              workspaceExitTransitionPending={isPrivateNotesHandoffPending}
              editingDisabled={isResultStep(phase)}
              defaultExpanded={
                isPersonalWritingStep(phase) || isSharingStep(phase)
              }
              expandRequest={expandPrivateNotesRequest}
              addRequest={addPrivateNoteRequest}
              addActionRef={privateNoteAddRef}
              className={
                isPersonalEntry
                  ? `pointer-events-auto h-full w-full rounded-xl border border-border bg-muted shadow-tool ${styles.personalWorkspace}`
                  : `pointer-events-auto max-h-full ${isIdeaMapWorkspaceStep ? "min-[640px]:w-56" : ""}`
              }
              toolbarRef={toolbarRef}
              dropPlaceholder={privateDropPlaceholder}
              selectedNoteId={selectedNoteId}
              onSelect={onSelect}
              onAdd={onAddPrivateNote}
              onContentChange={onPrivateNoteContentChange}
              draftValue={draftValue}
              onDraftChange={onDraftChange}
              onDraftCompositionStart={onDraftCompositionStart}
              onDraftCompositionEnd={onDraftCompositionEnd}
              onDelete={onPrivateNoteDelete}
              onDragStart={onPrivateNoteDragStart}
              sheet={usesPrivateNotesSheet}
              onPublishSelected={
                canPublishFromSheet && !isIdeaMapWorkspaceStep
                  ? onPrivateNotePublishToView
                  : undefined
              }
              compactPeek={usesPrivateNotesSheet && isIdeaMapWorkspaceStep}
              // 2 軸マップでは置き先を選ぶので「出す」ボタンではなく、マップのタップを案内する。
              selectedHint={
                canPublishFromSheet && isIdeaMapWorkspaceStep
                  ? privateNotesMessages("placeOnMapHint")
                  : undefined
              }
            />
          </div>
        </ViewTransition>
      ) : null}
    </>
  );
}
