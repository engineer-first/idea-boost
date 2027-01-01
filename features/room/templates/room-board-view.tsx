"use client";

import { useLocale, useTranslations } from "next-intl";
// ルームボードの表示用コンポーネント。データ層には一切依存せず、
// 付箋の配列と各種コールバックをpropsで受け取る。
// WebSocket接続・スロットル・プロトコル送信はroom-board.tsx（コンテナ）の責務。
// 「どの付箋を選択中か」「どのダイアログが開いているか」は同期不要な
// 純粋にUIの関心事なので、ここでローカルに持つ。
// 描画の実体はヘッダー（room-board-header）とボード面（room-board-canvas）が
// 持ち、この view は UI 状態と表示用 props・コールバックの配線に徹する。
import {
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import { useToasterPosition } from "@/components/ui/sonner";
import { DRAG_THRESHOLD_PX, NOTE_HEIGHT, NOTE_WIDTH } from "@/contracts/board";
import type { BoardBranch, BoardBranchSide } from "@/contracts/board-branch";
import { isBoardFeatureOn } from "@/contracts/board-features";
import type { BoardStroke, BoardStrokeDraft } from "@/contracts/board-stroke";
import type { RoomContinuation } from "@/contracts/canvas-continuation";
import { feedbackTargetOf } from "@/contracts/feedback";
import {
  boardFlowStepsOf,
  defaultStepKeyOf,
  type FlowSteps,
  isGroupingLockedStep,
  readFlowSteps,
} from "@/contracts/flow-steps";
import type { PersistentGroup } from "@/contracts/grouping";
import {
  DEFAULT_IDEA_MAP_SETTINGS,
  type IdeaMapSettings,
} from "@/contracts/idea-map-settings";
import { canCommentAt } from "@/contracts/note-comment";
import type { NoteStyle } from "@/contracts/note-style";
import type { NextStep } from "@/contracts/outcome-follow-through";
import {
  isGroupingStep,
  isIdeaMappingStep,
  isPersonalWritingStep,
  isPhaseStep,
  isResultStep,
  isSharingStep,
  isVotingStep,
  type RoomPhase,
} from "@/contracts/phase";
import type {
  Carryover,
  NoteColor,
  PresenterView,
  SharingState,
} from "@/contracts/room-protocol";
import {
  DOT_VOTE_LIMITS,
  type DotVoteKind,
  type TimerState,
} from "@/contracts/room-protocol";
import { canPublishNoteInTurn } from "@/contracts/sharing";
import { canSendSharingReaction } from "@/contracts/sharing-reactions";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import { DEFAULT_START_PHASE, type StartPhase } from "@/contracts/start-phase";
import type { StepMinutesMap } from "@/contracts/step-minutes";
import type { WritingInterview } from "@/contracts/writing-interview";
import { AiConnectButton } from "@/features/ai-connect";
import {
  DotVotePalette,
  DotVoteSticker,
  dotVotePhaseOf,
} from "@/features/dot-vote";
import {
  type FeedbackControls,
  FeedbackPanel,
  FeedbackPrompt,
} from "@/features/feedback";
import { HmwHintCharacter, useHmwHintNudge } from "@/features/hmw";
import type { MovePreviewStore, Note } from "@/features/notes";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  advanceNoticeStopOf,
  isBoardAdvanceBlocked,
} from "../logic/advance-notice";
import { boardCompletionOf } from "../logic/board-completion";
import {
  canRewriteBoardNote,
  getBoardPermissions,
} from "../logic/board-permissions";
import type { CanvasFitInsets } from "../logic/canvas-camera";
import type { RoomScreenConnectionStatus } from "../logic/connection-status";
import type { RenderedRemoteCursorPresence } from "../logic/cursor-presence";
import type { BranchToolAction } from "../logic/free-board-branches";
import { FreeBoardRoomContext } from "../logic/free-board-room-context";
import {
  type FreeBoardToolOffer,
  useFreeBoardToolOffer,
} from "../logic/free-board-tool-offer";
import {
  findGroupMovePosition,
  getGroupMoveTargets,
} from "../logic/group-move";
import { localizeIdeaMapSettings } from "../logic/idea-map-axis";
import {
  getIdeaMapWorldLayout,
  isIdeaMapViewportStep,
} from "../logic/idea-value-feasibility-map";
import type { MindMapDropIntent } from "../logic/mind-map-drop";
import { isOwnSharingTurnOver } from "../logic/own-sharing-turn";
import type { RemoteCursorStore } from "../logic/remote-cursor-store";
import type { Decision, Member } from "../logic/room-reducer";
import { notesWorldBounds } from "../logic/screen-area";
import { getSettledRect } from "../logic/settled-rect";
import { getSharingTimeUpRole } from "../logic/sharing-time-up-role";
import { getStepGuideSlides } from "../logic/step-guide-copy";
import {
  AUTO_GROUP_ENTRANCE_MS,
  useAutoGroupEntrance,
} from "../logic/use-auto-group-entrance";
import type { BoardFeatureControls } from "../logic/use-board-features";
import type { BoardHelpControls } from "../logic/use-board-help";
import type { BranchGrowSettled } from "../logic/use-branch-drafts";
import {
  type CanvasPicks,
  type CanvasSelectionOptions,
  type CanvasTool,
  isDrawingTool,
  useCanvasSelection,
} from "../logic/use-canvas-selection";
import { useCharacterHint } from "../logic/use-character-hint";
import { useDecisionSmile } from "../logic/use-decision-smile";
import type { FreeBoardHoldState } from "../logic/use-free-board-hold";
import type { MemberRemovalControls } from "../logic/use-member-removal";
import { useOwnTurnAlert } from "../logic/use-own-turn-alert";
import { usePhaseTransition } from "../logic/use-phase-transition";
import type { RemotePresenterView } from "../logic/use-presenter-view";
import { useReleaseWait } from "../logic/use-release-wait";
import type { RoomBoardInteractions } from "../logic/use-room-board-interactions";
import type { RoomDisplayNameControls } from "../logic/use-room-display-name";
import type { RoomEntryLockControls } from "../logic/use-room-entry-lock";
import type { RoomNameControls } from "../logic/use-room-name";
import { useSharingGuideWait } from "../logic/use-sharing-guide-wait";
import { useTimerAlert } from "../logic/use-timer-alert";
import { usePhoneBoard, useWideBoard } from "../logic/use-wide-board";
import { useWritingAidDraft } from "../logic/use-writing-aid-draft";
import { AdoptNoteControl } from "../molecules/adopt-note-control";
import { AdvanceNoticeBand } from "../molecules/advance-notice-band";
import {
  AutoGroupButton,
  type AutoGroupButtonProps,
} from "../molecules/auto-group-button";
import autoGroupEntranceStyles from "../molecules/auto-group-entrance.module.css";
import { BoardAlert } from "../molecules/board-alert";
import { BoardCharacter } from "../molecules/board-character";
import { BoardFitAllButton } from "../molecules/board-fit-all-button";
import { BoardHeading } from "../molecules/board-heading";
import { DayReviewAid } from "../molecules/day-review-aid";
import {
  DemoNotesButton,
  type DemoNotesButtonProps,
} from "../molecules/demo-notes-button";
import type {
  FreeBoardPresentationProps,
  FreeBoardTool,
} from "../molecules/free-board-session-control";
import {
  FreeBoardToolOfferActions,
  useFreeBoardToolOfferMessage,
} from "../molecules/free-board-tool-offer-actions";
import { Hirame } from "../molecules/hirame";
import { HiramePeek } from "../molecules/hirame-peek";
import { IdeaMapEdgeLabels } from "../molecules/idea-map-edge-labels";
import { IdeaMapSettingsProvider } from "../molecules/idea-map-settings-context";
import { IdeaMapSizeControls } from "../molecules/idea-map-size-controls";
import { LeaveConfirmDialog } from "../molecules/leave-confirm-dialog";
import { MemberRemoveDialog } from "../molecules/member-remove-dialog";
import type { MoveHistoryControlsProps } from "../molecules/move-history-controls";
import { NoteCommentSheet } from "../molecules/note-comment-sheet";
import { NoteEditCard } from "../molecules/note-edit-card";
import { OtherIndustriesAid } from "../molecules/other-industries-aid";
import { PhaseLoopControls } from "../molecules/phase-loop-controls";
import { PhaseTransitionOverlay } from "../molecules/phase-transition-overlay";
import { PhaseTransitionStage } from "../molecules/phase-transition-stage";
import { RoomDisplayNameDialog } from "../molecules/room-display-name-dialog";
import { RoomNameDialog } from "../molecules/room-name-dialog";
import { RoomOutcomeView } from "../molecules/room-outcome-view";
import { SelectedNoteSheet } from "../molecules/selected-note-sheet";
import {
  isVotingSkippedInSteps,
  SkippedStepsProvider,
  StartPhaseProvider,
} from "../molecules/skipped-steps-context";
import { WordSwapAid, type WordSwaps } from "../molecules/word-swap-aid";
import { WritingInterviewCards } from "../molecules/writing-interview-cards";
import { BoardHelpPanel } from "../organisms/board-help-panel";
import {
  type BoardImagesSlot,
  type BoardNoteSearch,
  RoomBoardCanvas,
  type RoomBoardCanvasProps,
} from "../organisms/room-board-canvas";
import canvasStyles from "../organisms/room-board-canvas.module.css";
import { RoomBoardHeader } from "../organisms/room-board-header";

// 透過wrapper全体ではなく実際にpointerを受ける表示領域だけを計測する。
// viewport/mapの物理寸法は変えず、本人fit時の利用可能領域にだけ使う。
const MIN_FIT_AREA_HEIGHT = 200;

export function getBoardFitInsets(viewport: HTMLDivElement): CanvasFitInsets {
  const root = viewport.closest('[data-testid="room-board-view-root"]');
  // フェーズの変わり目の動きの間も、動き終えたときの盤面の箱で HUD と比べる。
  const area = getSettledRect(viewport);
  let top = 0;
  let rightInset = 0;
  let bottom = 0;
  let leftInset = 0;
  for (const group of root?.querySelectorAll<HTMLElement>(
    "[data-board-fit-edge]",
  ) ?? []) {
    for (const element of [
      group,
      ...group.querySelectorAll<HTMLElement>("*"),
    ]) {
      // 押せない表示でも、付箋を隠す案内（今の発表者など）は data-board-fit-occupy で占有に数える。
      // pointer-events は none のままにし、下へのドロップを妨げない。
      if (!(element instanceof HTMLElement)) continue;
      const { pointerEvents, visibility } = getComputedStyle(element);
      if (
        visibility === "hidden" ||
        (pointerEvents === "none" && element.dataset.boardFitOccupy !== "true")
      )
        continue;
      // 最外の対話領域が占有を代表する。スクロール内容の自然rectを足さない。
      let parent = element.parentElement;
      let nested = false;
      while (parent && group.contains(parent)) {
        if (getComputedStyle(parent).pointerEvents !== "none") {
          nested = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (nested) continue;
      const box = element.getBoundingClientRect();
      let left = Math.max(area.left, box.left);
      let right = Math.min(area.right, box.right);
      let visibleTop = Math.max(area.top, box.top);
      let visibleBottom = Math.min(area.bottom, box.bottom);
      for (
        let clip = element.parentElement;
        clip && clip !== root;
        clip = clip.parentElement
      ) {
        const style = getComputedStyle(clip);
        const rect = clip.getBoundingClientRect();
        if (/hidden|clip|auto|scroll/.test(style.overflowX || style.overflow)) {
          left = Math.max(left, rect.left);
          right = Math.min(right, rect.right);
        }
        if (/hidden|clip|auto|scroll/.test(style.overflowY || style.overflow)) {
          visibleTop = Math.max(visibleTop, rect.top);
          visibleBottom = Math.min(visibleBottom, rect.bottom);
        }
      }
      if (right <= left || visibleBottom <= visibleTop) continue;
      // 左下の縦の道具の列は、高さで下の占有に数えるより幅で左の占有に数えるほうが
      // 狭いときだけ左に数える（#1681）。
      if (
        element.dataset.boardFitSide === "left" &&
        (right - area.left) / area.width <
          (area.bottom - visibleTop) / area.height
      ) {
        leftInset = Math.max(leftInset, right - area.left);
        continue;
      }
      if (group.dataset.boardFitEdge === "top")
        top = Math.max(top, visibleBottom - area.top);
      else if (group.dataset.boardFitEdge === "right") {
        // 動かせる浮動要素（タイマー）は、右の端に置いているときだけ右の欄として数える。
        // 常設の右の欄（マイ付箋）は、狭い画面で左半分まで広がっても数える。
        if (
          element.dataset.boardFitMovable === "true" &&
          left < area.left + area.width / 2
        )
          continue;
        rightInset = Math.max(rightInset, area.right - left);
      } else bottom = Math.max(bottom, area.bottom - visibleTop);
    }
  }
  for (const toast of document.querySelectorAll<HTMLElement>(
    '[data-sonner-toast][data-visible="true"][data-removed="false"][data-y-position="bottom"]',
  )) {
    const box = toast.getBoundingClientRect();
    if (
      box.width > 0 &&
      box.height > 0 &&
      box.right > area.left &&
      box.left < area.right &&
      box.top < area.bottom &&
      box.bottom > area.top
    )
      bottom = Math.max(bottom, area.bottom - box.top);
  }
  // HUDが縦に伸びても、付箋を置ける高さを最低限残す（残さないと全体表示が失敗する）。
  const maxOccupied = Math.max(0, area.height - MIN_FIT_AREA_HEIGHT);
  const occupied = top + bottom;
  if (occupied > maxOccupied && occupied > 0) {
    const scale = maxOccupied / occupied;
    top = Math.floor(top * scale);
    bottom = Math.floor(bottom * scale);
  }
  // 狭い画面で右の欄が幅の大半を占めても、マップを収める幅を半分は残す。
  return {
    top,
    right: Math.min(rightInset, Math.floor(area.width / 2)),
    bottom,
    left: Math.min(leftInset, Math.floor(area.width / 2)),
  };
}

// 何も外していないときの値。毎回新しい配列を作らず、配る先の再描画を増やさない。
const NO_SKIPPED_STEPS: SkippedSteps = [];
const NO_GROUPS: PersistentGroup[] = [];

// スマホ縦の付箋の長押し（案 B）。これだけ押し続け、指がこれより動かなければ長押しにする。
const LONG_PRESS_MS = 500;
const LONG_PRESS_SLOP = 8;

export type RoomBoardViewProps = {
  /** 付箋の検索。盤面を動かす操作は interactions から足す。 */
  noteSearch?: Omit<BoardNoteSearch, "onFit" | "onMove" | "getPhoneArea">;
  outcomeReflection?: ReactNode;
  /** 成果画面の ② モックアップを作る段。 */
  outcomeMockup?: ReactNode;
  /** 決めた後の「次の一歩」。成果画面の決定内容の下に置く。 */
  outcomeFollowThrough?: ReactNode;
  /** 決めた次の一歩。成果の「テキストを保存」「成果をコピー」の文に入れる。 */
  outcomeNextSteps?: readonly NextStep[];
  sharingReactionDisplay?: ReactNode;
  reactionControls?: (disabled: boolean) => ReactNode;
  /** 発表者の案内の中に並べる、聞く人のリアクション。 */
  reactionChoices?: (disabled: boolean) => ReactNode;
  feedback?: FeedbackControls;
  moveHistory?: MoveHistoryControlsProps;
  /** 整理のステップ（1-3）の「AI でグループ分け」。出さないときは undefined。 */
  autoGrouping?: AutoGroupButtonProps;
  /** 発表用に URL へ ?demo を付けたときだけ、1-3 に出す「デモの付箋」。出さないときは undefined。 */
  demoNotes?: DemoNotesButtonProps;
  notes: Note[];
  /** ほかの人の移動の途中位置。盤面だけが購読して notes へ重ねる。 */
  movePreviews?: MovePreviewStore;
  exampleNotes?: readonly string[];
  confirmedNotes?: Note[];
  pendingCandidateNoteIds?: string[];
  isCandidatePending?: boolean;
  groups: PersistentGroup[];
  inviteCode: string;
  inviteUrl: string;
  phase: RoomPhase;
  phaseRevision?: number;
  isAdditionalWriting?: boolean;
  rollbackTarget?: RoomPhase | null;
  rollbackRevision?: number;
  onRollbackPhase?: () => void;
  ideaMapSizeLevel?: number;
  ideaMapSizeInitialized?: boolean;
  ideaMapIsDragging?: boolean;
  onIdeaMapResize?: (sizeLevel: number) => void;
  sharing?: SharingState | null;
  onSharingStart?: (durationMs: number) => void;
  onSharingAdvance?: (outcome: "done" | "passed") => void;
  onSharingReclaim?: () => void;
  /** 共有に入ったとき、進め方の案内を読んでいる（true）・済んだ（false）ことを伝える。 */
  onSharingGuide?: (revision: string, reading: boolean) => void;
  timer: TimerState;
  timerServerOffsetMs: number;
  timerUpdateVersion?: number;
  stepMinutes?: StepMinutesMap;
  // 開始待ちで決めた2軸マップの軸の名前と背景の型。
  ideaMapSettings?: IdeaMapSettings;
  // 開始待ちで外したステップ。ステップの並び・予告・決定の操作から除く。
  skippedSteps?: SkippedSteps;
  // ルームのステップの並び（ADR 0045）。並べ替えたルームはその順に並べる。旧サーバーでは null。
  flowSteps?: FlowSteps | null;
  memberRemoval?: MemberRemovalControls;
  displayName?: RoomDisplayNameControls;
  roomName?: RoomNameControls;
  entryLock?: RoomEntryLockControls;
  decision: Decision | null;
  outcomePublished: boolean;
  isPresenterViewOwner?: boolean;
  isPresenterViewFollowedByOthers?: boolean;
  presenterViewName?: string | null;
  presenterViewColor?: NoteColor | null;
  onUnfollowPresenterView?: () => void;
  // WebSocket 接続の表示用状態。値の生成は room-board（コンテナ）の責務で、
  // ここでは受け取った状態を表示するだけ（このコンポーネントはデータ層に依存しない）。
  connectionStatus: RoomScreenConnectionStatus;
  // 本人が直す必要のある失敗。ヘッダーの接続の案内と同じ所に出す。
  failureNotice?: {
    message: string;
    onDismiss: () => void;
    // info は失敗ではない案内（前のルームから抜けた）。
    tone?: "failure" | "info";
  } | null;
  draggingNoteId: string | null;
  members: Member[];
  // 自分の AI として入った席の数（名前も持ち主も持たない）。
  aiSeatCount?: number;
  // 出たインタビュー（ADR 0056）。今の個人で書くステップの分だけ盤面の横に出す。
  writingInterviews?: readonly WritingInterview[];
  /** 2-1 の「言葉をつまむ」。決めた課題が無い・AI を使わない環境では渡さない。 */
  wordSwaps?: WordSwaps;
  loginReturnHref?: string;
  currentUserId: string;
  // 全票を使い切ったメンバーの userId。投票先は含まない。
  completedVoterIds?: ReadonlyArray<string>;
  progress?: import("../logic/room-reducer").PhaseProgressState;
  // 次のステップへ進む前の予告と、残り時間の表示に使うサーバー時刻との差。
  advanceNotice?: import("../logic/room-reducer").AdvanceNoticeClientState;
  /** 予告の長さ。展示のデモだけ短い。 */
  advanceNoticeDurationMs?: number;
  // 予告を取り消す（「まって！」。押した本人も同じ文言）。
  onHoldAdvanceNotice?: () => void;
  // 自分が「まって！」で止めた後。準備ができたら自分で押すよう、次へを光らせる。
  nextEmphasized?: boolean;
  isNextPhasePending: boolean;
  isPrivateNotesHandoffPending?: boolean;
  hasNoUnsharedNotes?: boolean;
  isSavingBeforeShare?: boolean;
  interactions: RoomBoardInteractions;
  help: BoardHelpControls;
  /** stories・テスト用。実際の画面は remoteCursorStore から読む。 */
  remoteCursors?: RenderedRemoteCursorPresence[];
  remoteCursorStore?: RemoteCursorStore;
  presenterView?: RemotePresenterView | null;
  isFollowingPresenterView?: boolean;
  canFollowPresenterView?: boolean;
  onFollowPresenterView?: () => void;
  onPresenterViewChange?: (view: PresenterView) => void;
  onManualPanStart?: () => void;
  sessionKind?: "guest" | "account";
  signOutAction?: () => Promise<void>;
  // ボード上に掲示する、フェーズ1から持ち越された決定課題の本文。
  // 解決（carryovers からの取り出し）はコンテナの責務。null なら非表示。
  hmwDecidedIssue: string | null;
  decidedHmw: string | null;
  issueReference?: Carryover | null;
  hmwReference?: Carryover | null;
  onAddPrivateNote: (content?: string) => string | null;
  noteCreationPending?: boolean;
  noteCreationReceipt?: { operationId: string; noteId: string };
  // 成果から続けたルームの、引き継いだ札と元の成果（ADR 0044）。
  continuation?: RoomContinuation | null;
  /** 成果の台紙の決定カードの選び（続きのキャンバスで、ほかの物と一緒に AI に頼む）。 */
  continuationPick?: {
    selected: ReadonlySet<number>;
    onSelect: (phase: 1 | 2 | 3, add: boolean, keyboard: boolean) => void;
  };
  /** 右下の地図（続きのキャンバス）。盤面を動かす操作を地図のそばにまとめる。 */
  boardMap?: ReactNode;
  /**
   * 続きのキャンバスで、付箋と一緒に範囲選択で選ぶ物（AI のカード・画面・札）と、付箋の選びを外す合図。
   * 付箋の選びが変わると知らせる。選んだ物からまとめて AI に頼むのに使う。
   */
  boardPicks?: {
    picks: CanvasPicks;
    onNoteSelectionChange: (noteIds: readonly string[]) => void;
    /** key が変わると、付箋の選びを ids にする（ほかの物だけを選んだ・札の × で外した）。 */
    noteRequest: { key: number; ids: readonly string[] };
  };
  // フリーボードのペンの線と、描く・消すの送り先。
  strokes?: readonly BoardStroke[];
  /** フリーボードの画面のカード（ADR 0046）。 */
  boardImages?: BoardImagesSlot;
  /** 続きのキャンバスの道具の列の「依頼文の雛形」（ADR 0047）。 */
  promptTool?: (buttonClassName: string, side: "top" | "right") => ReactNode;
  /**
   * 盤面の横に開く欄（依頼文の雛形）。PC は右、スマホ縦は下の占有に数え、
   * 付箋や画面を置く所・全体を表示する範囲から外す。
   */
  sidePanel?: ReactNode;
  /** フリーボードの発表（ADR 0048）。右上の欄から始め、やめる。 */
  freePresentation?: FreeBoardPresentationProps;
  /** 発表中・発表の後に、右上へ出す今の発表者と順番の欄。 */
  freePresentationStatus?: ReactNode;
  /** フリーボードの発表ごとの投資（ADR 0049）で、今の案に額を入れる欄。盤面の下に積む。 */
  freeInvestmentControl?: ReactNode;
  onAddStroke?: (stroke: BoardStrokeDraft) => void;
  onEraseStrokes?: (strokeIds: string[]) => void;
  onRestoreStrokes?: (strokeIds: string[]) => void;
  // フリーボードの図形・線・矢印・文字（ADR 0060）。
  shapeBoard?: RoomBoardCanvasProps["shapeBoard"];
  // フリーボードの枝と、伸ばす・つなぐ・外すの送り先。
  branches?: readonly BoardBranch[];
  // 根の左へ伸ばした枝の子（マインドマップ）。
  leftBranches?: ReadonlySet<string>;
  onGrowBranch?: (
    parentId: string,
    content: string,
    onSettled?: BranchGrowSettled,
    side?: BoardBranchSide,
  ) => boolean;
  // 枝の先の書きかけの色（自分の色。足した付箋もこの色で届く）。
  branchDraftColor?: NoteColor;
  // マインドマップで真ん中に置いたテーマの付箋。届いたら、その子の書きかけを出す。
  branchStartNoteId?: string | null;
  onBranchStartHandled?: () => void;
  onConnectBranch?: (
    parentId: string,
    childId: string,
    side?: BoardBranchSide,
  ) => void;
  /** マインドマップで掴んでいる付箋を今離したら何をするか（盤面が知らせる）。 */
  onMindMapDropIntent?: (intent: MindMapDropIntent | null) => void;
  onDisconnectBranch?: (childId: string) => void;
  onBranchToolUsed?: (action: BranchToolAction) => void;
  onDuplicateNotes?: (noteIds: string[]) => void;
  onPlaceNotes?: (positions: { id: string; x: number; y: number }[]) => void;
  onFreeBoardHoldChange?: (hold: FreeBoardHoldState) => void;
  boardFeatures?: BoardFeatureControls;
  noteStyle?: NoteStyle;
  // フリーボードで始めた部屋。投票・決定へ進んでも2軸マップを使わない。
  freeBoardRoom?: boolean;
  // 始めるフェーズ。アイデアから始めた部屋（3）は課題・問いのフェーズを通らない。
  startPhase?: StartPhase;
  noteCreationSupported?: boolean;
  /** 付箋を書く欄の書きかけを、タブの中に残す鍵。 */
  composerDraftKey?: string;
  onPrivateNoteContentChange: (noteId: string, content: string) => void;
  onPrivateNoteDelete: (noteId: string) => void;
  onNoteContentChange: (noteId: string, content: string) => void;
  draftValue?: (noteId: string) => string | undefined;
  onDraftChange?: (noteId: string, content: string) => void;
  onDraftCompositionStart?: (noteId: string) => void;
  onDraftCompositionEnd?: (noteId: string, content: string) => void;
  onNoteDelete: (noteId: string) => void;
  onNoteBringToFront: (noteId: string) => void;
  onNoteExclude?: (noteId: string) => void;
  onNoteRestore?: (noteId: string) => void;
  /** 付箋にコメントを書き添える・自分のコメントを消す（ADR 0070）。渡さなければ読むだけ。 */
  onNoteCommentAdd?: (noteId: string, body: string) => void;
  onNoteCommentDelete?: (commentId: string) => void;
  onGroupCreate?: (name: string, noteIds: string[]) => void;
  onGroupUpdateName?: (groupId: string, name: string) => void;
  onGroupDelete?: (groupId: string) => void;
  /** 本流の整理で、選んだ付箋をグループにする（寄せる）・解く（離す）。 */
  onGroupArrange?: (
    mode: "group" | "ungroup",
    noteIds: string[],
    name?: string,
  ) => void;
  onNoteVote: (noteId: string, kind: DotVoteKind, x: number, y: number) => void;
  onNoteVoteRemove: (noteId: string, kind: DotVoteKind) => void;
  onNoteVoteStickerRemove: (stickerId: string) => void;
  onVoteWithdrawOne: (kind: DotVoteKind) => void;
  onNoteVoteStickerMove: (
    stickerId: string,
    noteId: string,
    x: number,
    y: number,
  ) => void;
  pendingVoteOperations: ReadonlyArray<{
    noteId: string;
    kind: DotVoteKind;
    stickerId?: string;
  }>;
  voteFeedback: { state: "confirmed" | "failed"; message: string } | null;
  onNoteDecide: (noteId: string) => void;
  onDecisionClear?: () => void;
  onPublishOutcome: () => void;
  onRestartWriting?: () => void;
  // 決選投票を始める。選んだ付箋を渡す（予告の帯を通ってから戻る）。
  onRunoff?: (candidateNoteIds: string[]) => void;
  // 退出。
  onLeave: () => void;
  leaveFailure?: { message: string; onDismiss: () => void } | null;
  // 退出処理中（多重押下防止）。true の間「退出する」ボタンは disabled。
  isLeaving: boolean;
  // 次のステップへ。工程固有の条件を満たしていれば、参加者の誰でも操作する。
  onNextPhase: () => void;
  onTimerStart: (durationMs: number) => void;
  onTimerPause: () => void;
  onTimerResume: () => void;
  onTimerExtend: () => void;
  onTimerStop: () => void;
  onTimerReset?: () => void;
};

type VoteStickerDrag = {
  owner?: HTMLButtonElement;
  stickerId: string | null;
  kind: DotVoteKind;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  clientX: number;
  clientY: number;
  didDrag: boolean;
};

type VoteStampPointer = {
  clientX: number;
  clientY: number;
};

export function RoomBoardView({
  outcomeReflection,
  outcomeMockup,
  outcomeFollowThrough,
  outcomeNextSteps,
  sharingReactionDisplay,
  reactionControls,
  reactionChoices,
  feedback,
  moveHistory,
  autoGrouping,
  demoNotes,
  notes,
  movePreviews,
  exampleNotes = [],
  confirmedNotes = notes,
  pendingCandidateNoteIds = [],
  isCandidatePending = false,
  groups,
  inviteCode,
  inviteUrl,
  phase,
  phaseRevision = 0,
  isAdditionalWriting = false,
  rollbackTarget = null,
  rollbackRevision = 0,
  onRollbackPhase,
  ideaMapSizeLevel = 0,
  ideaMapSizeInitialized = false,
  ideaMapIsDragging = false,
  onIdeaMapResize = () => undefined,
  sharing = null,
  onSharingStart,
  onSharingAdvance,
  onSharingReclaim,
  onSharingGuide,
  timer,
  timerServerOffsetMs,
  timerUpdateVersion = 0,
  stepMinutes,
  ideaMapSettings: serverIdeaMapSettings,
  skippedSteps = NO_SKIPPED_STEPS,
  flowSteps = null,
  memberRemoval,
  displayName,
  roomName,
  entryLock,
  decision,
  outcomePublished,
  connectionStatus,
  failureNotice,
  draggingNoteId,
  members,
  aiSeatCount = 0,
  writingInterviews = [],
  wordSwaps,
  loginReturnHref,
  currentUserId,
  completedVoterIds = [],
  progress,
  advanceNotice,
  advanceNoticeDurationMs,
  onHoldAdvanceNotice,
  nextEmphasized = false,
  isNextPhasePending,
  isPrivateNotesHandoffPending = false,
  hasNoUnsharedNotes,
  isSavingBeforeShare = false,
  interactions,
  noteSearch,
  help,
  remoteCursors,
  remoteCursorStore,
  isFollowingPresenterView = false,
  canFollowPresenterView = false,
  isPresenterViewOwner = false,
  isPresenterViewFollowedByOthers = false,
  presenterViewName = null,
  presenterViewColor = null,
  onFollowPresenterView,
  onUnfollowPresenterView,
  presenterView,
  onPresenterViewChange,
  onManualPanStart,
  signOutAction,
  sessionKind,
  hmwDecidedIssue,
  decidedHmw,
  issueReference,
  hmwReference,
  onAddPrivateNote,
  noteCreationPending = false,
  noteCreationReceipt,
  continuation,
  continuationPick,
  boardMap,
  boardPicks,
  strokes,
  boardImages,
  promptTool,
  sidePanel,
  freePresentation,
  freePresentationStatus,
  freeInvestmentControl,
  onAddStroke,
  onEraseStrokes,
  onRestoreStrokes,
  shapeBoard,
  branches,
  leftBranches,
  onGrowBranch,
  branchDraftColor,
  branchStartNoteId,
  onBranchStartHandled,
  onConnectBranch,
  onMindMapDropIntent,
  onDisconnectBranch,
  onBranchToolUsed,
  onDuplicateNotes,
  onPlaceNotes,
  onFreeBoardHoldChange,
  boardFeatures,
  noteStyle,
  freeBoardRoom = false,
  startPhase = DEFAULT_START_PHASE,
  noteCreationSupported = true,
  composerDraftKey,
  onPrivateNoteContentChange,
  onPrivateNoteDelete,
  onNoteContentChange,
  draftValue,
  onDraftChange,
  onDraftCompositionStart,
  onDraftCompositionEnd,
  onNoteDelete,
  onNoteExclude = () => undefined,
  onNoteRestore = () => undefined,
  onNoteCommentAdd,
  onNoteCommentDelete,
  onGroupCreate,
  onGroupUpdateName,
  onGroupDelete,
  onGroupArrange,
  onNoteVote,
  onNoteVoteRemove,
  onNoteVoteStickerRemove,
  onVoteWithdrawOne,
  onNoteVoteStickerMove,
  pendingVoteOperations,
  voteFeedback,
  onNoteDecide,
  onDecisionClear,
  onPublishOutcome,
  onNoteBringToFront,
  onRestartWriting = () => undefined,
  onRunoff = () => undefined,
  onLeave,
  leaveFailure,
  isLeaving,
  onNextPhase,
  onTimerStart,
  onTimerPause,
  onTimerResume,
  onTimerExtend,
  onTimerStop,
  onTimerReset,
}: RoomBoardViewProps) {
  const t = useTranslations("app.boardFlow");
  const isPhoneBoardWidth = usePhoneBoard();
  const locale = useLocale() === "en" ? "en" : "ja";
  // 候補の軸は、見る人の言語の名前でボード全体に出す。
  const ideaMapSettings = useMemo(
    () =>
      serverIdeaMapSettings &&
      localizeIdeaMapSettings(serverIdeaMapSettings, locale),
    [serverIdeaMapSettings, locale],
  );
  const isRemovingMember = memberRemoval?.pending ?? false;
  const phaseKey =
    phase.kind === "step" ? `${phase.phase}-${phase.step}` : "lobby";

  // スマホ縦のステップは、フォロー中の帯を出さない。盤面を自分で動かして外れたときだけ、
  // 「発表に戻る」を出す（案 B）。フリーボードは今のまま。
  const isPhoneStepBoard = isPhoneBoardWidth && phase.kind === "step";
  const presenterViewStatusControl = isPhoneStepBoard ? (
    !isPresenterViewOwner &&
    canFollowPresenterView &&
    !isFollowingPresenterView ? (
      <button
        type="button"
        className="pointer-events-auto h-10 rounded-lg border bg-background px-3 text-sm font-medium shadow-tool hover:bg-muted"
        onClick={onFollowPresenterView}
      >
        {t("returnToPresentation")}
      </button>
    ) : null
  ) : isPresenterViewOwner &&
    isPresenterViewFollowedByOthers &&
    presenterViewColor ? (
    <div
      role="status"
      className="pointer-events-auto flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm shadow-tool"
      style={{
        borderColor: NOTE_COLOR_STYLES[presenterViewColor].accentColor,
      }}
    >
      <span
        aria-hidden="true"
        className="size-2 shrink-0 rounded-full"
        style={{
          backgroundColor: NOTE_COLOR_STYLES[presenterViewColor].accentColor,
        }}
      />
      <span>{t("followingView")}</span>
    </div>
  ) : isFollowingPresenterView &&
    !isPresenterViewOwner &&
    presenterViewName &&
    presenterViewColor ? (
    <div
      className="pointer-events-auto flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm shadow-tool"
      style={{
        borderColor: NOTE_COLOR_STYLES[presenterViewColor].accentColor,
      }}
    >
      <span
        aria-hidden="true"
        className="size-2 shrink-0 rounded-full"
        style={{
          backgroundColor: NOTE_COLOR_STYLES[presenterViewColor].accentColor,
        }}
      />
      <span className="whitespace-nowrap">
        {t("followingPresenter", { name: presenterViewName })}
      </span>
      <button
        type="button"
        className="whitespace-nowrap rounded-lg px-2 py-1 hover:bg-muted"
        onClick={onUnfollowPresenterView}
      >
        {t("stopFollowing")}
      </button>
    </div>
  ) : !isPresenterViewOwner && canFollowPresenterView ? (
    <button
      type="button"
      className="pointer-events-auto rounded-lg border bg-background px-3 py-2 text-sm font-medium shadow-tool hover:bg-muted"
      style={{
        borderColor: presenterViewColor
          ? NOTE_COLOR_STYLES[presenterViewColor].accentColor
          : undefined,
      }}
      onClick={onFollowPresenterView}
    >
      {t("followPresenter")}
    </button>
  ) : null;
  // フリーボードは下に書く欄があるので、フォローの帯はその上（盤面の下の列）に積む。
  const bottomPresenterViewStatusControl =
    phase.kind === "free" ? null : presenterViewStatusControl;
  const shouldExpandPrivateNotes = isPersonalWritingStep(phase);
  const currentWritingInterview =
    phase.kind === "step" && isPersonalWritingStep(phase)
      ? writingInterviews.find(
          (item) => item.phase === phase.phase && item.step === phase.step,
        )
      : undefined;
  const isProblemWriting =
    phase.kind === "step" && phase.phase === 1 && isPersonalWritingStep(phase);
  const isIdeaWriting =
    phase.kind === "step" && phase.phase === 3 && isPersonalWritingStep(phase);
  const selection = useCanvasSelection({
    viewportRef: interactions.boardScrollerRef,
    notes: [...notes, ...interactions.privateNotes],
    picks: boardPicks?.picks,
  });
  const selectedNoteIds = selection.selectedNoteIds;
  const onCameraSelectionChange = interactions.onSelectionChange;
  const onPickedNotesChange = boardPicks?.onNoteSelectionChange;
  useEffect(() => {
    onCameraSelectionChange?.(selectedNoteIds);
    onPickedNotesChange?.(selectedNoteIds);
  }, [onCameraSelectionChange, onPickedNotesChange, selectedNoteIds]);
  const noteRequest = boardPicks?.noteRequest;
  const replaceNoteSelection = selection.replaceSelection;
  useEffect(() => {
    if (noteRequest && noteRequest.key > 0)
      replaceNoteSelection(noteRequest.ids);
  }, [noteRequest, replaceNoteSelection]);
  const selectedNoteId =
    selectedNoteIds.length === 1 ? selectedNoteIds[0] : null;
  const setSelectedNoteId = selection.selectNote;
  const [chosenTool, setInteractionTool] = useState<CanvasTool>("select");
  const [rootPointerPressed, setRootPointerPressed] = useState(false);
  const rootPressRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    didDrag: boolean;
    canvas: boolean;
    owner: HTMLElement;
  } | null>(null);
  const cancelledRootPointerRef = useRef<number | null>(null);
  const rejectedVotePointersRef = useRef(new Set<number>());
  const rejectedVoteClickOwnersRef = useRef(new Set<HTMLElement>());
  const suppressCanvasClickRef = useRef(false);
  const cancelRootPress = useCallback((): boolean => {
    const press = rootPressRef.current;
    if (!press) return false;
    rootPressRef.current = null;
    cancelledRootPointerRef.current = press.pointerId;
    setRootPointerPressed(false);
    suppressCanvasClickRef.current = true;
    if (press.owner.hasPointerCapture?.(press.pointerId))
      press.owner.releasePointerCapture(press.pointerId);
    return true;
  }, []);
  // 決定のステップで自分が選んでいるモード。「決定する」モードは各自の画面だけが持ち、
  // RoomDO にも載せない。ほかの人が切り替え・決定・取り消しをしても、自分が選んだモードは変えない。
  // deciding は、自分が付箋を押してから決定が届くまでの間（モードの外に見せ、もう 1 枚を押させない）。
  // exclude は「除外」のはんこを手に取っている間（押した付箋を除外し、除外した付箋は戻す）。
  const [adoptChoice, setAdoptChoice] = useState<
    "decide" | "normal" | "deciding" | "exclude"
  >("decide");
  // 決選投票に使う付箋を選んでいる間だけ、選んだ付箋の id を持つ（自分の画面だけ）。
  // 始めて予告が出ている間も持ち、「まって！」で止まったら選んでいた画面へ戻る。
  const [runoffPicks, setRunoffPicks] = useState<ReadonlySet<string> | null>(
    null,
  );
  const [expandPrivateNotesRequest, setExpandPrivateNotesRequest] = useState(0);
  const privateNoteAddRef = useRef<((content?: string) => void) | null>(null);
  // 2-1の問いの型・3-1の考えるヒントの書き出しは、＋で足すときと同じ経路で
  // マイ付箋を作る。できた付箋はそのまま書ける状態になり、言葉の後ろから続きを書ける。
  const handleHelpStarterSelect = (content: string) => {
    if (timer.status !== "running") return;
    privateNoteAddRef.current?.(content);
    setExpandPrivateNotesRequest((request) => request + 1);
  };
  const composingRef = useRef(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [voteStickerDrag, setVoteStickerDrag] =
    useState<VoteStickerDrag | null>(null);
  const [isVoteStickerReturnDropTarget, setIsVoteStickerReturnDropTarget] =
    useState(false);
  const voteStickerDragRef = useRef<VoteStickerDrag | null>(null);
  const cancelledCanvasKeyClicksRef = useRef(new Set<HTMLElement>());
  // フリーボードの投票モード。FigJam の投票のように、いつでも入って抜けられる（人ごとの切り替え）。
  const [freeVoteMode, setFreeVoteMode] = useState(false);
  // フリーボードの決定するモード。投票と同じく、右上の「タイマー・投票・決定」からいつでも入って抜ける。
  const [freeDecideMode, setFreeDecideMode] = useState(false);
  // 発表ごとの投資（ADR 0049）の間は投票モードに入らない。ほかの人が投資つきの発表を始めたら、投票モードを抜ける。
  const freeInvesting =
    phase.kind === "free" && Boolean(freePresentation?.investing);
  useEffect(() => {
    if (freeInvesting) setFreeVoteMode(false);
  }, [freeInvesting]);
  const isFreeVoting = phase.kind === "free" && freeVoteMode;
  const isVoting = isVotingStep(phase) || isFreeVoting;
  const [selectedVoteKind, setSelectedVoteKind] = useState<DotVoteKind | null>(
    null,
  );
  const [voteStampPointer, setVoteStampPointer] =
    useState<VoteStampPointer | null>(null);
  // シールを持つ・引く間に、カーソルの下で票を受ける付箋（貼るときと同じ hit test）。
  const [voteHoverNoteId, setVoteHoverNoteId] = useState<string | null>(null);
  // 付箋のコメント（ADR 0070）。書く・共有のステップ以外で、道具の列から書くモードに入って付箋を押す。
  // 開いている付箋は 1 枚だけ。write は書くために開いた（欄にフォーカスを入れる）。
  const commentsEnabled = canCommentAt(phase);
  const [commentMode, setCommentMode] = useState(false);
  const [openComment, setOpenComment] = useState<{
    noteId: string;
    write: boolean;
  } | null>(null);
  // 書けないステップへ移ったら閉じる。シールを持ったら、書くモードを抜ける（同時に持たない）。
  if (!commentsEnabled && (commentMode || openComment !== null)) {
    setCommentMode(false);
    setOpenComment(null);
  }
  if (commentMode && selectedVoteKind !== null) setCommentMode(false);
  const isCommenting = commentsEnabled && commentMode;
  const suppressPaletteSelectRef = useRef(false);
  // 直前の押下が指かどうか。指で貼ったあとは、指の位置にシールの影を残さない。
  const lastPointerTypeRef = useRef<string | null>(null);
  const previousPhase = useRef({ phase, phaseRevision, rollbackRevision });
  const [isMounted, setIsMounted] = useState(false);
  const phasePermissions = getBoardPermissions(phase, decision !== null);
  // 選択して貼る間も、ドラッグの閾値に達する前の押下中も、共有付箋の移動を止める。
  const isVoteStickerHeld =
    selectedVoteKind !== null || voteStickerDrag !== null;
  const isPhoneBoard = usePhoneBoard();
  // スマホ縦は下にシールの置き場などその時の操作があるので、通知は上に出して隠さない。
  // 上端のタイマーのゲージ（h-9）の下から始め、一時停止・延長のボタンを隠さない。
  // ステップの間は、上の帯（ステップの並びと「→」）の下端のさらに下に出し、帯を隠さない。
  useToasterPosition(isPhoneBoard ? "top-center" : null, {
    offsetTop: "calc(var(--board-phone-step-bar-bottom, 2.25rem) + 0.5rem)",
    closeInside: true,
  });
  // スマホ縦には選択と手のひらの切り替えが無い（指は 1 本で盤面を動かせる）。広い幅で手のひらを
  // 選んだまま幅が狭まっても戻せなくならないよう、スマホ縦では選択として扱う。
  // ペンはスマホ縦でも、フリーボードの道具の列から入ってやめられる。
  // ペン・文字・図形はフリーボードでいつも持てる。フリーボードを出たら、ペンを使っていた人は選択に戻る。
  const penAvailable = phase.kind === "free" && onAddStroke !== undefined;
  // スマホ縦のフリーボードは、押すたびに入る・やめるペンだけを選べる（手のひらは選択として扱う）。
  const interactionTool: CanvasTool = isDrawingTool(chosenTool)
    ? penAvailable
      ? chosenTool
      : "select"
    : isPhoneBoard
      ? "select"
      : chosenTool;
  useEffect(() => {
    if (!penAvailable && isDrawingTool(chosenTool))
      setInteractionTool("select");
  }, [penAvailable, chosenTool]);
  // スマホ縦の投票中は、指で付箋を押したときに貼るつもりが動かしてしまわないよう、
  // シールを選んでいなくても付箋の移動を止める（F1）。広い幅は今までどおり、
  // シールを持っている間だけ止める。
  const isPhoneVoting = isPhoneBoard && isVoting;
  // フリーボードでグループ分けを切っている間は、枠・名前・グループにする操作・AI の入口を出さない。
  // グループは消さずに残し、入れ直すと同じ形で出る。
  const freeGroupingOff =
    phase.kind === "free" &&
    !isBoardFeatureOn(boardFeatures?.features, "grouping");
  // 「このグループで確定」した間は、枠と名前は見せたまま、グループを変える入口を出さない（RoomDO も受けない）。
  // 付箋は動かせる。本流の投票後の整理の固定（groupingLocked）と同じ見た目にする。
  const freeGroupingLocked =
    phase.kind === "free" &&
    !freeGroupingOff &&
    !isBoardFeatureOn(boardFeatures?.features, "groupingEditable");
  // 同じフェーズで投票・2軸・決定を通った後の整理では、グループの中身と名前を変えない（RoomDO も受けない）。
  // 本流のグループは近さで決まるので、付箋も動かさない。
  const groupingLocked = isGroupingLockedStep(
    phase,
    readFlowSteps({
      steps: flowSteps ?? undefined,
      skippedSteps,
      startPhase,
    }),
  );
  const permissions = {
    ...phasePermissions,
    canShowVote: phasePermissions.canShowVote || isFreeVoting,
    canVote: phasePermissions.canVote || isFreeVoting,
    // フリーボードの投票中・決定中は、票と決定が指す物を変えないよう、グループを変えない。
    canGroupNote:
      phasePermissions.canGroupNote &&
      !isFreeVoting &&
      !(phase.kind === "free" && freeDecideMode) &&
      !freeGroupingOff &&
      !freeGroupingLocked &&
      !groupingLocked,
    canMoveNote:
      phasePermissions.canMoveNote &&
      !isVoteStickerHeld &&
      !isPhoneVoting &&
      !groupingLocked,
  };
  const moveHistoryControls = moveHistory && {
    ...moveHistory,
    undo: {
      ...moveHistory.undo,
      disabled: moveHistory.undo.disabled || isVoteStickerHeld || isPhoneVoting,
      reason: isVoteStickerHeld
        ? t("moveUndoBlocked")
        : isPhoneVoting
          ? t("moveBlockedWhileVoting")
          : moveHistory.undo.reason,
    },
    redo: {
      ...moveHistory.redo,
      disabled: moveHistory.redo.disabled || isVoteStickerHeld || isPhoneVoting,
      reason: isVoteStickerHeld
        ? t("moveRedoBlocked")
        : isPhoneVoting
          ? t("moveBlockedWhileVoting")
          : moveHistory.redo.reason,
    },
  };
  // 選んでいた付箋が元に戻す・ほかの人の操作で板から消えると、フォーカスが body に落ちて
  // 板の Ctrl/⌘+Z が届かなくなる。body に落ちたキーだけ、板と同じ条件で元に戻す・やり直すへ渡す。
  const bodyHistoryKeyRef = useRef<(event: KeyboardEvent) => void>(() => {});
  bodyHistoryKeyRef.current = (event) => {
    if (
      !moveHistoryControls ||
      event.target !== document.body ||
      isVoteStickerHeld ||
      voteStickerDragRef.current !== null ||
      !(event.ctrlKey || event.metaKey) ||
      event.altKey ||
      event.key.toLowerCase() !== "z" ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.repeat ||
      document.querySelector(
        '[role="dialog"], [role="alertdialog"], dialog[open]',
      ) ||
      hasActiveCanvasGesture()
    )
      return;
    const action = event.shiftKey
      ? moveHistoryControls.redo
      : moveHistoryControls.undo;
    if (moveHistoryControls.pending || action.disabled) return;
    event.preventDefault();
    if (event.shiftKey) moveHistoryControls.onRedo();
    else moveHistoryControls.onUndo();
  };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) =>
      bodyHistoryKeyRef.current(event);
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
  // 流れに沿うステップは、タイマーが動いている間だけ板を触れる。フリーボードのタイマーは
  // 目安として押した人が始めるだけなので、止まっていても板を触れる（サーバーと同じ）。
  const boardInteractionBlocked =
    phase.kind !== "free" &&
    (timer.status === "idle" || timer.status === "paused");
  // 決定ステップは、入った時点で決定するモードにしておく（2026-12-08 のオーナーの指摘：
  // ステップに入ってから下でモードを選ぶのが手間）。途中から入った人・再読み込みした人も同じ。
  // スマホ縦は候補を押すとシートで読んでから決める。それより広い幅は、はんこのカーソル
  // （room-board-canvas）で示し、マウスは 1 回のクリック、タブレットは 2 回目のタップで決める。
  // モードは人ごと（2026-12-15 のオーナーの指摘）。人がキャンセル・Escape で普通のモードへ抜けたら、
  // 同じステップのうちは、ほかの人が決定しても取り消しても戻さない（本人は下の入口から戻せる）。
  // ステップが変わったら決定するモードに入り直す。決定がある間は決められないので、誰の画面もモードの外になる。
  const decidedNoteId = decision?.noteId ?? null;
  const [adoptSeen, setAdoptSeen] = useState({ phaseKey, decidedNoteId });
  if (
    adoptSeen.phaseKey !== phaseKey ||
    adoptSeen.decidedNoteId !== decidedNoteId
  ) {
    setAdoptSeen({ phaseKey, decidedNoteId });
    // 自分が押した決定が届いたら、選んでいたモード（決定する）に戻しておく。取り消されたら、そのまま選び直せる。
    if (adoptSeen.phaseKey !== phaseKey || adoptChoice === "deciding")
      setAdoptChoice("decide");
    // ステップが変わった・決まった・取り消されたら、決選投票の付箋選びはやめる。
    setRunoffPicks(null);
    // フリーボードは、決まったら決定するモードを抜け、普通の板に戻す。
    if (decidedNoteId !== null) setFreeDecideMode(false);
  }
  // コメントの道具を持っている間は決定するモードの外に置く（道具を置けば、選んでいたモードに戻る）。
  const isAdoptMode =
    (phase.kind === "free"
      ? freeDecideMode
      : adoptChoice === "decide" && runoffPicks === null) &&
    !isCommenting &&
    phasePermissions.canDecide &&
    !boardInteractionBlocked &&
    connectionStatus === "open" &&
    confirmedNotes.some(
      (note) => note.visibility === "shared" && !note.excluded,
    );
  // 「除外」のはんこを手に取っている間。押した付箋を除外し、除外した付箋は戻す。続けて押せる。
  const isExcludeMode =
    phase.kind === "step" &&
    isResultStep(phase) &&
    adoptChoice === "exclude" &&
    !isCommenting &&
    runoffPicks === null &&
    decision === null &&
    phasePermissions.canExcludeNote &&
    !boardInteractionBlocked &&
    connectionStatus === "open";

  // スマホ縦の「考えるヒント」は閉じると札ごと消えるので、開いたヒントのボタンへフォーカスを戻す。
  const isHelpOpen = help?.isOpen === true;
  const wasHelpOpenRef = useRef(isHelpOpen);
  useEffect(() => {
    const wasOpen = wasHelpOpenRef.current;
    wasHelpOpenRef.current = isHelpOpen;
    if (!wasOpen || isHelpOpen || !isPhoneBoard) return;
    const active = document.activeElement;
    if (
      active !== null &&
      active !== document.body &&
      active.closest('[data-testid="board-help-panel"]') === null
    )
      return;
    interactions.boardRootRef.current
      ?.querySelector<HTMLElement>('[data-testid="board-hint-button"]')
      ?.focus();
  }, [isHelpOpen, isPhoneBoard, interactions.boardRootRef]);
  // スマホ縦で、指で引いて動かした付箋。動かした後も選んだままだが、シートは出さず盤面を隠さない。
  // 改めてタップしたら出す。
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  if (draggedNoteId !== null && draggedNoteId !== selectedNoteId)
    setDraggedNoteId(null);
  // スマホ縦で共有の付箋を 1 枚タップで選ぶと、下のシートにその付箋でできる操作を出す（C1）。
  // 盤面の倍率では小さくて書きにくいので、「直す」はキーボードの上の大きなカードで直す。
  // 操作が 1 つも無いステップ（投票・決定・結果）では、選んでもシートを出さない。
  const selectedSharedNote =
    isPhoneBoard &&
    !isAdoptMode &&
    !isVoting &&
    selectedNoteId !== null &&
    selectedNoteId !== draggedNoteId
      ? (confirmedNotes.find(
          (note) =>
            note.id === selectedNoteId &&
            note.visibility === "shared" &&
            !note.excluded,
        ) ?? null)
      : null;
  const canEditSelectedNote =
    selectedSharedNote !== null &&
    !boardInteractionBlocked &&
    permissions.canEditNote &&
    canRewriteBoardNote(phase, selectedSharedNote, currentUserId, {
      voting: isFreeVoting,
      decidedNoteId: decision?.noteId,
    }) &&
    !outcomePublished;
  const [editCardNoteId, setEditCardNoteId] = useState<string | null>(null);
  const editCardNote =
    canEditSelectedNote && editCardNoteId === selectedSharedNote?.id
      ? selectedSharedNote
      : null;
  if (editCardNoteId !== null && editCardNote === null) setEditCardNoteId(null);

  // スマホ縦の 2 軸マップでは、マップ全体を入れると付箋が小さく、指で狙って運びにくい。
  // 付箋を選んでからマップの置きたい所をタップすると、そこを中心に置く（E1）。
  // マイ付箋（3-2 の自分の番）は出し、共有付箋はドラッグと同じ移動の経路で動かす。
  // 置く付箋は、今選んでいる付箋。マップの背景を押すと離したときに選択が外れるので、
  // 押した時点で選んでいた付箋を押下と一緒に覚えておく。選択を外した後は置かない。
  const usesPhoneMapPlacement =
    isPhoneBoard &&
    isIdeaMapViewportStep(phase) &&
    !isVoting &&
    !isResultStep(phase) &&
    !isAdoptMode &&
    !boardInteractionBlocked &&
    !outcomePublished &&
    connectionStatus === "open";
  const canPublishPrivateNoteOnMap = canPublishNoteInTurn(
    phase,
    sharing,
    currentUserId,
  );
  const findMapPlacementNote = (noteId: string | null) => {
    // 引いて動かした付箋は、置き先の案内（シート）を出していないので、背景のタップで動かさない。
    if (!usesPhoneMapPlacement || noteId === null || noteId === draggedNoteId)
      return null;
    const privateNote = canPublishPrivateNoteOnMap
      ? interactions.privateNotes.find((note) => note.id === noteId)
      : undefined;
    if (privateNote) return privateNote;
    return permissions.canMoveNote
      ? (confirmedNotes.find(
          (note) =>
            note.id === noteId &&
            note.visibility === "shared" &&
            !note.excluded,
        ) ?? null)
      : null;
  };
  const mapPlacementSharedNote = (() => {
    const note = findMapPlacementNote(selectedNoteId);
    return note?.visibility === "shared" ? note : null;
  })();
  // 指で押した背景はカメラがパンの開始として扱い、クリックを抑える。押した位置を覚えておき、
  // 動かさずに離したタップだけを置き先にする。
  const mapPlacementPressRef = useRef<{
    x: number;
    y: number;
    noteId: string | null;
  } | null>(null);
  const closeMapPlacement = () => setSelectedNoteId(null);
  // スマホ縦の整理のステップでは、選んだ付箋をグループの一覧から選んで、そのグループの隣へ動かす（D1）。
  // 動かす処理はドラッグと同じ移動の経路を使う。
  const groupMoveNote =
    isPhoneBoard &&
    isGroupingStep(phase) &&
    permissions.canMoveNote &&
    !boardInteractionBlocked &&
    !outcomePublished &&
    // 移動を元に戻している間は動かせないので、一覧を出さない。
    !moveHistory?.pending &&
    connectionStatus === "open"
      ? selectedSharedNote
      : null;
  const groupMoveTargets =
    groupMoveNote !== null
      ? getGroupMoveTargets(groupMoveNote.id, confirmedNotes, groups)
      : [];
  // 動かした後も選んだままにし、どこへ動かしたか（置けなかったか）をシートで知らせる。
  // 行き先が画面の外でも、動いたことが分かる。
  const [groupMoveResult, setGroupMoveResult] = useState<{
    noteId: string;
    result: { kind: "moved"; name: string } | { kind: "failed" };
  } | null>(null);
  // 選択を外したり別の付箋を選んだりしたら、前の結果は出さない。
  if (groupMoveResult !== null && groupMoveResult.noteId !== selectedNoteId)
    setGroupMoveResult(null);
  const moveSelectedNoteToGroup = (noteId: string, groupId: string) => {
    const target = groupMoveTargets.find((group) => group.id === groupId);
    if (!target) return;
    const position = findGroupMovePosition(
      noteId,
      confirmedNotes,
      target.memberIds,
    );
    if (!position) {
      setGroupMoveResult({ noteId, result: { kind: "failed" } });
      return;
    }
    if (interactions.onNoteMoveTo?.(noteId, position.x, position.y))
      setGroupMoveResult({
        noteId,
        result: { kind: "moved", name: target.name },
      });
  };
  // 選んだ付箋のシートは、直せるとき（C1）か、マップの置き先を選ぶとき（E1）か、
  // グループへ移動できるとき（D1）に出す。
  const selectedNoteSheet =
    editCardNote !== null
      ? null
      : canEditSelectedNote
        ? selectedSharedNote
        : (mapPlacementSharedNote ??
          (groupMoveTargets.length > 0 ? groupMoveNote : null));

  // スマホ縦は、付箋を長押しすると除外（決定のステップ）とコメントのシートを出す（案 B）。
  // 短いタップは今までどおり（決定のステップでは決める）。
  const [longPressNoteId, setLongPressNoteId] = useState<string | null>(null);
  const longPressRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const canExcludeOnLongPress =
    phase.kind === "step" &&
    isResultStep(phase) &&
    phasePermissions.canExcludeNote &&
    decision === null &&
    !boardInteractionBlocked &&
    connectionStatus === "open";
  const longPressNote =
    isPhoneBoard && longPressNoteId !== null
      ? (confirmedNotes.find(
          (note) => note.id === longPressNoteId && note.visibility === "shared",
        ) ?? null)
      : null;
  if (longPressNoteId !== null && longPressNote === null)
    setLongPressNoteId(null);
  const clearLongPress = () => {
    if (longPressRef.current) clearTimeout(longPressRef.current.timer);
    longPressRef.current = null;
  };
  useEffect(
    () => () => {
      if (longPressRef.current) clearTimeout(longPressRef.current.timer);
    },
    [],
  );

  const cancelVoteDrag = useCallback((): boolean => {
    const current = voteStickerDragRef.current;
    if (!current) return false;
    voteStickerDragRef.current = null;
    setVoteStickerDrag(null);
    setIsVoteStickerReturnDropTarget(false);
    if (rootPressRef.current?.pointerId === current.pointerId) {
      rootPressRef.current = null;
      setRootPointerPressed(false);
    }
    suppressCanvasClickRef.current = true;
    if (current.stickerId === null) suppressPaletteSelectRef.current = true;
    if (current.owner?.hasPointerCapture?.(current.pointerId))
      current.owner.releasePointerCapture(current.pointerId);
    return true;
  }, []);

  // 速く振りながら離すと、捕捉を失い、ボタンが離れた移動が離す合図より先に届く。
  // 範囲選択・投票シール・押下は、離す合図を待つ間は取り消さず、待っても届かなければ取り消す。
  // 付箋の掴み（移動中）の待ちは、盤面の操作（interactions）が持つ。
  const releaseWait = useReleaseWait((pointerId) => {
    if (voteStickerDragRef.current?.pointerId === pointerId) cancelVoteDrag();
    if (selection.hasPointer(pointerId)) selection.cancel();
    if (rootPressRef.current?.pointerId === pointerId) cancelRootPress();
  });

  useEffect(() => {
    if (!boardInteractionBlocked) return;

    // ドラッグ中のシールとポインターキャプチャを解除する。
    cancelVoteDrag();

    // パレットで選択中のシールも解除する。
    setSelectedVoteKind(null);
    setVoteStampPointer(null);
  }, [boardInteractionBlocked, cancelVoteDrag]);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    const previous = previousPhase.current;
    const phaseChanged =
      previous.phase.kind !== phase.kind ||
      (previous.phase.kind === "step" &&
        phase.kind === "step" &&
        (previous.phase.phase !== phase.phase ||
          previous.phase.step !== phase.step));
    if (
      !phaseChanged &&
      previous.phaseRevision === phaseRevision &&
      previous.rollbackRevision === rollbackRevision
    )
      return;
    previousPhase.current = { phase, phaseRevision, rollbackRevision };
    const selected = interactions.privateNotes.find(
      (note) => note.id === selectedNoteId,
    );
    // 変換中の本人の個人付箋は、同段階の共有へ移っても入力要素と選択を保つ。
    // 復元・別段階・共有付箋・編集できない工程では従来どおり解除する。
    const continuePrivateEditing =
      composingRef.current &&
      previous.phase.kind === "step" &&
      isPersonalWritingStep(previous.phase) &&
      phase.kind === "step" &&
      isSharingStep(phase) &&
      previous.phase.phase === phase.phase &&
      previous.rollbackRevision === rollbackRevision &&
      connectionStatus === "open" &&
      permissions.canEditNote &&
      !outcomePublished &&
      selected?.visibility === "private" &&
      selected.authorId === currentUserId &&
      !selected.excluded;
    cancelRootPress();
    selection.cancel();
    interactions.cancelCurrentNoteDrag(true);
    interactions.cancelPan?.();
    cancelVoteDrag();
    if (!continuePrivateEditing) setSelectedNoteId(null);
    if (phaseChanged && shouldExpandPrivateNotes && !isAdditionalWriting)
      setExpandPrivateNotesRequest((request) => request + 1);
  }, [
    phase,
    phaseRevision,
    rollbackRevision,
    connectionStatus,
    permissions.canEditNote,
    outcomePublished,
    interactions.privateNotes,
    currentUserId,
    selectedNoteId,
    cancelRootPress,
    shouldExpandPrivateNotes,
    isAdditionalWriting,
    selection.cancel,
    interactions.cancelCurrentNoteDrag,
    interactions.cancelPan,
    cancelVoteDrag,
    setSelectedNoteId,
  ]);

  useEffect(() => {
    if (connectionStatus !== "open") {
      selection.cancel();
      interactions.cancelCurrentNoteDrag(true);
      interactions.cancelPan?.();
      cancelVoteDrag();
      cancelRootPress();
      setSelectedNoteId(null);
    } else if (isAdoptMode) setSelectedNoteId(null);
  }, [
    connectionStatus,
    isAdoptMode,
    cancelRootPress,
    selection.cancel,
    interactions.cancelCurrentNoteDrag,
    interactions.cancelPan,
    cancelVoteDrag,
    setSelectedNoteId,
  ]);

  // ほかの人の盤面には自分のカーソルが名前つきで出る。コメントを書いている間も出すと、
  // コメントが付いた瞬間に付箋の上にいた人が分かるので、その間は自分のカーソルを引っ込める（ADR 0070）。
  const hidesCursorForComment = isCommenting || openComment !== null;
  const onCursorHiddenChange = interactions.onCursorHiddenChange;
  useEffect(() => {
    onCursorHiddenChange?.(hidesCursorForComment);
  }, [onCursorHiddenChange, hidesCursorForComment]);

  useEffect(() => {
    interactions.onToolChange?.(interactionTool);
    interactions.onGestureBlockedChange?.(
      selection.hasGesture() ||
        interactions.isNoteDragging ||
        voteStickerDrag !== null ||
        rootPointerPressed,
    );
  });

  // 持ち替えられたかを返す。操作の途中などで持ち替えないときは false。
  function changeTool(tool: CanvasTool): boolean {
    if (
      // 図形・文字を置き終えた（離した）ときは、盤面の押下が片付く前に選択へ戻す。
      (rootPressRef.current !== null &&
        !rootPressRef.current.owner.closest("[data-shape-surface]")) ||
      selection.hasGesture() ||
      interactions.hasPan?.() ||
      interactions.isNoteDragging ||
      voteStickerDragRef.current ||
      interactions.boardScrollerRef.current?.querySelector(
        "[data-editing='true']",
      ) ||
      // 右上の「タイマー・投票・決定」の欄は、そこから投票に入るので持ち替えを止めない。
      // 付箋のコメントの欄も、開いたまま道具を持ち替えられる（持ち替えると閉じる）。
      document.querySelector(
        "[role='dialog']:not([data-free-board-session]):not([data-note-comments]):not([data-testid='note-comment-sheet']), [role='menu']",
      )
    )
      return false;
    setInteractionTool(tool);
    interactions.onToolChange?.(tool);
    // 道具を持ち替えたら、コメントを書くモードから抜け、開いていたコメントも閉じる。
    setCommentMode(false);
    setOpenComment(null);
    // ペン・文字・図形に持ち替えたら投票・決定するモードから抜ける（シールや決定と同時に持たない）。
    if (isDrawingTool(tool)) {
      setFreeVoteMode(false);
      setFreeDecideMode(false);
    }
    return true;
  }

  // コメントを書くモード。選択ツールに持ち替え、シール・投票・決定するモードと同時に持たない。
  function toggleComment(): void {
    const entering = !commentMode;
    if (entering && chosenTool !== "select" && !changeTool("select")) return;
    setCommentMode(entering);
    if (entering) {
      setFreeVoteMode(false);
      setFreeDecideMode(false);
      setSelectedVoteKind(null);
      setVoteStampPointer(null);
      setSelectedNoteId(null);
    } else setOpenComment(null);
  }

  function openNoteComment(noteId: string, write: boolean): void {
    // スマホ縦は下のシートに出す。選んだ付箋・決定のシートと重ねない。
    if (isPhoneBoard) setSelectedNoteId(null);
    // 開いた数を、読むためか書くためかだけで数える（本文・付箋は送らない）。同じ付箋の欄を開き直しても数えない。
    if (openComment?.noteId !== noteId)
      void captureAnalyticsEvent("note_comment_opened", {
        mode: write ? "write" : "read",
      });
    setOpenComment({ noteId, write });
  }

  function toggleFreeVote(): void {
    const entering = !freeVoteMode;
    // ペンを置けないときは投票モードに入らない（シールとペンを同時に持たない）。
    if (entering && isDrawingTool(chosenTool) && !changeTool("select")) return;
    setFreeVoteMode(entering);
    if (entering) {
      setFreeDecideMode(false);
      setCommentMode(false);
    }
    void captureAnalyticsEvent("free_board_vote_mode", {
      action: entering ? "enter" : "leave",
    });
  }

  function toggleFreeDecide(): void {
    const entering = !freeDecideMode;
    if (entering && isDrawingTool(chosenTool) && !changeTool("select")) return;
    setFreeDecideMode(entering);
    if (entering) {
      setFreeVoteMode(false);
      setCommentMode(false);
      setSelectedNoteId(null);
    }
    void captureAnalyticsEvent("free_board_decide_mode", {
      action: entering ? "enter" : "leave",
    });
  }

  useEffect(() => {
    // private placeholderでsurfaceが外れてbodyへfocusが移る場合も、
    // 所有中gestureの取消をtoolbarの選択解除より先に1段だけ扱う。
    function cancelOwnedGesture(event: KeyboardEvent): void {
      if (event.key !== "Escape" || event.isComposing || event.keyCode === 229)
        return;
      const target = event.target;
      if (
        !(target instanceof HTMLElement) ||
        target.closest(
          "input, textarea:not([data-note-key-target]), select, [contenteditable='true'], [role='dialog'], [role='menu']",
        )
      )
        return;
      const root = interactions.boardRootRef.current;
      if (target !== document.body && !root?.contains(target)) return;
      if (target.closest("details[open]")) return;
      if (event.defaultPrevented) {
        if (rootPressRef.current?.owner === target) cancelRootPress();
        return;
      }
      if (selection.cancel()) {
        // 開始前の選択を復元する。
      } else if (interactions.isNoteDragging) {
        interactions.cancelCurrentNoteDrag(true);
      } else if (interactions.hasPan?.()) {
        interactions.cancelPan?.();
      } else if (!cancelVoteDrag() && !cancelRootPress()) return;
      cancelRootPress();
      suppressCanvasClickRef.current = true;
      event.preventDefault();
      event.stopPropagation();
      if (!interactions.boardRootRef.current?.contains(target))
        interactions.boardScrollerRef.current?.focus({ preventScroll: true });
    }
    function handleKey(event: KeyboardEvent): void {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229)
        return;
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (
        target.closest(
          "input, textarea:not([data-note-key-target]), select, [contenteditable='true'], [role='dialog'], [role='menu']",
        )
      )
        return;
      const root = interactions.boardRootRef.current;
      // 投票後にコントロールがフォーカスを失っても、bodyからシール選択を解除できる。
      const canReleaseVoteSelection =
        target === document.body &&
        event.key === "Escape" &&
        selectedVoteKind !== null;
      if (!root?.contains(target) && !canReleaseVoteSelection) return;
      if (event.key === "Escape") {
        if (selectedVoteKind !== null) {
          setSelectedVoteKind(null);
          setVoteStampPointer(null);
          event.preventDefault();
          return;
        }
        if (isCommenting) {
          setCommentMode(false);
          setOpenComment(null);
          event.preventDefault();
          return;
        }
        if (isAdoptMode || isExcludeMode) {
          setAdoptChoice("normal");
          event.preventDefault();
          return;
        }
        if (rootPressRef.current) {
          cancelRootPress();
          suppressCanvasClickRef.current = true;
          event.preventDefault();
          return;
        }
        if (selection.selectionRef.current.length > 0) {
          selection.selectNote(null);
          event.preventDefault();
          return;
        }
        if (interactionTool === "hand" || isDrawingTool(interactionTool)) {
          changeTool("select");
          event.preventDefault();
        }
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const viewport = interactions.boardScrollerRef.current;
      if (target !== viewport && target.dataset.canvasBackground !== "true")
        return;
      const key = event.key.toLowerCase();
      if (key === "h" || key === "v") {
        changeTool(key === "h" ? "hand" : "select");
        event.preventDefault();
      } else if (key === "p" && penAvailable) {
        changeTool("pen");
        event.preventDefault();
      } else if (key === "t" && penAvailable && !event.shiftKey) {
        changeTool("text");
        event.preventDefault();
      }
    }
    function blur(): void {
      selection.cancel();
      interactions.cancelCurrentNoteDrag(true);
      cancelVoteDrag();
      cancelRootPress();
    }
    function cancelOutsidePointer(event: PointerEvent): void {
      if (
        event.target instanceof Node &&
        interactions.boardRootRef.current?.contains(event.target)
      )
        return;
      // root外へ終端が抜けても、終了したpointerの所有だけを解放する。
      const ownsPress = rootPressRef.current?.pointerId === event.pointerId;
      if (voteStickerDragRef.current?.pointerId === event.pointerId)
        cancelVoteDrag();
      if (!ownsPress) return;
      cancelRootPress();
      selection.cancel();
      interactions.cancelCurrentNoteDrag(true);
      interactions.cancelPan?.();
    }
    window.addEventListener("keydown", cancelOwnedGesture, true);
    window.addEventListener("keydown", handleKey);
    window.addEventListener("blur", blur);
    window.addEventListener("pointerup", cancelOutsidePointer, true);
    window.addEventListener("pointercancel", cancelOutsidePointer, true);
    return () => {
      window.removeEventListener("keydown", cancelOwnedGesture, true);
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("blur", blur);
      window.removeEventListener("pointerup", cancelOutsidePointer, true);
      window.removeEventListener("pointercancel", cancelOutsidePointer, true);
    };
  });

  useEffect(() => {
    if (isVoting) return;
    voteStickerDragRef.current = null;
    setVoteStickerDrag(null);
    setIsVoteStickerReturnDropTarget(false);
    setSelectedVoteKind(null);
    setVoteStampPointer(null);
  }, [isVoting]);

  // ハイドレーション直後の高速接続確立によるMismatchedを防ぐため、マウント完了までは接続中（非活性）扱いにする
  const isDisconnected = isMounted ? connectionStatus !== "open" : true;
  const canWriteComments =
    commentsEnabled &&
    onNoteCommentAdd !== undefined &&
    !isDisconnected &&
    !outcomePublished;
  // 開いていた付箋が消えた・本人だけに戻ったら閉じる。
  const openCommentNote =
    commentsEnabled && openComment !== null
      ? (interactions.notes.find(
          (note) =>
            note.id === openComment.noteId && note.visibility === "shared",
        ) ?? null)
      : null;
  if (openComment !== null && commentsEnabled && openCommentNote === null)
    setOpenComment(null);
  // スマホ縦のシートは外を押しても閉じない。付箋を選ぶ・候補を押すなどでほかのシートが開いたら、
  // コメントのシートを閉じて重ねない（開くときは逆に、ほかのシートを閉じてから開く）。
  if (isPhoneBoard && openComment !== null && selectedNoteSheet !== null)
    setOpenComment(null);
  // 検索の欄もシートと同じ画面の下に出るので、シートが開いたら閉じる。
  const closesNoteSearch =
    isPhoneBoard &&
    noteSearch?.open === true &&
    (openCommentNote !== null ||
      selectedNoteSheet !== null ||
      editCardNote !== null);
  const closeNoteSearch = useEffectEvent(() => noteSearch?.onOpenChange(false));
  useEffect(() => {
    if (closesNoteSearch) closeNoteSearch();
  }, [closesNoteSearch]);
  // フェーズの変わり目（課題 → 問い、問い → アイデア）に、盤面を引いて隣の盤面へ移る動きを重ねる。
  // 全員に同時に届く工程の更新を見て始めるので、参加者ごとにずれない。
  const phaseTransition = usePhaseTransition(
    phase,
    connectionStatus === "open",
  );
  const characterHint = useCharacterHint({
    phase,
    timer,
    serverOffsetMs: timerServerOffsetMs,
    noteCount: interactions.privateNotes.length,
    active: !isDisconnected,
    // 2-1の通常の発想支援は問いヒントに任せ、残り時間の通知は維持する。
    tipsEnabled: !isPhaseStep(phase, 2, 1),
    sharingRole: getSharingTimeUpRole(sharing, currentUserId),
    locale,
    customIdeaMapAxes: ideaMapSettings?.axisLabels ?? null,
    votingSkipped:
      phase.kind === "step" &&
      isVotingSkippedInSteps(
        boardFlowStepsOf(flowSteps, skippedSteps, startPhase),
        phase.phase,
      ),
  });
  const timerAlert = useTimerAlert({
    timer,
    serverOffsetMs: timerServerOffsetMs,
    active:
      !isDisconnected &&
      (phase.kind === "step" || phase.kind === "free") &&
      !outcomePublished,
  });
  // ステップガイドは全面を覆うので、開いている間は「あなたの番です！」を待たせ、閉じてから出す。
  const [settledStepGuideKey, setSettledStepGuideKey] = useState<string | null>(
    null,
  );
  const stepGuideKey = phase.kind === "step" ? defaultStepKeyOf(phase) : null;
  const stepGuideSettled =
    stepGuideKey !== null &&
    (settledStepGuideKey === stepGuideKey ||
      getStepGuideSlides(stepGuideKey).length === 0);
  useSharingGuideWait({
    sharing,
    active: !isDisconnected && isSharingStep(phase) && !outcomePublished,
    guideSettled: stepGuideSettled,
    onChange: onSharingGuide,
  });
  const ownTurnAlert = useOwnTurnAlert({
    sharing,
    currentUserId,
    active:
      !isDisconnected &&
      isSharingStep(phase) &&
      !outcomePublished &&
      stepGuideSettled,
  });
  // 1 度に出す知らせは 1 枚。重なったら、今から動く人への「あなたの番です！」を出す。
  const voteRemaining = {
    subjective: Math.max(
      0,
      DOT_VOTE_LIMITS.subjective -
        notes.reduce(
          (used, note) => used + note.dotVotes.subjective.ownCount,
          0,
        ),
    ),
    objective: Math.max(
      0,
      DOT_VOTE_LIMITS.objective -
        notes.reduce(
          (used, note) => used + note.dotVotes.objective.ownCount,
          0,
        ),
    ),
  }; // スマホ縦の投票は、ステップに入った時点で「イチオシ！」を持っておく（案 B）。
  // 使い切ると「需要ありそう」へ自動で持ち替えるので、4 票なら 4 回押すだけで終わる。
  // 自分で手放した後は、同じステップの間は持ち直さない。
  const phoneVoteAutoHoldKeyRef = useRef<string | null>(null);
  const phoneVoteAutoHoldKind: DotVoteKind | null =
    voteRemaining.subjective > 0
      ? "subjective"
      : voteRemaining.objective > 0
        ? "objective"
        : null;
  const phoneVoteAutoHoldKey =
    isPhoneBoard && isVotingStep(phase) && !boardInteractionBlocked
      ? `${phaseKey}:${phaseRevision ?? ""}`
      : null;
  useEffect(() => {
    if (
      phoneVoteAutoHoldKey === null ||
      phoneVoteAutoHoldKeyRef.current === phoneVoteAutoHoldKey
    )
      return;
    phoneVoteAutoHoldKeyRef.current = phoneVoteAutoHoldKey;
    if (phoneVoteAutoHoldKind !== null)
      setSelectedVoteKind((current) => current ?? phoneVoteAutoHoldKind);
  }, [phoneVoteAutoHoldKey, phoneVoteAutoHoldKind]);

  // 票が入る付箋は、シールを引いている間か、選んだシールがマウスに付いている間だけ見せる。
  const voteTargetNoteId =
    isVoting &&
    !isDisconnected &&
    !boardInteractionBlocked &&
    (voteStickerDrag !== null
      ? voteStickerDrag.didDrag
      : selectedVoteKind !== null &&
        voteRemaining[selectedVoteKind] > 0 &&
        voteStampPointer !== null)
      ? voteHoverNoteId
      : null;
  const selectedVoteRemaining =
    selectedVoteKind === null ? null : voteRemaining[selectedVoteKind];

  useEffect(() => {
    if (
      selectedVoteRemaining === null ||
      (!isDisconnected && selectedVoteRemaining > 0)
    ) {
      return;
    }
    setSelectedVoteKind(null);
    setVoteStampPointer(null);
  }, [isDisconnected, selectedVoteRemaining]);

  // 「次のステップへ」を進められない状態。
  // - 結果ステップ: 決定が確定するまで進めない（サーバーの遷移ゲートと対の
  // UI 側の入口無効化）
  const candidateNotes = confirmedNotes.filter(
    (note) => note.visibility === "shared" && !note.excluded,
  );
  const isNextPhaseBlocked =
    isCandidatePending ||
    isBoardAdvanceBlocked({
      phase,
      candidateCount: candidateNotes.length,
      decided: decision !== null,
      skippedSteps,
    }) ||
    // フリーボードから投票へ進むのは、書いた付箋があるときだけ（RoomDO と同じ）。
    (phase.kind === "free" &&
      !candidateNotes.some((note) => note.content.trim() !== ""));
  // フリーボードで、キャラが盤面の様子に合う「次の道具」を 1 つ差し出す。押すとその道具が開く。
  // スマホ縦はキャラの段を作らないので差し出さない。
  // 成果から続けたルーム（ADR 0044）はもう決め終えているので差し出さない。
  const freeNoteCount =
    phase.kind === "free"
      ? candidateNotes.filter((note) => note.content.trim() !== "").length
      : 0;
  const freeToolOffer = useFreeBoardToolOffer({
    active:
      phase.kind === "free" &&
      !isDisconnected &&
      !isPhoneBoard &&
      !outcomePublished &&
      !continuation,
    noteCount: freeNoteCount,
    busy:
      isFreeVoting ||
      isAdoptMode ||
      decision !== null ||
      Boolean(freePresentation?.presenting),
    timerIdle: timer.status !== "running" && timer.status !== "paused",
  });
  // キャラが話していない間だけ、差し出す一言をキャラの吹き出しに出す。
  // 吹き出しはキャラのものをそのまま使い、右上の操作を避ける配置と読み上げの枠を共にする。
  const freeToolOfferMessage = useFreeBoardToolOfferMessage(
    characterHint.message === null ? freeToolOffer.offer : null,
    freeNoteCount,
  );
  const characterMessage = characterHint.message ?? freeToolOfferMessage;
  // キャラがふだんのぞいている所。話すときはここから飛び出し、話し終えると戻る。
  const characterPerchRef = useRef<HTMLDivElement>(null);
  const decisionSmile = useDecisionSmile({ phaseKey, decidedNoteId });
  const [freeToolRequest, setFreeToolRequest] = useState<{
    tool: FreeBoardTool;
    key: number;
  } | null>(null);
  const takeFreeToolOffer = (offer: FreeBoardToolOffer) => {
    freeToolOffer.close();
    if (offer === "write") {
      // 書く欄は盤面の下の部品の中にあるので、画面から探して書き始められるようにする。
      document
        .querySelector<HTMLTextAreaElement>(
          '[data-testid="free-board-composer"] textarea',
        )
        ?.focus();
      return;
    }
    setFreeToolRequest((current) => ({
      tool: offer,
      key: (current?.key ?? 0) + 1,
    }));
  };
  // 完了できるか。並べ替えたルームは流れの最後のステップで、アイデアの決定が無くても完了できる。
  const completion = boardCompletionOf({
    phase,
    flowSteps: boardFlowStepsOf(flowSteps, skippedSteps, startPhase),
    ideaDecided: decision?.phase === 3,
    candidateCount: candidateNotes.length,
  });
  const hasFinalDecision =
    phase.kind === "free" ? decision?.phase === 3 : completion.canComplete;
  const outcomeIdea =
    decision?.phase === 3
      ? (notes.find((note) => note.id === decision.noteId)?.content ?? null)
      : null;
  // フリーボードから進んだ部屋とアイデアから始めた部屋は課題・問いを決めていないので、
  // 決めたアイデアだけで成果を組み立てる。
  const decidedOutcome =
    outcomeIdea === null
      ? null
      : freeBoardRoom || phase.kind === "free" || startPhase === 3
        ? { issue: null, hmw: null, idea: outcomeIdea }
        : // 自由に並べたルームは、決めていない課題・問いを空けたまま、決めたものだけで組み立てる。
          phase.kind === "step" && phase.stepKind !== undefined
          ? { issue: hmwDecidedIssue, hmw: decidedHmw, idea: outcomeIdea }
          : hmwDecidedIssue !== null && decidedHmw !== null
            ? { issue: hmwDecidedIssue, hmw: decidedHmw, idea: outcomeIdea }
            : null;
  // 参加者が 1 人（AI の席は数えない）なら、成果の見出しで「チーム」と言わない（ADR 0037）。
  const outcome =
    decidedOutcome !== null && members.length === 1
      ? { ...decidedOutcome, solo: true as const }
      : decidedOutcome;
  // 自分で確定を取り消した人は、普通のモードを選んでいても決定するモードに入り、そのまま選び直せる。
  // ほかの参加者の画面のモードは変えない。
  const clearDecision =
    onDecisionClear && !outcomePublished
      ? () => {
          setAdoptChoice("decide");
          onDecisionClear();
        }
      : undefined;
  const decisionContent =
    decision === null
      ? null
      : (notes.find((note) => note.id === decision.noteId)?.content ??
        t("selectedContent"));
  // 古い工程の予告は出さない（進んだ・戻った直後に届いた遅れた状態を見せない）。
  const shownAdvanceNotice =
    advanceNotice?.notice &&
    // フリーボードからも、投票へ進む前に同じ予告を出す。
    (phase.kind === "step" || phase.kind === "free") &&
    !outcomePublished &&
    advanceNotice.notice.phaseRevision === phaseRevision
      ? advanceNotice.notice
      : null;
  // 時間切れの予告の帯は「時間になりました」も伝えるので、同じ知らせを中央に重ねて帯の文を隠さない。
  const boardAlert = ownTurnAlert
    ? "yourTurn"
    : timerAlert === "timeUp" && shownAdvanceNotice !== null
      ? null
      : timerAlert;
  // 決選投票に回せる付箋（今のフェーズの共有の付箋。除外したものも選び直せる）。
  const runoffNotes = confirmedNotes.filter(
    (note) => note.visibility === "shared",
  );
  const loopControlsDisabled =
    isDisconnected ||
    isNextPhasePending ||
    isCandidatePending ||
    isRemovingMember ||
    shownAdvanceNotice !== null;
  // 決選投票の入口。決まる前の決定のステップで、選べる付箋が 2 枚以上あるときだけ出す。
  const runoffEntry =
    phase.kind === "step" &&
    isResultStep(phase) &&
    decision === null &&
    runoffPicks === null &&
    phasePermissions.canDecide &&
    runoffNotes.length >= 2
      ? {
          disabled: loopControlsDisabled || boardInteractionBlocked,
          onStart: () => {
            setSelectedNoteId(null);
            // 除外していない付箋を選んだ状態から始める。
            setRunoffPicks(
              new Set(
                runoffNotes
                  .filter((note) => !note.excluded)
                  .map((note) => note.id),
              ),
            );
          },
        }
      : undefined;
  const runoffPicking =
    runoffPicks === null
      ? null
      : {
          count: runoffNotes.filter((note) => runoffPicks.has(note.id)).length,
          onCancel: () => setRunoffPicks(null),
          onStart: () => {
            const ids = runoffNotes
              .filter((note) => runoffPicks.has(note.id))
              .map((note) => note.id);
            if (ids.length >= 2) onRunoff(ids);
          },
        };
  const boardRunoffPicks =
    runoffPicks === null
      ? null
      : {
          picked: runoffPicks,
          disabled: loopControlsDisabled,
          onToggle: (noteId: string) =>
            setRunoffPicks((current) => {
              if (current === null) return current;
              const next = new Set(current);
              if (next.has(noteId)) next.delete(noteId);
              else next.add(noteId);
              return next;
            }),
        };
  // スマホ縦は、決めた後の「確定済み」の帯を出さない。取り消しは付箋のはんこを押す（案 B）。
  // 下の台（選択・決定・除外）も出さない。押すと決め、除外は付箋の長押しで出す。決選投票の付箋選びの間だけ出す。
  const phaseLoopControls =
    isResultStep(phase) &&
    !(isPhoneBoard && (decisionContent !== null || runoffPicking === null)) ? (
      <PhaseLoopControls
        key={`${phaseKey}:${phaseRevision}:${connectionStatus}`}
        phase={phase}
        mode={
          adoptChoice === "exclude"
            ? "exclude"
            : adoptChoice === "normal" || candidateNotes.length === 0
              ? "normal"
              : "decide"
        }
        decisionContent={decisionContent}
        candidateCount={candidateNotes.length}
        hasExcludedNotes={confirmedNotes.some((note) => note.excluded)}
        disabled={loopControlsDisabled}
        selectionDisabled={boardInteractionBlocked}
        runoffPicking={runoffPicking}
        onModeChange={(mode) => {
          if (mode !== "normal") {
            setSelectedNoteId(null);
            setCommentMode(false);
          }
          setAdoptChoice(mode);
        }}
        onClearDecision={clearDecision}
      />
    ) : null;

  const isIdeaMapWorkspaceStep =
    isPhaseStep(phase, 3, 2) || isIdeaMappingStep(phase);
  const isWideBoard = useWideBoard();
  // 発表者の帯（共有中だけ出る）の出入りと交代で、上部の置き場所を測り直すための値。
  const sharingPresenterIndex =
    sharing?.status === "active" ? sharing.currentIndex : null;
  // 誰かが発表している間、ひらめは画面の左上の角に居続ける。番や一言が替わっても動かさない。
  const characterStays =
    isWideBoard && isSharingStep(phase) && sharingPresenterIndex !== null;
  const showsAutoGroup =
    autoGrouping !== undefined &&
    !isIdeaMapWorkspaceStep &&
    phase.kind !== "free" &&
    !groupingLocked;
  const autoGroupEntrance = useAutoGroupEntrance(
    showsAutoGroup && stepGuideSettled ? phaseKey : null,
  );
  const autoGroupControl =
    autoGrouping && showsAutoGroup ? (
      // ステップが変わったら付け直し、「AI の学習に使われません」の吹き出しをまた出す。
      <AutoGroupButton
        key={phaseKey}
        {...autoGrouping}
        connected={
          autoGrouping.connected && !isDisconnected && !boardInteractionBlocked
        }
        introReady={autoGroupEntrance.ready}
        introDelayMs={autoGroupEntrance.entering ? AUTO_GROUP_ENTRANCE_MS : 0}
      />
    ) : null;
  const demoNotesControl = demoNotes ? (
    <DemoNotesButton
      {...demoNotes}
      disabled={demoNotes.disabled || isDisconnected || boardInteractionBlocked}
    />
  ) : null;
  // フリーボードは下の書く欄の邪魔をしないよう、左の道具欄に置き、押すと案のカードを横に開く。
  const freeAiTool =
    autoGrouping &&
    phase.kind === "free" &&
    !freeGroupingOff &&
    !freeGroupingLocked
      ? (buttonClassName: string, side: "top" | "right") => (
          <AutoGroupButton
            {...autoGrouping}
            connected={
              autoGrouping.connected &&
              !isDisconnected &&
              !boardInteractionBlocked
            }
            variant="tool"
            triggerClassName={buttonClassName}
            side={side}
          />
        )
      : undefined;
  const progressBarControls =
    autoGroupControl !== null || demoNotesControl !== null ? (
      // 上部の操作欄・決定ステップの操作欄と同じ高さ・角丸・影にそろえる。
      // スマホ縦では横に収まらないので、枠の幅を保ったまま縦に積む。
      <div
        // ボタンが 1 つだけのスマホ縦では、付箋を広く見せるため、白い枠を外してボタンだけを浮かせる。
        className={`pointer-events-auto flex min-h-14 max-w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-background p-1.5 shadow-tool max-[639px]:flex-col max-[639px]:items-stretch ${demoNotesControl === null ? "max-[639px]:min-h-0 max-[639px]:rounded-lg max-[639px]:border-0 max-[639px]:p-0" : ""} ${autoGroupEntrance.entering ? autoGroupEntranceStyles.entrance : ""}`}
        data-entering={autoGroupEntrance.entering || undefined}
      >
        {demoNotesControl}
        {autoGroupControl}
      </div>
    ) : null;
  const showPhaseLoopHud =
    !isIdeaMapWorkspaceStep || progressBarControls !== null;

  function hasActiveCanvasGesture(): boolean {
    return Boolean(
      rootPressRef.current?.didDrag ||
        voteStickerDragRef.current?.didDrag ||
        selection.hasGesture() ||
        interactions.isNoteDragging ||
        interactions.isPanning ||
        interactions.hasPan?.(),
    );
  }

  function handleAdoptNote(noteId: string) {
    if (
      boardInteractionBlocked ||
      !isAdoptMode ||
      hasActiveCanvasGesture() ||
      isCandidatePending ||
      !confirmedNotes.some((note) => note.id === noteId && !note.excluded)
    )
      return;
    // スマホ縦も PC と同じく、押した候補をそのまま決める（案 B）。
    decideNote(noteId);
  }

  function decideNote(noteId: string) {
    setAdoptChoice("deciding");
    onNoteDecide(noteId);
  }

  function noteElementAt(clientX: number, clientY: number): HTMLElement | null {
    const target = document.elementFromPoint(clientX, clientY);
    const note = target?.closest<HTMLElement>("[data-note-id]") ?? null;
    if (!note || !renderedNotes.some(({ id }) => id === note.dataset.noteId)) {
      return null;
    }
    return note;
  }

  function isExcludedVoteTarget(note: HTMLElement): boolean {
    return confirmedNotes.some(
      ({ id, excluded }) => id === note.dataset.noteId && excluded,
    );
  }

  function voteTargetAt(clientX: number, clientY: number): string | null {
    const note = noteElementAt(clientX, clientY);
    if (!note || isExcludedVoteTarget(note)) return null;
    return note.dataset.noteId ?? null;
  }

  function votePaletteElementAt(
    clientX: number,
    clientY: number,
  ): HTMLElement | null {
    return (
      document
        .elementFromPoint(clientX, clientY)
        ?.closest<HTMLElement>("[data-vote-palette]") ?? null
    );
  }

  function votePointerConflicts(
    pointerId: number,
    owner: HTMLElement,
  ): boolean {
    const press = rootPressRef.current;
    const vote = voteStickerDragRef.current;
    return !!(
      (press && (press.pointerId !== pointerId || press.owner !== owner)) ||
      (vote && (vote.pointerId !== pointerId || vote.owner !== owner)) ||
      interactions.isNoteDragging ||
      selection.hasGesture() ||
      interactions.hasPan?.()
    );
  }

  function rejectVotePointer(pointerId: number, owner: HTMLElement): void {
    rejectedVotePointersRef.current.add(pointerId);
    rejectedVoteClickOwnersRef.current.add(owner);
    // touchの暗黙captureも、棄却したgestureの所有として残さない。
    if (owner.hasPointerCapture?.(pointerId))
      owner.releasePointerCapture(pointerId);
  }

  function handlePaletteStickerDragStart(
    kind: DotVoteKind,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) {
    if (votePointerConflicts(event.pointerId, event.currentTarget)) {
      rejectVotePointer(event.pointerId, event.currentTarget);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (
      isDisconnected ||
      !isVoting ||
      voteRemaining[kind] <= 0 ||
      voteStickerDragRef.current ||
      interactions.isNoteDragging ||
      selection.hasGesture() ||
      interactions.hasPan?.()
    ) {
      return;
    }
    suppressPaletteSelectRef.current = false;
    suppressCanvasClickRef.current = false;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const next: VoteStickerDrag = {
      owner: event.currentTarget,
      stickerId: null,
      kind,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      clientX: event.clientX,
      clientY: event.clientY,
      didDrag: false,
    };
    voteStickerDragRef.current = next;
    setVoteStickerDrag(next);
  }

  function handleVoteStickerDragStart(
    stickerId: string,
    kind: DotVoteKind,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) {
    if (votePointerConflicts(event.pointerId, event.currentTarget)) {
      rejectVotePointer(event.pointerId, event.currentTarget);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (
      isDisconnected ||
      !isVoting ||
      interactionTool === "hand" ||
      voteStickerDragRef.current ||
      interactions.isNoteDragging ||
      selection.hasGesture() ||
      interactions.hasPan?.()
    ) {
      return;
    }
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const next: VoteStickerDrag = {
      owner: event.currentTarget,
      stickerId,
      kind,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      clientX: event.clientX,
      clientY: event.clientY,
      didDrag: false,
    };
    voteStickerDragRef.current = next;
    setVoteStickerDrag(next);
  }

  function isInsideBoardScroller(target: EventTarget): boolean {
    return (
      target instanceof Node &&
      !!interactions.boardScrollerRef.current?.contains(target)
    );
  }

  function handleRootPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (boardInteractionBlocked && voteStickerDragRef.current) {
      cancelVoteDrag();
      return;
    }

    const pressed = rootPressRef.current;
    if (event.buttons === 0 && pressed?.pointerId === event.pointerId) {
      if (interactions.hasActiveNoteDrag?.(event.pointerId)) {
        // 付箋を掴んでいる間は、離す合図を待つか取り消すかを盤面の操作が決める。
        // 速く振りながら離すと、ボタンが離れた移動が離す合図より先に届く。
        handlePointerMove(event);
        if (interactions.hasActiveNoteDrag(event.pointerId)) {
          handlePresencePointerMove(event);
          return;
        }
        cancelRootPress();
        return;
      }
      if (isNoteDragging) {
        cancelRootPress();
        interactions.cancelCurrentNoteDrag(true);
      } else {
        // 押下・範囲選択も、離す合図を待つ。待っても届かなければ取り消す。
        releaseWait.wait(event.pointerId);
      }
    }
    if (
      event.buttons === 0 &&
      voteStickerDragRef.current?.pointerId === event.pointerId
    ) {
      // シールは進める。離す合図が続けて届けば、その位置で貼る。
      releaseWait.wait(event.pointerId);
    }
    // 捕捉を失った範囲選択の移動は、カーソルが盤面の外の上にあると盤面を通らない。
    if (
      selection.hasPointer(event.pointerId) &&
      !isInsideBoardScroller(event.target)
    )
      selection.onPointerMove(event);
    if (
      pressed?.pointerId === event.pointerId &&
      Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) >=
        DRAG_THRESHOLD_PX
    ) {
      pressed.didDrag = true;
      suppressCanvasClickRef.current = true;
    }
    if (selection.hasGesture() || interactions.hasPan?.()) return;
    if (selectedVoteKind !== null && event.pointerType !== "touch") {
      setVoteStampPointer({
        clientX: event.clientX,
        clientY: event.clientY,
      });
      setVoteHoverNoteId(voteTargetAt(event.clientX, event.clientY));
    }
    const current = voteStickerDragRef.current;
    if (current?.pointerId === event.pointerId) {
      setVoteHoverNoteId(voteTargetAt(event.clientX, event.clientY));
      const didDrag =
        current.didDrag ||
        Math.hypot(
          event.clientX - current.startClientX,
          event.clientY - current.startClientY,
        ) >= DRAG_THRESHOLD_PX;
      const next = {
        ...current,
        clientX: event.clientX,
        clientY: event.clientY,
        didDrag,
      };
      setIsVoteStickerReturnDropTarget(
        current.stickerId !== null &&
          didDrag &&
          !isDisconnected &&
          isVoting &&
          votePaletteElementAt(event.clientX, event.clientY) !== null,
      );
      if (!current.didDrag && didDrag && current.stickerId === null) {
        setSelectedVoteKind(null);
        setVoteStampPointer(null);
      }
      voteStickerDragRef.current = next;
      setVoteStickerDrag(next);
      return;
    }
    if (current) return;
    handlePointerMove(event);
    if (isNoteDragging) {
      handlePresencePointerMove(event);
    }
  }

  function handleRootPointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    // 捕捉を失った範囲選択の離す合図は、カーソルが盤面の外の上にあると盤面を通らない。
    if (
      selection.hasPointer(event.pointerId) &&
      !isInsideBoardScroller(event.target)
    )
      selection.onPointerEnd(event);
    const current = voteStickerDragRef.current;
    if (current?.pointerId === event.pointerId) {
      voteStickerDragRef.current = null;
      setVoteStickerDrag(null);
      setIsVoteStickerReturnDropTarget(false);
      if (current.owner?.hasPointerCapture?.(event.pointerId))
        current.owner.releasePointerCapture(event.pointerId);
      if (
        current.didDrag &&
        !isDisconnected &&
        !boardInteractionBlocked &&
        isVoting
      ) {
        event.preventDefault();
        const stickerId = current.stickerId;
        const isReturnDrop =
          stickerId !== null &&
          votePaletteElementAt(event.clientX, event.clientY) !== null;
        if (isReturnDrop) {
          onNoteVoteStickerRemove(stickerId);
        } else {
          const note = noteElementAt(event.clientX, event.clientY);
          // 除外した付箋には貼らず、シールは元へ戻す（通知は出さない）。
          if (note && !isExcludedVoteTarget(note)) {
            const rect = note.getBoundingClientRect();
            const noteId = note.dataset.noteId;
            if (noteId && rect.width > 0 && rect.height > 0) {
              const x = Math.min(
                1,
                Math.max(0, (event.clientX - rect.left) / rect.width),
              );
              const y = Math.min(
                1,
                Math.max(0, (event.clientY - rect.top) / rect.height),
              );
              if (current.stickerId === null) {
                onNoteVote(noteId, current.kind, x, y);
              } else {
                onNoteVoteStickerMove(current.stickerId, noteId, x, y);
              }
            }
          }
        }
      }
      if (current.didDrag && current.stickerId === null) {
        suppressPaletteSelectRef.current = true;
        globalThis.setTimeout(() => {
          suppressPaletteSelectRef.current = false;
        }, 0);
      }
      voteStickerDragRef.current = null;
      setVoteStickerDrag(null);
      setIsVoteStickerReturnDropTarget(false);
      return;
    }
    handlePointerEnd(event);
  }

  function handlePaletteStickerSelect(
    kind: DotVoteKind,
    event: ReactMouseEvent<HTMLButtonElement>,
  ) {
    if (rootPressRef.current) return;
    if (suppressPaletteSelectRef.current && event.detail !== 0) return;
    // detail=0はEnter/Spaceによるnative activation。取消済みpointerとは分ける。
    if (event.detail === 0) suppressPaletteSelectRef.current = false;
    if (
      isDisconnected ||
      boardInteractionBlocked ||
      !isVoting ||
      voteRemaining[kind] <= 0 ||
      voteStickerDragRef.current ||
      interactions.isNoteDragging ||
      selection.hasGesture() ||
      interactions.hasPan?.()
    ) {
      return;
    }
    const nextKind = selectedVoteKind === kind ? null : kind;
    if (nextKind !== null) selection.selectNote(null);
    setSelectedVoteKind(nextKind);
    // Enter / Space で選んだときは座標が (0, 0) になり、シールが画面の左上の角に
    // 出てしまう。マウスが盤面の上で動いたときに出す。
    setVoteStampPointer(
      nextKind === null ||
        event.detail === 0 ||
        lastPointerTypeRef.current === "touch"
        ? null
        : { clientX: event.clientX, clientY: event.clientY },
    );
  }

  function handleRootClickCapture(event: ReactMouseEvent<HTMLDivElement>) {
    const element = event.target instanceof Element ? event.target : null;
    const targetElement =
      element?.closest<HTMLElement>("button") ??
      (element instanceof HTMLElement ? element : null);
    const voteButton = targetElement?.closest(
      "[data-vote-palette], [data-vote-own-badge]",
    );
    const pointerId =
      "pointerId" in event.nativeEvent &&
      typeof event.nativeEvent.pointerId === "number"
        ? event.nativeEvent.pointerId
        : null;
    const rejectedPointerClick =
      event.detail !== 0 &&
      ((pointerId !== null && rejectedVotePointersRef.current.has(pointerId)) ||
        (targetElement &&
          rejectedVoteClickOwnersRef.current.has(targetElement)));
    const competingVoteClick =
      voteButton &&
      (rootPressRef.current ||
        voteStickerDragRef.current ||
        interactions.isNoteDragging ||
        selection.hasGesture() ||
        interactions.hasPan?.());
    const competingCanvasClick =
      (targetElement?.dataset.canvasNoteSurface === "true" ||
        targetElement?.dataset.adoptTarget === "true") &&
      hasActiveCanvasGesture();
    const cancelledCanvasKeyClick =
      event.detail === 0 &&
      targetElement &&
      cancelledCanvasKeyClicksRef.current.has(targetElement);
    if (
      rejectedPointerClick ||
      competingVoteClick ||
      competingCanvasClick ||
      cancelledCanvasKeyClick
    ) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const inCanvas =
      targetElement &&
      (boardScrollerRef.current?.contains(targetElement) ||
        privateToolbarRef.current?.contains(targetElement)) &&
      !targetElement.closest(
        "input, textarea, select, [contenteditable='true'], [data-board-native-control]",
      );
    const suppressedPan = interactions.consumePanClick?.() ?? false;
    // スマホ縦の 2 軸マップで付箋を選んでいれば、マップの背景のタップをその付箋の置き先にする（E1）。
    // ほかの付箋のタップは、今までどおりその付箋を選ぶ。指のタップはパンの開始としてクリックを
    // 抑えられるので、押した位置から動かさずに離したかで見分ける。
    const placementPress = mapPlacementPressRef.current;
    mapPlacementPressRef.current = null;
    const mapPlacementNote = findMapPlacementNote(
      selectedNoteId ?? placementPress?.noteId ?? null,
    );
    if (
      mapPlacementNote !== null &&
      targetElement &&
      ideaMapPlaneRef.current?.contains(targetElement) &&
      !targetElement.closest("[data-note-id]") &&
      interactionTool !== "hand" &&
      !interactions.isNoteDragging &&
      !suppressCanvasClickRef.current &&
      (!suppressedPan ||
        (placementPress !== null &&
          Math.hypot(
            event.clientX - placementPress.x,
            event.clientY - placementPress.y,
          ) < DRAG_THRESHOLD_PX))
    ) {
      event.preventDefault();
      event.stopPropagation();
      const placed =
        interactions.onNotePlaceOnMap?.(
          mapPlacementNote.id,
          event.clientX,
          event.clientY,
        ) ?? false;
      // 置けなかったとき（元に戻すの応答待ちなど）は、選んだままにしてもう一度置けるようにする。
      setSelectedNoteId(placed ? null : mapPlacementNote.id);
      return;
    }
    const nativeCanvasActivation =
      targetElement?.closest("button, summary") &&
      targetElement.dataset.canvasNoteSurface !== "true";
    if (
      inCanvas &&
      ((interactionTool === "hand" &&
        !isAdditionalWriting &&
        !nativeCanvasActivation) ||
        (event.detail !== 0 &&
          (suppressCanvasClickRef.current || suppressedPan)))
    ) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (
      selectedVoteKind === null ||
      isDisconnected ||
      boardInteractionBlocked ||
      !isVoting ||
      voteRemaining[selectedVoteKind] <= 0
    ) {
      return;
    }
    const target = event.target;
    if (!(target instanceof Element)) return;
    // スマホで指で続けて貼るときは小さなシールに当たりやすいので、シールを選んでいる間は
    // 自分のシールの上を押しても取り消さず、その付箋へもう 1 票貼る。
    // マウス・キーボードでは、シールの「取り消す」ボタンの名前どおり取り消す。
    if (
      target.closest("[data-vote-own-badge]") &&
      (event.detail === 0 || lastPointerTypeRef.current !== "touch")
    )
      return;

    const note = target.closest<HTMLElement>("[data-note-id]");
    const noteId = note?.dataset.noteId;
    if (!note || !noteId || !confirmedNotes.some(({ id }) => id === noteId)) {
      return;
    }
    // 除外した付箋には貼らない。選んだシールと残りの票はそのまま（通知は出さない）。
    if (isExcludedVoteTarget(note)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const rect = note.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    event.preventDefault();
    event.stopPropagation();
    const x = Math.min(
      1,
      Math.max(0, (event.clientX - rect.left) / rect.width),
    );
    const y = Math.min(
      1,
      Math.max(0, (event.clientY - rect.top) / rect.height),
    );
    onNoteVote(noteId, selectedVoteKind, x, y);
    // Enter / Space で貼ったときは座標が (0, 0) なので、左上の角に出さない。
    // 指で貼ったときは指を離すと影が浮いたまま残るので出さない。
    setVoteStampPointer(
      event.detail === 0 || lastPointerTypeRef.current === "touch"
        ? null
        : { clientX: event.clientX, clientY: event.clientY },
    );
    if (voteRemaining[selectedVoteKind] === 1) {
      // スマホ縦は使い切ったら、残っているもう一方のシールを自動で持つ（案 B）。
      // 4 票なら 4 回押すだけで貼り終える。
      const other: DotVoteKind =
        selectedVoteKind === "subjective" ? "objective" : "subjective";
      setSelectedVoteKind(
        isPhoneBoard && isVotingStep(phase) && voteRemaining[other] > 0
          ? other
          : null,
      );
      setVoteStampPointer(null);
    }
  }

  function handleRootPointerCancel(event: ReactPointerEvent<HTMLDivElement>) {
    if (voteStickerDragRef.current?.pointerId === event.pointerId) {
      cancelVoteDrag();
      return;
    }
    if (isNoteDragging) {
      handlePresencePointerLeave(event);
    }
    handlePointerCancel(event);
  }

  const {
    boardRootRef,
    boardScrollerRef,
    ideaMapPlaneRef,
    privateToolbarRef,
    notes: renderedNotes,
    privateNotes: toolbarNotes,
    dragGhost,
    dragPreview,
    privateDropPlaceholder,
    privateNotePublishBlocked,
    isNoteDragging,
    camera,
    liveCamera,
    gridStyle,
    isPanning,
    onCanvasPointerDown: handleCanvasPointerDown,
    onCanvasPointerMove: handleCanvasPointerMove,
    onCanvasPointerEnd: handleCanvasPointerEnd,
    onZoomIn: zoomIn,
    onZoomOut: zoomOut,
    onResetZoom: resetZoom,
    onFitToNotes: fitToNotes,
    onPointerMove: handlePointerMove,
    onPointerEnd: handlePointerEnd,
    onPointerCancel: handlePointerCancel,
    onPresencePointerMove: handlePresencePointerMove,
    onPresencePointerLeave: handlePresencePointerLeave,
    onNoteDragStart: handleSharedNoteDragStart,
    onPrivateNoteDragStart: handlePrivateDragStart,
  } = interactions;
  // スマホ縦の盤面のうち、上の帯や下の欄に隠れずに見えている範囲（盤面の左上が原点）。
  const getPhoneBoardArea = () => {
    const viewport = boardScrollerRef.current;
    if (!viewport) return null;
    const insets = getBoardFitInsets(viewport);
    return {
      left: insets.left,
      top: insets.top,
      right: viewport.clientWidth - insets.right,
      bottom: viewport.clientHeight - insets.bottom,
    };
  };

  const { onFitBounds, onMoveTo } = interactions;
  const boardNoteSearch: BoardNoteSearch | undefined =
    noteSearch && onFitBounds && onMoveTo && !isPersonalWritingStep(phase)
      ? {
          ...noteSearch,
          onFit: (bounds) => onFitBounds(bounds, { smooth: true }),
          onMove: onMoveTo,
          getPhoneArea: getPhoneBoardArea,
        }
      : undefined;

  const isHmwWriting = isPhaseStep(phase, 2, 1);
  const [hmwHintAvailableHeight, setHmwHintAvailableHeight] =
    useState<number>();
  const hmwHintNudge = useHmwHintNudge({
    scope: `${inviteCode}:${currentUserId}:${phaseRevision}`,
    enabled:
      isHmwWriting &&
      !isDisconnected &&
      timer.status === "running" &&
      !isNextPhasePending &&
      !isLeaving &&
      !isRemovingMember &&
      !outcomePublished &&
      Boolean(hmwDecidedIssue?.trim()),
    noteCount: toolbarNotes.filter(
      (note) =>
        note.authorId === currentUserId &&
        (draftValue?.(note.id) ?? note.content).trim(),
    ).length,
  });
  const handleAddPrivateNote = (content?: string) => {
    hmwHintNudge.markActivity();
    return content === undefined
      ? onAddPrivateNote()
      : onAddPrivateNote(content);
  };
  const writingAidDraft = useWritingAidDraft({
    draftKey: phase.kind === "step" ? `${phase.phase}` : phase.kind,
    color: members.find((member) => member.userId === currentUserId)?.color,
    disabled:
      isDisconnected ||
      boardInteractionBlocked ||
      !permissions.canCreateNote ||
      !noteCreationSupported ||
      isNextPhasePending ||
      isLeaving ||
      isRemovingMember,
    pending: noteCreationPending,
    notes: toolbarNotes,
    receipt: noteCreationReceipt,
    onAdd: handleAddPrivateNote,
  });

  const advanceNoticeCause =
    shownAdvanceNotice?.trigger === "member"
      ? shownAdvanceNotice.initiatorUserId === currentUserId
        ? "self"
        : "member"
      : (shownAdvanceNotice?.trigger ?? "member");
  // 接続中が 1 人の投票のステップは、1 票で進める（ADR 0037 の 1 人の例外）。
  const soloVoting =
    isVotingStep(phase) && progress?.connectedUserIds.length === 1;
  const advanceNoticeStop =
    shownAdvanceNotice === null
      ? null
      : advanceNoticeStopOf({
          trigger: shownAdvanceNotice.trigger,
          timerEnded: timer.status === "ended",
          extensionUsed:
            timer.status === "ended" && timer.extensionUsed === true,
          soloVoting,
        });

  const hasMoveHistory = moveHistory !== undefined;
  // モバイルで画面下に積むHUDの実高を記録する。固定マップ上の操作UIは画面下を占有しない。
  useEffect(() => {
    const root = boardRootRef.current;
    if (!root) return;
    const isPersonalNoteEntryPhase = isPersonalWritingStep(phase);
    const expandedWorkspaceHeaderSurfaces = [
      "board-context-hud",
      "board-control-hud",
      "board-connection-slot",
      "phase-step-trail",
    ] as const;
    const helpPanelSelector = '[data-testid="board-help-panel"] > div';
    const characterSelector = '[data-testid="board-character"]';
    const characterBubbleSelector = '[data-testid="board-character-bubble"]';
    // 共有のステップでステップの部品の下に出る、発表者の帯（誰の順番か）。
    const presenterSelector = '[data-testid="sharing-current-presenter"]';
    const referenceSelectors = [
      '[data-testid="board-context-references"]',
      helpPanelSelector,
    ] as const;
    const surfaces = [
      ["board-tools-hud", "--board-tools-height"],
      ["phase-loop-hud", "--board-phase-hud-height"],
      ["idea-map-size-controls-hud", "--board-map-hud-height"],
      ["vote-palette-hud", "--board-vote-hud-height"],
      ["private-notes-toolbar", "--board-private-toolbar-height"],
    ] as const;
    // 付箋の層が使わない変数は、使う入れ物（左上の欄・ヒントくん）へ書く。根元へ書くと付箋の層まで
    // 引き継がれ、書いた後に寸法を読むたびに付箋を含む中身全部のスタイルを計算し直させる。
    // フェーズの変わり目の動きの間は、盤面（ヒントくんを含む）を縮めて横に動かしている。
    // 上の HUD の置き場所は、動き終えたときの位置で測る（動きの途中で測り直しても崩さない）。
    const settledRectOf = (element: Element | null | undefined) =>
      element ? getSettledRect(element) : undefined;
    const setVariable = (name: string, value: string) => {
      const holder = /^--board-(step-bar|context-top)/.test(name)
        ? root.querySelector<HTMLElement>('[data-testid="board-header-row"]')
        : /^--board-(location-(top|right|bottom)|character-)/.test(name)
          ? root.querySelector<HTMLElement>(
              '[data-testid="board-character-slot"]',
            )
          : root;
      holder?.style.setProperty(name, value);
    };
    const update = () => {
      for (const [testId, property] of surfaces) {
        if (isIdeaMapWorkspaceStep && testId === "idea-map-size-controls-hud") {
          setVariable(property, "0px");
          continue;
        }
        if (
          testId === "idea-map-size-controls-hud" &&
          (phase.kind !== "step" || phase.phase !== 3)
        ) {
          setVariable(property, "0px");
          continue;
        }
        const element = root.querySelector<HTMLElement>(
          testId === "phase-loop-hud"
            ? // 下中央の帯は、フォローの帯だけのとき（presenter-view-hud）も同じ場所を占める。
              '[data-testid="phase-loop-hud"], [data-testid="presenter-view-hud"]'
            : `[data-testid="${testId}"]`,
        );
        setVariable(property, `${settledRectOf(element)?.height ?? 0}px`);
      }
      // 先生は広い画面では現在地カードの右隣、スマホでは真下に置く。
      const locationCard = root.querySelector<HTMLElement>(
        '[data-testid="board-location-slot"]',
      );
      const locationBounds = settledRectOf(locationCard);
      // スマホは決定事項の参照が現在地の下に積まれるため、先生はその下に置いて参照を隠さない。
      // 個人作業も同じ。マイ付箋の欄は先生と吹き出しの下から始まる（下の --board-private-expanded-top）。
      const references = root.querySelector<HTMLElement>(
        '[data-testid="board-context-references"]',
      );
      const referencesBottom =
        window.innerWidth < 640 &&
        references &&
        references.getClientRects().length > 0
          ? getSettledRect(references).bottom
          : 0;
      setVariable("--board-location-top", `${locationBounds?.top ?? 12}px`);
      setVariable(
        "--board-location-right",
        `${locationBounds?.right ?? 372}px`,
      );
      // 決定事項を札だけにすると、右隣のヒントの欄のほうが下まで伸びることがある。
      // 先生と吹き出しはヒントの欄の下にも置き、欄を隠さない。
      const helpPanel = root.querySelector<HTMLElement>(
        '[data-testid="board-help-panel"]',
      );
      const helpBottom =
        window.innerWidth < 640 &&
        helpPanel &&
        helpPanel.getClientRects().length > 0
          ? getSettledRect(helpPanel).bottom
          : 0;
      setVariable(
        "--board-location-bottom",
        `${Math.ceil(Math.max(locationBounds?.bottom ?? 68, referencesBottom, helpBottom))}px`,
      );
      // 「進め方」は現在地カードの中にあるため、吹き出しは先生の右隣に出す。
      const rem =
        Number.parseFloat(
          getComputedStyle(document.documentElement).fontSize,
        ) || 16;
      setVariable("--board-character-bubble-max-width", `${22 * rem}px`);
      setVariable("--board-character-bubble-white-space", "nowrap");
      // 広い画面（900px〜）では、中央のステップの部品を左上のヒントくんと右上の操作群の間に置く。
      // 間に入り切らないときは操作群の下の段へ下げる（#1680 案B）。
      const header = root.querySelector<HTMLElement>(
        '[data-testid="board-header-row"]',
      );
      // 左上に決定事項のカード（2・3 フェーズ）があるときは、カードを押し下げずにヒントくんをその右隣に置く。
      // 発表中は居続けるので角に置き、カードをその下へ送る。右隣に居続けると、1100px 前後で
      // 中央のステップの部品が 1 段下がり、吹き出しが発表者の帯に届く。
      const contextReferences = root.querySelector<HTMLElement>(
        '[data-testid="board-context-references"]',
      );
      const characterBesideReferences =
        isWideBoard &&
        !characterStays &&
        contextReferences !== null &&
        contextReferences.getClientRects().length > 0;
      const contextColumnRight =
        settledRectOf(
          root.querySelector<HTMLElement>(
            '[data-testid="board-context-column"]',
          ),
        )?.right ?? 0;
      setVariable(
        "--board-character-left",
        characterBesideReferences
          ? `${Math.ceil(contextColumnRight + 0.75 * rem)}px`
          : "0.75rem",
      );
      const stepBar = root.querySelector<HTMLElement>(
        '[data-testid="board-step-bar"]',
      );
      if (header && stepBar && isWideBoard) {
        const headerBounds = getSettledRect(header);
        const hud = settledRectOf(
          root.querySelector<HTMLElement>('[data-testid="board-control-hud"]'),
        );
        const guide = settledRectOf(
          root.querySelector<HTMLElement>(characterSelector),
        );
        const gap = 0.75 * rem;
        const barWidth = stepBar.offsetWidth;
        const minLeft = guide ? guide.right - headerBounds.left + gap : 0;
        const maxRight = hud
          ? hud.left - headerBounds.left - gap
          : headerBounds.width;
        const centered = (headerBounds.width - barWidth) / 2;
        const fitsTopRow = maxRight - minLeft >= barWidth;
        const clamp = (value: number, min: number, max: number) =>
          Math.max(min, Math.min(value, max));
        const barTop =
          fitsTopRow || !hud ? 0 : hud.bottom - headerBounds.top + 0.5 * rem;
        const barLeft = clamp(
          centered,
          minLeft,
          Math.max(
            minLeft,
            (fitsTopRow ? maxRight : headerBounds.width) - barWidth,
          ),
        );
        setVariable("--board-step-bar-top", `${barTop}px`);
        setVariable("--board-step-bar-left", `${barLeft}px`);
        setVariable("--board-step-bar-center", `${barLeft + barWidth / 2}px`);
        setVariable(
          "--board-step-bar-bottom",
          `${Math.ceil(barTop + stepBar.offsetHeight + 0.5 * rem)}px`,
        );
      }
      // 広い画面で右隣に右上の操作群までの余地が無いときは、吹き出しを先生の真下へ出し、
      // 「個人に戻って書き足す」などの操作名を隠さない。操作群の位置は動かさない。
      // 個人で書く工程も同じにする。吹き出しは書き込み欄より上に収まり、欄の位置は動かさない。
      const characterBounds =
        window.innerWidth >= 640 && characterMessage
          ? settledRectOf(root.querySelector<HTMLElement>(characterSelector))
          : undefined;
      const characterBubble = characterBounds
        ? root.querySelector<HTMLElement>(characterBubbleSelector)
        : null;
      const controlBounds = settledRectOf(
        root.querySelector<HTMLElement>('[data-testid="board-control-hud"]'),
      );
      const besideGap = 0.375 * rem;
      // 中央のステップの部品も、右隣に出した吹き出しと同じ段にあれば右隣の余地の終わりとして扱う。
      // 部品が下の段へ回っているとき（幅 1024 の 3-1 など）は、吹き出しの右隣を塞がない。
      const besideBubbleBottom = characterBounds
        ? characterBounds.top +
          0.25 * rem +
          (characterBubble?.offsetHeight ?? characterBounds.height)
        : 0;
      const stepBarBounds =
        stepBar && stepBar.getClientRects().length > 0
          ? getSettledRect(stepBar)
          : undefined;
      const besideRight =
        controlBounds && characterBounds
          ? Math.min(
              controlBounds.top < characterBounds.bottom &&
                controlBounds.right > characterBounds.right
                ? controlBounds.left - 0.5 * rem
                : window.innerWidth - 0.75 * rem,
              stepBarBounds &&
                stepBarBounds.top < besideBubbleBottom &&
                stepBarBounds.left > characterBounds.left
                ? stepBarBounds.left - 0.5 * rem
                : Number.POSITIVE_INFINITY,
            )
          : Number.POSITIVE_INFINITY;
      // 広い画面で左上のヒントくんの右隣に少し余地があれば、真下へ回さず吹き出しを折り返して収める。
      const besideAvailable = characterBounds
        ? besideRight - characterBounds.right - besideGap
        : Number.POSITIVE_INFINITY;
      // 折り返すと吹き出しが縦に伸び、下の段へ回ったステップの部品にも届きうる。
      // 折り返す幅は、段にかかわらずステップの部品の左端までに収める。
      // 共有のステップでは、その下に出る発表者の帯の左端にも収める（#1705）。
      const presenter =
        sharingPresenterIndex === null
          ? null
          : root.querySelector<HTMLElement>(presenterSelector);
      const presenterBounds =
        presenter && presenter.getClientRects().length > 0
          ? getSettledRect(presenter)
          : undefined;
      const wrapAvailable = characterBounds
        ? Math.min(
            besideRight,
            stepBarBounds && stepBarBounds.left > characterBounds.left
              ? stepBarBounds.left - 0.5 * rem
              : Number.POSITIVE_INFINITY,
            presenterBounds && presenterBounds.left > characterBounds.left
              ? presenterBounds.left - 0.5 * rem
              : Number.POSITIVE_INFINITY,
          ) -
          characterBounds.right -
          besideGap
        : Number.POSITIVE_INFINITY;
      const wrapsBubbleBeside =
        isWideBoard &&
        characterBubble !== null &&
        characterBubble.offsetWidth > besideAvailable &&
        wrapAvailable >= 12 * rem;
      if (wrapsBubbleBeside) {
        setVariable(
          "--board-character-bubble-max-width",
          `${Math.floor(wrapAvailable)}px`,
        );
      }
      setVariable(
        "--board-character-bubble-white-space",
        wrapsBubbleBeside ? "normal" : "nowrap",
      );
      const placesBubbleBelow =
        !wrapsBubbleBeside &&
        characterBounds !== undefined &&
        characterBubble !== null &&
        characterBounds.right + besideGap + characterBubble.offsetWidth >
          besideRight;
      if (placesBubbleBelow && characterBounds && characterBubble) {
        // 広い画面で左上のヒントくんの真下に出すときは、左の列の幅に収めて中央の案内にかけない。
        if (
          isWideBoard &&
          !characterBesideReferences &&
          contextColumnRight > 0
        ) {
          // 居続ける間は、ステップの部品と発表者の帯の左の空きに収め、決定事項をその下へ送る。
          const columnRight = characterStays
            ? Math.min(
                contextColumnRight,
                (stepBarBounds?.left ?? Number.POSITIVE_INFINITY) - 0.5 * rem,
                (presenterBounds?.left ?? Number.POSITIVE_INFINITY) - 0.5 * rem,
              )
            : contextColumnRight;
          const columnWidth = columnRight - characterBounds.left;
          if (characterBubble.offsetWidth > columnWidth) {
            setVariable(
              "--board-character-bubble-max-width",
              `${Math.floor(columnWidth)}px`,
            );
            setVariable("--board-character-bubble-white-space", "normal");
          }
        }
        const controlBottom =
          controlBounds &&
          controlBounds.top < characterBounds.bottom &&
          controlBounds.right > characterBounds.left
            ? controlBounds.bottom - characterBounds.top
            : 0;
        // 上部中央のステップの部品（現在地）も隠さないよう、横に重なるならその下へ出す。
        const trail = root.querySelector<HTMLElement>(
          '[data-testid="board-step-bar"]',
        );
        const trailBounds =
          trail && trail.getClientRects().length > 0
            ? getSettledRect(trail)
            : undefined;
        const trailBottom =
          trailBounds &&
          trailBounds.left <
            characterBounds.left + characterBubble.offsetWidth &&
          trailBounds.right > characterBounds.left
            ? trailBounds.bottom - characterBounds.top
            : 0;
        const belowTop =
          Math.max(characterBounds.height, controlBottom, trailBottom) +
          0.25 * rem;
        // 共有のステップでは、ステップの部品の下に出る発表者の帯（誰の順番か）も隠さない（#1705）。
        // 帯は下の段にあるので、縦にも届くときだけ帯の下へ出し、届かなければ先生の真下に置く。
        const presenterBottom =
          presenterBounds &&
          presenterBounds.left <
            characterBounds.left + characterBubble.offsetWidth &&
          presenterBounds.right > characterBounds.left &&
          presenterBounds.top - characterBounds.top <
            belowTop + characterBubble.offsetHeight &&
          presenterBounds.bottom - characterBounds.top > belowTop
            ? presenterBounds.bottom - characterBounds.top + 0.25 * rem
            : 0;
        setVariable(
          "--board-character-bubble-top",
          `${Math.ceil(Math.max(belowTop, presenterBottom))}px`,
        );
        setVariable("--board-character-bubble-left", "0px");
        setVariable("--board-character-bubble-gap", "0px");
      } else {
        setVariable("--board-character-bubble-top", "0.25rem");
        setVariable("--board-character-bubble-left", "100%");
        setVariable("--board-character-bubble-gap", "0.375rem");
      }
      // 広い画面では左上のヒントくん（吹き出しを含む）の下から左の列（決定事項・ヒント）を始める。
      {
        const guide =
          isWideBoard && !characterBesideReferences
            ? root.querySelector<HTMLElement>(characterSelector)
            : null;
        const guideBounds =
          guide && guide.getClientRects().length > 0
            ? getSettledRect(guide)
            : undefined;
        const bubble =
          guideBounds && characterMessage
            ? root.querySelector<HTMLElement>(characterBubbleSelector)
            : null;
        // 登場時の拡大率にかかわらず、吹き出しのレイアウト上の下端まで空ける。
        const bubbleBottom =
          guideBounds && bubble
            ? guideBounds.top + bubble.offsetTop + bubble.offsetHeight
            : 0;
        // 居続ける間は、2 行の吹き出しの高さをいつも空け、一言の出入りで決定事項を動かさない。
        const reservedBottom =
          guideBounds && characterStays ? guideBounds.top + 4.25 * rem : 0;
        const headerTop = settledRectOf(header)?.top ?? 0;
        setVariable(
          "--board-context-top",
          guideBounds
            ? `${Math.ceil(Math.max(guideBounds.bottom, bubbleBottom, reservedBottom) - headerTop + 0.5 * rem)}px`
            : "0px",
        );
      }
      if (isPersonalNoteEntryPhase) {
        const frame = root.querySelector<HTMLElement>(
          '[data-testid="board-frame"]',
        );
        if (frame) {
          const isDesktop = window.innerWidth >= 640;
          const visibleBounds = (selector: string): DOMRect | null => {
            const element = root.querySelector<HTMLElement>(selector);
            return !element ||
              element.getClientRects().length === 0 ||
              getComputedStyle(element).visibility === "hidden"
              ? null
              : getSettledRect(element);
          };
          // 枠は画面に固定して置くので、ページの上端からの位置で測る。iPhone はキーボードを開いている間
          // ページごと上へずらすため、画面からの位置のままだと、閉じた後に欄が上の操作へ重なる。
          const pageTop = document.documentElement.getBoundingClientRect().top;
          let headerBottom = getSettledRect(frame).top;
          for (const testId of expandedWorkspaceHeaderSurfaces) {
            // デスクトップの上端は最上段の現在地と上部メニューの真下で決め、
            // 接続案内・決定事項・開いた現在地カードはエリアの前面に重ねる。
            // 現在地は閉じた寸法を予約する枠で測る。モバイルは縦に積んだ欄の下から始める。
            const bounds = visibleBounds(
              testId === "board-context-hud" && isDesktop
                ? '[data-testid="board-location-slot"]'
                : `[data-testid="${testId}"]`,
            );
            if (!bounds) continue;
            if (testId === "board-connection-slot") {
              if (isDesktop) continue;
              // 通常の接続案内1行を予約し、同期完了で執筆位置を動かさない。
              headerBottom = Math.max(
                headerBottom,
                bounds.top + Math.max(38, bounds.height),
              );
              continue;
            }
            headerBottom = Math.max(headerBottom, bounds.bottom);
          }
          // 左の列を空けないステップ（1-1）では、現在地の下のテーマ表示と入力欄を重ねない。
          const reservesContextColumn =
            isPhaseStep(phase, 2, 1) || isPhaseStep(phase, 3, 1);
          if (isDesktop && !reservesContextColumn) {
            headerBottom = Math.max(
              headerBottom,
              visibleBounds('[data-testid="board-room-theme"]')?.bottom ?? 0,
            );
          }
          if (!isDesktop) {
            const guide = visibleBounds(characterSelector);
            const bubble = characterMessage
              ? root.querySelector<HTMLElement>(characterBubbleSelector)
              : null;
            // 登場時の拡大率にかかわらず、吹き出しのレイアウト上の下端まで空ける。
            const bubbleBottom =
              guide && bubble
                ? guide.top + bubble.offsetTop + bubble.offsetHeight
                : 0;
            headerBottom = Math.max(
              headerBottom,
              visibleBounds(helpPanelSelector)?.bottom ?? 0,
              guide?.bottom ?? 0,
              bubbleBottom,
            );
          }
          setVariable(
            "--board-private-expanded-top",
            `${Math.ceil(headerBottom - pageTop + 12)}px`,
          );
          // デスクトップの2-1・3-1では、左上の決定事項のカードが枠の左上角に
          // かからないよう、枠の左端をカードの右から始める。ヒントの開閉では動かさない。
          const panelLeft =
            isDesktop && reservesContextColumn
              ? (visibleBounds('[data-testid="board-context-references"]')
                  ?.right ?? 0)
              : 0;
          setVariable(
            "--board-private-panel-left",
            panelLeft > 0 ? `${Math.ceil(panelLeft + 12)}px` : "0px",
          );
          // デスクトップでは参照情報の右側から書き始める。
          // 2-1の問いのヒントや3-1の考えるヒントを開閉しても付箋を動かさないよう、
          // 左の列全体を最初から空ける。開いたヒントは列の内側に収まる。
          const workspace = root.querySelector<HTMLElement>(
            '[data-testid="private-notes-toolbar"]',
          );
          const referenceRight = isDesktop
            ? Math.max(
                reservesContextColumn
                  ? (visibleBounds('[data-testid="board-context-column"]')
                      ?.right ?? 0)
                  : 0,
                ...referenceSelectors.map(
                  (selector) => visibleBounds(selector)?.right ?? 0,
                ),
              )
            : 0;
          const referenceInset =
            workspace && referenceRight > 0
              ? referenceRight - getSettledRect(workspace).left + 16
              : 0;
          setVariable(
            "--board-private-reference-inset",
            `${Math.max(0, Math.ceil(referenceInset))}px`,
          );
          const hintCharacter = root.querySelector<HTMLElement>(
            '[data-testid="hmw-hint-character"]',
          );
          const issueBounds = visibleBounds(
            '[data-testid="board-context-references"]',
          );
          if (hmwHintNudge.hasBeenShown && hintCharacter && issueBounds) {
            // 付箋欄を動かさず、決定課題の下にある空白に合わせて雲だけを収める。
            setHmwHintAvailableHeight(
              Math.max(
                88,
                Math.floor(
                  getSettledRect(hintCharacter).bottom -
                    issueBounds.bottom -
                    112,
                ),
              ),
            );
          }
        }
      }
    };
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    for (const [testId] of surfaces) {
      const element = root.querySelector<HTMLElement>(
        `[data-testid="${testId}"]`,
      );
      if (element) observer?.observe(element);
    }
    for (const selector of [
      ...expandedWorkspaceHeaderSurfaces.map(
        (testId) => `[data-testid="${testId}"]`,
      ),
      '[data-testid="board-location-slot"]',
      '[data-testid="step-one-onboarding-trigger"]',
      '[data-testid="board-help-panel"]',
      characterSelector,
      characterBubbleSelector,
      '[data-testid="board-step-bar"]',
      presenterSelector,
      ...referenceSelectors,
    ]) {
      const element = root.querySelector<HTMLElement>(selector);
      if (element) observer?.observe(element);
    }
    update();
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [
    boardRootRef,
    phase,
    isIdeaMapWorkspaceStep,
    hmwHintNudge.hasBeenShown,
    characterMessage,
    // 中央のステップの部品は広い画面でだけ出るので、幅が切り替わったら測り直す。
    isWideBoard,
    // 発表者の帯は共有の開始と順番の交代で出入り・幅が変わるので、測り直す。
    sharingPresenterIndex,
    characterStays,
  ]);

  const handleNoteSelect = (
    noteId: string | null,
    options: CanvasSelectionOptions = {},
  ) => {
    if (isAdoptMode && interactionTool === "select") return;
    setDraggedNoteId(null);
    setSelectedNoteId(noteId, options);
    const isSharedNote =
      noteId !== null &&
      confirmedNotes.some(({ id, excluded }) => id === noteId && !excluded);
    if (
      options.bringToFront === true &&
      !options.shiftKey &&
      interactionTool === "select" &&
      noteId !== null &&
      isSharedNote &&
      permissions.canMoveNote &&
      !pendingCandidateNoteIds.includes(noteId) &&
      !isDisconnected &&
      !boardInteractionBlocked
    ) {
      onNoteBringToFront(noteId);
    }
  };

  const feedbackButtonRef = useRef<HTMLButtonElement>(null);
  if (hasFinalDecision && outcomePublished) {
    return (
      <>
        <RoomOutcomeView
          reflection={outcomeReflection}
          mockup={outcomeMockup}
          followThrough={outcomeFollowThrough}
          nextSteps={outcomeNextSteps}
          onOpenFeedback={feedback ? () => feedback.open("app") : undefined}
          feedbackButtonRef={feedbackButtonRef}
          onExportSuccess={feedback?.schedulePrompt}
          onExportFailure={feedback?.cancelPrompt}
          feedbackPrompt={
            feedback ? (
              <FeedbackPrompt
                feedback={feedback}
                returnFocusRef={feedbackButtonRef}
              />
            ) : null
          }
          outcome={outcome}
          connected={!isDisconnected}
          headerAction={<AiConnectButton from="outcome" />}
        />
        {feedback ? <FeedbackPanel feedback={feedback} /> : null}
      </>
    );
  }

  return (
    <FreeBoardRoomContext.Provider value={freeBoardRoom}>
      <SkippedStepsProvider
        skippedSteps={skippedSteps}
        flowSteps={flowSteps}
        // 状態が届く前の既定の並びは、選んだ進み方と違うことがある。
        known={roomName?.loaded ?? true}
      >
        <StartPhaseProvider startPhase={startPhase}>
          <IdeaMapSettingsProvider
            settings={ideaMapSettings ?? DEFAULT_IDEA_MAP_SETTINGS}
          >
            <div
              ref={boardRootRef}
              data-testid="room-board-view-root"
              data-connection-status={connectionStatus}
              data-board-failure-notice={failureNotice ? "true" : undefined}
              style={
                {
                  // トレイの操作欄を含む総高を、上部パネルの予約にも使う。
                  // 接続案内が長いときも、その下の現在地1行と余白を残す。
                  "--board-operation-bottom":
                    "calc(0.75rem + var(--board-tools-height, 48px) + 0.5rem)",
                  "--board-mobile-controls-bottom":
                    "calc(var(--board-operation-bottom) + var(--board-operation-height, 62px) + 0.5rem)",
                  "--board-mobile-header-bottom":
                    "calc(var(--board-private-dock-bottom) + var(--board-private-toolbar-height, 0px) + 0.75rem)",
                  "--board-mobile-phase-bottom":
                    "calc(var(--board-mobile-controls-bottom) + var(--board-map-hud-height, 0px) + var(--board-vote-hud-height, 0px) + 0.5rem)",
                  "--board-private-dock-bottom":
                    "calc(var(--board-mobile-phase-bottom) + var(--board-phase-hud-height, 0px) + 0.5rem)",
                  "--board-private-dock-top":
                    "max(16.5rem, calc(var(--board-timer-row-bottom, 0px) + var(--board-mobile-announcement-space, 0px)), calc(var(--board-connection-notice-bottom, 0px) + 3.5rem))",
                  // 展示のデモの帯が上にある間は、そのぶん盤面が低い。
                  "--board-private-dock-height":
                    hasMoveHistory || connectionStatus === "open"
                      ? "min(20rem, max(0px, calc(100dvh - var(--demo-bar-height, 0px) - var(--board-pull-advance-space, 0px) - var(--board-private-dock-bottom) - var(--board-private-dock-top))))"
                      : "min(20rem, max(10rem, calc(100dvh - var(--demo-bar-height, 0px) - var(--board-pull-advance-space, 0px) - var(--board-private-dock-bottom) - 16.5rem)), max(0px, calc(100dvh - var(--demo-bar-height, 0px) - var(--board-pull-advance-space, 0px) - var(--board-private-dock-bottom) - var(--board-private-dock-top))))",
                } as CSSProperties
              }
              // スマホ縦で下端に「引き上げて次へ」のつまみ（固定表示）を出す間は、盤面をつまみの高さだけ縮め、
              // 下に寄せた操作の箱や付箋のシートがつまみに隠れないようにする。
              // 高さの低い画面（キーボードを開いたときなど）は、つまみもカードも詰めて出す。
              className={`group/board relative flex h-full min-h-0 flex-col overflow-hidden max-[639px]:has-[[data-pull-advance]]:[--board-pull-advance-space:calc(3.5rem+env(safe-area-inset-bottom))] max-[639px]:[@media(max-height:560px)]:has-[[data-pull-advance]]:[--board-pull-advance-space:calc(2.5rem+env(safe-area-inset-bottom))] max-[639px]:has-[[data-pull-advance]]:h-[calc(100%-var(--board-pull-advance-space))] ${isAdditionalWriting && isPersonalWritingStep(phase) ? canvasStyles.additionalWritingCanvas : ""} ${
                // スマホ縦は指で長く押す操作を盤面に使うので、iPhone の文字選択（コピー・つまみ）を出さない。
                // 書く欄の中の文字は選べるまま残す。
                isPhoneBoard
                  ? "select-none [-webkit-touch-callout:none] [&_input]:select-text [&_textarea]:select-text [&_[contenteditable=true]]:select-text"
                  : ""
              } ${
                isNoteDragging
                  ? // 編集中の本文から始めたドラッグでも、運ぶ間に盤面の文字を選択しない。
                    "cursor-grabbing select-none"
                  : isAdoptMode
                    ? "cursor-crosshair"
                    : selectedVoteKind !== null
                      ? "cursor-crosshair"
                      : ""
              }`}
              onPointerDownCapture={(event) => {
                lastPointerTypeRef.current = event.pointerType;
                clearLongPress();
                const pressedNoteId =
                  isPhoneBoard &&
                  event.pointerType === "touch" &&
                  event.isPrimary !== false &&
                  (commentsEnabled || canExcludeOnLongPress) &&
                  event.target instanceof Element &&
                  boardScrollerRef.current?.contains(event.target)
                    ? (event.target.closest<HTMLElement>("[data-board-note-id]")
                        ?.dataset.boardNoteId ?? null)
                    : null;
                if (
                  pressedNoteId !== null &&
                  confirmedNotes.some(
                    (note) =>
                      note.id === pressedNoteId && note.visibility === "shared",
                  )
                ) {
                  const pointerId = event.pointerId;
                  longPressRef.current = {
                    pointerId,
                    x: event.clientX,
                    y: event.clientY,
                    timer: setTimeout(() => {
                      longPressRef.current = null;
                      // 押していた付箋のタップ（決める・選ぶ）とドラッグにしない。
                      cancelRootPress();
                      cancelledRootPointerRef.current = pointerId;
                      interactions.cancelCurrentNoteDrag(false);
                      setSelectedNoteId(null);
                      setLongPressNoteId(pressedNoteId);
                    }, LONG_PRESS_MS),
                  };
                }
                // 次の押下が届いたら、待っていた離す合図はもう届かない。
                releaseWait.giveUpNow();
                // 2 本目の指（ピンチなど）の押下では、1 本目の押下を上書きしない。
                if (event.isPrimary !== false)
                  mapPlacementPressRef.current =
                    event.target instanceof Node &&
                    ideaMapPlaneRef.current?.contains(event.target)
                      ? {
                          x: event.clientX,
                          y: event.clientY,
                          noteId: selectedNoteId,
                        }
                      : null;
                const element =
                  event.target instanceof Element ? event.target : null;
                const target =
                  element?.closest<HTMLElement>("button") ??
                  (element instanceof HTMLElement ? element : null);
                const voteButton = target?.closest(
                  "[data-vote-palette], [data-vote-own-badge]",
                );
                if (target && voteButton) {
                  if (votePointerConflicts(event.pointerId, target)) {
                    rejectVotePointer(event.pointerId, target);
                    if (
                      element !== target &&
                      element?.hasPointerCapture?.(event.pointerId)
                    )
                      element.releasePointerCapture(event.pointerId);
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                  }
                  rejectedVotePointersRef.current.delete(event.pointerId);
                  rejectedVoteClickOwnersRef.current.delete(target);
                }
                if (
                  !rootPressRef.current &&
                  cancelledRootPointerRef.current === event.pointerId
                )
                  cancelledRootPointerRef.current = null;
                const privateSurface =
                  target?.dataset.canvasNoteSurface === "true" &&
                  !!target.closest("[data-testid='private-notes-toolbar']");
                // 名前入力・本文editor・HUDのnative操作はgesture所有にしない。
                if (
                  target?.closest(
                    "input, textarea, select, [contenteditable='true'], [data-board-native-control]",
                  ) ||
                  (target?.closest("button, summary") &&
                    !boardScrollerRef.current?.contains(target) &&
                    !privateSurface)
                ) {
                  rejectedVotePointersRef.current.delete(event.pointerId);
                  suppressCanvasClickRef.current = false;
                  return;
                }
                // 背景を指でパンしている間の盤面の中の2本目の指は、盤面に渡して拡大縮小にする。
                // 盤面の外（マイ付箋の欄など）の押下は、今までどおりここで止める。
                if (
                  event.pointerType === "touch" &&
                  interactions.hasPan?.() &&
                  boardScrollerRef.current?.contains(event.target as Node) &&
                  !voteStickerDragRef.current &&
                  !selection.hasGesture() &&
                  !interactions.isNoteDragging
                )
                  return;
                if (
                  rootPressRef.current ||
                  voteStickerDragRef.current ||
                  selection.hasGesture() ||
                  interactions.hasPan?.() ||
                  interactions.isNoteDragging
                ) {
                  event.stopPropagation();
                  return;
                }
                rejectedVotePointersRef.current.delete(event.pointerId);
                suppressCanvasClickRef.current = false;
                suppressPaletteSelectRef.current = false;
                const canvas =
                  event.target instanceof HTMLElement &&
                  !!boardScrollerRef.current?.contains(event.target) &&
                  !event.target.closest(
                    "input, textarea, select, [contenteditable='true'], [data-board-native-control]",
                  );
                if (cancelledRootPointerRef.current === event.pointerId)
                  cancelledRootPointerRef.current = null;
                setRootPointerPressed(canvas || privateSurface);
                if (!canvas && !privateSurface) {
                  rootPressRef.current = null;
                  return;
                }
                rootPressRef.current = {
                  canvas,
                  owner: target ?? event.currentTarget,
                  pointerId: event.pointerId,
                  x: event.clientX,
                  y: event.clientY,
                  didDrag: false,
                };
              }}
              onPointerMoveCapture={(event) => {
                const press = longPressRef.current;
                if (
                  press?.pointerId === event.pointerId &&
                  Math.hypot(event.clientX - press.x, event.clientY - press.y) >
                    LONG_PRESS_SLOP
                )
                  clearLongPress();
                if (
                  event.buttons !== 0 &&
                  (cancelledRootPointerRef.current === event.pointerId ||
                    rejectedVotePointersRef.current.has(event.pointerId))
                )
                  event.stopPropagation();
              }}
              onPointerUpCapture={(event) => {
                if (longPressRef.current?.pointerId === event.pointerId)
                  clearLongPress();
                if (
                  cancelledRootPointerRef.current === event.pointerId ||
                  rejectedVotePointersRef.current.has(event.pointerId)
                ) {
                  event.preventDefault();
                  event.stopPropagation();
                  return;
                }
                const waited = releaseWait.isWaiting(event.pointerId);
                releaseWait.stop(event.pointerId);
                const press = rootPressRef.current;
                if (
                  waited &&
                  press?.pointerId === event.pointerId &&
                  press.owner.dataset.canvasNoteSurface === "true" &&
                  press.owner.isConnected &&
                  event.target instanceof Node &&
                  !press.owner.contains(event.target) &&
                  !interactions.hasActiveNoteDrag?.(event.pointerId)
                ) {
                  // 捕捉を失った後の離す合図は、カーソルの下の要素へ届く。押した付箋へ届け直し、
                  // 選択・移動の開始と、離した位置での確定を、捕捉があるときと同じ経路で行う。
                  event.stopPropagation();
                  press.owner.dispatchEvent(
                    new PointerEvent("pointerup", {
                      bubbles: true,
                      cancelable: true,
                      pointerId: event.pointerId,
                      pointerType: event.pointerType,
                      isPrimary: event.isPrimary,
                      button: event.button,
                      buttons: event.buttons,
                      clientX: event.clientX,
                      clientY: event.clientY,
                      shiftKey: event.shiftKey,
                    }),
                  );
                }
              }}
              onLostPointerCaptureCapture={(event) => {
                // 捕捉を失っても、すぐには取り消さない。続いて届く離す合図で、離した位置を確定する。
                const drag = voteStickerDragRef.current;
                if (
                  drag?.pointerId === event.pointerId &&
                  drag.owner === event.target
                )
                  releaseWait.wait(event.pointerId);
                const press = rootPressRef.current;
                if (
                  press?.pointerId === event.pointerId &&
                  press.owner === event.target &&
                  !interactions.hasActiveNoteDrag?.(event.pointerId) &&
                  !boardScrollerRef.current?.hasPointerCapture?.(
                    event.pointerId,
                  )
                )
                  releaseWait.wait(event.pointerId);
              }}
              onClickCapture={handleRootClickCapture}
              onInputCapture={() => hmwHintNudge.markActivity()}
              onCompositionStartCapture={() => {
                composingRef.current = true;
                hmwHintNudge.setComposing(true);
              }}
              onCompositionEndCapture={() => {
                composingRef.current = false;
                hmwHintNudge.setComposing(false);
              }}
              onKeyDownCapture={(event) => {
                const target = event.target;
                const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
                if (
                  event.key === "Enter" &&
                  (isMac
                    ? event.metaKey && !event.ctrlKey
                    : event.ctrlKey && !event.metaKey) &&
                  !event.altKey &&
                  !event.shiftKey &&
                  !event.defaultPrevented &&
                  !event.nativeEvent.isComposing &&
                  event.keyCode !== 229 &&
                  !composingRef.current &&
                  target instanceof HTMLElement
                ) {
                  const inPrivateToolbar =
                    target.closest('[data-testid="private-notes-toolbar"]') !==
                    null;
                  const isPrivateComposer =
                    target.closest('[data-private-note-composer="true"]') !==
                    null;
                  const isPrivateWorkspace =
                    inPrivateToolbar &&
                    privateToolbarRef.current?.dataset.presentation ===
                      "workspace";
                  const isPrivateSurface =
                    inPrivateToolbar &&
                    target.dataset.canvasNoteSurface === "true";
                  const isPrivateEditor =
                    inPrivateToolbar &&
                    target instanceof HTMLTextAreaElement &&
                    !target.readOnly;
                  // 個人作業で付箋を作れる場所はマイ付箋エリアだけ。背景キャンバスは起点にしない。
                  if (
                    !isPrivateComposer &&
                    (isPrivateSurface ||
                      isPrivateEditor ||
                      isPrivateWorkspace) &&
                    !target.closest(
                      '[data-board-native-control], [role="menu"], [role="dialog"]',
                    )
                  ) {
                    // 追加できない間も、同じキーでsurfaceのclickや本文の改行を合成しない。
                    event.preventDefault();
                    event.stopPropagation();
                    if (
                      !event.repeat &&
                      !isDisconnected &&
                      shouldExpandPrivateNotes &&
                      permissions.canCreateNote &&
                      noteCreationSupported &&
                      !noteCreationPending &&
                      !hasActiveCanvasGesture() &&
                      !document.querySelector(
                        '[role="dialog"], [role="alertdialog"], [role="menu"], dialog[open], details[open]',
                      )
                    )
                      privateNoteAddRef.current?.();
                    return;
                  }
                }
                if (
                  moveHistoryControls &&
                  !isVoteStickerHeld &&
                  voteStickerDragRef.current === null &&
                  target instanceof HTMLElement &&
                  (event.ctrlKey || event.metaKey) &&
                  !event.altKey &&
                  event.key.toLowerCase() === "z" &&
                  !event.nativeEvent.isComposing &&
                  event.keyCode !== 229 &&
                  !event.repeat &&
                  !target.closest(
                    'input, textarea:not([data-note-key-target]), select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]:not([data-note-key-target]), [role="dialog"], [role="alertdialog"], dialog',
                  ) &&
                  !document.querySelector(
                    '[role="dialog"], [role="alertdialog"], dialog[open]',
                  ) &&
                  !hasActiveCanvasGesture()
                ) {
                  const action = event.shiftKey
                    ? moveHistoryControls.redo
                    : moveHistoryControls.undo;
                  if (!moveHistoryControls.pending && !action.disabled) {
                    event.preventDefault();
                    event.stopPropagation();
                    if (event.shiftKey) moveHistoryControls.onRedo();
                    else moveHistoryControls.onUndo();
                  }
                  return;
                }
                // 選んだ付箋の打ち始めを待つ欄も、付箋の表面と同じに扱う。
                const noteKeyTarget =
                  target instanceof HTMLElement &&
                  (target.dataset.canvasNoteSurface === "true" ||
                    target.dataset.noteKeyTarget !== undefined);
                if (
                  !(target instanceof HTMLElement) ||
                  (!noteKeyTarget && target.dataset.adoptTarget !== "true") ||
                  event.nativeEvent.isComposing ||
                  event.keyCode === 229 ||
                  event.key === "Escape" ||
                  event.key === "Tab"
                )
                  return;
                const activeGesture = hasActiveCanvasGesture();
                if (event.key === "Enter" || event.key === " ") {
                  if (activeGesture)
                    cancelledCanvasKeyClicksRef.current.add(target);
                  else if (!event.repeat)
                    cancelledCanvasKeyClicksRef.current.delete(target);
                }
                if (event.ctrlKey || event.metaKey || event.altKey) return;
                const customSemanticKey =
                  event.key === "Enter" ||
                  event.key === " " ||
                  (noteKeyTarget &&
                    (event.key === "Delete" ||
                      event.key === "Backspace" ||
                      (event.shiftKey && event.key === "F10") ||
                      event.code === "Space" ||
                      event.key.length === 1));
                if (activeGesture && customSemanticKey) {
                  event.preventDefault();
                  event.stopPropagation();
                }
              }}
              onPointerMove={handleRootPointerMove}
              onPointerUp={(event) => {
                if (rootPressRef.current?.pointerId === event.pointerId) {
                  rootPressRef.current = null;
                  setRootPointerPressed(false);
                }
                handleRootPointerEnd(event);
              }}
              onPointerCancel={(event) => {
                releaseWait.stop(event.pointerId);
                // 捕捉を失った範囲選択の取り消しは、カーソルが盤面の外の上にあると盤面を通らない。
                if (selection.hasPointer(event.pointerId)) selection.cancel();
                if (rootPressRef.current?.pointerId === event.pointerId)
                  cancelRootPress();
                handleRootPointerCancel(event);
              }}
              onPointerLeave={() => setVoteStampPointer(null)}
            >
              <BoardHeading phase={phase} />
              <RoomBoardHeader
                failureNotice={failureNotice}
                characterMessage={characterHint.message}
                onOpenHelp={
                  isIdeaMapWorkspaceStep || isDisconnected || help.kind === null
                    ? undefined
                    : () => help.onOpenChange(true)
                }
                stepBarPeek={
                  // 2-1 では左下のヒントに居るので、のぞかせない。
                  isHmwWriting ? null : (
                    <HiramePeek
                      ref={characterPerchRef}
                      away={characterMessage !== null}
                      happy={decisionSmile}
                    />
                  )
                }
                roomName={roomName?.name}
                roomNameLoaded={roomName?.loaded}
                onRenameRoom={roomName?.request}
                roomNameDisabled={roomName?.disabled || roomName?.pending}
                entryLock={entryLock}
                loginReturnHref={loginReturnHref}
                onEditSelf={displayName?.request}
                hasMoveHistory={hasMoveHistory}
                onOpenFeedback={
                  feedback
                    ? (returnFocusTo) =>
                        feedback.open(feedbackTargetOf(phase), returnFocusTo)
                    : undefined
                }
                hmwDecidedIssue={hmwDecidedIssue}
                decidedHmw={decidedHmw}
                issueReference={issueReference}
                hmwReference={hmwReference}
                inviteCode={inviteCode}
                inviteUrl={inviteUrl}
                inviteAvailable={!continuation}
                phase={phase}
                phaseRevision={phaseRevision}
                rollbackTarget={rollbackTarget}
                onRollbackPhase={onRollbackPhase}
                onRestartWriting={onRestartWriting}
                sharing={sharing}
                hasNoUnsharedNotes={hasNoUnsharedNotes}
                onSharingStart={onSharingStart}
                onSharingAdvance={onSharingAdvance}
                onSharingReclaim={onSharingReclaim}
                sharingReactionChoices={
                  canSendSharingReaction(phase) ? reactionChoices : undefined
                }
                timer={timer}
                timerServerOffsetMs={timerServerOffsetMs}
                timerUpdateVersion={timerUpdateVersion}
                stepMinutes={stepMinutes}
                onSelectMember={memberRemoval?.request}
                isRemovingMember={isRemovingMember}
                isDisconnected={isDisconnected}
                isPhaseTransitioning={phaseTransition !== null}
                onStepGuideSettled={setSettledStepGuideKey}
                connectionStatus={connectionStatus}
                members={members}
                aiSeatCount={aiSeatCount}
                currentUserId={currentUserId}
                completedVoterIds={completedVoterIds}
                hasCastVote={
                  voteRemaining.subjective + voteRemaining.objective <
                  DOT_VOTE_LIMITS.subjective + DOT_VOTE_LIMITS.objective
                }
                progress={progress}
                advanceNoticeActive={shownAdvanceNotice !== null}
                nextEmphasized={nextEmphasized}
                isNextPhasePending={isNextPhasePending}
                isNextPhaseBlocked={isNextPhaseBlocked}
                runoff={runoffEntry}
                hasCurrentDecision={
                  phase.kind === "step" && decision?.phase === phase.phase
                }
                hasFinalDecision={hasFinalDecision}
                isFinalStep={completion.isFinalStep}
                outcomePublished={outcomePublished}
                onPublishOutcome={onPublishOutcome}
                signOutAction={signOutAction}
                sessionKind={sessionKind}
                isLeaving={isLeaving}
                onLeaveClick={() => setLeaveDialogOpen(true)}
                onNextPhase={onNextPhase}
                onTimerStart={onTimerStart}
                onTimerPause={onTimerPause}
                onTimerResume={onTimerResume}
                onTimerExtend={onTimerExtend}
                onTimerStop={onTimerStop}
                onTimerReset={onTimerReset}
                freeVoting={isFreeVoting}
                onFreeVoteToggle={
                  phase.kind === "free" ? toggleFreeVote : undefined
                }
                freePresentation={
                  phase.kind === "free" ? freePresentation : undefined
                }
                freePresentationStatus={freePresentationStatus}
                freeToolRequest={freeToolRequest}
                freeGrouping={
                  phase.kind === "free" && boardFeatures
                    ? {
                        on: !freeGroupingOff,
                        locked: freeGroupingLocked,
                        disabled: boardFeatures.disabled,
                        onToggle: () =>
                          boardFeatures.change({
                            ...boardFeatures.features,
                            grouping: freeGroupingOff,
                          }),
                        onLockToggle: () =>
                          boardFeatures.change({
                            ...boardFeatures.features,
                            groupingEditable: freeGroupingLocked,
                          }),
                      }
                    : undefined
                }
                freeDecide={
                  phase.kind === "free"
                    ? {
                        deciding: isAdoptMode,
                        decisionContent,
                        canStart:
                          phasePermissions.canDecide &&
                          candidateNotes.some(
                            (note) => note.content.trim() !== "",
                          ),
                        onToggle: toggleFreeDecide,
                        onClear: clearDecision,
                      }
                    : undefined
                }
              >
                {!isIdeaMapWorkspaceStep ? (
                  <BoardHelpPanel
                    {...help}
                    disabled={isDisconnected || boardInteractionBlocked}
                    onHmwTemplateSelect={handleHelpStarterSelect}
                    onIdeaHintSelect={handleHelpStarterSelect}
                  />
                ) : null}
              </RoomBoardHeader>
              {canSendSharingReaction(phase) && !outcomePublished
                ? sharingReactionDisplay
                : null}
              <BoardAlert
                kind={boardAlert}
                isWriting={isPersonalWritingStep(phase)}
              />
              {isAdoptMode && interactionTool === "hand" ? (
                <p
                  role="status"
                  // PC 幅未満では下中央の操作をズームの列の上へ逃がすので、その上へ置く（#1693）。
                  className="pointer-events-none absolute bottom-28 left-1/2 z-40 -translate-x-1/2 rounded-lg bg-background px-3 py-2 text-sm shadow-tool min-[640px]:max-[1279px]:bottom-[10.25rem]"
                >
                  {t("switchToSelect")}
                </p>
              ) : null}
              {/* フェーズの変わり目では、本物の盤面をそのまま次の盤面の枠へ動かす。 */}
              <PhaseTransitionStage transition={phaseTransition}>
                <RoomBoardCanvas
                  ideaMapSettings={ideaMapSettings}
                  isPrivateNotesHandoffPending={isPrivateNotesHandoffPending}
                  reactionControls={
                    canSendSharingReaction(phase) ? reactionControls : undefined
                  }
                  rollbackRevision={rollbackRevision}
                  moveHistory={moveHistoryControls}
                  notes={renderedNotes}
                  movePreviews={movePreviews}
                  groups={freeGroupingOff ? NO_GROUPS : groups}
                  phase={phase}
                  permissions={permissions}
                  decision={decision}
                  onDecisionClear={clearDecision}
                  privateNotes={toolbarNotes}
                  isAdditionalWriting={isAdditionalWriting}
                  exampleNotes={exampleNotes}
                  privateNotesWorkspaceAside={
                    isProblemWriting ||
                    (isHmwWriting && wordSwaps) ||
                    isIdeaWriting ||
                    currentWritingInterview ? (
                      <div className="flex flex-col gap-3">
                        {isProblemWriting ? (
                          <DayReviewAid draft={writingAidDraft} />
                        ) : null}
                        {isHmwWriting && wordSwaps ? (
                          <WordSwapAid
                            key={wordSwaps.problem}
                            swaps={wordSwaps}
                            draft={writingAidDraft}
                          />
                        ) : null}
                        {isIdeaWriting ? (
                          <OtherIndustriesAid draft={writingAidDraft} />
                        ) : null}
                        {currentWritingInterview ? (
                          <WritingInterviewCards
                            prompts={currentWritingInterview.prompts}
                          />
                        ) : null}
                      </div>
                    ) : undefined
                  }
                  isSavingBeforeShare={isSavingBeforeShare}
                  canPublishPrivateNote={
                    !boardInteractionBlocked &&
                    canPublishNoteInTurn(phase, sharing, currentUserId)
                  }
                  isOwnSharingTurn={canPublishNoteInTurn(
                    phase,
                    sharing,
                    currentUserId,
                  )}
                  privateNotePublishBlocked={privateNotePublishBlocked}
                  sharingTurnOver={isOwnSharingTurnOver(sharing, currentUserId)}
                  expandPrivateNotesRequest={expandPrivateNotesRequest}
                  privateNoteAddRef={privateNoteAddRef}
                  noteCreationPending={noteCreationPending}
                  noteCreationReceipt={noteCreationReceipt}
                  currentUserId={currentUserId}
                  continuation={continuation}
                  continuationPick={continuationPick}
                  boardMap={boardMap}
                  strokes={strokes}
                  onAddStroke={onAddStroke}
                  onEraseStrokes={onEraseStrokes}
                  onRestoreStrokes={onRestoreStrokes}
                  shapeBoard={shapeBoard}
                  branches={branches}
                  leftBranches={leftBranches}
                  onGrowBranch={onGrowBranch}
                  branchDraftColor={branchDraftColor}
                  onRevealBounds={interactions.onRevealBounds}
                  branchStartNoteId={branchStartNoteId}
                  onBranchStartHandled={onBranchStartHandled}
                  onConnectBranch={onConnectBranch}
                  onMindMapDropIntent={onMindMapDropIntent}
                  onDisconnectBranch={onDisconnectBranch}
                  onBranchToolUsed={onBranchToolUsed}
                  onDuplicateNotes={onDuplicateNotes}
                  onPlaceNotes={onPlaceNotes}
                  onFreeBoardHoldChange={onFreeBoardHoldChange}
                  boardFeatures={boardFeatures}
                  freeVoting={isFreeVoting}
                  aiTool={freeAiTool}
                  boardImages={boardImages}
                  promptTool={promptTool}
                  freeFollowControl={
                    // 投票中は書く欄の代わりに投票パレットが下に出るので、帯はパレットの上に積む。
                    // 投資の欄は投票と同時には出ない（投資の間は投票を始めない。ADR 0049）。
                    phase.kind === "free" && !isFreeVoting ? (
                      <>
                        {freeInvestmentControl}
                        {presenterViewStatusControl}
                      </>
                    ) : undefined
                  }
                  freeModeControl={
                    phase.kind === "free" && isAdoptMode ? (
                      <AdoptNoteControl
                        phaseNumber={3}
                        isSelecting
                        decisionContent={null}
                        disabled={isDisconnected || boardInteractionBlocked}
                        onStartSelection={() => setFreeDecideMode(true)}
                        onCancelSelection={toggleFreeDecide}
                      />
                    ) : null
                  }
                  noteStyle={noteStyle}
                  noteSearch={boardNoteSearch}
                  noteCreationSupported={noteCreationSupported}
                  noteCreationFocusContext={`${phaseKey}:${phaseRevision ?? ""}`}
                  composerDraftKey={composerDraftKey}
                  emptyDecisionActions={{
                    canGoBack:
                      !isDisconnected &&
                      rollbackTarget !== null &&
                      onRollbackPhase !== undefined &&
                      !outcomePublished,
                    canAdvance:
                      !isDisconnected &&
                      !isNextPhaseBlocked &&
                      !completion.isFinalStep,
                  }}
                  selectedNoteId={selectedNoteId}
                  selectedNoteIds={selectedNoteIds}
                  interactionTool={interactionTool}
                  onToolChange={changeTool}
                  noteComments={
                    commentsEnabled
                      ? {
                          toolActive: isCommenting,
                          onToolToggle:
                            onNoteCommentAdd !== undefined && !outcomePublished
                              ? toggleComment
                              : undefined,
                          openNoteId: openCommentNote?.id ?? null,
                          write: openComment?.write ?? false,
                          inline: !isPhoneBoard,
                          onOpen: openNoteComment,
                          onClose: () => setOpenComment(null),
                          canWrite: canWriteComments,
                          onAdd: onNoteCommentAdd,
                          onDelete: onNoteCommentDelete,
                        }
                      : undefined
                  }
                  toolDisabled={
                    rootPointerPressed ||
                    selection.hasGesture() ||
                    isNoteDragging ||
                    isPanning ||
                    voteStickerDrag !== null
                  }
                  marquee={selection.marquee}
                  pendingCandidateNoteIds={pendingCandidateNoteIds}
                  draggingNoteId={draggingNoteId}
                  localDraggingNoteId={interactions.localDraggingNoteId}
                  isDisconnected={isDisconnected}
                  boardInteractionBlocked={boardInteractionBlocked}
                  sharedNoteInlineEditing={!isPhoneBoard}
                  ideaMapSizeLevel={ideaMapSizeLevel}
                  ideaMapSizeInitialized={ideaMapSizeInitialized}
                  viewportOverlay={
                    // スマホ縦は読める倍率から始まる。寄っている間は右下に「全体を表示」を出し、
                    // 2 軸マップでは外れた軸の名前を画面の端に残す（案 B）。
                    isPhoneBoard &&
                    !boardNoteSearch?.open &&
                    (isAdditionalWriting || !isPersonalWritingStep(phase)) ? (
                      <>
                        {isIdeaMapViewportStep(phase, freeBoardRoom) ? (
                          <IdeaMapEdgeLabels
                            live={liveCamera}
                            camera={camera}
                            sizeLevel={ideaMapSizeLevel}
                            settings={ideaMapSettings}
                            getArea={getPhoneBoardArea}
                          />
                        ) : null}
                        <BoardFitAllButton
                          live={liveCamera}
                          camera={camera}
                          worldBounds={
                            isIdeaMapViewportStep(phase, freeBoardRoom)
                              ? getIdeaMapWorldLayout(ideaMapSizeLevel).bounds
                              : notesWorldBounds(
                                  renderedNotes.filter(
                                    (note) => note.visibility === "shared",
                                  ),
                                  { width: NOTE_WIDTH, height: NOTE_HEIGHT },
                                )
                          }
                          getArea={getPhoneBoardArea}
                          onFitAll={() =>
                            fitToNotes(undefined, { smooth: true })
                          }
                        />
                      </>
                    ) : undefined
                  }
                  ideaMapSizeControls={
                    isIdeaMapWorkspaceStep ? (
                      <IdeaMapSizeControls
                        sizeLevel={ideaMapSizeLevel}
                        initialized={ideaMapSizeInitialized}
                        isDisconnected={isDisconnected}
                        isDragging={ideaMapIsDragging || isNoteDragging}
                        onResize={onIdeaMapResize}
                      />
                    ) : undefined
                  }
                  ideaMapIsDragging={ideaMapIsDragging || isNoteDragging}
                  onIdeaMapResize={onIdeaMapResize}
                  voteRemaining={voteRemaining}
                  selectedVoteKind={selectedVoteKind}
                  pendingVoteOperations={pendingVoteOperations}
                  dragGhost={dragGhost}
                  dragPreview={dragPreview}
                  privateDropPlaceholder={privateDropPlaceholder}
                  boardScrollerRef={boardScrollerRef}
                  ideaMapPlaneRef={ideaMapPlaneRef}
                  privateToolbarRef={privateToolbarRef}
                  camera={camera}
                  liveCamera={liveCamera}
                  character={
                    // スマホ縦では吹き出しの段を作らず、上段のヒントのボタンからシートで出す。
                    // フリーボードでキャラが話していない間は、次の道具を差し出す。
                    isPhoneBoard ? null : (
                      <BoardCharacter
                        message={characterMessage}
                        happy={decisionSmile}
                        perchRef={characterPerchRef}
                        stays={characterStays}
                        actions={
                          freeToolOfferMessage && freeToolOffer.offer ? (
                            <FreeBoardToolOfferActions
                              offer={freeToolOffer.offer}
                              onTake={takeFreeToolOffer}
                              onClose={freeToolOffer.close}
                            />
                          ) : undefined
                        }
                      />
                    )
                  }
                  displayZoom={interactions.displayZoom}
                  gridStyle={gridStyle}
                  isPanning={isPanning}
                  onCanvasPointerDown={(event) => {
                    handleCanvasPointerDown(event);
                    if (
                      !interactions.hasPan?.() &&
                      !isNoteDragging &&
                      voteStickerDragRef.current === null &&
                      interactionTool === "select" &&
                      selectedVoteKind === null &&
                      !isAdoptMode
                    )
                      if (selection.onPointerDown(event))
                        interactions.onGestureBlockedChange?.(true);
                  }}
                  onCanvasPointerMove={(event) => {
                    if (
                      event.buttons === 0 &&
                      selection.hasPointer(event.pointerId)
                    )
                      releaseWait.wait(event.pointerId);
                    if (!selection.onPointerMove(event))
                      handleCanvasPointerMove(event);
                  }}
                  onCanvasPointerEnd={(event) => {
                    if (event.type === "pointercancel") {
                      if (selection.hasPointer(event.pointerId))
                        selection.cancel();
                    } else if (event.type === "lostpointercapture") {
                      // 範囲選択は取り消さず、続いて届く離す合図で確定する。
                      if (selection.hasPointer(event.pointerId))
                        releaseWait.wait(event.pointerId);
                    } else selection.onPointerEnd(event);
                    handleCanvasPointerEnd(event);
                  }}
                  onNotePointerCaptureLost={interactions.onPointerCaptureLost}
                  onPresencePointerMove={handlePresencePointerMove}
                  onPresencePointerLeave={handlePresencePointerLeave}
                  onZoomIn={zoomIn}
                  onZoomOut={zoomOut}
                  onResetZoom={resetZoom}
                  onFitToNotes={() => {
                    const viewport = boardScrollerRef.current;
                    if (!viewport) return;
                    // ヒント・マイ付箋などが広くて残りに収まらないときも、押せば効くように
                    // パネルを無視して板全体に収め直す（断りの通知は出さない）。
                    if (
                      fitToNotes(getBoardFitInsets(viewport), {
                        smooth: true,
                      }) === false
                    )
                      fitToNotes(
                        { top: 0, right: 0, bottom: 0, left: 0 },
                        { smooth: true },
                      );
                  }}
                  onSelect={handleNoteSelect}
                  onNoteDragStart={(noteId, event, origin) => {
                    if (
                      !permissions.canMoveNote ||
                      voteStickerDragRef.current !== null
                    )
                      return;
                    if (isPhoneBoard) setDraggedNoteId(noteId);
                    const ids = selection.selectionRef.current;
                    if (ids.length > 1 && ids.includes(noteId)) {
                      interactions.onSharedNotesDragIntent(
                        [...ids],
                        event,
                        origin,
                        noteId,
                      );
                      return;
                    }
                    handleSharedNoteDragStart(noteId, event, origin);
                  }}
                  onNoteContentChange={onNoteContentChange}
                  draftValue={draftValue}
                  onDraftChange={onDraftChange}
                  onDraftCompositionStart={onDraftCompositionStart}
                  onDraftCompositionEnd={onDraftCompositionEnd}
                  onNoteDelete={onNoteDelete}
                  onNoteExclude={onNoteExclude}
                  onNoteRestore={onNoteRestore}
                  onNoteVote={onNoteVote}
                  onNoteVoteRemove={onNoteVoteRemove}
                  onNoteVoteStickerRemove={onNoteVoteStickerRemove}
                  onNoteVoteStickerDragStart={handleVoteStickerDragStart}
                  isAdoptMode={isAdoptMode}
                  excludeMode={isExcludeMode}
                  runoffPicks={boardRunoffPicks}
                  onAdoptNote={handleAdoptNote}
                  onGroupCreate={onGroupCreate}
                  onGroupUpdateName={onGroupUpdateName}
                  onGroupDelete={onGroupDelete}
                  onGroupArrange={onGroupArrange}
                  groupingLocked={groupingLocked}
                  groupsLocked={groupingLocked || freeGroupingLocked}
                  onAddPrivateNote={handleAddPrivateNote}
                  onPrivateNoteContentChange={onPrivateNoteContentChange}
                  onPrivateNoteDelete={onPrivateNoteDelete}
                  onPrivateNoteDragStart={(...args) => {
                    // マイ付箋も、指で引いて出した後にシートで盤面を隠さない。
                    if (isPhoneBoard) setDraggedNoteId(args[0]);
                    handlePrivateDragStart(...args);
                  }}
                  onPrivateNotePublishToView={
                    isPhoneBoard && interactions.onPrivateNotePublishToView
                      ? (noteId) => {
                          // 出した付箋を選んだままにすると、盤面の付箋の操作シートが重なって開く。
                          setSelectedNoteId(null);
                          interactions.onPrivateNotePublishToView?.(noteId);
                        }
                      : undefined
                  }
                  remoteCursors={remoteCursors}
                  remoteCursorStore={remoteCursorStore}
                  isFollowingPresenterView={isFollowingPresenterView}
                  isPresenterViewOwner={isPresenterViewOwner}
                  isPresenterViewFollowedByOthers={
                    isPresenterViewFollowedByOthers
                  }
                  presenterViewName={presenterViewName}
                  presenterViewColor={presenterViewColor}
                  voteTargetNoteId={voteTargetNoteId}
                  presenterView={presenterView}
                  onPresenterViewChange={onPresenterViewChange}
                  onManualPanStart={onManualPanStart}
                />
              </PhaseTransitionStage>
              {isHmwWriting ? (
                <div
                  className="pointer-events-auto absolute bottom-3 left-3 z-40"
                  data-testid="hmw-hint-hud"
                  data-board-fit-edge="bottom"
                >
                  <HmwHintCharacter
                    // 左上で話している間は、左下の絵を隠していつも 1 匹だけにする。
                    character={
                      <Hirame
                        className={`h-auto w-full ${
                          characterMessage !== null && !isPhoneBoard
                            ? "invisible"
                            : ""
                        }`}
                      />
                    }
                    key={`${inviteCode}:${currentUserId}:${phaseRevision}:${hmwDecidedIssue}:${hmwHintNudge.cycle}`}
                    decidedIssue={hmwDecidedIssue}
                    showNudge={hmwHintNudge.showNudge}
                    hasBeenShown={hmwHintNudge.hasBeenShown}
                    onHintOpen={hmwHintNudge.dismiss}
                    availableHeight={hmwHintAvailableHeight}
                    initialGroupIndex={hmwHintNudge.wordGroupIndex}
                    onFadeOutComplete={hmwHintNudge.restart}
                    pending={noteCreationPending}
                    disabled={
                      isDisconnected ||
                      boardInteractionBlocked ||
                      !permissions.canCreateNote ||
                      !noteCreationSupported ||
                      isNextPhasePending ||
                      isLeaving ||
                      isRemovingMember
                    }
                    onUseQuestion={(content) => {
                      if (
                        isDisconnected ||
                        boardInteractionBlocked ||
                        !permissions.canCreateNote ||
                        !noteCreationSupported ||
                        noteCreationPending ||
                        isNextPhasePending ||
                        isLeaving ||
                        isRemovingMember
                      )
                        return;
                      privateNoteAddRef.current?.(content);
                      setExpandPrivateNotesRequest((request) => request + 1);
                    }}
                  />
                </div>
              ) : null}
              {shownAdvanceNotice &&
              (phase.kind === "step" || phase.kind === "free") ? (
                // 後ろの盤面は薄暗くするが、予告の間も操作できるよう、暗い面は操作を受け取らない。
                <div
                  className="pointer-events-none absolute inset-0 z-[45] flex items-center bg-foreground/15"
                  data-testid="advance-notice-overlay"
                >
                  <div className="pointer-events-auto w-full">
                    <AdvanceNoticeBand
                      key={shownAdvanceNotice.noticeId}
                      cause={advanceNoticeCause}
                      initiatorName={
                        members.find(
                          (member) =>
                            member.userId ===
                            shownAdvanceNotice.initiatorUserId,
                        )?.name
                      }
                      phase={phase}
                      runoff={shownAdvanceNotice.runoff === true}
                      completes={shownAdvanceNotice.completes === true}
                      endsAt={shownAdvanceNotice.endsAt}
                      serverOffsetMs={advanceNotice?.serverOffsetMs ?? 0}
                      soloVoting={soloVoting}
                      durationMs={advanceNoticeDurationMs}
                      stop={
                        advanceNoticeStop === "extend"
                          ? {
                              kind: "extend",
                              onStop: onTimerExtend,
                              disabled: isDisconnected,
                            }
                          : advanceNoticeStop === "hold"
                            ? {
                                kind: "hold",
                                onStop: () => onHoldAdvanceNotice?.(),
                                disabled:
                                  isDisconnected || !onHoldAdvanceNotice,
                              }
                            : null
                      }
                    />
                  </div>
                </div>
              ) : null}
              {isVoting ? (
                <div
                  // スマホ縦は道具の列（移動の履歴など）を出さないので、その分の予約を空けずに下へ寄せる。
                  // PC 幅で左下に検索の欄・「元の場所」が伸びている間は、その段の上へ逃がす。
                  className="pointer-events-none absolute inset-x-3 bottom-3 z-40 flex justify-end lg:justify-center min-[640px]:max-[1023px]:bottom-[5.25rem] min-[1024px]:[body:has([data-testid=note-search-bar],[data-testid=note-search-return])_&]:bottom-[5.25rem] max-[639px]:justify-center max-[639px]:bottom-[var(--board-operation-bottom)]"
                  data-testid="vote-palette-hud"
                  data-board-fit-edge="bottom"
                  data-yields-to-note-search=""
                >
                  <div className="flex flex-col items-center gap-2">
                    {isFreeVoting ? presenterViewStatusControl : null}
                    <DotVotePalette
                      phase={dotVotePhaseOf(phase)}
                      voteRemaining={voteRemaining}
                      pendingOperationCount={pendingVoteOperations.length}
                      feedback={voteFeedback}
                      disabled={isDisconnected}
                      interactionBlocked={boardInteractionBlocked}
                      selectedKind={selectedVoteKind}
                      isReturnDropTarget={isVoteStickerReturnDropTarget}
                      onStickerSelect={handlePaletteStickerSelect}
                      onStickerDragStart={handlePaletteStickerDragStart}
                      onWithdrawOne={onVoteWithdrawOne}
                    />
                  </div>
                </div>
              ) : null}

              {showPhaseLoopHud || bottomPresenterViewStatusControl !== null ? (
                <div
                  // 下中央の操作（フォローの帯・戻る操作・AI でグループ分け）は、PC 幅未満では
                  // 左下のズームの列に横から重なり、ズームのボタンを押せなくする（#1693）。
                  // スマホ縦の 3-3 のカード送りと決定のステップは、道具の列（移動の履歴など）を出さないので、その予約を空けずに下へ寄せる。
                  // ズームの列の上へ逃がす。2 軸マップの書き足しは、上へ逃がすと横軸の名前を
                  // 隠すので右下へ寄せる（フォローの帯があるときは帯ごと上へ逃がす）。
                  // 上へ逃がすと左の道具の列と同じ高さになるので、道具の列の幅だけ左を空ける。
                  // 広い画面でも、左下に検索の欄・「元の場所」が伸びている間は、その段の上へ逃がす。
                  // スマホ縦の「AI でグループ分け」は、付箋に重ねないよう左下のコメントと同じ段に置く。
                  className={`pointer-events-none absolute inset-x-3 bottom-3 z-40 flex justify-center ${autoGroupControl !== null ? "max-[639px]:px-[3.25rem]" : isResultStep(phase) ? "max-[639px]:bottom-[var(--board-operation-bottom)]" : "max-[639px]:bottom-[var(--board-mobile-phase-bottom)]"} ${bottomPresenterViewStatusControl !== null || !isIdeaMapWorkspaceStep ? "min-[640px]:max-[1279px]:bottom-[5.25rem] min-[640px]:max-[1279px]:pl-[4.5rem] min-[1279px]:[body:has([data-testid=note-search-bar],[data-testid=note-search-return])_&]:bottom-[5.25rem]" : "min-[640px]:max-[1279px]:justify-end"}`}
                  data-testid={
                    showPhaseLoopHud ? "phase-loop-hud" : "presenter-view-hud"
                  }
                  data-board-fit-edge="bottom"
                  data-yields-to-note-search=""
                >
                  {/* 長い決定内容の全長で広がらず、画面の幅で切れるように縮められる箱にする。 */}
                  <div className="pointer-events-auto flex min-w-0 flex-wrap items-center justify-center gap-2">
                    {bottomPresenterViewStatusControl}
                    {!isIdeaMapWorkspaceStep ? phaseLoopControls : null}
                    {progressBarControls}
                  </div>
                </div>
              ) : null}

              {voteStickerDrag !== null ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2"
                  style={{
                    left: voteStickerDrag.clientX,
                    top: voteStickerDrag.clientY,
                  }}
                >
                  <DotVoteSticker
                    kind={voteStickerDrag.kind}
                    phase={dotVotePhaseOf(phase)}
                    count={1}
                    state="preview"
                  />
                </div>
              ) : null}

              {selectedVoteKind !== null &&
              voteStampPointer !== null &&
              voteStickerDrag === null ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2"
                  data-testid="vote-stamp-cursor"
                  style={{
                    left: voteStampPointer.clientX,
                    top: voteStampPointer.clientY,
                  }}
                >
                  <DotVoteSticker
                    kind={selectedVoteKind}
                    phase={dotVotePhaseOf(phase)}
                    count={1}
                    state="preview"
                  />
                </div>
              ) : null}
              {longPressNote !== null ? (
                <SelectedNoteSheet
                  key={`long-press-${longPressNote.id}`}
                  note={{
                    color: longPressNote.color,
                    content: longPressNote.content,
                  }}
                  onComment={
                    commentsEnabled && !longPressNote.excluded
                      ? () => {
                          setLongPressNoteId(null);
                          openNoteComment(longPressNote.id, true);
                        }
                      : undefined
                  }
                  onToggleExclude={
                    canExcludeOnLongPress
                      ? () => {
                          setLongPressNoteId(null);
                          if (longPressNote.excluded)
                            onNoteRestore(longPressNote.id);
                          else onNoteExclude(longPressNote.id);
                        }
                      : undefined
                  }
                  excluded={longPressNote.excluded === true}
                  onClose={() => setLongPressNoteId(null)}
                />
              ) : selectedNoteSheet !== null ? (
                <SelectedNoteSheet
                  key={selectedNoteSheet.id}
                  note={{
                    color: selectedNoteSheet.color,
                    content:
                      draftValue?.(selectedNoteSheet.id) ??
                      selectedNoteSheet.content,
                  }}
                  onEdit={
                    canEditSelectedNote
                      ? () => setEditCardNoteId(selectedNoteSheet.id)
                      : undefined
                  }
                  placingOnMap={
                    mapPlacementSharedNote?.id === selectedNoteSheet.id
                  }
                  groupTargets={
                    groupMoveNote?.id === selectedNoteSheet.id
                      ? groupMoveTargets
                      : undefined
                  }
                  groupMoveResult={
                    groupMoveResult?.noteId === selectedNoteSheet.id
                      ? groupMoveResult.result
                      : undefined
                  }
                  onMoveToGroup={
                    groupMoveNote?.id === selectedNoteSheet.id
                      ? (groupId) =>
                          moveSelectedNoteToGroup(selectedNoteSheet.id, groupId)
                      : undefined
                  }
                  onClose={closeMapPlacement}
                  // 大きなカードで直した後は開く前の場所が消えているので、選んだ付箋へ戻す。
                  returnFocusTo={() =>
                    Array.from(
                      boardRootRef.current?.querySelectorAll<HTMLElement>(
                        "[data-testid='note-card'][data-note-id]",
                      ) ?? [],
                    )
                      .find(
                        (card) => card.dataset.noteId === selectedNoteSheet.id,
                      )
                      ?.querySelector<HTMLElement>(
                        "[data-canvas-note-surface]",
                      ) ?? null
                  }
                />
              ) : null}
              {isPhoneBoard && openCommentNote !== null ? (
                <NoteCommentSheet
                  key={openCommentNote.id}
                  note={{
                    color: openCommentNote.color,
                    content: openCommentNote.content,
                  }}
                  comments={openCommentNote.comments ?? []}
                  canWrite={canWriteComments}
                  onAdd={(body) => onNoteCommentAdd?.(openCommentNote.id, body)}
                  onDelete={onNoteCommentDelete}
                  onClose={() => setOpenComment(null)}
                />
              ) : null}
              {editCardNote !== null ? (
                <NoteEditCard
                  key={editCardNote.id}
                  noteId={editCardNote.id}
                  color={editCardNote.color}
                  initialContent={
                    draftValue?.(editCardNote.id) ?? editCardNote.content
                  }
                  onDraftChange={onDraftChange}
                  onDraftCompositionStart={onDraftCompositionStart}
                  onDraftCompositionEnd={onDraftCompositionEnd}
                  onDone={(content) => {
                    onNoteContentChange(editCardNote.id, content);
                    setEditCardNoteId(null);
                  }}
                />
              ) : null}
              {roomName ? <RoomNameDialog controls={roomName} /> : null}
              {displayName ? (
                <RoomDisplayNameDialog controls={displayName} />
              ) : null}
              {memberRemoval ? (
                <MemberRemoveDialog
                  {...memberRemoval}
                  onClosed={() => {
                    boardRootRef.current
                      ?.querySelector<HTMLButtonElement>(
                        "[data-member-menu-origin]",
                      )
                      ?.focus();
                  }}
                />
              ) : null}
              {phaseTransition ? (
                <PhaseTransitionOverlay
                  key={phaseTransition.key}
                  from={phaseTransition.from}
                  to={phaseTransition.to}
                  reduced={phaseTransition.reduced}
                  getLandingRect={() =>
                    boardRootRef.current
                      ?.querySelector(
                        `[data-testid="board-reference-${phaseTransition.to === 3 ? "hmw" : "issue"}"]`,
                      )
                      ?.getBoundingClientRect() ?? null
                  }
                  carryover={
                    phaseTransition.to === 3
                      ? hmwReference
                      : phaseTransition.to === 2
                        ? issueReference
                        : null
                  }
                />
              ) : null}
              <LeaveConfirmDialog
                key={`${outcomePublished}`}
                open={leaveDialogOpen && !isRemovingMember && !outcomePublished}
                onOpenChange={setLeaveDialogOpen}
                onConfirm={onLeave}
                isLeaving={isLeaving}
                failure={leaveFailure}
                onClosed={() => {
                  boardRootRef.current
                    ?.querySelector<HTMLButtonElement>(
                      '[data-testid="room-menu-trigger"]',
                    )
                    ?.focus();
                }}
              />
              {sidePanel ? (
                // 外の箱は高さを持たないので押せなくし、中の欄（fixed）を占有に数えさせる。
                // data-board-side-panel：右の欄の間は、ふきだしの入力欄を欄の左へ寄せる（room-board-canvas）。
                <div
                  style={{ pointerEvents: "none" }}
                  data-board-fit-edge={isPhoneBoard ? "bottom" : "right"}
                  data-board-side-panel={isPhoneBoard ? undefined : ""}
                >
                  {sidePanel}
                </div>
              ) : null}
            </div>
            {feedback ? <FeedbackPanel feedback={feedback} /> : null}
          </IdeaMapSettingsProvider>
        </StartPhaseProvider>
      </SkippedStepsProvider>
    </FreeBoardRoomContext.Provider>
  );
}
