"use client";

// ルームボードのコンテナ。関心ごとの hook を束ねて view に渡すだけにする。
//   - WebSocket 接続と切断時の遷移: use-room-connection
//   - 付箋の状態・楽観更新ポリシー・プロトコル化: use-room-notes
//   - グループの状態とプロトコル化: use-note-groups
//   - members / phase / timer の適用と入退出通知: use-room-state
// このファイルに残るのはフェーズ進行の操作と画面反応だけ。
//
// 確定状態の真実はサーバー（RoomDO）側にあり、再接続時は snapshot で復元される。
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  type ReactNode,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  getNoteHeight,
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_WIDTH,
} from "@/contracts/board";
import type { BoardBranchSide } from "@/contracts/board-branch";
import { isAutoLayoutOn } from "@/contracts/board-features";
import type { BoardStrokeDraft } from "@/contracts/board-stroke";
import type {
  ContinuationCard,
  GraphCardPosition,
  OutcomeItemKey,
  OutcomeItemPosition,
} from "@/contracts/canvas-continuation";
import { DEMO_NOTICE_MS } from "@/contracts/demo-room";
import type { SetDisplayNameInput } from "@/contracts/display-name";
import type { NextStep } from "@/contracts/outcome-follow-through";
import {
  isPersonalWritingStep,
  isPhaseStep,
  isResultStep,
  isSharingStep,
  isVotingStep,
  type RoomPhase,
} from "@/contracts/phase";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { canPublishNoteInTurn } from "@/contracts/sharing";
import {
  useAiConnect,
  useAiConnectListenRoom,
  useAiConnectRefreshOn,
} from "@/features/ai-connect";
import { type DisplayNameResult, RoomArrivalContext } from "@/features/auth";
import { submitFeedback, useFeedback } from "@/features/feedback";
import { HMW_EXAMPLES } from "@/features/hmw";
import {
  markNoteArrived,
  NoteDraftRecovery,
  useDeleteUndo,
  useMoveHistory,
  useNoteAutosave,
  useNoteGroups,
  useRoomNotes,
} from "@/features/notes";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { withDemoLinkMark } from "@/lib/analytics/demo-session";
import { consumeCheckInReturn } from "@/lib/room-client/check-in-return-storage";
import { takePendingMindMapCenter } from "@/lib/room-client/pending-room-recipe";
import type { RoomSocketFactory } from "@/lib/room-client/room-client";
import {
  clearRoomWriting,
  roomWritingStorageKey,
} from "@/lib/room-client/room-writing-storage";
import { getBoardFitInsets } from "../logic/board-fit-insets";
import type { BoardImageSource } from "../logic/board-image-input";
import { boardImageSourcesFromFiles } from "../logic/board-image-input";
import { boardImageUndoFirst } from "../logic/board-image-undo-order";
import {
  BOARD_AREA_PADDING,
  boardAreas,
  unionBounds,
} from "../logic/board-minimap";
import { getBoardPermissions } from "../logic/board-permissions";
import {
  type CanvasBounds,
  clampCanvasCoordinate,
  screenToWorld,
} from "../logic/canvas-camera";
import { continuationFitAreas } from "../logic/continuation-fit-areas";
import { continuationStack } from "../logic/continuation-stack";
import {
  DEMO_MOCKUP_IDS,
  demoPrdOf,
  loadDemoMockups,
} from "../logic/demo-outcome";
import { type DemoAction, nextDemoAction } from "../logic/demo-step";
import type { BranchToolAction } from "../logic/free-board-branches";
import { freeBoardPlacementArea } from "../logic/free-board-placement-area";
import { investmentTotalsByImage } from "../logic/free-investment";
import { presenterFollowOf } from "../logic/free-presentation";
import { isIdeaMapViewportStep } from "../logic/idea-value-feasibility-map";
import type { MindMapDropIntent } from "../logic/mind-map-drop";
import { useMindMapNotes } from "../logic/mind-map-layout";
import {
  type NextPathKey,
  nextPathClearArea,
  nextPathTags,
  outcomeImageArea,
  outcomeRimBounds,
  phoneOutcomeFitBounds,
  prdCardSpot,
} from "../logic/outcome-rim";
import { type PendingGrow, savedGrowNoteIds } from "../logic/pending-grows";
import { boardMaterialsFromRoom } from "../logic/prd-board-materials";
import {
  type PrdCardRect,
  prdCardRect,
  prdCardRevealRect,
  type SizedPrdCard,
} from "../logic/prd-card-size";
import { prdInlineReadable } from "../logic/prd-inline-zoom";
import { roomStepKindOf } from "../logic/room-analytics";
import { roomNotify } from "../logic/room-notify";
import {
  applyBoardBranchServerMessage,
  applyBoardBranchSideServerMessage,
  type Member,
} from "../logic/room-reducer";
import { type HistorySource, pickRedo } from "../logic/shape-history-order";
import { useAiRequests } from "../logic/use-ai-requests";
import { useAutoGrouping } from "../logic/use-auto-grouping";
import { useBoardFeatures } from "../logic/use-board-features";
import { useBoardHelp } from "../logic/use-board-help";
import { useBoardImageInput } from "../logic/use-board-image-input";
import { useBoardImageTexts } from "../logic/use-board-image-texts";
import { type BoardImageVia, useBoardImages } from "../logic/use-board-images";
import { useBoardShapes } from "../logic/use-board-shapes";
import type { BranchGrowSettled } from "../logic/use-branch-drafts";
import { useCandidateOperations } from "../logic/use-candidate-operations";
import { useCardRequests } from "../logic/use-card-requests";
import { useCursorPresence } from "../logic/use-cursor-presence";
import { useDecidedCard } from "../logic/use-decided-card";
import { useDemoAnalyticsMark } from "../logic/use-demo-analytics-mark";
import { useDemoNotes, useDemoNotesRequested } from "../logic/use-demo-notes";
import { useDemoSamplesWriting } from "../logic/use-demo-samples-writing";
import { useFirstNoteAnalytics } from "../logic/use-first-note-analytics";
import type { FreeBoardHoldState } from "../logic/use-free-board-hold";
import { useFreeBoardRewrite } from "../logic/use-free-board-rewrite";
import { useFreePresentation } from "../logic/use-free-presentation";
import { useLeaveRoom } from "../logic/use-leave-room";
import { useMemberRemoval } from "../logic/use-member-removal";
import {
  changesBoard,
  type MindMapHistoryState,
  useMindMapHistory,
} from "../logic/use-mind-map-history";
import { useNearNoteSearch } from "../logic/use-near-note-search";
import { useOutcomeBoardOpening } from "../logic/use-outcome-board-opening";
import { useOutcomeBreak } from "../logic/use-outcome-break";
import {
  usePendingPositions,
  usePendingValues,
} from "../logic/use-pending-values";
import { usePresenterView } from "../logic/use-presenter-view";
import { useRoomBoardInteractions } from "../logic/use-room-board-interactions";
import { useRoomConnection } from "../logic/use-room-connection";
import { useRoomDisplayName } from "../logic/use-room-display-name";
import { useRoomEntryLock } from "../logic/use-room-entry-lock";
import { useRoomName } from "../logic/use-room-name";
import { useRoomState } from "../logic/use-room-state";
import { useSoloDemo } from "../logic/use-solo-demo";
import { useSoloDemoTurn } from "../logic/use-solo-demo-turn";
import { useStitchPrompt } from "../logic/use-stitch-prompt";
import { useTouchScreens } from "../logic/use-touch-screens";
import { useTrailGather } from "../logic/use-trail-gather";
import { usePhoneBoard, useSidePanelBoard } from "../logic/use-wide-board";
import { useWordSwaps } from "../logic/use-word-swaps";
import { AiAssistThread } from "../molecules/ai-assist-thread";
import {
  BoardAreaStart,
  type BoardStartArea,
} from "../molecules/board-area-start";
import { BoardHomeContext } from "../molecules/board-home-link";
import { BoardImageActions } from "../molecules/board-image-actions";
import {
  BOARD_IMAGE_LABEL_SPACE,
  BoardImageLayer,
} from "../molecules/board-image-layer";
import { BoardImageTool } from "../molecules/board-image-tool";
import { BoardImageViewer } from "../molecules/board-image-viewer";
import {
  LazyDecidedCardShow,
  usePreloadDecidedCard,
} from "../molecules/decided-card-show-lazy";
import { DecisionCelebration } from "../molecules/decision-celebration";
import { DemoAgainBar } from "../molecules/demo-again-bar";
import { DemoBar } from "../molecules/demo-bar";
import { DemoBoardFrame } from "../molecules/demo-board-frame";
import { FreeInvestmentResultPanel } from "../molecules/free-investment-result";
import { FreeInvestmentStepper } from "../molecules/free-investment-stepper";
import { FreePresentationStatus } from "../molecules/free-presentation-status";
import type { MoveHistoryControlsProps } from "../molecules/move-history-controls";
import { OutcomeBreakDialog } from "../molecules/outcome-break-dialog";
import { OutcomeExportDialog } from "../molecules/outcome-export-dialog";
import { NextPathTags, OutcomeRim } from "../molecules/outcome-rim";
import { OutcomeToolsDialog } from "../molecules/outcome-tools-dialog";
import { PrdCardTool } from "../molecules/prd-card-tool";
import type { PrdView } from "../molecules/prd-view-switch";
import { StepGuideAutoOpenContext } from "../molecules/skipped-steps-context";
import { SoloDemoTryBar } from "../molecules/solo-demo-try-bar";
import { StitchPasteGuide } from "../molecules/stitch-paste-guide";
import { StitchPromptPanel } from "../molecules/stitch-prompt-panel";
import { StitchPromptTool } from "../molecules/stitch-prompt-tool";
import { BoardMinimap } from "../organisms/board-minimap";
import { RoomBoardView } from "../templates/room-board-view";
import { ContinuationPrd, usePreloadContinuationPrd } from "./continuation-prd";
import { OutcomeFollowThrough } from "./outcome-follow-through";
import { OutcomeHistoryRequestProvider } from "./outcome-history-request";
import { OutcomeMockup } from "./outcome-mockup";
import { OutcomeReflection } from "./outcome-reflection";
import {
  RoomSharingReactionChoices,
  RoomSharingReactionControls,
  RoomSharingReactionDisplay,
  RoomSharingReactions,
  type SharingReactionMessageHandler,
} from "./room-sharing-reactions";
import {
  type BoardAsk,
  type BoardAskCardKey,
  useBoardAsk,
} from "./use-board-ask";
import {
  type ContinuationGraph,
  measureGraphCards,
  useContinuationGraph,
} from "./use-continuation-graph";
import { useContinuationOutcome } from "./use-continuation-outcome";

const renderSharingReactionControls = (disabled: boolean) => (
  <RoomSharingReactionControls disabled={disabled} />
);

const renderSharingReactionChoices = (disabled: boolean) => (
  <RoomSharingReactionChoices disabled={disabled} />
);

const SOLO_DEMO_HEADROOM = 56;

export type RoomBoardProps = {
  roomId: string;
  inviteCode: string;
  inviteUrl: string;
  currentUserId: string;
  // SSR 時にサーバーから取得した初期状態。再接続時の flicker を抑える。
  initialMembers: Member[];
  initialPhase: RoomPhase;
  sessionKind?: "guest" | "account";
  signOutAction?: () => Promise<void>;
  // AI_FEATURES=disabled の環境では、成果画面に AI を出さず「次に試すこと」の案内にする。
  aiFeatures?: boolean;
  // テストからフェイク WebSocket を注入するための口。本番では未指定。
  webSocketFactory?: RoomSocketFactory;
  saveDisplayNameAction?: (
    input: SetDisplayNameInput,
  ) => Promise<DisplayNameResult>;
  // テストでボード操作を単体検証するときは案内モーダルを無効化する。
  /** 続きのキャンバスから開く、元の成果の検討の経緯の窓（成果の機能の部品をページが渡す）。 */
  outcomeHistory?: ReactNode;
  /**
   * 成果を残してから、移る先の成果の盤面が開くまでかぶせる待ちの画面（成果の機能の部品をページが渡す）。
   * 移る途中で、盤面とも成果の盤面とも違う形の画面を見せない。
   * 成果の続きの盤面に入った直後も、最初に見せる位置が決まるまで同じ画面を続ける。
   */
  outcomeOpening?: ReactNode;
};

// 枝を伸ばせなかった文を帯に出す形にする（長い文は 80 字で切る）。
function growFailedContent(contents: readonly string[]): string {
  const joined = contents.filter((content) => content !== "").join("、");
  return joined.length > 80 ? `${joined.slice(0, 80)}…` : joined;
}

function isPrivateNotesWorkspaceHandoff(
  from: RoomPhase,
  to: RoomPhase,
): boolean {
  return (
    from.kind === "step" &&
    to.kind === "step" &&
    from.phase === to.phase &&
    isPersonalWritingStep(from) &&
    isSharingStep(to)
  );
}

function getPersonalNoteExamples(
  phase: RoomPhase,
  examples: readonly string[] = HMW_EXAMPLES,
): readonly string[] {
  // 例付箋は問い作成（2-1）だけで使う。
  return isPhaseStep(phase, 2, 1) ? examples : [];
}

const NO_CONTINUATION_CARDS: readonly ContinuationCard[] = [];

// 掴んで離した並べ替えを、届くまで先に並べておく長さ。
const PENDING_BRANCH_MOVE_MS = 3_000;

// 届く前の移動を重ねる札の鍵。PRD の札は 1 枚だけ。
const PRD_CARD_KEY = "prd";
const graphPositionKey = (position: { cardId: string }) => position.cardId;
const outcomePositionKey = (position: { item: string }) => position.item;
const samePrdCard = (a: SizedPrdCard, b: SizedPrdCard) =>
  a.x === b.x && a.y === b.y && a.width === b.width;
const makeGraphPosition = (cardId: string, point: { x: number; y: number }) =>
  ({ cardId, ...point }) as GraphCardPosition;
const makeOutcomePosition = (item: string, point: { x: number; y: number }) =>
  ({ item: item as OutcomeItemKey, ...point }) as OutcomeItemPosition;

// 横の企画書の欄が右から入り終えるまで（prd-side-panel の 240ms）待つ時間。
const PRD_SIDE_SETTLE_MS = 260;

export function RoomBoard({
  roomId,
  inviteCode,
  inviteUrl,
  currentUserId,
  initialMembers,
  initialPhase,
  signOutAction,
  sessionKind,
  aiFeatures = true,
  webSocketFactory,
  saveDisplayNameAction,
  outcomeHistory,
  outcomeOpening,
}: RoomBoardProps) {
  const feedback = useFeedback(roomId, submitFeedback);
  const router = useRouter();
  const locale = useLocale();
  const boardFlow = useTranslations("app.boardFlow");
  const notifications = useTranslations("app.notifications") as (
    key: string,
    values?: Record<string, string | number>,
  ) => string;
  const branchMessages = useTranslations("app.freeBoard.branch");
  const mindMapMessages = useTranslations("app.freeBoard.mindMap");
  const boardImageMessages = useTranslations("app.boardImages");
  const shapeMessages = useTranslations("app.freeBoard.shapes");
  const tFreePresentation = useTranslations("app.freePresentation");
  const tAiAssist = useTranslations("app.aiAssist");
  const mindMapCenterOperationRef = useRef<string | null>(null);
  const [mindMapCenterId, setMindMapCenterId] = useState<string | null>(null);
  // 一度選んだら（枝を使えず選ばなかったときも）忘れる。後から選択を奪わない。
  const handleBranchStartHandled = useCallback(
    () => setMindMapCenterId(null),
    [],
  );
  const completionNavigationStarted = useRef(false);
  // 自分が「まって！」で止めた工程。準備ができたら自分で押すよう、次へを光らせる。
  const [heldPhaseRevision, setHeldPhaseRevision] = useState<number | null>(
    null,
  );
  const [isNextPhasePending, setIsNextPhasePending] = useState(false);
  // 成果画面の「テキストを保存」「成果をコピー」の文に入れる、決めた次の一歩。
  const [outcomeNextSteps, setOutcomeNextSteps] = useState<readonly NextStep[]>(
    [],
  );
  const [isPrivateNotesHandoffPending, setIsPrivateNotesHandoffPending] =
    useState(false);
  const privateNotesHandoffCleanupRef = useRef<(() => void) | null>(null);

  const roomState = useRoomState({ initialMembers, initialPhase });
  // 保存できない・上限・追加や移動の失敗は、直るか閉じるまで盤面の上の帯で出す。
  const [boardFailure, setBoardFailure] = useState<string | null>(null);
  // いま届いた決定だけを祝う。入り直したときに残っている決定では広げない。
  const [celebration, setCelebration] = useState<{
    sequence: number;
    noteId: string;
  } | null>(null);
  const dismissBoardFailure = useCallback(() => setBoardFailure(null), []);
  // 待ちを過ぎて失敗と伝えた変更が後から通ったら、その失敗の帯だけ下ろす。
  const withdrawBoardFailure = useCallback(
    (message: string) =>
      setBoardFailure((current) => (current === message ? null : current)),
    [],
  );
  // 退出できなかった理由は、退出の確認ダイアログの中に出す。
  const [leaveFailure, setLeaveFailure] = useState<string | null>(null);
  const { isLeaving, isLeavingRef, leave } = useLeaveRoom({
    roomId,
    onFailure: setLeaveFailure,
  });
  const leaveFailureNotice = useMemo(
    () =>
      leaveFailure
        ? { message: leaveFailure, onDismiss: () => setLeaveFailure(null) }
        : null,
    [leaveFailure],
  );
  const leaveAgain = useCallback(() => {
    setLeaveFailure(null);
    leave();
  }, [leave]);
  // onMessage にはホイスティングされる関数宣言（下記）を渡す。
  // useRoomConnection は常に最新のハンドラへ配送するため、
  // ハンドラの再生成で再接続されることはない。
  const {
    connectionStatus,
    send: sendRaw,
    resynchronize,
  } = useRoomConnection({
    roomId,
    currentUserId,
    onMessage: handleServerMessage,
    webSocketFactory,
    isLeavingRef,
  });
  // 確認画面・Undoが取得した世代を保持する。再描画前の古いcallbackを最新世代へ昇格しない。
  const historyObserverRef = useRef<((message: ClientMessage) => void) | null>(
    null,
  );
  const send = useCallback(
    (message: ClientMessage) => {
      const sent = sendRaw(message);
      if (sent !== false) historyObserverRef.current?.(message);
      return sent;
    },
    [sendRaw],
  );
  // 続きのキャンバスの「依頼文の雛形」（ADR 0047）。下書きは本人にだけ残る。
  const isPhoneBoard = usePhoneBoard();
  // PRD を盤面の横に並べて開ける幅か。狭いと全画面で開く。
  const prdSideAvailable = useSidePanelBoard() && !isPhoneBoard;
  const continuationCards = roomState.continuation?.cards;
  const stitchPrompt = useStitchPrompt({
    cards: continuationCards ?? NO_CONTINUATION_CARDS,
    locale: locale === "en" ? "en" : "ja",
    connected: connectionStatus === "open",
    send,
    imageCount: roomState.images.length,
  });
  // 完了して成果の盤面に着いた人ごとに、最初の 1 回だけ一区切りを出す。見たかはサーバーが本人の分を持つ。
  const outcomeBreak = useOutcomeBreak(send);
  const [prdAnswered, setPrdAnswered] = useState(0);
  // 自分の AI への依頼（ADR 0057）。本人がつないだ AI が待ち受けて答え、雛形の答えは欄へ入る。
  const aiRequests = useAiRequests({
    connected: connectionStatus === "open",
    send,
    onAnswered: (request) => {
      if (request.kind === "stitch-prompt" && request.after !== null)
        stitchPrompt.adopt(request.after);
      if (request.kind === "prd-section") setPrdAnswered((count) => count + 1);
    },
  });
  // 続きのキャンバスの触れる画面案（ADR 0074）。
  const touchScreens = useTouchScreens({
    connected: connectionStatus === "open",
    send,
  });
  // カードの答えと、画面案の選んだ部品の直しの依頼（ADR 0075）。
  const cardRequests = useCardRequests({ send });
  const reloadGraphRef = useRef<() => void>(() => {});
  const aiConnect = useAiConnect();
  useAiConnectListenRoom(
    aiRequests.available
      ? (roomState.continuation?.originRoomId ?? null)
      : null,
  );
  // 自分の AI がルームに入った・外れたら、開いている「自分の AI をつなぐ」の表示を今に合わせる。
  useAiConnectRefreshOn(
    roomState.aiSeats.map(({ seatId }) => seatId).join(","),
  );
  // フリーボードの発表（ADR 0048）。順番・今の発表者・終わった番は RoomDO が持つ。
  const freePresentation = useFreePresentation({
    phase: roomState.phase,
    connected: connectionStatus === "open",
    send,
    currentUserId,
  });
  const roomName = useRoomName({
    connected: connectionStatus === "open",
    blocked: isLeaving || roomState.outcomePublished,
    send,
  });
  // フリーボードの最中に、グループ分けなどの機能をその場で切り替える。
  const boardFeatures = useBoardFeatures({
    features: roomState.boardFeatures,
    connected: connectionStatus === "open",
    blocked: isLeaving || roomState.phase.kind !== "free",
    send,
    onFailure: setBoardFailure,
    onRecovered: withdrawBoardFailure,
  });
  const entryLock = useRoomEntryLock({
    connected: connectionStatus === "open",
    blocked: isLeaving || roomState.outcomePublished,
    send,
  });
  const displayName = useRoomDisplayName({
    roomId,
    save: saveDisplayNameAction,
    currentUserId,
    members: roomState.members,
    connected: connectionStatus === "open",
    blocked: isLeaving || roomState.outcomePublished,
    send,
  });
  const memberRemoval = useMemberRemoval({
    currentUserId,
    connected: connectionStatus === "open",
    blocked: isNextPhasePending || isLeaving || roomState.outcomePublished,
    members: roomState.members,
    send,
  });
  const drafts = useNoteAutosave({ roomId, userId: currentUserId, send });
  const sharingGenerationRef = useRef(0);
  // 追加できたか分からないときは同期し直し、届いた盤面で結果を見せる。
  const handleUnknownNoteCreation = useCallback((): void => {
    resynchronize();
  }, [resynchronize]);
  const notes = useRoomNotes({
    send,
    connected: connectionStatus === "open",
    canCreateNote:
      getBoardPermissions(roomState.phase, roomState.decision !== null)
        .canCreateNote &&
      !isNextPhasePending &&
      !isLeaving &&
      !roomState.outcomePublished,
    onNoteCreationUnknown: handleUnknownNoteCreation,
  });
  // フリーボードで板の付箋・吹き出しを直したときは、確定したときに 1 回だけ送る（後から確定したほうが勝つ）。
  const notesRef = useRef(notes.notes);
  notesRef.current = notes.notes;
  const noteOf = useCallback(
    (noteId: string) => notesRef.current.find((note) => note.id === noteId),
    [],
  );
  const freeRewrite = useFreeBoardRewrite({
    send,
    phaseRevision: roomState.phaseRevision,
    noteOf,
  });
  const freeBoardEditing = roomState.phase.kind === "free";
  const boardDraftValue = useCallback(
    (noteId: string) =>
      freeRewrite.draftValue(noteId) ?? drafts.draftValue(noteId),
    [freeRewrite.draftValue, drafts.draftValue],
  );
  useEffect(() => {
    if (notes.noteCreationFailure)
      setBoardFailure(
        locale === "en"
          ? notifications("noteCreationFailed")
          : notes.noteCreationFailure.message,
      );
  }, [locale, notes.noteCreationFailure, notifications]);
  const moveHistory = useMoveHistory({
    send,
    notes: notes.notes,
    currentUserId,
    connected: connectionStatus === "open",
    blocked:
      notes.movePending ||
      notes.draggingNoteId !== null ||
      memberRemoval.pending ||
      isNextPhasePending ||
      isLeaving ||
      roomState.outcomePublished,
  });
  // フリーボードで自分が消した付箋を戻す。移動の履歴が空になった後の Ctrl/⌘+Z と、消した直後の通知から戻す。
  const deleteUndo = useDeleteUndo({
    send,
    enabled: roomState.phase?.kind === "free",
    connected: connectionStatus === "open",
    onDeleted: (count, entryId) =>
      roomNotify.notesDeleted(
        count,
        () => undeleteRef.current?.("notice", entryId),
        notifications,
      ),
  });
  const undelete = (via: "notice" | "history", entryId?: number) => {
    const count = deleteUndo.undo(entryId);
    if (count === 0) return;
    // 通知を出したままにすると、押したときに別の消しを戻したように見えるので閉じる。
    roomNotify.dismissNotesDeleted();
    void captureAnalyticsEvent("notes_undeleted", {
      via,
      count: count === 1 ? "1" : "2-plus",
    });
  };
  const undeleteRef = useRef(undelete);
  undeleteRef.current = undelete;
  // マインドマップの部屋で、枝の操作と書き換えを戻す。戻す送信は履歴に映さない送り方で送る。
  const mindMapHistoryStateRef = useRef<MindMapHistoryState>({
    branches: roomState.branches,
    notes: notes.notes,
    phaseRevision: roomState.phaseRevision,
  });
  const mindMapHistory = useMindMapHistory({
    send: sendRaw,
    enabled:
      connectionStatus === "open" &&
      roomState.boardMode === "free" &&
      roomState.phase.kind === "free" &&
      isAutoLayoutOn(roomState.boardFeatures),
    read: () => mindMapHistoryStateRef.current,
  });
  // マインドマップの部屋で、戻した順（マインドマップの操作か、それ以外か）。やり直すは新しい順にたどる。
  // 新しく板を変えたら、やり直せるものは無くなる。
  const [undoSources, setUndoSources] = useState<readonly ("map" | "other")[]>(
    [],
  );
  // 図形・文字とほかの操作を元に戻した順。やり直しはその逆の順に行う。
  const undoOrderRef = useRef<HistorySource[]>([]);
  // ほかの履歴（移動・画面のカード）を戻す・やり直す送信は、新しい操作として数えない。
  const replayingOtherRef = useRef(false);
  const replayingOther = (run: () => unknown) => {
    replayingOtherRef.current = true;
    try {
      return run();
    } finally {
      replayingOtherRef.current = false;
    }
  };
  historyObserverRef.current = (message) => {
    moveHistory.observeOutgoing(message);
    deleteUndo.observeOutgoing(message);
    if (replayingOtherRef.current) return;
    mindMapHistory.observeOutgoing(message);
    if (changesBoard(message))
      setUndoSources((current) => (current.length === 0 ? current : []));
  };
  const noteGroups = useNoteGroups({ send });
  const autoGrouping = useAutoGrouping({
    send,
    connected: connectionStatus === "open",
    phase: roomState.phase,
    phaseRevision: roomState.phaseRevision,
    notes: notes.notes,
    groups: noteGroups.groups,
    enabled: aiFeatures && !roomState.outcomePublished,
  });
  // 発表・レビュー用。URL に ?demo を付けたときだけ、1-3 にデモの付箋を入れる入口を出す。
  const demoNotesRequested = useDemoNotesRequested();
  const demoNotes = useDemoNotes({
    send,
    requested: demoNotesRequested && !roomState.outcomePublished,
    phase: roomState.phase,
    notes: notes.notes,
  });
  useEffect(() => {
    if (autoGrouping.failure)
      setBoardFailure(
        locale === "en"
          ? notifications("autoGroupingFailed")
          : autoGrouping.failure.message,
      );
  }, [autoGrouping.failure, locale, notifications]);
  useEffect(() => {
    if (notes.moveFeedback) setBoardFailure(notes.moveFeedback.message);
  }, [notes.moveFeedback]);
  const candidates = useCandidateOperations({
    notes: notes.notes,
    connected: connectionStatus === "open",
    send,
    onFailure: setBoardFailure,
  });
  const help = useBoardHelp(roomState.phase);
  const cursorPresence = useCursorPresence({
    currentUserId,
    phase: roomState.phase,
    connectionStatus,
    send,
  });
  // 発表者の視点に合わせる相手。本流は課題・問いの共有、フリーボードは発表の今の番の人（ADR 0048）。
  const presenterFollow = presenterFollowOf({
    phase: roomState.phase,
    sharing: roomState.sharing,
    freePresentation: freePresentation.presentation,
  });
  const presenterViewPresence = usePresenterView({
    currentUserId,
    enabled: presenterFollow.follows,
    connectionStatus,
    send,
  });

  const [isFollowingPresenterView, setIsFollowingPresenterView] =
    useState(true);

  const phaseKey =
    roomState.phase.kind === "step"
      ? `${roomState.phase.phase}-${roomState.phase.step}`
      : roomState.phase.kind;

  // 付箋の検索。動くのは自分の画面だけなので、自分が発表者でも、検索で動いた視点は
  // 元の場所へ戻る・自分で盤面を動かすまで聞く人へ送らない。
  const [noteSearchOpen, setNoteSearchOpen] = useState(false);
  const [noteSearchActive, setNoteSearchActive] = useState(false);
  // 描き直しを待たずに送信を止められるよう、同じ値を ref でも持つ。
  const noteSearchActiveRef = useRef(false);
  const holdPresenterView = useCallback((active: boolean) => {
    noteSearchActiveRef.current = active;
    setNoteSearchActive(active);
  }, []);
  const noteSearchPhaseRef = useRef(phaseKey);
  useEffect(() => {
    if (noteSearchPhaseRef.current === phaseKey) return;
    noteSearchPhaseRef.current = phaseKey;
    setNoteSearchOpen(false);
    // 書くステップでは検索ごと外れ、終わったことが届かない。
    holdPresenterView(false);
  }, [phaseKey, holdPresenterView]);

  const nearNoteSearch = useNearNoteSearch({ send: sendRaw });
  const wordSwapProblem =
    roomState.phase.kind === "step" && roomState.phase.phase === 2
      ? roomState.carryovers
          .find((carryover) => carryover.phase === 1)
          ?.content.trim() || null
      : null;
  const wordSwaps = useWordSwaps({ problem: wordSwapProblem, send: sendRaw });

  const shouldFollowPresenterView = presenterFollow.follows;
  // スマホ縦の 2 軸マップの共有は、発表者の視点の代わりに出た付箋へ寄る（案 B）。
  // 寄るのをやめた後は「発表に戻る」で戻れるよう、同じフォローの状態で持つ。
  const followsPresentedNotes =
    isPhoneBoard &&
    !shouldFollowPresenterView &&
    isSharingStep(roomState.phase) &&
    isIdeaMapViewportStep(roomState.phase) &&
    roomState.sharing?.status === "active";

  const previousPhaseKeyRef = useRef<string | null>(null);

  const activePresenterId = presenterFollow.activePresenterId;
  // 発表者の切り替え待ち時間中も、次の発表者の表示情報は保持する。
  // activePresenterId は実際に発表が始まるまで null になるため、
  // UI 表示用には startsAt を条件に含めず別途取得する。
  const displayPresenterId = presenterFollow.displayPresenterId;

  const displayPresenter =
    displayPresenterId === null
      ? null
      : (roomState.sharing?.order.find(
          (member) => member.userId === displayPresenterId,
        ) ??
        roomState.members.find(
          (member) => member.userId === displayPresenterId,
        ) ??
        null);

  const isCurrentUserPresenter =
    activePresenterId !== null && activePresenterId === currentUserId;
  // 番が来る前に探して残した「元の場所」は、自分の発表の視点を止めない。
  useEffect(() => {
    if (isCurrentUserPresenter) holdPresenterView(false);
  }, [isCurrentUserPresenter, holdPresenterView]);

  const remotePresenterView =
    activePresenterId !== null &&
    activePresenterId !== currentUserId &&
    presenterViewPresence.remoteView?.userId === activePresenterId
      ? presenterViewPresence.remoteView
      : null;

  const canFollowPresenterView = remotePresenterView !== null;

  // 最後にサーバーへフォロー先として通知した発表者。
  const lastPublishedFollowPresenterIdRef = useRef<string | null>(null);

  // 次の発表者への切り替え待ち状態。
  // この間は activePresenterId が null でも、フォロー解除を送らない。
  const isWaitingForNextPresenter = presenterFollow.waitingForNext;

  useEffect(() => {
    // 切断時はサーバー側の WebSocket クローズ処理でフォローが解除される。
    if (connectionStatus !== "open") {
      lastPublishedFollowPresenterIdRef.current = null;
      return;
    }

    const clearPublishedFollow = () => {
      if (lastPublishedFollowPresenterIdRef.current === null) {
        return;
      }

      lastPublishedFollowPresenterIdRef.current = null;

      send({
        type: "presenter-follow:update",
        isFollowing: false,
      });
    };

    // 対象フェーズ外、またはユーザーが手動でフォローを解除した場合。
    if (!shouldFollowPresenterView || !isFollowingPresenterView) {
      clearPublishedFollow();
      return;
    }

    // 次の発表者が開始するまで、現在のフォロー状態を維持する。
    if (isWaitingForNextPresenter) {
      return;
    }

    // 発表者がいない場合は、切り替え待ち以外ではフォローを終了する。
    if (activePresenterId === null) {
      clearPublishedFollow();
      return;
    }

    // 自分が発表者になった場合、自分自身へのフォローは解除する。
    // フォローする意思（isFollowingPresenterView）は維持するので、
    // 次に別の人が発表者になれば自動的にフォローを再開できる。
    if (activePresenterId === currentUserId) {
      clearPublishedFollow();
      return;
    }

    // 同じ発表者への通知は重複して送らない。
    if (lastPublishedFollowPresenterIdRef.current === activePresenterId) {
      return;
    }

    // 新しい発表者へのフォローをサーバーに通知する。
    lastPublishedFollowPresenterIdRef.current = activePresenterId;

    send({
      type: "presenter-follow:update",
      isFollowing: true,
    });
  }, [
    connectionStatus,
    isFollowingPresenterView,
    isWaitingForNextPresenter,
    activePresenterId,
    currentUserId,
    shouldFollowPresenterView,
    send,
  ]);

  // ステップが変わったとき、フリーボードで発表を始め直したときだけ、フォロー状態を初期化する。
  // 発表が始まると聞く人は最初から発表者の視点に合わせ、自分で動かすと外れる。
  const followKey =
    roomState.phase.kind === "free"
      ? `free-${freePresentation.presentation?.id ?? "none"}`
      : phaseKey;
  useEffect(() => {
    if (previousPhaseKeyRef.current === followKey) return;

    previousPhaseKeyRef.current = followKey;
    setIsFollowingPresenterView(
      shouldFollowPresenterView || followsPresentedNotes,
    );
  }, [followKey, shouldFollowPresenterView, followsPresentedNotes]);
  const sharingReactionMessageRef = useRef<SharingReactionMessageHandler>(null);
  // 前のルームから抜けて入ったときの案内。失敗が無いときに同じ欄へ出す。
  const arrival = useContext(RoomArrivalContext);
  const arrivalRef = useRef(arrival);
  arrivalRef.current = arrival;
  // 失敗が出たら前のルームの案内は片付ける（失敗を閉じた後に古い案内を出し直さない）。
  useEffect(() => {
    if (boardFailure) arrivalRef.current?.onDismiss();
  }, [boardFailure]);
  const failureNotice = useMemo(
    () =>
      boardFailure
        ? { message: boardFailure, onDismiss: dismissBoardFailure }
        : arrival
          ? { ...arrival, tone: "info" as const }
          : null,
    [arrival, boardFailure, dismissBoardFailure],
  );

  function beginPrivateNotesHandoff(): void {
    privateNotesHandoffCleanupRef.current?.();
    privateNotesHandoffCleanupRef.current = null;
    if (
      typeof document === "undefined" ||
      typeof document.startViewTransition !== "function" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setIsPrivateNotesHandoffPending(false);
      return;
    }

    setIsPrivateNotesHandoffPending(true);
    let timeoutId: number | undefined;
    const finish = (): void => {
      cleanup();
      setIsPrivateNotesHandoffPending(false);
    };
    const onAnimationEnd = (event: AnimationEvent): void => {
      if (event.pseudoElement === "::view-transition-group(private-notes-area)")
        finish();
    };
    const cleanup = (): void => {
      document.removeEventListener("animationend", onAnimationEnd, true);
      document.removeEventListener("animationcancel", onAnimationEnd, true);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      if (privateNotesHandoffCleanupRef.current === cleanup)
        privateNotesHandoffCleanupRef.current = null;
    };
    document.addEventListener("animationend", onAnimationEnd, true);
    document.addEventListener("animationcancel", onAnimationEnd, true);
    timeoutId = window.setTimeout(finish, 1000);
    privateNotesHandoffCleanupRef.current = cleanup;
  }

  useEffect(
    () => () => {
      privateNotesHandoffCleanupRef.current?.();
    },
    [],
  );

  function handleServerMessage(message: ServerMessage, receivedAt: number) {
    // 状態が届き直したら、前の失敗の帯は外す（押し直せる状態に戻ったため）。
    // 接続が切れて戻した操作の失敗もここで外れ、つなぎ直した盤面そのもので結果を見せる。
    if (message.type === "snapshot" || message.type === "phase:updated")
      setBoardFailure(null);
    // 前のルームから抜けた案内は、入った工程の間だけ出す。
    if (message.type === "phase:updated") arrivalRef.current?.onDismiss();
    if (message.type === "reaction:received") {
      sharingReactionMessageRef.current?.applyMessage(message, Date.now());
      return;
    }
    if (message.type === "sharing:updated") sharingGenerationRef.current += 1;
    if (roomName.applyMessage(message)) return;
    if (stitchPrompt.applyMessage(message)) return;
    if (outcomeBreak.applyMessage(message)) return;
    if (aiRequests.applyMessage(message)) return;
    if (touchScreens.applyMessage(message)) return;
    if (cardRequests.applyMessage(message)) return;
    if (message.type === "outcome-graph:changed") {
      reloadGraphRef.current();
      return;
    }
    if (freePresentation.applyMessage(message)) return;
    if (entryLock.applyMessage(message)) return;
    if (displayName.applyMessage(message)) return;
    moveHistory.applyMessage(message);
    deleteUndo.applyMessage(message);
    mindMapHistory.applyMessage(message);
    if (boardFeatures.applyMessage(message)) return;
    if (nearNoteSearch.applyMessage(message)) return;
    if (wordSwaps.applyMessage(message)) return;
    autoGrouping.applyMessage(message);
    // フリーボードで自分が寄せてグループにした付箋が届いたら、見える所へ視点を動かす（下の effect）。
    if (message.type === "note:move:result") {
      const gathered = gatherRequestsRef.current.get(message.operationId);
      if (gathered) {
        gatherRequestsRef.current.delete(message.operationId);
        if (message.status === "accepted") setRevealGatheredIds(gathered);
      }
    }
    if (message.type === "group:auto:state") return;
    if (memberRemoval.applyMessage(message)) return;
    drafts.applyMessage(message);
    freeRewrite.applyMessage(message);
    if (candidates.applyMessage(message)) return;
    // 枝の形で並べる部屋には、足された付箋がふわっと出る動きが別にある。
    if (
      message.type === "note:inserted" &&
      message.note.authorId !== currentUserId &&
      !mindMapLayoutOn
    )
      markNoteArrived(message.note.id);
    if (
      message.type === "note:inserted" &&
      message.operationId !== undefined &&
      message.operationId === mindMapCenterOperationRef.current
    ) {
      mindMapCenterOperationRef.current = null;
      setMindMapCenterId(message.note.id);
    }
    if (message.type === "note:inserted" && message.operationId !== undefined) {
      const grow = pendingGrowsRef.current.get(message.operationId);
      pendingGrowsRef.current.delete(message.operationId);
      grow?.onSettled?.(message.note.id);
    }
    // つなぎ直したら、返事の来ない枝は待たない。付箋になっていれば届いた物として続け、
    // なっていなければ、その文と、下に書いて送れずに捨てた子・孫の文を知らせる。
    if (message.type === "snapshot") {
      const grows = [...pendingGrowsRef.current.values()];
      pendingGrowsRef.current.clear();
      const savedIds = savedGrowNoteIds(
        grows,
        message.notes,
        currentUserId,
        receivedNoteIdsRef.current,
      );
      const lost = grows.flatMap((grow, index) =>
        savedIds[index] === null
          ? [grow.content, ...(grow.onSettled?.(null) ?? [])]
          : [],
      );
      const notifyLost = (contents: readonly string[]) => {
        if (contents.length > 0)
          setBoardFailure(
            branchMessages("growFailed", {
              content: growFailedContent(contents),
            }),
          );
      };
      notifyLost(lost);
      // snapshot を畳み終わるまでは何も送れない（use-room-connection.ts）。待っていた子・孫を
      // 送れるよう、付箋になっていた枝は畳み終えてから続ける。
      queueMicrotask(() => {
        const unsent = grows.flatMap((grow, index) => {
          const savedId = savedIds[index];
          return savedId === null ? [] : (grow.onSettled?.(savedId) ?? []);
        });
        if (unsent.length > 0) notifyLost([...lost, ...unsent]);
      });
      receivedNoteIdsRef.current = new Set(
        message.notes.map((note) => note.id),
      );
    }
    if (message.type === "note:inserted")
      receivedNoteIdsRef.current.add(message.note.id);
    if (
      message.type === "error" &&
      message.operationId !== undefined &&
      pendingGrowsRef.current.has(message.operationId)
    ) {
      const grow = pendingGrowsRef.current.get(message.operationId);
      pendingGrowsRef.current.delete(message.operationId);
      // 断られた付箋と、その下に書いて送れずに捨てた子・孫の文を、まとめて知らせる。
      const dropped = grow?.onSettled?.(null) ?? [];
      setBoardFailure(
        branchMessages("growFailed", {
          content: growFailedContent([grow?.content ?? "", ...dropped]),
        }),
      );
      return;
    }
    if (message.type === "error") {
      notes.applyMessage(message);
      if (message.operationId !== undefined) {
        return;
      }
      // どの操作にも結び付かない断り。保存できない・上限のように本人が知って直す必要のある失敗は
      // RoomDO が kind: "failure" を付けるので、直るか閉じるまで帯で出す。印の無い断りは
      // 遅れて届いた操作などの行き違いで人は何もしなくてよいので、画面に出さず種類だけ数える。
      console.warn(`ルーム操作エラー (${message.code}): ${message.message}`);
      if (message.kind === "failure")
        setBoardFailure(
          locale === "en"
            ? notifications("roomOperationFailed")
            : message.message,
        );
      void captureAnalyticsEvent("room_operation_rejected", {
        code: message.code,
        board: roomState.phase?.kind === "free" ? "free" : "step",
      });
      setIsNextPhasePending(false);
      return;
    }

    // 「次のステップへ」への返事は、予告の開始（phase:notice）か工程の更新で届く。
    if (
      message.type === "phase:updated" ||
      message.type === "snapshot" ||
      message.type === "phase:notice"
    ) {
      setIsNextPhasePending(false);
    }

    notes.applyMessage(message);
    if (
      message.type === "snapshot" ||
      message.type === "phase:updated" ||
      message.type === "outcome:published" ||
      (message.type === "decision:updated" && message.decision !== null)
    )
      boardInteractions.cancelCurrentNoteDrag(true);
    if (message.type === "decision:updated") {
      const noteId = message.decision?.noteId;
      if (noteId && noteId !== roomState.decision?.noteId)
        setCelebration((current) => ({
          sequence: (current?.sequence ?? 0) + 1,
          noteId,
        }));
    }
    noteGroups.applyMessage(message);
    if (
      (message.type === "phase:updated" || message.type === "snapshot") &&
      isPrivateNotesWorkspaceHandoff(roomState.phase, message.phase)
    ) {
      beginPrivateNotesHandoff();
      startTransition(() => roomState.applyMessage(message, receivedAt));
    } else {
      roomState.applyMessage(message, receivedAt);
    }
    cursorPresence.applyMessage(message, receivedAt);
    presenterViewPresence.applyMessage(message);
    sharingReactionMessageRef.current?.applyMessage(message, receivedAt);
  }

  const handleNextPhase = useCallback(() => {
    if (
      connectionStatus !== "open" ||
      memberRemoval.isPending() ||
      isNextPhasePending
    )
      return;
    setIsNextPhasePending(true);
    const sent = send({
      type: "phase:next",
      expectedPhase: roomState.phase,
      expectedRevision: roomState.phaseRevision,
    });
    if (sent === false) setIsNextPhasePending(false);
  }, [
    connectionStatus,
    memberRemoval.isPending,
    isNextPhasePending,
    send,
    roomState.phase,
    roomState.phaseRevision,
  ]);

  // 完了した瞬間に、決まったアイデアのカードを見せる。見ている間は盤面を残し、見終えたら
  // 既存の成果詳細画面へ移動する。
  const { card: decidedCard, finish: finishDecidedCard } = useDecidedCard({
    completedHere: roomState.completedHere,
    decidedNoteId: roomState.decision?.noteId ?? null,
    notes: notes.notes,
  });
  usePreloadDecidedCard(roomState.advanceNotice.notice?.completes === true);
  // 完了したら、付箋にしなかった書きかけを残さない。
  useEffect(() => {
    if (roomState.outcomePublished) clearRoomWriting(roomId);
  }, [roomId, roomState.outcomePublished]);
  const outcomePublished = roomState.outcomePublished && decidedCard === null;
  useEffect(() => {
    if (!outcomePublished) return;
    if (completionNavigationStarted.current) return;

    completionNavigationStarted.current = true;

    router.replace(`/completed-rooms/${encodeURIComponent(roomId)}`);
  }, [roomId, outcomePublished, router]);

  // 展示のデモ：進行役は同じ位置のボタンを押していくだけで、最後まで進められる。
  const demo = roomState.demo;
  // 成果から続くキャンバスは別のルームだが、デモの続きなので印を変えない。
  useDemoAnalyticsMark(roomState.continuation ? undefined : demo);
  const demoAction = demo?.isFacilitator
    ? nextDemoAction(demo, {
        phase: roomState.phase,
        ownContents: notes.notes
          .filter((note) => note.authorId === currentUserId)
          .map((note) => note.content),
        hasVoted: roomState.completedVoterIds.includes(currentUserId),
        hasDecision: roomState.decision !== null,
      })
    : null;
  const showsDemoBar = !!demo && !roomState.outcomePublished;
  const demoActionDisabled =
    connectionStatus !== "open" ||
    isNextPhasePending ||
    isLeaving ||
    roomState.advanceNotice.notice !== null;
  const handleDemoAction = (action: DemoAction) => {
    if (action === "fill")
      send({
        type: "demo:fill",
        expectedPhaseRevision: roomState.phaseRevision,
      });
    else if (action === "next") handleNextPhase();
    else send({ type: "outcome:publish" });
  };
  // 1 人で見るデモでは見本が自動で入り、押すのは「次へ」だけにする。
  const soloDemo = useSoloDemo(roomState.continuation?.originRoomId ?? roomId);
  const demoTurn = useSoloDemoTurn({
    solo: soloDemo && showsDemoBar,
    // 課題と問いは今までどおり見本で進め、アイデアだけ自分で投票して決める。
    ownTurn:
      roomState.phase.kind === "step" &&
      roomState.phase.phase === 3 &&
      (isVotingStep(roomState.phase) || isResultStep(roomState.phase)),
    votes: notes.notes.reduce(
      (sum, { dotVotes }) =>
        sum + dotVotes.subjective.ownCount + dotVotes.objective.ownCount,
      0,
    ),
    action: demoAction,
    disabled: demoActionDisabled,
    phaseRevision: roomState.phaseRevision,
    onFill: () => handleDemoAction("fill"),
  });
  const fillsDemo = demoTurn.filling && !demoTurn.ownTurn;
  const demoBoardRef = useRef<HTMLDivElement>(null);
  const demoSamplesWriting = useDemoSamplesWriting({
    writing: soloDemo && showsDemoBar && isPersonalWritingStep(roomState.phase),
    filling: demoTurn.filling,
    boardRef: demoBoardRef,
  });
  const demoLeadsNext = showsDemoBar && demoAction !== null;

  // 予告を取り消す。誰が止めたかはサーバーが配らないので、自分で止めたことは手元で覚える。
  const currentAdvanceNotice = roomState.advanceNotice.notice;
  const handleHoldAdvanceNotice = useCallback(() => {
    if (connectionStatus !== "open" || !currentAdvanceNotice) return;
    const sent = send({
      type: "phase:hold",
      noticeId: currentAdvanceNotice.noticeId,
    });
    if (sent !== false) {
      // 「まって！」が押された回数を、今のステップの種類だけで数える。
      void captureAnalyticsEvent("advance_notice_held", {
        kind: roomStepKindOf(roomState.phase),
      });
    }
    if (
      sent !== false &&
      currentAdvanceNotice.initiatorUserId !== currentUserId
    )
      setHeldPhaseRevision(currentAdvanceNotice.phaseRevision);
  }, [
    connectionStatus,
    currentAdvanceNotice,
    currentUserId,
    roomState.phase,
    send,
  ]);

  const handleRollbackPhase = useCallback(() => {
    if (
      !roomState.rollbackTarget ||
      roomState.outcomePublished ||
      connectionStatus !== "open" ||
      memberRemoval.isPending() ||
      isNextPhasePending ||
      isLeaving
    )
      return;
    setIsNextPhasePending(true);
    const sent = send({
      type: "phase:rollback",
      expectedPhase: roomState.phase,
      expectedRevision: roomState.phaseRevision,
    });
    if (sent === false) setIsNextPhasePending(false);
  }, [
    roomState.rollbackTarget,
    roomState.outcomePublished,
    connectionStatus,
    memberRemoval.isPending,
    isNextPhasePending,
    isLeaving,
    send,
    roomState.phase,
    roomState.phaseRevision,
  ]);

  // フリーボードのペン。線は RoomDO から届いてから板に描く。
  const handleAddStroke = useCallback(
    (stroke: BoardStrokeDraft) => send({ type: "stroke:add", stroke }),
    [send],
  );
  // 消しゴムの 1 なぞりで消す線と、取り消しで戻す線は、まとめて 1 回で送る。
  const handleEraseStrokes = useCallback(
    (strokeIds: string[]) => send({ type: "stroke:erase", strokeIds }),
    [send],
  );
  const handleRestoreStrokes = useCallback(
    (strokeIds: string[]) => send({ type: "stroke:restore", strokeIds }),
    [send],
  );

  // フリーボードの枝。子の付箋の置き場所はサーバーが親の右に決める。
  // 枝の先に書いた文は、送った時点で欄から消える。断られたら、その文を添えて知らせる。
  const pendingGrowsRef = useRef(
    new Map<string, PendingGrow & { onSettled?: BranchGrowSettled }>(),
  );
  // この画面に届いた付箋。つなぎ直した板で、返事を待っていた枝の付箋と見分ける。
  const receivedNoteIdsRef = useRef<Set<string>>(new Set());
  const handleGrowBranch = useCallback(
    (
      parentId: string,
      content: string,
      onSettled?: BranchGrowSettled,
      side?: BoardBranchSide,
    ) => {
      const operationId = crypto.randomUUID();
      const sent =
        send({
          type: "branch:grow",
          parentId,
          content,
          operationId,
          ...(side === "left" ? { side } : {}),
        }) !== false;
      if (sent)
        pendingGrowsRef.current.set(operationId, {
          content,
          onSettled,
        });
      return sent;
    },
    [send],
  );
  const handleConnectBranch = useCallback(
    (parentId: string, childId: string, side?: BoardBranchSide) =>
      send({
        type: "branch:connect",
        parentId,
        childId,
        ...(side === "left" ? { side } : {}),
      }),
    [send],
  );
  // 掴んで離した並べ替え・つなぎ直しは、届くまでこの画面だけ先に並べる（元の場所へ戻りかけない）。
  // 枝が届いて変わったら（または届かずに時間が過ぎたら）外す。
  const [pendingBranchMove, setPendingBranchMove] = useState<{
    base: typeof roomState.branches;
    messages: Extract<
      ServerMessage,
      { type: "branch:added" | "branch:reordered" | "branch:sided" }
    >[];
  } | null>(null);
  const shownBranches = useMemo(
    () =>
      pendingBranchMove?.base === roomState.branches
        ? pendingBranchMove.messages.reduce(
            applyBoardBranchServerMessage,
            roomState.branches,
          )
        : roomState.branches,
    [pendingBranchMove, roomState.branches],
  );
  // 根の反対側へ運んだ向きも、届くまでこの画面だけ先に変える。
  const shownLeftBranches = useMemo(
    () =>
      pendingBranchMove?.base === roomState.branches
        ? pendingBranchMove.messages.reduce(
            applyBoardBranchSideServerMessage,
            roomState.leftBranches,
          )
        : roomState.leftBranches,
    [pendingBranchMove, roomState.branches, roomState.leftBranches],
  );
  mindMapHistoryStateRef.current = {
    branches: shownBranches,
    leftBranches: shownLeftBranches,
    notes: notes.notes,
    phaseRevision: roomState.phaseRevision,
  };
  useEffect(() => {
    if (!pendingBranchMove) return;
    const timer = setTimeout(
      () => setPendingBranchMove(null),
      PENDING_BRANCH_MOVE_MS,
    );
    return () => clearTimeout(timer);
  }, [pendingBranchMove]);
  // マインドマップで掴んでいる付箋を今離したら何をするか（盤面が線や輪で見せている内容）。
  const mindMapDropRef = useRef<MindMapDropIntent | null>(null);
  const handleMindMapDropIntent = useCallback(
    (intent: MindMapDropIntent | null) => {
      mindMapDropRef.current = intent;
    },
    [],
  );
  const handleDisconnectBranch = useCallback(
    (childId: string) => send({ type: "branch:disconnect", childId }),
    [send],
  );
  const handleBranchToolUsed = useCallback((action: BranchToolAction) => {
    void captureAnalyticsEvent("branch_tool_used", { action });
  }, []);
  // フリーボードで選んだ付箋をグループにする・解く。使われているかを数える（本文は送らない）。
  const { createGroup, deleteGroup } = noteGroups;
  const freeBoardGrouping = roomState.phase.kind === "free";
  const handleGroupCreate = useCallback(
    (name: string, noteIds: string[]) => {
      createGroup(name, noteIds, { exclusive: freeBoardGrouping });
      if (freeBoardGrouping)
        void captureAnalyticsEvent("free_board_group", { action: "group" });
    },
    [createGroup, freeBoardGrouping],
  );
  const handleGroupDelete = useCallback(
    (groupId: string) => {
      deleteGroup(groupId);
      void captureAnalyticsEvent("free_board_group", { action: "ungroup" });
    },
    [deleteGroup],
  );

  // フリーボードで寄せてグループにするよう頼んだ操作と、その付箋。通ったら見える所へ視点を動かす。
  const gatherRequestsRef = useRef(new Map<string, string[]>());
  const [revealGatheredIds, setRevealGatheredIds] = useState<string[] | null>(
    null,
  );
  // 本流の整理で、選んだ付箋をグループにする（寄せる）・解く（離す）。フリーボードでは名前を付けて
  // グループにし、重心のあたりへ寄せる。位置は RoomDO が決め、移動として記録するので
  // 「移動を元に戻す」で戻る（workers/room/group-arrange.ts）。
  const handleGroupArrange = useCallback(
    (mode: "group" | "ungroup", noteIds: string[], name?: string) => {
      const operationId = crypto.randomUUID();
      if (freeBoardGrouping)
        gatherRequestsRef.current.set(operationId, noteIds);
      send({
        type: "group:arrange",
        operationId,
        mode,
        noteIds,
        ...(name === undefined ? {} : { name }),
      });
      if (freeBoardGrouping)
        void captureAnalyticsEvent("free_board_group", { action: "group" });
    },
    [send, freeBoardGrouping],
  );

  // フリーボードで選んだ付箋を複製する。置き場所はサーバーが元のすぐ隣に決める。
  const handleDuplicateNotes = useCallback(
    (noteIds: string[]) => {
      for (const noteId of noteIds)
        send({
          type: "note:duplicate",
          noteId,
          operationId: crypto.randomUUID(),
        });
    },
    [send],
  );
  // 並べ直した付箋の新しい位置を送る。
  const handlePlaceNotes = useCallback(
    (positions: { id: string; x: number; y: number }[]) => {
      for (const { id, x, y } of positions)
        send({ type: "note:move", noteId: id, x, y });
    },
    [send],
  );

  const handleNoteDecide = useCallback(
    (noteId: string) => send({ type: "note:decide", noteId }),
    [send],
  );

  const handleDecisionClear = useCallback(() => {
    if (!roomState.decision || roomState.outcomePublished) return;
    send({ type: "decision:clear", noteId: roomState.decision.noteId });
  }, [roomState.decision, roomState.outcomePublished, send]);

  const handleLoopPhase = useCallback(
    (type: "phase:restart-writing") => {
      if (memberRemoval.isPending() || isNextPhasePending) return;
      setIsNextPhasePending(true);
      send({
        type,
        expectedPhase: roomState.phase,
        expectedRevision: roomState.phaseRevision,
      });
    },
    [
      memberRemoval.isPending,
      isNextPhasePending,
      send,
      roomState.phase,
      roomState.phaseRevision,
    ],
  );

  // 決選投票は予告の帯を通ってから戻る。予告が届くまで、入口と始めるボタンを押せなくする。
  const handleRunoff = useCallback(
    (candidateNoteIds: string[]) => {
      if (memberRemoval.isPending() || isNextPhasePending) return;
      setIsNextPhasePending(true);
      send({
        type: "phase:runoff",
        expectedPhase: roomState.phase,
        expectedRevision: roomState.phaseRevision,
        candidateNoteIds,
      });
    },
    [
      memberRemoval.isPending,
      isNextPhasePending,
      send,
      roomState.phase,
      roomState.phaseRevision,
    ],
  );

  const handleTimerStart = useCallback(
    (durationMs: number) => send({ type: "timer:start", durationMs }),
    [send],
  );
  const handleTimerPause = useCallback(
    () => send({ type: "timer:pause" }),
    [send],
  );
  const handleTimerResume = useCallback(
    () => send({ type: "timer:resume" }),
    [send],
  );
  const handleTimerExtend = useCallback(
    () => send({ type: "timer:extend" }),
    [send],
  );
  const handleTimerStop = useCallback(
    () => send({ type: "timer:stop" }),
    [send],
  );
  const handleTimerReset = useCallback(
    () => send({ type: "timer:reset" }),
    [send],
  );
  const handleIdeaMapResize = useCallback(
    (sizeLevel: number) => send({ type: "idea-map:resize", sizeLevel }),
    [send],
  );

  // フェーズ2では決定課題を、フェーズ3では決定課題と決定した問いを掲示する。
  // 持ち越しはフェーズ昇順の配列なので、由来フェーズで取り出す。
  const currentPhase =
    roomState.phase.kind === "step" ? roomState.phase.phase : null;
  const hmwDecidedIssue =
    currentPhase === 2 || currentPhase === 3
      ? (roomState.carryovers.find((carryover) => carryover.phase === 1)
          ?.content ?? null)
      : null;
  const decidedHmw =
    currentPhase === 3
      ? (roomState.carryovers.find((carryover) => carryover.phase === 2)
          ?.content ?? null)
      : null;

  const sharedBoardNotes = useMemo(
    () => candidates.notes.filter((note) => note.visibility === "shared"),
    [candidates.notes],
  );
  // マインドマップの部屋は、枝の形から付箋の描く位置を決める（保存した位置は変えない）。
  // 盤面が並べるとき（フリーボードの最中）と同じ条件にする。
  const mindMapLayoutOn =
    roomState.boardMode === "free" &&
    roomState.phase.kind === "free" &&
    isAutoLayoutOn(roomState.boardFeatures);
  const boardNotes = useMindMapNotes(sharedBoardNotes, shownBranches, {
    left: shownLeftBranches,
    on: mindMapLayoutOn,
    noteStyle: roomState.boardMode === "free" ? roomState.noteStyle : "sticky",
  });
  const boardPrivateNotes = notes.notes.filter(
    (note) => note.visibility === "private",
  );
  const publishContextRef = useRef({
    roomState,
    connectionStatus,
    isNextPhasePending,
    isLeaving,
    notes,
  });
  publishContextRef.current = {
    roomState,
    connectionStatus,
    isNextPhasePending,
    isLeaving,
    notes,
  };
  const handlePrivateNotePublish = useCallback(
    (noteId: string, x: number, y: number) => {
      const sharingGeneration = sharingGenerationRef.current;
      drafts.saveBeforeShare(noteId, () => {
        if (sharingGeneration !== sharingGenerationRef.current) return;
        const current = publishContextRef.current;
        if (
          current.connectionStatus !== "open" ||
          current.isNextPhasePending ||
          current.isLeaving ||
          current.roomState.outcomePublished ||
          current.roomState.decision !== null ||
          !canPublishNoteInTurn(
            current.roomState.phase,
            current.roomState.sharing,
            currentUserId,
          )
        )
          return;
        current.notes.publishNote(noteId, x, y);
      });
    },
    [drafts.saveBeforeShare, currentUserId],
  );
  // フリーボードで書いた付箋を手元に置いている間は、アプリの場所へ視点を動かさない。
  // 手元から板へ入ったとき（人が置かなかったとき）に、見えない所なら視点を動かす。
  const [freeBoardHold, setFreeBoardHold] = useState<FreeBoardHoldState>({
    enabled: false,
    releasedNoteId: null,
  });
  const continuationAreas = useMemo(
    () => continuationFitAreas(roomState.continuation),
    [roomState.continuation],
  );
  // 続きのキャンバスで、元の成果から盤面に出す物（ADR 0059）。中身は元の成果の API で読み、
  // 位置だけを続きのルームが持つ。拡大率は盤面の操作を作った後に読む（押している間だけ呼ばれる）。
  const continuationOrigin =
    roomState.phase.kind === "free" && roomState.continuation
      ? roomState.continuation.originRoomId
      : null;
  const getBoardZoom = () =>
    (boardLiveCamera ? boardLiveCamera.get() : boardCamera).zoom;
  // 盤面の札を引きずって離したら、届くまで動かした位置・変えた幅で描く（離した直後に元へ戻って見えない）。
  const boardPrdCards = useMemo(
    () =>
      new Map<string, SizedPrdCard>(
        roomState.prdCard ? [[PRD_CARD_KEY, roomState.prdCard]] : [],
      ),
    [roomState.prdCard],
  );
  const heldPrdCard = usePendingValues(boardPrdCards, samePrdCard);
  const shownPrdCard = roomState.prdCard
    ? (heldPrdCard.shownOf(PRD_CARD_KEY, roomState.prdCard) ??
      roomState.prdCard)
    : null;
  // 札の高さは中身が決め、札が測って知らせる（決まった幅で組んだ大きさ）。
  const [prdContentHeight, setPrdContentHeight] = useState<number | null>(null);
  const heldGraphPositions = usePendingPositions(
    roomState.graphPositions,
    graphPositionKey,
    makeGraphPosition,
  );
  const heldOutcomePositions = usePendingPositions(
    roomState.outcomeItemPositions,
    outcomePositionKey,
    makeOutcomePosition,
  );
  const prdCardBounds = useMemo(
    () => (shownPrdCard ? prdCardRect(shownPrdCard, prdContentHeight) : null),
    [shownPrdCard, prdContentHeight],
  );
  // フリーボードの画面のカード（ADR 0046）。続きのキャンバスでは、ほかの物と一緒に選んで AI に頼む。
  const boardImages = useBoardImages({
    roomId,
    images: roomState.images,
    send,
    connected: connectionStatus === "open",
    enabled: roomState.phase.kind === "free" && !roomState.outcomePublished,
  });
  // フリーボードの図形・線・矢印・文字（ADR 0060）。ペンと同じく、ペンを使う設定のときだけ。
  const boardShapes = useBoardShapes({
    shapes: roomState.shapes,
    send,
    connected: connectionStatus === "open",
    enabled: roomState.phase.kind === "free" && !roomState.outcomePublished,
  });
  const shapeBoard = { shapes: boardShapes.shapes, controller: boardShapes };
  const { texts: boardImageTexts, htmlWidths: boardHtmlWidths } =
    useBoardImageTexts({
      roomId,
      images: roomState.images,
    });
  // まとめマップと次に試すことの札が避ける AI のカードの枠。カードの hook は札の選びを受け取るので後で呼び、
  // ここは前の描画の枠を使う（札は物の数が変わったときだけ置き直すので、1 回遅れても動かない）。
  const [graphObstaclesForOutcome, setGraphObstaclesForOutcome] = useState<
    readonly { x: number; y: number; width: number; height: number }[]
  >([]);
  const outcomeObstacles = useMemo(
    () => [
      ...(prdCardBounds ? [prdCardBounds] : []),
      ...boardImages.images,
      ...graphObstaclesForOutcome,
    ],
    [prdCardBounds, boardImages.images, graphObstaclesForOutcome],
  );
  // 元の成果のまとめマップと次に試すことの札。選んでいる札はここで持ち、札を描く hook と選ぶ hook に渡す。
  const [askCards, setAskCards] = useState<ReadonlySet<BoardAskCardKey>>(
    () => new Set(),
  );
  const outcomeSelectRef = useRef<BoardAsk["outcome"] | null>(null);
  const askOutcomeCards = useMemo(
    () =>
      new Set(
        [...askCards].filter(
          (key): key is OutcomeItemKey => key === "map" || key === "nextSteps",
        ),
      ),
    [askCards],
  );
  // 続きのキャンバスから、元の成果の検討の経緯を全面に重ねて開く。
  const [historyOpen, setHistoryOpen] = useState(false);
  const continuationOutcome = useContinuationOutcome({
    originRoomId: continuationOrigin,
    continuation: roomState.continuation,
    positions: heldOutcomePositions.items,
    obstacles: outcomeObstacles,
    disabled: connectionStatus !== "open",
    getZoom: getBoardZoom,
    onMove: (item, x, y) => {
      send({ type: "outcome-item:move", item, x, y });
      heldOutcomePositions.hold(item, x, y);
    },
    selected: askOutcomeCards,
    onSelect: (item, add, keyboard) =>
      outcomeSelectRef.current?.onSelect(item, add, keyboard),
  });
  const historyScenes = continuationOutcome.completed?.scenes;
  // 付箋・画面・PRD とまとめマップ・次に試すことの札を、AI のカードと一緒に選んで頼む。
  const graphSelectionRef = useRef<ContinuationGraph["selection"]>({
    selected: [],
    replace: () => {},
  });
  // 成果の台紙の決定カード（元の成果で決めた課題・問い・アイデア）。ほかの物と一緒に選んで頼める。
  const continuationCardsT = useTranslations("app.canvasContinuation");
  const askDecisions = useMemo(
    () =>
      continuationStack(roomState.continuation).map((card) => ({
        phase: card.phase,
        label: continuationCardsT(`phase${card.phase}`),
        content: card.content,
        rect: {
          x: card.x,
          y: card.y,
          width: card.width,
          height: card.height,
        },
      })),
    [roomState.continuation, continuationCardsT],
  );
  const boardAsk = useBoardAsk({
    enabled: continuationOrigin !== null,
    decisions: askDecisions,
    notes: notes.notes,
    images: boardImages.images,
    imageSelectedIds: boardImages.selectedIds,
    imageTexts: boardImageTexts,
    replaceImages: boardImages.replaceSelection,
    prdRect: prdCardBounds,
    outcomeRects: continuationOutcome.rectOf,
    outcomeTexts: continuationOutcome.texts,
    graph: () => graphSelectionRef.current,
    cards: askCards,
    setCards: setAskCards,
  });
  outcomeSelectRef.current = boardAsk.outcome;
  const outcomeItemRects = continuationOutcome.rects;
  // 成果の物（引き継いだ札と、元の成果から出した物）。下に台紙を敷き、地図の「成果」の区画にする。
  const outcomeGroup = useMemo(
    () => [...continuationAreas, ...outcomeItemRects],
    [continuationAreas, outcomeItemRects],
  );
  const outcomeRim = useMemo(
    () => (continuationOutcome.outcome ? outcomeRimBounds(outcomeGroup) : null),
    [continuationOutcome.outcome, outcomeGroup],
  );
  // 台紙のすぐ下の次の道の札。使い始めた後も 3 つとも残し、場所を変えない。
  const pathTags = useMemo(
    () => (outcomeRim ? nextPathTags(outcomeRim, continuationAreas) : []),
    [outcomeRim, continuationAreas],
  );
  const pathTagRects = useMemo(
    () => pathTags.map((tag) => tag.bounds),
    [pathTags],
  );
  // AI のカードへの線は、台紙の上・道の札の下に描く（線が札の字の上を通らない）。
  const [graphEdgeHost, setGraphEdgeHost] = useState<HTMLElement | null>(null);
  // 元の成果の AI と PRD のカード。
  const continuationGraph = useContinuationGraph({
    originRoomId: continuationOrigin,
    continuation: roomState.continuation,
    positions: heldGraphPositions.items,
    signedIn: sessionKind === "account",
    disabled: connectionStatus !== "open",
    getZoom: getBoardZoom,
    onMove: (cardId, x, y) => {
      send({ type: "graph-card:move", cardId, x, y });
      heldGraphPositions.hold(cardId, x, y);
    },
    others: boardAsk.others,
    onGraphPick: boardAsk.onGraphPick,
    reserved: pathTagRects,
    touch: touchScreens,
    ai: { listening: aiRequests.listening, requests: cardRequests },
    edgeHost: graphEdgeHost,
  });
  graphSelectionRef.current = continuationGraph.selection;
  reloadGraphRef.current = continuationGraph.reload;
  // 数が変わったか、文章のカードが触れる画面案になって背が伸びたとき。
  if (
    graphObstaclesForOutcome.length !== continuationGraph.obstacles.length ||
    continuationGraph.obstacles.some(
      (rect, index) => rect.height !== graphObstaclesForOutcome[index]?.height,
    )
  )
    setGraphObstaclesForOutcome(continuationGraph.obstacles);
  const graphObstacles = continuationGraph.obstacles;
  // 全体を表示と入った直後の表示には、引き継いだ札（とその上の帯）に加えて、元の成果から出した物と PRD の札も入れる。
  const boardFitAreas = useMemo(
    () => [
      ...continuationAreas,
      ...graphObstacles,
      ...outcomeItemRects,
      ...(prdCardBounds ? [prdCardBounds] : []),
    ],
    [continuationAreas, graphObstacles, outcomeItemRects, prdCardBounds],
  );
  // 画面＝モックアップ。成果に足した画面のカードと、盤面に置いた画面の絵。
  const mockupRects = useMemo(
    () => [...continuationGraph.areas.mockup, ...boardImages.images],
    [continuationGraph.areas.mockup, boardImages.images],
  );
  const outcomeSettled = continuationOutcome.settled;
  const outcomeInitialFit = useMemo(() => {
    if (continuationOrigin === null) return undefined;
    if (!outcomeSettled) return null;
    const phoneFit = isPhoneBoard
      ? phoneOutcomeFitBounds(continuationAreas, pathTags)
      : null;
    return phoneFit
      ? [phoneFit]
      : [...continuationAreas, ...outcomeItemRects, ...pathTagRects];
  }, [
    continuationOrigin,
    outcomeSettled,
    continuationAreas,
    outcomeItemRects,
    pathTags,
    pathTagRects,
    isPhoneBoard,
  ]);
  const outcomeBoardOpening = useOutcomeBoardOpening({
    expected: initialPhase.kind === "free",
    // demo は、ルームの中身（snapshot）が届くまで undefined。
    settled:
      roomState.demo !== undefined &&
      (continuationOrigin === null || outcomeSettled),
    interrupted:
      connectionStatus !== "connecting" && connectionStatus !== "open",
  });
  // 1 人で見るデモのスマホ縦では、全体を収めると付箋の文が読めない。2 列に並んだ付箋を幅いっぱいに出す。
  const soloDemoFit = useMemo(
    () =>
      soloDemo &&
      isPhoneBoard &&
      roomState.phase.kind === "step" &&
      roomState.phase.phase !== 3 &&
      boardNotes.length > 0
        ? boardNotes.map(({ x, y, content, fontSize }) => ({
            x,
            // 決定の印と「決定した課題」の札が重ならないよう、上を空ける。
            y: y - SOLO_DEMO_HEADROOM,
            height: getNoteHeight(content, fontSize) + SOLO_DEMO_HEADROOM,
          }))
        : undefined,
    [soloDemo, isPhoneBoard, roomState.phase, boardNotes],
  );
  // 並べる部屋で掴んだ付箋を離したとき。子の付箋は置いた位置を保存せず（並びの場所へ戻る）、
  // 盤面が見せていた並べ替え・つなぎ直しを送る。別の付箋へつなぐ根も、つないだ先の並びに入るので保存しない。
  const mindMapDropContextRef = useRef({
    on: mindMapLayoutOn,
    branches: roomState.branches,
  });
  useLayoutEffect(() => {
    mindMapDropContextRef.current = {
      on: mindMapLayoutOn,
      branches: roomState.branches,
    };
  });
  // 並べる部屋で子の付箋を掴んだら、選んでいるほかの付箋は動かさない（離すと子は並びへ戻り、
  // 一緒に動かした根まで取り消さないため）。
  const multiDragRef = useRef(false);
  const handleNoteDragStart = useCallback(
    (noteId: string, selectedNoteIds?: readonly string[]) => {
      const { on, branches } = mindMapDropContextRef.current;
      const child = on && branches.some((branch) => branch.childId === noteId);
      const targets = child ? [noteId] : selectedNoteIds;
      multiDragRef.current = (targets?.length ?? 1) > 1;
      notes.startNoteDrag(noteId, targets);
    },
    [notes.startNoteDrag],
  );
  const handleNoteDragEnd = useCallback(
    (noteId: string, x: number, y: number) => {
      const drop =
        mindMapDropRef.current?.childId === noteId
          ? mindMapDropRef.current
          : null;
      mindMapDropRef.current = null;
      const { on, branches } = mindMapDropContextRef.current;
      // つなぐ・並べ替えるを先に送り、ほかの人の画面で一度元の場所へ戻らないようにする。
      if (drop) {
        const beforeChildId =
          drop.kind === "reorder" ? drop.beforeChildId : null;
        // 根の反対側へ運んだ・根の左へつないだときだけ向きを送る。
        const side =
          drop.kind === "reorder"
            ? drop.side
            : branches.some((branch) => branch.childId === drop.parentId)
              ? undefined
              : drop.side;
        const sent =
          send({
            type: "branch:connect",
            parentId: drop.parentId,
            childId: drop.childId,
            beforeChildId,
            ...(side ? { side } : {}),
          }) !== false;
        const parentChanged = !branches.some(
          (branch) =>
            branch.childId === drop.childId &&
            branch.parentId === drop.parentId,
        );
        if (sent)
          setPendingBranchMove({
            base: branches,
            messages: [
              ...(parentChanged
                ? [
                    {
                      type: "branch:added" as const,
                      branch: {
                        parentId: drop.parentId,
                        childId: drop.childId,
                      },
                    },
                  ]
                : []),
              ...(side
                ? [
                    {
                      type: "branch:sided" as const,
                      childId: drop.childId,
                      side,
                    },
                  ]
                : []),
              {
                type: "branch:reordered" as const,
                childId: drop.childId,
                beforeChildId,
              },
            ],
          });
        handleBranchToolUsed(drop.kind === "reorder" ? "reorder" : "connect");
      }
      // 子の付箋は置いた位置を保存しない（並びの場所へ戻る）。1 枚だけ掴んで別の付箋へつなぐ根も、
      // つないだ先の並びに入るので保存しない。複数を一緒に動かしたときは、ほかの付箋の移動を残す。
      const placedByLayout =
        on &&
        (branches.some((branch) => branch.childId === noteId) ||
          (drop !== null && !multiDragRef.current));
      if (placedByLayout) notes.cancelNoteDrag(noteId);
      else notes.endNoteDrag(noteId, x, y);
    },
    [notes.cancelNoteDrag, notes.endNoteDrag, send, handleBranchToolUsed],
  );
  const handleNoteDragCancel = useCallback(
    (noteId: string) => {
      mindMapDropRef.current = null;
      notes.cancelNoteDrag(noteId);
    },
    [notes.cancelNoteDrag],
  );
  const boardInteractions = useRoomBoardInteractions({
    freeBoardRoom: roomState.boardMode === "free",
    movePending: notes.movePending || moveHistory.pending,
    // 通常移動は先の保存待ちでも、共有の応答待ちでも入力を保持する。逆操作とは重ねない。
    moveBlocked: moveHistory.pending,
    onPendingMoveInterrupt: notes.cancelNoteDrag,
    getFitInsets: getBoardFitInsets,
    notes: boardNotes,
    // 成果から続けたルームは、入った直後に引き継いだ札が見えるように合わせる。
    extraFitAreas: boardFitAreas,
    // 入った直後は成果の区画（決めた札・まとめマップ・次に試すこと）だけを収める（一区切り）。
    // スマホ縦では全体を収めると読めないので、決めた札の台紙を幅いっぱいに出す。
    initialFitAreas: soloDemoFit ?? outcomeInitialFit,
    initialFitToWidth: isPhoneBoard,
    isDecided: roomState.decision !== null,
    privateNotes: boardPrivateNotes,
    currentUserId,
    draggingNoteId: notes.draggingNoteId,
    phase: roomState.phase,
    // フリーボードで自分が書いた付箋が見えない所に置かれたら、そこへ視点を動かす。
    revealNoteId: freeBoardHold.enabled
      ? freeBoardHold.releasedNoteId
      : (notes.noteCreationReceipt?.noteId ?? null),
    isAdditionalWriting: roomState.isAdditionalWriting,
    ideaMapSizeLevel: roomState.ideaMap.sizeLevel,
    sharing: roomState.sharing,
    ideaMapSizeInitialized: roomState.ideaMap.initialized,
    presenterView: remotePresenterView,
    isFollowingPresenter: isFollowingPresenterView,
    onNoteDragStart: handleNoteDragStart,
    onNoteDragMove: notes.moveNote,
    onNoteDragEnd: handleNoteDragEnd,
    onNoteDragCancel: handleNoteDragCancel,
    onPrivateNotePublish: handlePrivateNotePublish,
    onCursorMove: cursorPresence.updateCursor,
    onCursorLeave: cursorPresence.leaveCanvas,
    onManualPanStart: () => {
      // 発表者自身の視点操作では、フォローする意思を解除しない。
      if (displayPresenterId !== currentUserId) {
        setIsFollowingPresenterView(false);
      }
    },
  });
  // フリーボードで寄せたまとまりが画面の外に出たら、押した人の視点だけを倍率を変えずにそこへ動かす。
  const onRevealBounds = boardInteractions.onRevealBounds;
  useEffect(() => {
    if (!revealGatheredIds) return;
    setRevealGatheredIds(null);
    const gathered = notes.notes.filter((note) =>
      revealGatheredIds.includes(note.id),
    );
    if (gathered.length === 0 || !onRevealBounds) return;
    const left = Math.min(...gathered.map((note) => note.x));
    const top = Math.min(...gathered.map((note) => note.y));
    const right = Math.max(...gathered.map((note) => note.x + NOTE_WIDTH));
    const bottom = Math.max(
      ...gathered.map(
        (note) => note.y + getNoteHeight(note.content, note.fontSize),
      ),
    );
    onRevealBounds({
      x: left,
      y: top,
      width: right - left,
      height: bottom - top,
    });
  }, [revealGatheredIds, notes.notes, onRevealBounds]);
  // AI でグループ分けを押した人の画面だけ、並べた結果の全体が見えるよう合わせる。
  // ほかの人の視点は動かさない（各自が「付箋全体を表示」で合わせられる）。
  const onFitToNotes = boardInteractions.onFitToNotes;
  const fittedAutoGroupingRef = useRef(autoGrouping.appliedCount);
  useEffect(() => {
    if (fittedAutoGroupingRef.current === autoGrouping.appliedCount) return;
    fittedAutoGroupingRef.current = autoGrouping.appliedCount;
    onFitToNotes();
  }, [autoGrouping.appliedCount, onFitToNotes]);

  // フリーボードでは、書いた人の見えている所を添えて送る。サーバーがその中の空いた所に置き、
  // 全員に同じ所で配る（画面の外や書く欄の下に出さない）。
  const { requestAddNote } = notes;
  useFirstNoteAnalytics({
    roomId,
    phase: roomState.phase,
    receipt: notes.noteCreationReceipt,
  });
  const freeBoardPhase = roomState.phase.kind === "free";
  const { boardScrollerRef, camera: boardCamera } = boardInteractions;
  const boardLiveCamera = boardInteractions.liveCamera;
  // フリーボードの画面のカード（ADR 0046）。貼った・落とした・選んだ画面を、見えている所の空きに置く。
  const imageBoardEnabled =
    freeBoardPhase &&
    connectionStatus === "open" &&
    !roomState.outcomePublished;
  const [openImageId, setOpenImageId] = useState<string | null>(null);
  const openImage =
    boardImages.images.find((image) => image.id === openImageId) ?? null;
  // 見ていた画面がほかの人に消されたら、見るのをやめる（後で戻されても勝手に開き直さない）。
  if (openImageId !== null && openImage === null) setOpenImageId(null);
  const { add: addBoardImages } = boardImages;
  // 板の画面を置く・並べるときに避ける物（付箋・ほかの画面・成果から続けたルームの札とその上の帯）。
  const boardImageObstacles = useCallback(
    () => [
      ...notes.notes
        .filter((note) => note.visibility === "shared")
        .map((note) => ({
          x: note.x,
          y: note.y,
          width: NOTE_WIDTH,
          height: getNoteHeight(note.content, note.fontSize),
        })),
      ...boardImages.images,
      ...continuationAreas,
      ...(prdCardBounds ? [prdCardBounds] : []),
      ...measureGraphCards(graphObstacles),
      ...outcomeItemRects,
      // 次の道の札の上に、画面や PRD の札を置かない（札が隠れて押せなくなる）。
      ...pathTagRects,
    ],
    [
      notes.notes,
      boardImages.images,
      continuationAreas,
      prdCardBounds,
      graphObstacles,
      outcomeItemRects,
      pathTagRects,
    ],
  );
  const handleAddPrivateNote = useCallback(
    (content?: string): string | null => {
      const viewport = boardScrollerRef.current;
      if (!freeBoardPhase || !viewport) return requestAddNote(content);
      const rect = viewport.getBoundingClientRect();
      const area = freeBoardPlacementArea({
        size: { width: rect.width, height: rect.height },
        insets: getBoardFitInsets(viewport),
        camera: boardLiveCamera ? boardLiveCamera.get() : boardCamera,
      });
      if (!area) return requestAddNote(content);
      // 成果の盤面では、台紙と次の道の札の上に出さない（札が隠れて押せなくなる）。
      const height = getNoteHeight(content ?? "", NOTE_DEFAULT_FONT_SIZE);
      return requestAddNote(
        content,
        nextPathClearArea(
          area,
          outcomeRim,
          pathTagRects,
          { width: NOTE_WIDTH, height },
          boardImageObstacles(),
        ),
      );
    },
    [
      boardCamera,
      boardLiveCamera,
      boardScrollerRef,
      freeBoardPhase,
      requestAddNote,
      outcomeRim,
      pathTagRects,
      boardImageObstacles,
    ],
  );
  const placeBoardImageSources = useCallback(
    (sources: BoardImageSource[], via: BoardImageVia) => {
      const viewport = boardScrollerRef.current;
      if (!viewport) return;
      const rect = viewport.getBoundingClientRect();
      const area = freeBoardPlacementArea({
        size: { width: rect.width, height: rect.height },
        insets: getBoardFitInsets(viewport),
        camera: boardLiveCamera ? boardLiveCamera.get() : boardCamera,
      });
      if (!area) return;
      const obstacles = boardImageObstacles();
      void addBoardImages(
        sources,
        (sizes) => {
          // 成果で見えている所がいっぱいなら、成果のとなりに置き、貼った本人の画面だけをそこへ寄せる。
          const spot = outcomeImageArea(
            sizes,
            area,
            outcomeRim ? [outcomeRim, ...pathTagRects] : [],
            mockupRects,
            obstacles,
            isPhoneBoard,
          );
          if (spot !== area) onRevealBounds?.(spot, BOARD_AREA_PADDING);
          return spot;
        },
        obstacles,
        via,
      );
    },
    [
      addBoardImages,
      boardCamera,
      boardLiveCamera,
      boardScrollerRef,
      boardImageObstacles,
      isPhoneBoard,
      mockupRects,
      onRevealBounds,
      outcomeRim,
      pathTagRects,
    ],
  );
  const { reject: rejectBoardImage } = boardImages;
  useBoardImageInput({
    enabled: imageBoardEnabled,
    onSources: placeBoardImageSources,
    onRejected: (via) => rejectBoardImage(via, "format"),
    onFigma: () => rejectBoardImage("paste", "figma"),
  });
  // 引きずっている間は、選んだ画面の操作の列を隠す（付箋と同じ）。
  const [boardImageDragging, setBoardImageDragging] = useState(false);
  const selectedBoardImages = boardImages.images.filter((image) =>
    boardImages.selectedIds.has(image.id),
  );
  // 投資の結果（ADR 0049）。次の発表を始めるまで、右上と画面の札から見返せる。
  const investmentResult = freePresentation.investment.result;
  const shownInvestmentResult = freeBoardPhase ? investmentResult : null;
  const imageInvestmentTotals = useMemo(
    () => investmentTotalsByImage(shownInvestmentResult),
    [shownInvestmentResult],
  );
  const investCase = freeBoardPhase ? freePresentation.investCase : null;
  const investCaseMember = investCase
    ? roomState.members.find(
        (member) => member.userId === investCase.presenter.userId,
      )
    : undefined;
  // 続きのキャンバスの PRD の札（ADR 0052）。中身は元の成果の PRD で、ここは位置だけを持つ。
  const prdOrigin = freeBoardPhase
    ? (roomState.continuation?.originRoomId ?? null)
    : null;
  const prdCard = shownPrdCard;
  usePreloadContinuationPrd(prdOrigin !== null && !prdCard);
  const stitchAiPending = aiRequests.pending("stitch-prompt") !== null;
  // PRD の開き方。盤面の札・横の欄・全画面のどれか（同じ文書）。
  const [prdView, setPrdView] = useState<PrdView>("board");
  const [prdSideHost, setPrdSideHost] = useState<HTMLDivElement | null>(null);
  // 画面の指示の欄を開いたら、横の PRD は盤面の札へ戻す。
  useEffect(() => {
    if (stitchPrompt.open)
      setPrdView((view) => (view === "side" ? "board" : view));
  }, [stitchPrompt.open]);
  const prdRevealPending = useRef(false);
  const revealWorldCenter = boardInteractions.revealWorldCenter;
  // 札へ寄るときは札の頭へ寄る。縦に長い札を丸ごと入れると、文字が読めない倍率まで引いてしまう。
  // スマホ縦は札を全画面で開いて読むので、盤面では丸ごと入れる。
  const prdCardHead = useMemo(
    () =>
      prdCardBounds ? prdCardRevealRect(prdCardBounds, !isPhoneBoard) : null,
    [prdCardBounds, isPhoneBoard],
  );
  const revealPrdCard = useCallback(
    (head: PrdCardRect) =>
      revealWorldCenter?.({
        x: head.x + head.width / 2,
        y: head.y + head.height / 2,
      }),
    [revealWorldCenter],
  );
  const fitPrdBounds = boardInteractions.onFitBounds;
  // 横に開いたら、欄の左に成果と道の札が収まるように寄せる（決めた事を見ながら書く）。
  const [outcomeFitAfterSide, setOutcomeFitAfterSide] =
    useState<CanvasBounds | null>(null);
  useEffect(() => {
    if (!outcomeFitAfterSide || prdView !== "side" || !prdSideHost) return;
    // 地図と書く欄が欄の左へ寄り終えてから、残った所に合わせる。
    const timer = window.setTimeout(() => {
      const viewport = boardScrollerRef.current?.getBoundingClientRect();
      const map = boardScrollerRef.current
        ?.closest('[data-testid="room-board-view-root"]')
        ?.querySelector('[data-testid="board-map-hud"]')
        ?.getBoundingClientRect();
      fitPrdBounds?.(outcomeFitAfterSide, {
        smooth: true,
        clearOf:
          viewport && map
            ? {
                x: map.x - viewport.x,
                y: map.y - viewport.y,
                width: map.width,
                height: map.height,
              }
            : undefined,
      });
      setOutcomeFitAfterSide(null);
    }, PRD_SIDE_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [
    outcomeFitAfterSide,
    prdView,
    prdSideHost,
    fitPrdBounds,
    boardScrollerRef,
  ]);
  const changePrdView = useCallback(
    (next: PrdView) => {
      // 右の欄は 1 つなので、横に並べるときは画面の指示の欄を閉じる。
      if (next === "side") {
        stitchPrompt.setOpen(false);
        setOutcomeFitAfterSide(
          prdSideAvailable && outcomeRim
            ? unionBounds([outcomeRim, ...pathTagRects])
            : null,
        );
      }
      // 盤面で開くときは、札の頭が読める倍率（100% まで）で札の所へ寄る。盤面全体を小さく見ていても読める。
      // スマホは全画面を閉じるだけなので、押す前に見ていた所を動かさない（地図も無く、戻る道が無い）。
      if (next === "board" && prdCardHead && !isPhoneBoard) {
        if (fitPrdBounds) fitPrdBounds(prdCardHead, { smooth: true });
        else revealPrdCard(prdCardHead);
      }
      setPrdView(next);
    },
    [
      stitchPrompt.setOpen,
      prdCardHead,
      isPhoneBoard,
      revealPrdCard,
      fitPrdBounds,
      prdSideAvailable,
      outcomeRim,
      pathTagRects,
    ],
  );
  // 置いた札（または、ほかの人が先に置いていた札）が届いたら、札の頭が丸ごと見える所へ寄る。
  // 区画へ寄る途中の倍率のまま中央へ動かすと、札が画面の端で切れる。
  useEffect(() => {
    if (!prdCardHead || !prdRevealPending.current) return;
    prdRevealPending.current = false;
    if (fitPrdBounds) fitPrdBounds(prdCardHead, { smooth: true });
    else revealPrdCard(prdCardHead);
  }, [prdCardHead, revealPrdCard, fitPrdBounds]);
  // 続きのキャンバスの右下の地図。区画は中の物の広がりから決め、物が動けば付いていく。
  const boardMapAreas = useMemo(
    () =>
      boardAreas({
        outcome: [...outcomeGroup, ...pathTagRects],
        mockup: mockupRects,
        ai: continuationGraph.areas.ai,
        prd: prdCardBounds ? [prdCardBounds] : [],
      }),
    [
      outcomeGroup,
      pathTagRects,
      mockupRects,
      continuationGraph.areas.ai,
      prdCardBounds,
    ],
  );
  const prdArea = boardMapAreas.find((area) => area.key === "prd")?.bounds;
  // 札は成果の台紙にも重ねない（台紙の「成果」のつまみの操作が隠れて押せなくなる）。
  const placePrdCard = useCallback(
    (areas: readonly CanvasBounds[]) => {
      const spot = prdCardSpot(areas, [
        ...boardImageObstacles(),
        ...(outcomeRim ? [outcomeRim] : []),
      ]);
      if (!spot) return;
      prdRevealPending.current = !isPhoneBoard;
      send({
        type: "prd-card:place",
        x: Math.round(spot.x),
        y: Math.round(spot.y),
      });
    },
    [boardImageObstacles, outcomeRim, isPhoneBoard, send],
  );
  const pressPrdTool = useCallback(() => {
    // スマホ縦は盤面の札が小さいので、そのまま全画面で開く。盤面は動かさず、閉じたら押す前の見え方に戻る。
    if (isPhoneBoard) setPrdView("full");
    if (prdCardHead) {
      if (!isPhoneBoard) revealPrdCard(prdCardHead);
      return;
    }
    const viewport = boardScrollerRef.current;
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    const area = freeBoardPlacementArea({
      size: { width: rect.width, height: rect.height },
      insets: getBoardFitInsets(viewport),
      camera: boardLiveCamera ? boardLiveCamera.get() : boardCamera,
    });
    if (!area) return;
    // 見えている所に空きがあればそこ、無ければ道の札から置くときと同じ企画書の区画に置く。
    placePrdCard(prdArea ? [area, prdArea] : [area]);
  }, [
    isPhoneBoard,
    prdCardHead,
    revealPrdCard,
    boardScrollerRef,
    boardLiveCamera,
    boardCamera,
    placePrdCard,
    prdArea,
  ]);
  const prdMaterials = useCallback(
    () =>
      boardMaterialsFromRoom(
        boardImages.images,
        boardImageTexts,
        investmentResult,
      ),
    [boardImages.images, boardImageTexts, investmentResult],
  );
  const [exportOpen, setExportOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  // カレンダーの予定から成果へ戻ってきたら（成果の URL の印をこのタブが預かる）、次の一歩の欄を開いて迎える。
  const [checkInReturned, setCheckInReturned] = useState(false);
  const toolsAvailable = Boolean(
    continuationOrigin && continuationOutcome.outcome,
  );
  useEffect(() => {
    if (!continuationOrigin || !toolsAvailable) return;
    if (!consumeCheckInReturn(continuationOrigin)) return;
    setCheckInReturned(true);
    setToolsOpen(true);
  }, [continuationOrigin, toolsAvailable]);
  const [breakOpen, setBreakOpen] = useState(false);
  const breakShownRef = useRef(false);
  const { seen: breakSeen, markSeen: markBreakSeen } = outcomeBreak;
  const breakConnected = connectionStatus === "open";
  // 成果の盤面に寄った後に出す（決定の直後には出さない）。出したら本人の分として覚えてもらう。
  // 切れていて送れなかったら、閉じた後でもつながり直したときに送り直す（出し直しはしない）。
  useEffect(() => {
    if (
      breakSeen !== false ||
      !breakConnected ||
      !outcomeSettled ||
      !continuationOutcome.outcome ||
      roomState.phase.kind !== "free"
    )
      return;
    if (!breakShownRef.current) {
      breakShownRef.current = true;
      setBreakOpen(true);
    }
    markBreakSeen();
  }, [
    breakSeen,
    breakConnected,
    outcomeSettled,
    continuationOutcome.outcome,
    roomState.phase.kind,
    markBreakSeen,
  ]);
  // 「一区切り！」が見えているか。次の一歩と検証の道具（チェックインの戻りなど）を開いている間は重ねず、閉じてから出す。
  const breakVisible =
    breakOpen && !toolsOpen && continuationOutcome.outcome !== null;
  const trailGathered = useTrailGather({
    expected:
      breakSeen === false &&
      breakConnected &&
      !toolsOpen &&
      continuationOrigin !== null &&
      (!outcomeSettled || continuationOutcome.outcome !== null) &&
      roomState.phase.kind === "free",
    open: breakVisible,
  });
  // 地図で空いた区画へ移ったら、その区画で最初にすることを出す。物が置かれたら消える。
  const [visitedEmptyArea, setVisitedEmptyArea] =
    useState<BoardStartArea | null>(null);
  const emptyAreaToStart = visitedEmptyArea
    ? boardMapAreas.find((area) => area.key === visitedEmptyArea && area.empty)
    : undefined;
  const boardNoteList = notes.notes;
  const boardMapItems = useMemo(
    () => [
      ...boardNoteList
        .filter((note) => note.visibility === "shared")
        .map((note) => ({
          x: note.x,
          y: note.y,
          width: NOTE_WIDTH,
          height: getNoteHeight(note.content, note.fontSize),
        })),
      ...boardImages.images,
    ],
    [boardNoteList, boardImages.images],
  );
  const getBoardViewportSize = useCallback(() => {
    const viewport = boardScrollerRef.current;
    if (!viewport) return null;
    const rect = viewport.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  }, [boardScrollerRef]);
  const fitBoardBounds = boardInteractions.onFitBounds;
  // 画面の指示の欄を開いてから寄せる区画。欄の幅を差し引いて、区画を欄に隠さない。
  const [areaFitAfterPanel, setAreaFitAfterPanel] =
    useState<CanvasBounds | null>(null);
  useEffect(() => {
    if (!areaFitAfterPanel) return;
    // 欄を開けなかったとき（使えない部屋など）は、欄を待たずにそのまま寄せる。
    if (!stitchPrompt.open) {
      fitBoardBounds?.(areaFitAfterPanel, { smooth: true });
      setAreaFitAfterPanel(null);
      return;
    }
    const frame = requestAnimationFrame(() => {
      fitBoardBounds?.(areaFitAfterPanel, { smooth: true });
      setAreaFitAfterPanel(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [areaFitAfterPanel, stitchPrompt.open, fitBoardBounds]);
  const centerBoardOn = boardInteractions.onCenterOn;
  // 周りの欄を避けて合わせられない狭さなら、左下のボタンと同じく欄を無視して合わせ直す。
  const fitAllFromMap = () => {
    setVisitedEmptyArea(null);
    if (onFitToNotes(undefined, { smooth: true }) === false)
      onFitToNotes({ top: 0, right: 0, bottom: 0, left: 0 }, { smooth: true });
  };
  // 展示のデモの成果から続けたルームでは、外の AI へ移らず、用意した見本をその場に置く。
  const demoTheme = roomState.continuation?.demoTheme;
  const [demoMockupsPlacing, setDemoMockupsPlacing] = useState(false);
  const startMockup = (bounds: CanvasBounds | undefined) => {
    if (!demoTheme || !bounds) {
      stitchPrompt.setOpen(true);
      return;
    }
    if (demoMockupsPlacing || mockupRects.length > 0) return;
    setDemoMockupsPlacing(true);
    void loadDemoMockups(demoTheme)
      .then((sources) =>
        addBoardImages(
          sources,
          bounds,
          boardImageObstacles(),
          "pick",
          DEMO_MOCKUP_IDS,
        ),
      )
      .catch(() => boardImages.showNotice("failed"))
      .finally(() => setDemoMockupsPlacing(false));
  };
  // 次の道の札。持って帰るは保存・共有を開き、ほかはその区画へ移って最初にすることを始める。
  const selectNextPath = (key: NextPathKey) => {
    if (key === "take") {
      setExportOpen(true);
      return;
    }
    const area = boardMapAreas.find((item) => item.key === key);
    setVisitedEmptyArea(null);
    if (key === "mockup") {
      // 依頼文は決めた事を見ながら書くので、欄の横に成果と道の札を残す。展示のデモだけは、絵を置く所へ移る。
      // スマホは欄が下から重なるだけなので盤面を動かさない（閉じたら押す前の見え方に戻る）。
      const beside = demoTheme
        ? area?.bounds
        : unionBounds([...(outcomeRim ? [outcomeRim] : []), ...pathTagRects]);
      if (beside && (demoTheme || !isPhoneBoard)) setAreaFitAfterPanel(beside);
      startMockup(area?.bounds);
      return;
    }
    // 別の道へ進んだら、画面案の依頼文の欄は閉じる（書きかけは下書きに残る）。
    stitchPrompt.setOpen(false);
    if (area && !isPhoneBoard) fitBoardBounds?.(area.bounds, { smooth: true });
    if (prdCard || !area) {
      pressPrdTool();
      return;
    }
    // スマホ縦は盤面の札が小さいので、道具から置くときと同じく全画面で開く。
    if (isPhoneBoard) setPrdView("full");
    // 移る先の空いた PRD の区画に、付箋・画面と重ならないように置く（見えている所が動き終わるのを待たない）。
    placePrdCard([area.bounds]);
  };
  const boardMap =
    continuationOrigin !== null ? (
      <BoardMinimap
        areas={boardMapAreas}
        items={boardMapItems}
        camera={boardCamera}
        liveCamera={boardLiveCamera}
        getViewportSize={getBoardViewportSize}
        onAreaSelect={(area) => {
          fitBoardBounds?.(area.bounds, { smooth: true });
          setVisitedEmptyArea(
            area.empty && area.key !== "outcome" ? area.key : null,
          );
        }}
        onCenter={(point) => centerBoardOn?.(point)}
        onZoomIn={boardInteractions.onZoomIn}
        onZoomOut={boardInteractions.onZoomOut}
        onResetZoom={boardInteractions.onResetZoom}
        onFitAll={fitAllFromMap}
        onSearchOpen={() => setNoteSearchOpen(true)}
      />
    ) : undefined;
  const imageBoard = freeBoardPhase
    ? {
        layer: (
          <>
            {outcomeRim ? (
              <>
                <OutcomeRim
                  bounds={outcomeRim}
                  onOpenExport={() => setExportOpen(true)}
                  onOpenTools={
                    continuationOrigin ? () => setToolsOpen(true) : undefined
                  }
                  copyMarkdown={continuationOutcome.texts.map ?? undefined}
                  onOpenHistory={
                    outcomeHistory ? () => setHistoryOpen(true) : undefined
                  }
                />
                <div ref={setGraphEdgeHost} />
                <NextPathTags
                  tags={pathTags}
                  disabled={connectionStatus !== "open"}
                  onSelect={selectNextPath}
                />
              </>
            ) : null}
            {emptyAreaToStart && emptyAreaToStart.key !== "outcome" ? (
              <BoardAreaStart
                area={emptyAreaToStart.key}
                bounds={emptyAreaToStart.bounds}
                disabled={connectionStatus !== "open"}
                onStart={() => {
                  const { key, bounds } = emptyAreaToStart;
                  setVisitedEmptyArea(null);
                  if (key === "mockup") startMockup(bounds);
                  else if (key === "prd") pressPrdTool();
                  else
                    continuationGraph.askFromRoot({
                      x: bounds.x + BOARD_AREA_PADDING,
                      y: bounds.y + BOARD_AREA_PADDING,
                    });
                }}
              />
            ) : null}
            {prdOrigin && prdCard ? (
              <ContinuationPrd
                key={prdOrigin}
                originRoomId={prdOrigin}
                card={prdCard}
                sample={demoPrdOf(demoTheme)}
                // 横に並べられない幅になったら、横で開いていた PRD は全画面で開く。
                view={
                  prdView === "side" && !prdSideAvailable ? "full" : prdView
                }
                onViewChange={changePrdView}
                // 横の欄を閉じても、見ている所は動かさない。
                onCloseSide={() => setPrdView("board")}
                // 文字が小さすぎる拡大率・スマホ縦では、札は読むだけにして開き方を選んでもらう。
                inlineEditable={
                  !isPhoneBoard &&
                  prdInlineReadable(boardCamera.zoom, prdCard.width)
                }
                sideHost={prdSideHost}
                sideAvailable={prdSideAvailable}
                disabled={connectionStatus !== "open"}
                getZoom={() =>
                  (boardLiveCamera ? boardLiveCamera.get() : boardCamera).zoom
                }
                zoom={boardCamera.zoom}
                onMove={(x, y) => {
                  send({ type: "prd-card:move", x, y });
                  // つながっていない間は送れないので、動いたように見せない。
                  if (connectionStatus === "open")
                    heldPrdCard.hold([[PRD_CARD_KEY, { ...prdCard, x, y }]]);
                }}
                // スマホ縦は札を全画面で開いて読むので、盤面を指で動かす邪魔になる角のつまみは出さない。
                onResize={
                  isPhoneBoard
                    ? undefined
                    : (x, y, width) => {
                        send({ type: "prd-card:resize", x, y, width });
                        if (connectionStatus === "open")
                          heldPrdCard.hold([[PRD_CARD_KEY, { x, y, width }]]);
                      }
                }
                onHeightChange={setPrdContentHeight}
                selected={boardAsk.prd.selected}
                onSelect={boardAsk.prd.onSelect}
                materials={prdMaterials}
                ai={
                  aiRequests.available
                    ? {
                        listening: aiRequests.listening,
                        pending: (section) =>
                          aiRequests.pending("prd-section", section),
                        ask: (section) =>
                          aiRequests.ask({
                            kind: "prd-section",
                            section,
                            message: tAiAssist("prdMessage"),
                          }),
                        cancel: aiRequests.cancel,
                        answered: prdAnswered,
                      }
                    : undefined
                }
              />
            ) : null}
            {continuationOutcome.layer}
            {continuationGraph.layer}
            <BoardImageLayer
              images={boardImages.images}
              srcOf={(imageId) => `/api/rooms/${roomId}/images/${imageId}`}
              codeTexts={boardImageTexts}
              htmlWidths={boardHtmlWidths}
              selectedIds={boardImages.selectedIds}
              disabled={!imageBoardEnabled}
              getZoom={() =>
                (boardLiveCamera ? boardLiveCamera.get() : boardCamera).zoom
              }
              onSelect={(imageId, additive) => {
                boardImages.select(imageId, additive);
                boardAsk.onImagePick(additive);
              }}
              keepSelectionOnModifier={continuationOrigin !== null}
              onMove={boardImages.move}
              onDelete={boardImages.removeSelected}
              onOpen={setOpenImageId}
              onClearSelection={boardImages.clearSelection}
              onDraggingChange={setBoardImageDragging}
              investmentTotals={imageInvestmentTotals}
            />
          </>
        ),
        actions: (() => {
          const imageActions =
            selectedBoardImages.length > 0 && !boardImageDragging ? (
              <BoardImageActions
                count={selectedBoardImages.length}
                canArrange={boardImages.canArrange}
                disabled={!imageBoardEnabled}
                onArrange={() => boardImages.arrange(boardImageObstacles())}
                onOpen={() => {
                  const only = selectedBoardImages[0];
                  if (only) setOpenImageId(only.id);
                }}
                onDelete={() => boardImages.removeSelected()}
              />
            ) : null;
          // 続きのキャンバスでは、選んだ物すべての頼む欄を下の決まった場所に出す（画面を選んでいれば、画面の操作を上に並べる）。
          const ask = continuationGraph.actions;
          if (ask)
            return {
              boxes: ask.boxes,
              placed: ask.placed,
              placement: "ask" as const,
              node: imageActions ? (
                // 画面の操作を押しても、カードや札の選びを外さない。
                <div
                  data-graph-keep=""
                  data-board-ask=""
                  className="flex w-full flex-col items-center gap-2"
                >
                  {imageActions}
                  {ask.node}
                </div>
              ) : (
                ask.node
              ),
            };
          if (!imageActions) return null;
          return {
            // 「画面 n」の札も含めた枠にし、操作の列が札を隠さないようにする。
            boxes: selectedBoardImages.map((image) => ({
              x: image.x,
              y: image.y - BOARD_IMAGE_LABEL_SPACE,
              width: image.width,
              height: image.height + BOARD_IMAGE_LABEL_SPACE,
            })),
            placed: [],
            node: imageActions,
          };
        })(),
        tool: (buttonClassName: string, side: "top" | "right") => (
          <BoardImageTool
            buttonClassName={buttonClassName}
            side={side}
            pending={boardImages.pending}
            notice={boardImages.notice}
            disabled={!imageBoardEnabled}
            onFiles={(files) => {
              void boardImageSourcesFromFiles(files).then(
                ({ sources, rejected }) => {
                  if (sources.length > 0)
                    placeBoardImageSources(sources, "pick");
                  if (rejected) rejectBoardImage("pick", "format");
                },
              );
            }}
            onDismissNotice={boardImages.dismissNotice}
          />
        ),
      }
    : undefined;
  // 付箋の移動・消した付箋・画面・図形の操作のうち、次に戻る操作の時刻で比べ、新しいほうを先に戻す。
  const noteUndoAt = Math.max(
    moveHistory.undoEntryAt ?? Number.NEGATIVE_INFINITY,
    deleteUndo.latestAt ?? Number.NEGATIVE_INFINITY,
  );
  const imageUndoFirst = boardImageUndoFirst({
    imageAt: boardImages.undoAt,
    noteAt: Number.isFinite(noteUndoAt) ? noteUndoAt : null,
  });
  // マインドマップの枝・本文の操作がいちばん新しければ、それを先に戻す。
  const mindMapUndoFirst =
    mindMapHistory.undoAt !== null &&
    mindMapHistory.undoAt >
      Math.max(noteUndoAt, boardImages.undoAt ?? Number.NEGATIVE_INFINITY);
  // 図形・文字の操作がいちばん新しければ、それを先に戻す。やり直しは、図形を戻した後にほかを戻して
  // いなければ（ほかにやり直せるものが無いときも）図形を先にやり直す。
  const latestOtherUndoAt = Math.max(
    noteUndoAt,
    boardImages.undoAt ?? Number.NEGATIVE_INFINITY,
    mindMapHistory.undoAt ?? Number.NEGATIVE_INFINITY,
  );
  const shapeUndoFirst =
    boardShapes.undoAt !== null && boardShapes.undoAt > latestOtherUndoAt;
  // マインドマップの部屋では、戻した順を新しいほうからやり直す。戻した後に板を変えたら、やり直さない。
  const redoSource = undoSources.at(-1);
  const popUndoSource = () => setUndoSources((current) => current.slice(0, -1));
  const historyRedo = !mindMapLayoutOn
    ? { state: moveHistory.redoState, run: moveHistory.redo, names: {} }
    : redoSource === "map" && mindMapHistory.canRedo
      ? {
          state: {
            label: mindMapMessages("redo"),
            reason: null,
            disabled: mindMapHistory.pending,
          },
          run: () => {
            if (mindMapHistory.redo() !== "none") popUndoSource();
          },
          names: {
            redoName: mindMapMessages("redoName"),
            redoDescription: mindMapMessages("redo"),
          },
        }
      : redoSource === "other"
        ? {
            state: moveHistory.redoState,
            run: () => {
              popUndoSource();
              replayingOther(moveHistory.redo);
            },
            names: {},
          }
        : {
            state: { ...moveHistory.redoState, reason: null, disabled: true },
            run: () => {},
            names: {},
          };
  // 元に戻したら、どちらを戻したかを控える（マインドマップの部屋だけ）。図形・文字のやり直しと
  // どちらを先にやり直すかに使うので、戻した時刻も控える。
  const undoFrom = (source: "map" | "other", run: () => unknown) => () => {
    undoOrderRef.current = [...undoOrderRef.current, "other"];
    const result = source === "map" ? run() : replayingOther(run);
    if (source === "map" && result !== "sent") return;
    if (mindMapLayoutOn) setUndoSources((current) => [...current, source]);
  };
  // 図形・文字の操作が次に戻る・やり直す操作なら、元に戻す・やり直すをそれに差し替える。
  const withShapeHistory = (
    base: MoveHistoryControlsProps,
  ): MoveHistoryControlsProps => {
    const redoSide = pickRedo({
      sources: undoOrderRef.current,
      shapeRedoAt: boardShapes.redoAt,
      latestOtherUndoAt,
      otherCanRedo: !base.redo.disabled,
    });
    const shapeRedoFirst = redoSide === "shape";
    // やり直したら、戻した順の控えの最後を除く。
    const popUndoOrder = () => {
      undoOrderRef.current = undoOrderRef.current.slice(0, -1);
    };
    return {
      ...base,
      onRedo: () => {
        popUndoOrder();
        base.onRedo();
      },
      ...(shapeUndoFirst
        ? {
            undo: {
              label: shapeMessages("undo"),
              reason: null,
              disabled: false,
            },
            onUndo: () => {
              undoOrderRef.current = [...undoOrderRef.current, "shape"];
              boardShapes.undo();
            },
            undoName: notifications("undo"),
            undoDescription: shapeMessages("undo"),
          }
        : {}),
      ...(shapeRedoFirst
        ? {
            redo: {
              label: shapeMessages("redo"),
              reason: null,
              disabled: false,
            },
            onRedo: () => {
              popUndoOrder();
              boardShapes.redo();
            },
            redoName: shapeMessages("redoName"),
            redoDescription: shapeMessages("redo"),
          }
        : {}),
      pending: shapeUndoFirst ? false : base.pending,
    };
  };

  // マインドマップで作った部屋は、フリーボードが始まった板が空なら、テーマの付箋を見えている所に置く。
  // 作った本人のタブが 1 回だけ置き、届いたら選んで枝の欄を開く（ほかの人の板は付箋が増えるだけ）。
  // 置けなかったとき（送れない・断られた）は置き直さない。手で書ける。
  // 開始待ちで流れに沿う進め方へ変えて始めた部屋では、控えを捨てる（後でフリーボードに戻しても置かない）。
  const flowStarted = roomState.phase.kind === "step" && roomName.loaded;
  useEffect(() => {
    if (flowStarted) takePendingMindMapCenter(roomId);
  }, [flowStarted, roomId]);
  const freeBoardStarted =
    roomState.phase.kind === "free" &&
    connectionStatus === "open" &&
    roomName.loaded;
  const sharedNoteCount = notes.notes.filter(
    (note) => note.visibility === "shared",
  ).length;
  const mindMapFallbackName = mindMapMessages("center");
  useEffect(() => {
    if (!freeBoardStarted || !takePendingMindMapCenter(roomId)) return;
    if (sharedNoteCount > 0) return;
    // ふつうの付箋と同じく見えている所を添えて送る（スマホでも画面の中に置く）。書く欄の上の
    // 手元には置かず、すぐ板に出す（選んで枝の欄を開くため）。
    const viewport = boardScrollerRef.current;
    const rect = viewport?.getBoundingClientRect();
    const area =
      viewport && rect
        ? freeBoardPlacementArea({
            size: { width: rect.width, height: rect.height },
            insets: getBoardFitInsets(viewport),
            camera: boardLiveCamera ? boardLiveCamera.get() : boardCamera,
          })
        : null;
    const operationId = crypto.randomUUID();
    // 自分で書いた付箋ではないので、元に戻すの履歴に入れない（最初の Ctrl/⌘+Z でテーマが消えないように）。
    if (
      sendRaw({
        type: "note:create",
        content: roomName.name ?? mindMapFallbackName,
        operationId,
        ...(area ? { placementArea: area } : {}),
      }) !== false
    )
      mindMapCenterOperationRef.current = operationId;
  }, [
    boardCamera,
    boardLiveCamera,
    boardScrollerRef,
    freeBoardStarted,
    roomId,
    roomName.name,
    mindMapFallbackName,
    sendRaw,
    sharedNoteCount,
  ]);
  // 表示中のカメラがあれば、それを購読して送る（camera の描き直しを待たない）。
  const presenterCamera =
    boardInteractions.liveCamera ?? boardInteractions.camera;
  // だれかが入り直すと、その人は snapshot で視点を失う。動かすのを待たずに送り直す。
  const connectedUserKey = roomState.progress.connectedUserIds.join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: つながっている人が変わったら視点を送り直す
  useEffect(() => {
    if (
      !isCurrentUserPresenter ||
      connectionStatus !== "open" ||
      !shouldFollowPresenterView ||
      noteSearchActive ||
      isIdeaMapViewportStep(roomState.phase) ||
      !roomState.members.some((member) => member.userId === currentUserId)
    ) {
      return;
    }

    const viewport = boardInteractions.boardScrollerRef.current;
    if (!viewport) return;

    let frameId: number | null = null;
    let observer: ResizeObserver | null = null;
    let disposed = false;
    let publishedSize: { width: number; height: number } | null = null;

    const publishView = (): void => {
      if (disposed || noteSearchActiveRef.current) return;

      const rect = viewport.getBoundingClientRect();

      // 表示領域がまだレイアウトされていない場合は、
      // サイズが決まったあとで再試行する。
      if (rect.width <= 0 || rect.height <= 0) return;

      // 同じ大きさのままの通知では、同じ視点を送り直さない。
      if (
        publishedSize?.width === rect.width &&
        publishedSize.height === rect.height
      )
        return;
      publishedSize = { width: rect.width, height: rect.height };

      const insets = getBoardFitInsets(viewport);

      const centerScreen = {
        x: (insets.left + rect.width - insets.right) / 2,
        y: (insets.top + rect.height - insets.bottom) / 2,
      };

      const camera =
        "get" in presenterCamera ? presenterCamera.get() : presenterCamera;
      const center = screenToWorld(centerScreen, camera);

      presenterViewPresence.updateView({
        coordinateSpace: "canvas",
        centerX: clampCanvasCoordinate(center.x),
        centerY: clampCanvasCoordinate(center.y),
        zoom: camera.zoom,
      });
    };

    // 発表者の切り替え直後ではなく、レイアウトが反映された
    // 次のフレームで表示領域を測定する。
    frameId = window.requestAnimationFrame(() => {
      frameId = null;
      publishView();

      // サイズが未確定なら確定したとき、画面を回す・窓を広げるなどで
      // 大きさが変わったときも、スクロールを待たずに視点を送り直す。
      observer = new ResizeObserver(publishView);
      observer.observe(viewport);
    });
    // パン・ズームの途中も、画面に出している視点をそのまま送る。
    const unsubscribeCamera = (
      "subscribe" in presenterCamera ? presenterCamera : undefined
    )?.subscribe(() => {
      publishedSize = null;
      publishView();
    });

    return () => {
      disposed = true;
      unsubscribeCamera?.();

      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }

      observer?.disconnect();
      observer = null;
    };
  }, [
    isCurrentUserPresenter,
    connectionStatus,
    shouldFollowPresenterView,
    connectedUserKey,
    noteSearchActive,
    roomState.phase,
    roomState.members,
    currentUserId,
    presenterCamera,
    boardInteractions.boardScrollerRef,
    presenterViewPresence.updateView,
  ]);

  useEffect(() => {
    if (connectionStatus === "open") return;
    drafts.setConnected(false);
    if (
      connectionStatus === "auth-required" ||
      connectionStatus === "unavailable"
    )
      drafts.recoverDisconnected();
    // 接続し直せる切断では、離し終えた移動を再接続の後に送る。
    if (connectionStatus === "closed" || connectionStatus === "reconnecting")
      notes.suspendNoteDrag();
    else notes.cancelNoteDrag();
    notes.clearPeerMoves();
    moveHistory.clear();
    boardInteractions.cancelCurrentNoteDrag(true);
  }, [
    boardInteractions.cancelCurrentNoteDrag,
    connectionStatus,
    notes.cancelNoteDrag,
    notes.suspendNoteDrag,
    notes.clearPeerMoves,
    moveHistory.clear,
    drafts.setConnected,
    drafts.recoverDisconnected,
  ]);

  const board = (
    <RoomSharingReactions
      phase={roomState.phase}
      phaseRevision={roomState.phaseRevision}
      connectionStatus={connectionStatus}
      blocked={isLeaving || isNextPhasePending || roomState.outcomePublished}
      send={send}
      messageRef={sharingReactionMessageRef}
    >
      <StepGuideAutoOpenContext
        value={demo === undefined ? "wait" : demo ? "skip" : "open"}
      >
        <DemoBoardFrame
          boardRef={demoBoardRef}
          leadsNext={demoLeadsNext}
          autoHoldVote={soloDemo && showsDemoBar}
          writingSamples={demoSamplesWriting}
          onTouch={demoTurn.touch}
          className={`flex h-full min-h-0 flex-col ${showsDemoBar ? (demo?.isFacilitator ? "max-[639px]:[--demo-bar-height:85px]" : "max-[639px]:[--demo-bar-height:65px]") : ""}`}
        >
          {demo && showsDemoBar ? (
            <DemoBar
              action={fillsDemo ? "next" : demoAction}
              disabled={demoActionDisabled || fillsDemo}
              onAction={handleDemoAction}
              quiet={demoTurn.ownTurn}
              inviteUrl={
                demo.isFacilitator && !soloDemo
                  ? withDemoLinkMark(inviteUrl)
                  : undefined
              }
            />
          ) : null}
          {demoTheme ? soloDemo ? <SoloDemoTryBar /> : <DemoAgainBar /> : null}
          <div className="min-h-0 flex-1" data-trail-gathered={trailGathered}>
            <RoomBoardView
              outcomeFollowThrough={
                roomState.outcomePublished ? (
                  <OutcomeFollowThrough
                    key={`follow-through-${roomId}`}
                    roomId={roomId}
                    onStepsChange={setOutcomeNextSteps}
                  />
                ) : undefined
              }
              outcomeNextSteps={outcomeNextSteps}
              outcomeMockup={
                roomState.outcomePublished ? (
                  <OutcomeMockup
                    key={`mockup-${roomId}`}
                    roomId={roomId}
                    handoff={aiFeatures}
                  />
                ) : undefined
              }
              outcomeReflection={
                roomState.outcomePublished && aiFeatures ? (
                  <OutcomeReflection
                    key={`reflection-${roomId}`}
                    roomId={roomId}
                  />
                ) : undefined
              }
              isPrivateNotesHandoffPending={isPrivateNotesHandoffPending}
              sharingReactionDisplay={<RoomSharingReactionDisplay />}
              reactionControls={renderSharingReactionControls}
              reactionChoices={renderSharingReactionChoices}
              loginReturnHref={`/rooms/${roomId}`}
              boardImages={imageBoard}
              freePresentation={
                freeBoardPhase
                  ? {
                      presenting: freePresentation.presentation !== null,
                      investing: freePresentation.investing,
                      onStart: freePresentation.start,
                      onStop: freePresentation.stop,
                    }
                  : undefined
              }
              freePresentationStatus={
                freeBoardPhase && freePresentation.presentation ? (
                  <FreePresentationStatus
                    presentation={freePresentation.presentation}
                    currentUserId={currentUserId}
                    members={roomState.members}
                    connectedUserIds={roomState.progress.connectedUserIds}
                    disabled={connectionStatus !== "open"}
                    onAdvance={freePresentation.advance}
                    onMove={freePresentation.move}
                    onStop={freePresentation.stop}
                    investment={
                      freePresentation.presentation.invest
                        ? {
                            mine: freePresentation.investment.mine,
                            totals:
                              investmentResult?.presentationId ===
                              freePresentation.presentation.id
                                ? investmentResult.totals
                                : null,
                            onClose: freePresentation.closeInvestment,
                          }
                        : undefined
                    }
                  />
                ) : shownInvestmentResult ? (
                  <FreeInvestmentResultPanel
                    result={shownInvestmentResult}
                    members={roomState.members}
                  />
                ) : undefined
              }
              freeInvestmentControl={
                investCase ? (
                  <FreeInvestmentStepper
                    investCase={investCase}
                    name={
                      investCaseMember?.name ||
                      investCase.presenter.name ||
                      tFreePresentation("formerMember")
                    }
                    disabled={connectionStatus !== "open"}
                    onChange={freePresentation.invest}
                  />
                ) : undefined
              }
              sidePanel={
                freeBoardPhase &&
                !stitchPrompt.open &&
                prdView === "side" &&
                prdOrigin &&
                prdCard &&
                prdSideAvailable ? (
                  <div ref={setPrdSideHost} />
                ) : freeBoardPhase && stitchPrompt.open ? (
                  <StitchPromptPanel
                    text={stitchPrompt.text}
                    openBlanks={stitchPrompt.openBlanks}
                    examples={stitchPrompt.examples}
                    requesting={stitchPrompt.requesting}
                    disabled={connectionStatus !== "open"}
                    copied={stitchPrompt.copied}
                    copyFailed={stitchPrompt.copyFailed}
                    openBlocked={stitchPrompt.openBlocked}
                    onTextChange={stitchPrompt.setText}
                    onSaveNow={stitchPrompt.saveNow}
                    onRequestExamples={stitchPrompt.requestExamples}
                    onFillBlank={stitchPrompt.fillBlank}
                    onCopyAndOpen={stitchPrompt.copyAndOpen}
                    onClose={() => stitchPrompt.setOpen(false)}
                    editorLocked={stitchAiPending}
                    assist={
                      aiRequests.available ? (
                        <AiAssistThread
                          listening={aiRequests.listening}
                          requests={aiRequests.requests.filter(
                            (request) => request.kind === "stitch-prompt",
                          )}
                          disabled={connectionStatus !== "open"}
                          onSend={(message) => {
                            stitchPrompt.saveNow();
                            return aiRequests.ask({
                              kind: "stitch-prompt",
                              message,
                              draft: stitchPrompt.text,
                            });
                          }}
                          onCancel={aiRequests.cancel}
                          onUndo={(request) => {
                            if (request.kind !== "stitch-prompt") return;
                            stitchPrompt.setText(request.before);
                            stitchPrompt.saveNow();
                          }}
                          onConnect={() => aiConnect?.open("free-board")}
                        />
                      ) : undefined
                    }
                  />
                ) : undefined
              }
              promptTool={
                freeBoardPhase && (stitchPrompt.available || prdOrigin)
                  ? (buttonClassName, side) => (
                      <>
                        {stitchPrompt.available ? (
                          <StitchPromptTool
                            buttonClassName={buttonClassName}
                            side={side}
                            open={stitchPrompt.open}
                            disabled={connectionStatus !== "open"}
                            onToggle={() =>
                              stitchPrompt.setOpen(!stitchPrompt.open)
                            }
                          />
                        ) : null}
                        {prdOrigin ? (
                          <PrdCardTool
                            buttonClassName={buttonClassName}
                            side={side}
                            disabled={connectionStatus !== "open"}
                            onPress={pressPrdTool}
                          />
                        ) : null}
                      </>
                    )
                  : undefined
              }
              moveHistory={withShapeHistory(
                mindMapUndoFirst
                  ? {
                      undo: {
                        label: mindMapMessages("undo"),
                        reason: null,
                        disabled: false,
                      },
                      redo: historyRedo.state,
                      pending: mindMapHistory.pending,
                      onUndo: undoFrom("map", mindMapHistory.undo),
                      onRedo: historyRedo.run,
                      ...historyRedo.names,
                      undoName: notifications("undo"),
                      undoDescription: mindMapMessages("undo"),
                    }
                  : // 最後の自分の操作が画面のカードなら、元に戻すで画面の操作を戻す。
                    imageUndoFirst
                    ? {
                        undo: {
                          label: boardImageMessages("undo"),
                          reason: null,
                          disabled: false,
                        },
                        redo: historyRedo.state,
                        pending: false,
                        onUndo: undoFrom("other", boardImages.undo),
                        onRedo: historyRedo.run,
                        ...historyRedo.names,
                        undoName: notifications("undo"),
                        undoDescription: boardImageMessages("undo"),
                      }
                    : // 戻せる移動が無く、消した付箋があれば、元に戻すで消した付箋を戻す。
                      !moveHistory.hasUndoEntry &&
                        !moveHistory.pending &&
                        notes.draggingNoteId === null &&
                        deleteUndo.canUndo
                      ? {
                          undo: {
                            label: notifications("undeleteNotes", {
                              count: deleteUndo.count,
                            }),
                            reason: null,
                            disabled: false,
                          },
                          redo: historyRedo.state,
                          pending: false,
                          onUndo: undoFrom("other", () => undelete("history")),
                          onRedo: historyRedo.run,
                          ...historyRedo.names,
                          undoName: notifications("undo"),
                          undoDescription: notifications("undeleteDescription"),
                        }
                      : {
                          undo: moveHistory.undoState,
                          redo: historyRedo.state,
                          pending: moveHistory.pending,
                          onUndo: undoFrom("other", moveHistory.undo),
                          onRedo: historyRedo.run,
                          ...historyRedo.names,
                        },
              )}
              autoGrouping={
                autoGrouping.visible
                  ? {
                      status: autoGrouping.status,
                      reason: autoGrouping.reason,
                      pending: autoGrouping.pending,
                      connected: connectionStatus === "open",
                      open: autoGrouping.open,
                      previewing: autoGrouping.previewing,
                      proposal: autoGrouping.proposal,
                      proposalError: autoGrouping.proposalError,
                      onPreview: autoGrouping.preview,
                      onClose: autoGrouping.close,
                      onApply: autoGrouping.apply,
                      style: autoGrouping.style,
                      onStyleChange: autoGrouping.changeStyle,
                    }
                  : undefined
              }
              demoNotes={
                demoNotes.visible
                  ? {
                      added: demoNotes.added,
                      disabled: connectionStatus !== "open",
                      onAdd: demoNotes.add,
                    }
                  : undefined
              }
              feedback={feedback}
              notes={boardNotes}
              movePreviews={notes.movePreviews}
              exampleNotes={getPersonalNoteExamples(
                roomState.phase,
                locale === "en"
                  ? (boardFlow.raw("hmwExamples") as readonly string[])
                  : HMW_EXAMPLES,
              )}
              confirmedNotes={notes.notes.filter(
                (note) => note.visibility === "shared",
              )}
              pendingCandidateNoteIds={candidates.pendingNoteIds}
              isCandidatePending={candidates.isPending}
              groups={noteGroups.groups}
              hmwDecidedIssue={hmwDecidedIssue}
              decidedHmw={decidedHmw}
              issueReference={
                currentPhase === 2 || currentPhase === 3
                  ? (roomState.carryovers.find((item) => item.phase === 1) ??
                    null)
                  : null
              }
              hmwReference={
                currentPhase === 3
                  ? (roomState.carryovers.find((item) => item.phase === 2) ??
                    null)
                  : null
              }
              inviteCode={inviteCode}
              inviteUrl={inviteUrl}
              phase={roomState.phase}
              phaseRevision={roomState.phaseRevision}
              isAdditionalWriting={roomState.isAdditionalWriting}
              rollbackTarget={roomState.rollbackTarget}
              rollbackRevision={roomState.rollbackRevision}
              onRollbackPhase={handleRollbackPhase}
              ideaMapSizeLevel={roomState.ideaMap.sizeLevel}
              ideaMapSizeInitialized={roomState.ideaMap.initialized}
              ideaMapIsDragging={roomState.ideaMap.isDragging}
              onIdeaMapResize={handleIdeaMapResize}
              sharing={roomState.sharing}
              onSharingStart={(durationMs) => {
                if (roomState.sharing)
                  send({
                    type: "sharing:start",
                    revision: roomState.sharing.revision,
                    durationMs,
                  });
              }}
              onSharingAdvance={(outcome) => {
                if (roomState.sharing)
                  send({
                    type: "sharing:advance",
                    revision: roomState.sharing.revision,
                    outcome,
                  });
              }}
              onSharingGuide={(revision, reading) =>
                send({ type: "sharing:guide", revision, reading })
              }
              onSharingReclaim={() => {
                if (roomState.sharing)
                  send({
                    type: "sharing:reclaim",
                    revision: roomState.sharing.revision,
                  });
              }}
              timer={roomState.timer}
              timerServerOffsetMs={roomState.timerServerOffsetMs}
              stepMinutes={roomState.stepMinutes}
              ideaMapSettings={roomState.ideaMapSettings}
              // フリーボードの部屋は流れの工程を通らないので、外した工程は見ない
              // （フリーボードで貼った票を決定でも出す）。
              skippedSteps={
                roomState.boardMode === "free"
                  ? undefined
                  : roomState.skippedSteps
              }
              flowSteps={
                roomState.boardMode === "free" ? null : roomState.flowSteps
              }
              timerUpdateVersion={roomState.timerUpdateVersion}
              displayName={displayName}
              roomName={roomName}
              entryLock={entryLock}
              memberRemoval={memberRemoval}
              decision={roomState.decision}
              outcomePublished={outcomePublished}
              connectionStatus={connectionStatus}
              failureNotice={failureNotice}
              draggingNoteId={notes.frontNoteId}
              members={roomState.members}
              aiSeatCount={roomState.aiSeats.length}
              writingInterviews={roomState.writingInterviews}
              wordSwaps={
                aiFeatures && wordSwapProblem !== null
                  ? {
                      problem: wordSwapProblem,
                      state: wordSwaps.state,
                      onOpen: wordSwaps.open,
                    }
                  : undefined
              }
              currentUserId={currentUserId}
              completedVoterIds={roomState.completedVoterIds}
              progress={roomState.progress}
              advanceNotice={roomState.advanceNotice}
              advanceNoticeDurationMs={demo ? DEMO_NOTICE_MS : undefined}
              onHoldAdvanceNotice={handleHoldAdvanceNotice}
              nextEmphasized={heldPhaseRevision === roomState.phaseRevision}
              isNextPhasePending={isNextPhasePending}
              // ドラッグ表示を適用する前の付箋を使い、共有の確定を待ってから案内する。
              hasNoUnsharedNotes={
                boardPrivateNotes.length === 0 && !notes.sharePending
              }
              isSavingBeforeShare={drafts.sharingSavePending}
              signOutAction={signOutAction}
              sessionKind={sessionKind}
              interactions={boardInteractions}
              help={help}
              remoteCursorStore={cursorPresence.remoteCursorStore}
              isFollowingPresenterView={
                isFollowingPresenterView &&
                displayPresenterId !== null &&
                displayPresenterId !== currentUserId
              }
              canFollowPresenterView={
                !isFollowingPresenterView &&
                (canFollowPresenterView ||
                  (followsPresentedNotes &&
                    displayPresenterId !== currentUserId))
              }
              isPresenterViewOwner={isCurrentUserPresenter}
              isPresenterViewFollowedByOthers={
                presenterViewPresence.isFollowedByOthers
              }
              presenterViewName={displayPresenter?.name ?? null}
              presenterViewColor={displayPresenter?.color ?? null}
              onFollowPresenterView={() => setIsFollowingPresenterView(true)}
              onUnfollowPresenterView={() => setIsFollowingPresenterView(false)}
              noteSearch={{
                open: noteSearchOpen,
                onOpenChange: setNoteSearchOpen,
                onActiveChange: holdPresenterView,
                onFindNear:
                  aiFeatures && !roomState.outcomePublished
                    ? nearNoteSearch.find
                    : undefined,
                followsPresenter:
                  (shouldFollowPresenterView || followsPresentedNotes) &&
                  isFollowingPresenterView &&
                  displayPresenterId !== currentUserId,
                onJump: () => {
                  if (displayPresenterId !== currentUserId)
                    setIsFollowingPresenterView(false);
                },
              }}
              pendingVoteOperations={notes.pendingVoteOperations}
              voteFeedback={notes.voteFeedback}
              onAddPrivateNote={handleAddPrivateNote}
              noteCreationPending={notes.noteCreationPending}
              // 無くなったルームでは、もう付箋にできないので書く欄も出さない。
              noteCreationSupported={
                notes.noteCreationSupported &&
                connectionStatus !== "unavailable"
              }
              composerDraftKey={roomWritingStorageKey(
                "composer:v1",
                currentUserId,
                roomId,
              )}
              noteCreationReceipt={notes.noteCreationReceipt ?? undefined}
              continuation={roomState.continuation}
              continuationPick={
                continuationOrigin !== null ? boardAsk.decision : undefined
              }
              boardMap={boardMap}
              boardPicks={boardAsk.boardPicks}
              strokes={roomState.strokes}
              onAddStroke={handleAddStroke}
              onEraseStrokes={handleEraseStrokes}
              onRestoreStrokes={handleRestoreStrokes}
              shapeBoard={freeBoardPhase ? shapeBoard : undefined}
              branches={shownBranches}
              leftBranches={shownLeftBranches}
              onGrowBranch={handleGrowBranch}
              branchDraftColor={
                roomState.members.find(
                  (member) => member.userId === currentUserId,
                )?.color
              }
              branchStartNoteId={mindMapCenterId}
              onBranchStartHandled={handleBranchStartHandled}
              onConnectBranch={handleConnectBranch}
              onMindMapDropIntent={handleMindMapDropIntent}
              onDisconnectBranch={handleDisconnectBranch}
              onBranchToolUsed={handleBranchToolUsed}
              onDuplicateNotes={handleDuplicateNotes}
              onPlaceNotes={handlePlaceNotes}
              onFreeBoardHoldChange={setFreeBoardHold}
              boardFeatures={boardFeatures}
              // 付箋の形はフリーボードで選ぶ。流れに沿う部屋は付箋型のまま。
              noteStyle={
                roomState.boardMode === "free" ? roomState.noteStyle : "sticky"
              }
              freeBoardRoom={roomState.boardMode === "free"}
              startPhase={roomState.startPhase}
              onPrivateNoteContentChange={drafts.blur}
              onPrivateNoteDelete={notes.deleteNote}
              onNextPhase={handleNextPhase}
              onTimerStart={handleTimerStart}
              onTimerPause={handleTimerPause}
              onTimerResume={handleTimerResume}
              onTimerExtend={handleTimerExtend}
              onTimerStop={handleTimerStop}
              onTimerReset={handleTimerReset}
              onNoteContentChange={
                freeBoardEditing ? freeRewrite.commit : drafts.blur
              }
              draftValue={boardDraftValue}
              // フリーボードは打っている間の下書きを保存しない（確定したときに送る）。
              onDraftChange={freeBoardEditing ? undefined : drafts.change}
              onDraftCompositionStart={
                freeBoardEditing ? undefined : drafts.compositionStart
              }
              onDraftCompositionEnd={
                freeBoardEditing ? undefined : drafts.compositionEnd
              }
              onNoteDelete={notes.deleteNote}
              onNoteBringToFront={notes.bringNoteToFront}
              onNoteExclude={candidates.exclude}
              onNoteRestore={candidates.restore}
              onNoteCommentAdd={notes.addNoteComment}
              onNoteCommentDelete={notes.deleteNoteComment}
              onGroupCreate={handleGroupCreate}
              onGroupUpdateName={noteGroups.renameGroup}
              onGroupDelete={handleGroupDelete}
              onGroupArrange={handleGroupArrange}
              onNoteVote={notes.voteNote}
              onNoteVoteRemove={notes.removeNoteVote}
              onNoteVoteStickerRemove={notes.removeVoteSticker}
              onVoteWithdrawOne={notes.withdrawLatestVoteOfKind}
              onNoteVoteStickerMove={notes.moveVoteSticker}
              onNoteDecide={handleNoteDecide}
              onDecisionClear={handleDecisionClear}
              onPublishOutcome={() => send({ type: "outcome:publish" })}
              onRestartWriting={() => handleLoopPhase("phase:restart-writing")}
              onRunoff={handleRunoff}
              onLeave={leaveAgain}
              leaveFailure={leaveFailureNotice}
              isLeaving={isLeaving}
            />
          </div>
        </DemoBoardFrame>
      </StepGuideAutoOpenContext>
      <NoteDraftRecovery items={drafts.recoveries} />
      {/* スマホ縦には ⌘V で貼る操作が無いので、貼る場所の案内は出さない（欄の一文で「画像」へ案内する）。 */}
      {freeBoardPhase && stitchPrompt.pasteGuide && !isPhoneBoard ? (
        <StitchPasteGuide
          panelOpen={stitchPrompt.open}
          placing={boardImages.pending > 0}
          onDismiss={stitchPrompt.dismissPasteGuide}
        />
      ) : null}
      <BoardImageViewer
        image={openImage}
        src={openImage ? `/api/rooms/${roomId}/images/${openImage.id}` : null}
        codeText={openImage ? boardImageTexts[openImage.id] : undefined}
        htmlWidth={openImage ? boardHtmlWidths[openImage.id] : undefined}
        onClose={() => setOpenImageId(null)}
      />
      {continuationOutcome.outcome ? (
        <OutcomeExportDialog
          outcome={continuationOutcome.outcome}
          nextSteps={continuationOutcome.steps}
          open={exportOpen}
          onOpenChange={setExportOpen}
          // 「一区切り！」の 1 枚から開くとそのボタンは消えているので、盤面の同じ札へ戻す。
          returnFocusTo={() =>
            boardScrollerRef.current?.querySelector<HTMLElement>(
              '[data-next-path="take"]',
            ) ?? null
          }
        />
      ) : null}
      {/* 元の成果を読めた（見られる人だった）ときだけ。中身の読み書きの可否はサーバーが元の成果で確かめる。 */}
      {continuationOrigin && continuationOutcome.outcome ? (
        <OutcomeToolsDialog open={toolsOpen} onOpenChange={setToolsOpen}>
          <OutcomeFollowThrough
            key={`follow-through-${continuationOrigin}`}
            roomId={continuationOrigin}
            onStepsChange={continuationOutcome.replaceSteps}
            returned={checkInReturned}
          />
          {aiFeatures ? (
            <OutcomeReflection
              key={`reflection-${continuationOrigin}`}
              roomId={continuationOrigin}
            />
          ) : null}
        </OutcomeToolsDialog>
      ) : null}
      {continuationOutcome.outcome ? (
        <OutcomeBreakDialog
          open={breakVisible}
          idea={continuationOutcome.outcome.idea}
          started={{
            mockup: mockupRects.length > 0,
            prd: prdCardBounds !== null,
          }}
          disabled={!breakConnected}
          onSelect={(key) => {
            setBreakOpen(false);
            selectNextPath(key);
          }}
          onClose={() => setBreakOpen(false)}
        />
      ) : null}
      {outcomeHistory && continuationOrigin && historyScenes ? (
        <OutcomeHistoryRequestProvider
          value={{
            roomId: continuationOrigin,
            scenes: historyScenes,
            open: historyOpen,
            onOpenChange: setHistoryOpen,
          }}
        >
          {outcomeHistory}
        </OutcomeHistoryRequestProvider>
      ) : null}
      {decidedCard ? (
        <LazyDecidedCardShow
          idea={decidedCard.idea}
          theme={roomName.name}
          memberCount={roomState.members.length}
          notes={decidedCard.notes}
          onDone={finishDecidedCard}
        />
      ) : null}
      {outcomePublished || outcomeBoardOpening ? outcomeOpening : null}
      {/* 読み上げは要素が先にある時だけ効くので、文が無い間も置いておく。 */}
      <p aria-live="polite" className="sr-only">
        {roomState.advanceNoticeAnnouncement}
      </p>
      {/* スマホ縦は決め直すたびに広がるお祝いを出さず、はんこだけにする（案 B）。 */}
      {celebration && !isPhoneBoard ? (
        <DecisionCelebration
          key={celebration.sequence}
          noteId={celebration.noteId}
          colors={roomState.members.map((member) => member.color)}
        />
      ) : null}
    </RoomSharingReactions>
  );
  // 左上のホームへの道は、成果の盤面だけに出す。
  return (
    <BoardHomeContext value={outcomeRim !== null}>{board}</BoardHomeContext>
  );
}
