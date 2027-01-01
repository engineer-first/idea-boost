"use client";

import { useTranslations } from "next-intl";
// ボード面。カメラで移動・拡大縮小する世界レイヤーに共有付箋・グループ枠・
// ドラッグ中のゴーストを描き、下端にマイ付箋ドックを重ねる。
// ドラッグの状態機械は持たない（logic/use-board-drag が view で束ねる）。
import type {
  CSSProperties,
  ReactNode,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from "react";
import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  ViewTransition,
} from "react";
import { createPortal } from "react-dom";
import {
  DRAG_THRESHOLD_PX,
  getNoteHeight,
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_HEIGHT,
  NOTE_WIDTH,
} from "@/contracts/board";
import {
  type BoardBranch,
  type BoardBranchSide,
  descendantsOf,
} from "@/contracts/board-branch";
import { isAutoLayoutOn } from "@/contracts/board-features";
import {
  type BoardShape,
  type BoardShapeFill,
  type BoardShapeOpacity,
  type BoardShapeUpdate,
  type BoardTextSize,
  isBoxShape,
  toBoardShapeUpdate,
} from "@/contracts/board-shape";
import type {
  BoardStroke,
  BoardStrokeColor,
  BoardStrokeDraft,
} from "@/contracts/board-stroke";
import type { RoomContinuation } from "@/contracts/canvas-continuation";
import { calculateClusters, type PersistentGroup } from "@/contracts/grouping";
import type { IdeaMapSettings } from "@/contracts/idea-map-settings";
import type { NoteStyle } from "@/contracts/note-style";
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
  DotVoteKind,
  NoteColor,
  PresenterView,
} from "@/contracts/room-protocol";
import {
  type DotVoteRemaining,
  dotVotePhaseOf,
  keyboardVoteStickerPosition,
} from "@/features/dot-vote";
import {
  bubbleNoteSize,
  DECIDED_NOTE_SCALE,
  DECISION_STAMP_TEXT_SPACE,
  DEFAULT_DECIDED_NOTE_PLACEMENT,
  type DecideHintKind,
  decidedNotePlacementOnBoard,
  type MovePreviewStore,
  type Note,
  type NoteBranchKey,
  NoteCard,
  NoteGroupCard,
  PrivateNotesToolbar,
  StickyNote,
  useMovePreviewNotes,
} from "@/features/notes";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import type { BoardExportFormat } from "../logic/board-export-plan";
import {
  type BoardPermissions,
  canDeleteBoardNote,
  canRewriteBoardNote,
} from "../logic/board-permissions";
import { getBoardRenderGroups } from "../logic/board-render-groups";
import { shapeBounds } from "../logic/board-shape-geometry";
import { findLatestStrokeBy } from "../logic/board-strokes";
import { branchNavigationTarget } from "../logic/branch-keyboard";
import {
  type CanvasBounds,
  type CanvasCamera,
  clampCanvasCoordinate,
  getCanvasGridStyle,
  screenToWorld,
  worldToScreen,
} from "../logic/canvas-camera";
import type { RenderedRemoteCursorPresence } from "../logic/cursor-presence";
import {
  type EmptyDecisionActions,
  emptyDecisionMessageKey,
  NO_EMPTY_DECISION_ACTIONS,
} from "../logic/empty-decision";
import {
  arrangeNotes,
  SELECTION_ACTIONS_OFFSET,
  selectionActionsAnchor,
} from "../logic/free-board-arrange";
import {
  arrangeBranch,
  type BranchToolAction,
  branchActionsFor,
  hiddenByCollapse,
} from "../logic/free-board-branches";
import {
  freeBoardGroupActions,
  nextFreeBoardGroupLetter,
} from "../logic/free-board-groups";
import { useFreeBoardRoom } from "../logic/free-board-room-context";
import { formatFreeBoardText } from "../logic/free-board-text";
import {
  getIdeaMapNoteBodyFontSize,
  getIdeaMapWorldLayout,
  getIdeaMapWorldNotePosition,
  IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT,
} from "../logic/idea-value-feasibility-map";
import {
  cameraTransform,
  type LiveCamera,
  useLiveCamera,
} from "../logic/live-camera";
import {
  type MindMapDropIntent,
  mindMapDropIntent,
  mindMapLinkTarget,
} from "../logic/mind-map-drop";
import {
  applyMindMapLayout,
  boardNoteSize,
  followMovingNotes,
  layoutMindMap,
} from "../logic/mind-map-layout";
import { MIND_MAP_MOTION_STYLE } from "../logic/mind-map-motion";
import {
  type RemoteCursorStore,
  usePeerDraggingNoteIds,
  useSmoothCursors,
} from "../logic/remote-cursor-store";
import type { Decision } from "../logic/room-reducer";
import type { ScreenArea } from "../logic/screen-area";
import { arePropsShallowEqual, useStableHandlers } from "../logic/stable-props";
import { useAskReveal } from "../logic/use-ask-reveal";
import type { BoardFeatureControls } from "../logic/use-board-features";
import type { BoardShapesController } from "../logic/use-board-shapes";
import {
  BRANCH_DRAFT_ID,
  type BranchGrowSettled,
  useBranchDrafts,
} from "../logic/use-branch-drafts";
import type {
  CanvasMarquee,
  CanvasSelectionOptions,
  CanvasTool,
} from "../logic/use-canvas-selection";
import {
  type FreeBoardHoldState,
  useFreeBoardHold,
} from "../logic/use-free-board-hold";
import { useGroupShortcuts } from "../logic/use-group-shortcuts";
import { type NoteSearchTarget, useNoteSearch } from "../logic/use-note-search";
import { usePenHistory } from "../logic/use-pen-history";
import { usePenShortcuts } from "../logic/use-pen-shortcuts";
import { usePenTool } from "../logic/use-pen-tool";
import type { RemotePresenterView } from "../logic/use-presenter-view";
import {
  decidedGroupFrame,
  useRevealDecidedNote,
} from "../logic/use-reveal-decided-note";
import { useShapeTool } from "../logic/use-shape-tool";
import { useTouchInput } from "../logic/use-touch-input";
import { usePhoneBoard } from "../logic/use-wide-board";
import { voteBadgePlacementsOnBoard } from "../logic/vote-badge-placement";
import {
  BoardBranchLines,
  BoardBranchToggles,
  BranchGrowHandle,
  MindMapDropPreview,
  sidesOf,
} from "../molecules/board-branches";
import { BoardShapeActions } from "../molecules/board-shape-actions";
import {
  BoardShapeLayer,
  type BoardTextEditing,
} from "../molecules/board-shape-layer";
import { BoardStrokes } from "../molecules/board-strokes";
import { BoardToolsMenu } from "../molecules/board-tools-menu";
import {
  BranchDraftNote,
  BranchPendingNote,
} from "../molecules/branch-draft-note";
import { CanvasZoomControls } from "../molecules/canvas-zoom-controls";
import { ContinuationCards } from "../molecules/continuation-cards";
import { FreeBoardComposer } from "../molecules/free-board-composer";
import { FreeBoardHeldNote } from "../molecules/free-board-held-note";
import { IdeaMapResizeFrame } from "../molecules/idea-map-resize-frame";
import { IdeaMapSizeControls } from "../molecules/idea-map-size-controls";
import { IdeaValueFeasibilityMap } from "../molecules/idea-value-feasibility-map";
import type { MoveHistoryControlsProps } from "../molecules/move-history-controls";
import { NoteCommentBadge } from "../molecules/note-comment-badge";
import { NoteCommentPopover } from "../molecules/note-comment-popover";
import {
  NoteSearchBar,
  NoteSearchReturnButton,
} from "../molecules/note-search-bar";
import {
  ExcludeStampTarget,
  RunoffPickTarget,
} from "../molecules/note-stamp-target";
import { PenSurface } from "../molecules/pen-surface";
import { PenToolOptions } from "../molecules/pen-tool-options";
import { PhoneNoteSearchControls } from "../molecules/phone-note-search-controls";
import { PhoneOwnNotesStrip } from "../molecules/phone-own-notes-strip";
import { RemoteCursor } from "../molecules/remote-cursor";
import { SelectionActions } from "../molecules/selection-actions";
import { ShapeSurface } from "../molecules/shape-surface";
import { ShapeToolOptions } from "../molecules/shape-tool-options";
import { SharedNotePreview } from "../molecules/shared-note-preview";
import {
  isVotingSkippedInSteps,
  useBoardFlowSteps,
  useBoardStartPhase,
} from "../molecules/skipped-steps-context";
import styles from "./room-board-canvas.module.css";

// スマホ縦の図形・文字の操作は2段になるので、上の帯に隠れないよう、上に出すのに要る余白を
// 1段の付箋の操作（120px）より操作1段ぶん広げる。
const SHAPE_ACTIONS_PHONE_TOP_CLEARANCE = 176;

// 掴んだ付箋の高さ。離す先の線・輪（molecules/board-branches.tsx の DROP_PREVIEW_Z_INDEX）も同じ値にする。
const TEMPORARY_FRONT_Z_INDEX = 2_147_483_647;
// 票の札の層。付箋の重なり順（決定・除外で変わる）と別に、どの付箋より前に描く。
// ペンの線（board-strokes）と枝をたたむボタン（board-branches）より後ろに置き、線を隠さずボタンの押下も奪わない。
// 掴んで動かしている付箋だけは、その札ごと TEMPORARY_FRONT_Z_INDEX で前に出す。
const VOTE_BADGE_LAYER_Z_INDEX = 2_147_481_000;
// 検索で見ている当たり。どの付箋より前で、票の札より後ろ。
const SEARCH_CURRENT_Z_INDEX = VOTE_BADGE_LAYER_Z_INDEX - 1;
const NO_SEARCH_TARGETS: NoteSearchTarget[] = [];
// グループの名前の札（1 行）の高さ。枠の上に出る。
const GROUP_NAME_HEIGHT = 32;
const NO_STROKES: readonly BoardStroke[] = [];
const NO_SHAPES: readonly BoardShape[] = [];
const NO_BRANCHES: readonly BoardBranch[] = [];
const NO_HIDDEN_NOTES: ReadonlySet<string> = new Set();
const NO_BRANCH_NOTES: readonly Note[] = [];
// 枝の線で、書きかけの付箋を指す印（付箋の id とは重ならない）。

// 2軸マップへ運ぶマイ付箋の影も、置いた後と同じ大きさの本文にそろえ、
// 枠から上下の p-2 を除いた高さに収まる行数で「…」に省く。
// 盤面の付箋カード。付箋 1 枚が動いたときに、ほかの付箋カードを描き直さない。
const BoardNoteCard = memo(NoteCard, arePropsShallowEqual);
// 倍率・道具の操作欄。盤面が描き直しても、受け取る値が同じなら描き直さない（ツールチップが多く重い）。
const BoardZoomControls = memo(CanvasZoomControls, arePropsShallowEqual);

const NO_REMOTE_CURSORS: RenderedRemoteCursorPresence[] = [];

// ほかの人のカーソルを描く部品だけが、カーソルが届くたびに描き直す。盤面全体は描き直さない。
function RemoteCursorsView({
  store,
  fallback,
  children,
}: {
  store: RemoteCursorStore | undefined;
  fallback: RenderedRemoteCursorPresence[];
  children: (cursors: RenderedRemoteCursorPresence[]) => ReactNode;
}) {
  return children(useSmoothCursors(store, fallback));
}

// カメラで位置が変わる部品だけを、表示中のカメラで描き直す。盤面全体は描き直さない。
function LiveCameraView({
  live,
  fallback,
  children,
}: {
  live: LiveCamera | undefined;
  fallback: CanvasCamera;
  children: (camera: CanvasCamera) => ReactNode;
}) {
  return children(useLiveCamera(live, fallback));
}

function getMapDragPreviewTextStyle(
  displayScale: number,
  noteHeight: number,
): React.CSSProperties {
  const fontSize = getIdeaMapNoteBodyFontSize(displayScale);
  const lineHeight = Math.ceil(fontSize * 1.5);
  return {
    fontSize: `${fontSize}px`,
    lineHeight: `${lineHeight}px`,
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: Math.max(1, Math.floor((noteHeight - 16) / lineHeight)),
  };
}
// 自分の番でない人がマイ付箋を一覧の外へ運ぼうとしたとき、一覧の近くに出す案内。
// 幅の狭いパネルでも1行に収め、一覧の位置を動かさない。
const ADOPTION_TARGET_CLASS_NAME =
  "absolute inset-0 z-20 rounded-[inherit] border-4 border-transparent bg-transparent outline-none";

/**
 * コメントの件数の印を置く角（付箋の左上を原点にした盤面の座標）。ふだんは左上の角。
 * 決定した付箋は紙面が広がるので同じ割合で外へ出し、はんこが左上にあるときは左下の角へ移す。
 */
function commentBadgeAnchor(
  noteHeight: number,
  decided: { originX: number; originY: number; stampCorner: string } | null,
): { left: number; top: number } {
  if (decided === null) return { left: 0, top: 0 };
  const cornerY = decided.stampCorner === "top-left" ? noteHeight : 0;
  const originX = NOTE_WIDTH * decided.originX;
  const originY = noteHeight * decided.originY;
  return {
    left: originX - originX * DECIDED_NOTE_SCALE,
    top: originY + (cornerY - originY) * DECIDED_NOTE_SCALE,
  };
}

/** 付箋のコメント（ADR 0070）。/** 付箋のコメント（ADR 0070）。書く・共有のステップでは渡さない（印も道具も出さない）。 */
export type BoardNoteComments = {
  /** コメントを書くモード。入っている間は、全員の板の付箋を押すとその付箋のコメントを開く。 */
  toolActive: boolean;
  /** 渡さなければ道具を出さない（読むだけ）。 */
  onToolToggle?: () => void;
  /** コメントを開いている付箋。 */
  openNoteId: string | null;
  /** 書くために開いた（欄にフォーカスを入れる）。 */
  write: boolean;
  /** 開いた中身を付箋の横に出すか。スマホ縦は下のシートに出すので false。 */
  inline: boolean;
  onOpen: (noteId: string, write: boolean) => void;
  onClose: () => void;
  canWrite: boolean;
  onAdd?: (noteId: string, body: string) => void;
  onDelete?: (commentId: string) => void;
};

/** フリーボードの画面のカード。層は container が作り、ここは置く場所だけを決める。 */
export type BoardImagesSlot = {
  layer: ReactNode;
  tool: (buttonClassName: string, side: "top" | "right") => ReactNode;
  /**
   * 選んだ画面の枠（板の座標）と操作の列。付箋の操作の列と同じく画面の座標に出し、拡大しても大きさを変えない。
   * 選んでいない・引きずっている間は null。
   */
  actions: {
    /** pick があれば、盤面に描いたその物（data-board-pick）の高さで測り直す（中身で背が伸びる物）。 */
    boxes: readonly {
      x: number;
      y: number;
      width: number;
      height: number;
      pick?: string;
    }[];
    /** 頼む欄から置いたカードの枠（板の座標）。欄の下に隠さない。頼む欄でなければ空。 */
    placed: readonly {
      x: number;
      y: number;
      width: number;
      height: number;
      pick?: string;
    }[];
    node: ReactNode;
    /** 上に出すのに要る、画面の上端からの余白（画面の px）。背の高い欄だけ渡す。 */
    topClearance?: number;
    /**
     * ask は、選んだ物すべての下に出す頼む欄（続きのキャンバス）。下に入らなければ上に出し、
     * 付箋の操作の列が同じ側にあればその分を空ける。
     */
    placement?: "ask";
  } | null;
};

/** 付箋の検索（自分の画面だけ）。開いているかと、盤面を動かす操作を受け取る。 */
export type BoardNoteSearch = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 開いてから、元の場所へ戻る・自分で盤面を動かすまでの間 true。 */
  onActiveChange?: (active: boolean) => void;
  /** 当たりへ動いた。発表者へのフォローを外す。 */
  onJump?: () => void;
  onFit: (bounds: CanvasBounds) => CanvasCamera | null;
  onMove: (camera: CanvasCamera) => boolean;
  /** 言葉で当たらないとき、意味の近い付箋の id を近い順に返す。AI を使わない環境では無い。 */
  onFindNear?: (query: string) => Promise<readonly string[]>;
  /** 発表者の視点を追っている。 */
  followsPresenter?: boolean;
  /** スマホ縦で、盤面の部品に隠れずに見えている範囲。 */
  getPhoneArea?: () => ScreenArea | null;
};

export type RoomBoardCanvasProps = {
  noteSearch?: BoardNoteSearch;
  rollbackRevision?: number;
  moveHistory?: MoveHistoryControlsProps;
  reactionControls?: (disabled: boolean) => ReactNode;
  notes: Note[];
  /** ほかの人の移動の途中位置。盤面だけが購読して notes へ重ねる。 */
  movePreviews?: MovePreviewStore;
  exampleNotes?: readonly string[];
  /** マイ付箋の書く欄の、付箋の並びの上に置くもの（ADR 0056 のインタビュー）。 */
  privateNotesWorkspaceAside?: ReactNode;
  groups: PersistentGroup[];
  phase: RoomPhase;
  isAdditionalWriting?: boolean;
  isPrivateNotesHandoffPending?: boolean;
  decision: Decision | null;
  /** 渡すと、決定済み付箋のはんこから確定を取り消せる。 */
  onDecisionClear?: () => void;
  privateNotes: Note[];
  canPublishPrivateNote?: boolean;
  /** 共有ステップで今が自分の発表の番のとき true（止めている間も含む）。スマホ縦の自分の付箋の帯を出す。 */
  isOwnSharingTurn?: boolean;
  /** 自分の番でない人がマイ付箋を一覧の外へ運ぼうとしている間 true。 */
  privateNotePublishBlocked?: boolean;
  /** 共有ステップで自分にもう番が来ない（全員の発表が終わった、自分が発表し終えた・パスされた）とき true。番を待つ案内を出さない。 */
  sharingTurnOver?: boolean;
  isSavingBeforeShare?: boolean;
  selectedNoteId: string | null;
  selectedNoteIds?: string[];
  interactionTool?: CanvasTool;
  toolDisabled?: boolean;
  marquee?: CanvasMarquee | null;
  // 持ち替えられたかを返してよい（false なら操作の途中などで持ち替えなかった）。
  onToolChange?: (tool: CanvasTool) => unknown;
  pendingCandidateNoteIds?: string[];
  draggingNoteId: string | null;
  localDraggingNoteId?: string | null;
  isDisconnected: boolean;
  boardInteractionBlocked: boolean;
  /** 共有付箋を盤面の上で直せるか。スマホ縦では下のシートの大きなカードで直すので false。 */
  sharedNoteInlineEditing?: boolean;
  ideaMapSizeLevel?: number;
  // 開始待ちで決めた2軸マップの軸の名前と背景の型。
  ideaMapSettings?: IdeaMapSettings;
  ideaMapSizeInitialized?: boolean;
  ideaMapSizeControls?: ReactNode;
  // 盤面の見えている範囲に重ねる表示（スマホ縦の 2 軸マップの軸の名前など）。盤面の左上が原点。
  viewportOverlay?: ReactNode;
  ideaMapIsDragging?: boolean;
  onIdeaMapResize?: (sizeLevel: number) => void;
  isPresenterViewOwner?: boolean;
  isPresenterViewFollowedByOthers?: boolean;
  presenterViewName?: string | null;
  presenterViewColor?: NoteColor | null;
  voteRemaining: DotVoteRemaining;
  selectedVoteKind: DotVoteKind | null;
  /** 持っているシールを今離せば票が入る付箋。重なった付箋より前に出して浮かせる。 */
  voteTargetNoteId?: string | null;
  pendingVoteOperations: ReadonlyArray<{
    noteId: string;
    kind: DotVoteKind;
    stickerId?: string;
  }>;
  // ツールバー発ドラッグ中に、まだ notes に現れていない付箋を描くゴースト。
  dragGhost: { note: Note; x: number; y: number } | null;
  dragPreview?: {
    note: Note;
    left: number;
    top: number;
    width: number;
    height: number;
    noteDisplayScale?: number;
    /** ボードの上にある間の倍率。置いた後の付箋と同じ形（幅・高さ・文字）をこの倍率で描く。 */
    boardZoom?: number;
    unscaledNoteHeight?: number;
    clipPath?: string;
  } | null;
  privateDropPlaceholder?: { noteId: string };
  boardScrollerRef: RefObject<HTMLDivElement | null>;
  ideaMapPlaneRef: RefObject<HTMLDivElement | null>;
  privateToolbarRef: RefObject<HTMLDivElement | null>;
  permissions: BoardPermissions;
  camera: CanvasCamera;
  // パン・ズームの途中に進む表示中のカメラ。渡すと、盤面の移動・方眼・カーソルなどは
  // camera の描き直しを待たずにこちらへ合わせる。
  liveCamera?: LiveCamera;
  displayZoom?: number;
  character?: ReactNode;
  gridStyle: CSSProperties;
  isPanning: boolean;
  onCanvasPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onCanvasPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onCanvasPointerEnd: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onNotePointerCaptureLost?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPresencePointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPresencePointerLeave: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onFitToNotes: () => void;
  onSelect: (noteId: string | null, options?: CanvasSelectionOptions) => void;
  onNoteDragStart: (
    noteId: string,
    event: ReactPointerEvent<HTMLElement>,
    origin?: { clientX: number; clientY: number },
  ) => void;
  onNoteContentChange: (noteId: string, content: string) => void;
  draftValue?: (noteId: string) => string | undefined;
  onDraftChange?: (noteId: string, content: string) => void;
  onDraftCompositionStart?: (noteId: string) => void;
  onDraftCompositionEnd?: (noteId: string, content: string) => void;
  onNoteDelete: (noteId: string) => void;
  onNoteExclude?: (noteId: string) => void;
  onNoteRestore?: (noteId: string) => void;
  onNoteVote: (noteId: string, kind: DotVoteKind, x: number, y: number) => void;
  onNoteVoteRemove: (noteId: string, kind: DotVoteKind) => void;
  onNoteVoteStickerRemove: (stickerId: string) => void;
  onNoteVoteStickerDragStart: (
    stickerId: string,
    kind: DotVoteKind,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => void;
  isAdoptMode: boolean;
  // 「除外」のはんこを手に取っている間。付箋を押すと除外し、除外した付箋は戻す。
  excludeMode?: boolean;
  // 決選投票に使う付箋を選んでいる間だけ入る。
  runoffPicks?: {
    picked: ReadonlySet<string>;
    disabled: boolean;
    onToggle: (noteId: string) => void;
  } | null;
  /** スマホ縦のシートで読んでいる候補。フォーカスがシートへ移っても、盤面で枠を示す。 */
  adoptionFocusNoteId?: string | null;
  onAdoptNote: (noteId: string) => void;
  noteComments?: BoardNoteComments;
  onGroupCreate?: (name: string, noteIds: string[]) => void;
  onGroupUpdateName?: (groupId: string, name: string) => void;
  // フリーボードでグループを解く。
  onGroupDelete?: (groupId: string) => void;
  /** 本流の整理で、選んだ付箋をグループにする（寄せる）・解く（離す）。 */
  // name はフリーボードで作るグループの名前（フリーボードは寄せてグループにするだけ）。
  onGroupArrange?: (
    mode: "group" | "ungroup",
    noteIds: string[],
    name?: string,
  ) => void;
  /** 投票・2軸・決定の後の整理。保存したグループのまま枠を描く。 */
  groupingLocked?: boolean;
  /** グループを変えない間（投票後の整理・フリーボードの確定）。枠と名札に固定の印を付ける。 */
  groupsLocked?: boolean;
  onAddPrivateNote: (content?: string) => string | null;
  noteCreationPending?: boolean;
  noteCreationReceipt?: { operationId: string; noteId: string };
  // フリーボードで、自分の付箋にだけ削除ボタンを出すのに使う。
  currentUserId?: string;
  // 成果から続けたルームの、引き継いだ札と元の成果（ADR 0044）。
  continuation?: RoomContinuation | null;
  /** 成果の台紙の決定カードの選び（続きのキャンバスで、ほかの物と一緒に AI に頼む）。 */
  continuationPick?: {
    selected: ReadonlySet<number>;
    onSelect: (phase: 1 | 2 | 3, add: boolean, keyboard: boolean) => void;
  };
  /**
   * 右下の地図（続きのキャンバス）。渡すと、盤面を動かす操作（ズーム・全体を表示）を地図のそばにまとめ、
   * 左下のズームの列は出さない。スマホ縦は指で動かすので出さない。
   */
  boardMap?: ReactNode;
  // フリーボードのペンの線と、描く・消すの送り先。
  strokes?: readonly BoardStroke[];
  onAddStroke?: (stroke: BoardStrokeDraft) => void;
  onEraseStrokes?: (strokeIds: string[]) => void;
  onRestoreStrokes?: (strokeIds: string[]) => void;
  // フリーボードの図形・線・矢印・文字（ADR 0060）。置く・選ぶ・直す・消す・取り消しは shapeBoard が持つ。
  shapeBoard?: {
    shapes: readonly BoardShape[];
    controller: BoardShapesController;
  };
  // フリーボードの枝と、伸ばす・つなぐ・外すの送り先。伸ばすは送れなかったら false を返す。
  branches?: readonly BoardBranch[];
  // 根の左へ伸ばした枝の子（マインドマップ）。
  leftBranches?: ReadonlySet<string>;
  // onSettled は、足した子の付箋が届いたら その ID で、断られた・つなぎ直したら null で呼ぶ
  // （Tab で子へ下りて続けて書くため）。
  onGrowBranch?: (
    parentId: string,
    content: string,
    onSettled?: BranchGrowSettled,
    side?: BoardBranchSide,
  ) => boolean;
  // 枝の先の書きかけの色（自分の色）。
  branchDraftColor?: NoteColor;
  // 枝の先の書きかけ・たどった付箋が画面の外なら、見えるところまでカメラを寄せる。
  onRevealBounds?: (
    bounds: CanvasBounds,
    margin?: number,
    surroundings?: CanvasBounds,
  ) => void;
  // マインドマップで真ん中に置いたテーマの付箋。板に載ったら 1 回だけ、その子の書きかけを出す。
  branchStartNoteId?: string | null;
  // 真ん中の付箋を扱い終えたら（枝を使えず選ばなかったときも）呼ぶ。
  onBranchStartHandled?: () => void;
  onConnectBranch?: (
    parentId: string,
    childId: string,
    side?: BoardBranchSide,
  ) => void;
  onDisconnectBranch?: (childId: string) => void;
  /** マインドマップで掴んでいる付箋を今離したら何をするか。変わるたびに知らせる（離したときにコンテナが送る）。 */
  onMindMapDropIntent?: (intent: MindMapDropIntent | null) => void;
  // 枝の道具を使った回数を数える（たたむ・広げる・並べ直すは送り先が無いので、ここで知らせる）。
  onBranchToolUsed?: (action: BranchToolAction) => void;
  // フリーボードで使う機能と、その場で切り替える操作（道具の「…」）。
  boardFeatures?: BoardFeatureControls;
  // フリーボードの投票モード（人ごと）。入っている間はシールを貼れ、書く欄の代わりにパレットを出す。
  freeVoting?: boolean;
  // 渡すと道具の列に「投票」を出す（フリーボードだけ）。
  onFreeVoteToggle?: () => void;
  // フリーボードで決定するモードの間、書く欄の代わりに出す案内（押して決める・キャンセル）。
  freeModeControl?: ReactNode;
  /** フリーボードの発表中の、発表者をフォローする帯（ADR 0048）。下の書く欄に重ならないよう、その上に積む。 */
  freeFollowControl?: ReactNode;
  // フリーボードの道具欄に置く「AI でグループ分け」。
  aiTool?: (buttonClassName: string, side: "top" | "right") => ReactNode;
  /** フリーボードの画面のカード（ADR 0046）。板の座標の上の層と、道具の列の「画像」。 */
  boardImages?: BoardImagesSlot;
  /** 続きのキャンバスの道具の列の「依頼文の雛形」（ADR 0047）。 */
  promptTool?: (buttonClassName: string, side: "top" | "right") => ReactNode;
  // 盤面の付箋の形。ふきだし型は本文の長さで幅が変わる。
  noteStyle?: NoteStyle;
  // フリーボードで選んだ付箋の複製と並べ直し。並べ直しは付箋ごとの新しい位置を渡す。
  onDuplicateNotes?: (noteIds: string[]) => void;
  onPlaceNotes?: (positions: { id: string; x: number; y: number }[]) => void;
  // 書いた付箋を手元に置くか、手元からアプリの場所へ入った付箋はどれかを知らせる（視点を動かすため）。
  onFreeBoardHoldChange?: (hold: FreeBoardHoldState) => void;
  noteCreationSupported?: boolean;
  noteCreationFocusContext?: string;
  /** 付箋を書く欄の書きかけを、タブの中に残す鍵。 */
  composerDraftKey?: string;
  /** 決定のステップに付箋が 1 枚も無いときに、今できること。 */
  emptyDecisionActions?: EmptyDecisionActions;
  onPrivateNoteContentChange: (noteId: string, content: string) => void;
  onPrivateNoteDelete: (noteId: string) => void;
  onPrivateNoteDragStart: (
    noteId: string,
    event: ReactPointerEvent<HTMLElement>,
  ) => void;
  /** スマホ縦で、選んだマイ付箋を見えている盤面の中央へ出す（B1）。 */
  onPrivateNotePublishToView?: (noteId: string) => void;
  /** stories・テスト用。実際の画面は remoteCursorStore から読む。 */
  remoteCursors?: RenderedRemoteCursorPresence[];
  remoteCursorStore?: RemoteCursorStore;
  presenterView?: RemotePresenterView | null;
  isFollowingPresenterView?: boolean;
  onPresenterViewChange?: (view: PresenterView) => void;
  onManualPanStart?: () => void;
  expandPrivateNotesRequest?: number;
  addPrivateNoteRequest?: number;
  privateNoteAddRef?: RefObject<((content?: string) => void) | null>;
};

// 付箋の＋をこれより動かしたら、押すのではなく線を引いてつなぐ操作にする。
const LINK_DRAG_THRESHOLD_PX = 4;

export function RoomBoardCanvas({
  noteSearch,
  movePreviews,
  rollbackRevision = 0,
  moveHistory,
  reactionControls,
  notes: boardNotes,
  groups,
  phase,
  isAdditionalWriting = false,
  isPrivateNotesHandoffPending = false,
  decision,
  onDecisionClear,
  privateNotes,
  exampleNotes = [],
  privateNotesWorkspaceAside,
  canPublishPrivateNote = false,
  isOwnSharingTurn = false,
  privateNotePublishBlocked = false,
  sharingTurnOver = false,
  isSavingBeforeShare = false,
  selectedNoteId,
  selectedNoteIds,
  interactionTool = "select",
  toolDisabled = false,
  marquee = null,
  onToolChange = () => undefined,
  pendingCandidateNoteIds = [],
  draggingNoteId,
  localDraggingNoteId = null,
  isDisconnected,
  boardInteractionBlocked,
  sharedNoteInlineEditing = true,
  ideaMapSizeLevel = 0,
  ideaMapSettings,
  ideaMapSizeInitialized = false,
  ideaMapSizeControls,
  viewportOverlay,
  ideaMapIsDragging = false,
  onIdeaMapResize = () => undefined,
  voteRemaining,
  selectedVoteKind,
  pendingVoteOperations,
  dragGhost,
  dragPreview = null,
  privateDropPlaceholder,
  boardScrollerRef,
  ideaMapPlaneRef,
  privateToolbarRef,
  permissions,
  camera,
  liveCamera,
  displayZoom,
  character,
  gridStyle,
  isPanning,
  isPresenterViewOwner = false,
  isPresenterViewFollowedByOthers = false,
  presenterViewName = null,
  presenterViewColor = null,
  voteTargetNoteId = null,
  onCanvasPointerDown,
  onCanvasPointerMove,
  onCanvasPointerEnd,
  onNotePointerCaptureLost,
  onPresencePointerMove,
  onPresencePointerLeave,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onFitToNotes,
  onSelect,
  onNoteDragStart,
  onNoteContentChange,
  draftValue,
  onDraftChange,
  onDraftCompositionStart,
  onDraftCompositionEnd,
  onNoteDelete,
  onNoteExclude = () => undefined,
  onNoteRestore = () => undefined,
  onNoteVote,
  onNoteVoteRemove,
  onNoteVoteStickerRemove,
  onNoteVoteStickerDragStart,
  isFollowingPresenterView = false,
  isAdoptMode,
  excludeMode = false,
  runoffPicks = null,
  adoptionFocusNoteId = null,
  onAdoptNote,
  noteComments,
  onGroupCreate,
  onGroupUpdateName,
  onGroupDelete,
  onGroupArrange,
  groupingLocked = false,
  groupsLocked = false,
  onAddPrivateNote,
  noteCreationPending = false,
  noteCreationReceipt,
  currentUserId,
  continuation = null,
  continuationPick,
  boardMap,
  strokes = NO_STROKES,
  onAddStroke,
  onEraseStrokes,
  onRestoreStrokes,
  shapeBoard,
  branches = NO_BRANCHES,
  leftBranches = NO_HIDDEN_NOTES,
  onGrowBranch,
  branchStartNoteId,
  onBranchStartHandled,
  onRevealBounds,
  branchDraftColor = "yellow",
  onConnectBranch,
  onDisconnectBranch,
  onMindMapDropIntent,
  onBranchToolUsed,
  boardFeatures,
  freeVoting = false,
  onFreeVoteToggle,
  aiTool,
  boardImages,
  promptTool,
  freeModeControl,
  freeFollowControl,
  noteStyle = "sticky",
  onDuplicateNotes,
  onPlaceNotes,
  onFreeBoardHoldChange,
  noteCreationSupported = true,
  noteCreationFocusContext,
  composerDraftKey,
  emptyDecisionActions = NO_EMPTY_DECISION_ACTIONS,
  onPrivateNoteContentChange,
  onPrivateNoteDelete,
  onPrivateNoteDragStart,
  onPrivateNotePublishToView,
  remoteCursors = NO_REMOTE_CURSORS,
  remoteCursorStore,
  expandPrivateNotesRequest = 0,
  addPrivateNoteRequest = 0,
  privateNoteAddRef,
}: RoomBoardCanvasProps) {
  // ほかの人が動かしている途中の付箋は、ここで位置を重ねる（ルームの画面全体は描き直さない）。
  const { notes, peerMovingIds } = useMovePreviewNotes(
    movePreviews,
    boardNotes,
    // 自動で並べる部屋では、離した付箋を並びの動きに任せる。
    !isAutoLayoutOn(boardFeatures?.features),
  );
  const notesRef = useRef(notes);
  const onSelectRef = useRef(onSelect);
  useLayoutEffect(() => {
    notesRef.current = notes;
    onSelectRef.current = onSelect;
  });
  const isFreeBoard = phase.kind === "free";
  // 盤面全体を見たままの PDF・画像にする。描くのは手元のブラウザで、重い処理は押したときだけ読み込む。
  const exportBoardAs = useCallback(
    async (format: BoardExportFormat) => {
      // 選んだ枠や枝を伸ばす印は書き出さないので、選びを外して描き直してから写す。
      onSelectRef.current(null);
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      const board = boardCanvasRef.current;
      if (!board) throw new Error("board is not ready");
      const { exportBoard } = await import("../logic/board-export");
      const scroller = boardScrollerRef.current;
      const background = scroller
        ? getComputedStyle(scroller).backgroundColor
        : "";
      await exportBoard(
        board,
        format,
        background && background !== "rgba(0, 0, 0, 0)" ? background : "#fff",
      );
    },
    [boardScrollerRef],
  );
  // 操作欄を描き直さないよう、道具の項目は保存の操作が変わったときだけ作り直す。
  const moreTools = useCallback(
    (buttonClassName: string) =>
      isFreeBoard ? (
        <BoardToolsMenu
          onCopyText={() =>
            navigator.clipboard.writeText(formatFreeBoardText(notesRef.current))
          }
          onExport={exportBoardAs}
          buttonClassName={buttonClassName}
        />
      ) : null,
    [isFreeBoard, exportBoardAs],
  );
  const canvasMessages = useTranslations("app.boardCanvas");
  const stickyMessages = useTranslations("app.boardStickyNote");
  const flowSteps = useBoardFlowSteps();
  const mapSizeMessages = useTranslations("app.boardMapSize");
  const adoptionMessages = useTranslations("app.boardAdopt");
  const privateNotesMessages = useTranslations("app.boardPrivateNotes");
  const selectionMessages = useTranslations("app.freeBoard.selection");
  const publishBlockedHint = canvasMessages("publishBlocked");
  const isAdditionalWritingStep =
    isAdditionalWriting && isPersonalWritingStep(phase);
  const [writingExpanded, setWritingExpanded] = useState(false);
  // 取り消しを押したら、届く前でも次の取り消しの対象を描き直す。
  const [, setUndoCount] = useState(0);
  const penAvailable = phase.kind === "free" && onAddStroke !== undefined;
  const penActive = penAvailable && interactionTool === "pen";
  const commentToolActive = noteComments?.toolActive === true;
  const pen = usePenTool({
    penActive,
    requestPen: () => onToolChange("pen") !== false,
  });
  const penKind = pen.kind;
  const penColor = pen.color;
  // 自分が描いた線・消しゴムの 1 なぞりを、1 回ずつ取り消し・やり直しできるようにする。
  const penHistory = usePenHistory({
    erase: (strokeIds) => onEraseStrokes?.(strokeIds),
    restore: (strokeIds) => onRestoreStrokes?.(strokeIds),
    eraseShapes: (shapeIds) => shapeBoard?.controller.erase(shapeIds),
    restoreShapes: (shapeIds) => shapeBoard?.controller.restore(shapeIds),
  });
  // 文字・図形（ADR 0060）。ペンと同じく、フリーボードでペンを使う設定のときだけ。
  const shapesAvailable = penAvailable && shapeBoard !== undefined;
  const shapeTool = useShapeTool();
  const shapeToolActive =
    shapesAvailable &&
    (interactionTool === "text" || interactionTool === "shape");
  const shapesInteractive =
    shapesAvailable && interactionTool === "select" && !freeVoting;
  const [editingText, setEditingText] = useState<BoardTextEditing | null>(null);
  const boardShapes = shapeBoard?.shapes ?? NO_SHAPES;
  const editingGone =
    editingText?.id != null &&
    !boardShapes.some((shape) => shape.id === editingText.id);
  // 直している文字がほかの人に消された・図形が使えなくなったら、欄を閉じる。
  if ((editingGone || (!shapesAvailable && editingText)) && editingText)
    setEditingText(null);
  const [shapeDragging, setShapeDragging] = useState(false);
  function startNewText(at: { x: number; y: number }): void {
    shapeBoard?.controller.clearSelection();
    setEditingText({
      id: null,
      x: at.x,
      y: at.y,
      size: shapeTool.textSize,
      color: shapeTool.textColor,
      text: "",
    });
  }
  // 打ち終えた欄を閉じる（その間に別の欄を開いていたら、そちらは残す）。つながっていなければ欄を残す。
  function commitText(text: string, editing: BoardTextEditing): boolean {
    if (!shapeBoard) return true;
    if (!shapeBoard.controller.ready) return false;
    setEditingText((current) => (current === editing ? null : current));
    if (editing.id === null) {
      shapeBoard.controller.commitNewText(editing, text);
      return true;
    }
    shapeBoard.controller.commitText(editing.id, text);
    shapeBoard.controller.select(editing.id, false);
    return true;
  }
  const selectedShapes = boardShapes.filter((shape) =>
    shapeBoard?.controller.selectedIds.has(shape.id),
  );
  function updateSelectedShapes(
    change: (shape: BoardShapeUpdate) => BoardShapeUpdate,
  ): void {
    shapeBoard?.controller.update(
      selectedShapes.map((shape) => change(toBoardShapeUpdate(shape))),
    );
  }
  function commonOf<T>(values: readonly T[]): T | null {
    return values.length > 0 && values.every((value) => value === values[0])
      ? (values[0] ?? null)
      : null;
  }
  // P・Shift+P・E で持ち替える（字を書いている間は効かない）。ペンを持っている間の
  // Ctrl/⌘+Z・Shift+Z は、ペンの取り消し・やり直しにする。
  usePenShortcuts({
    enabled: penAvailable,
    active: penActive,
    onPick: pen.pickFromKey,
    history: penActive && !isDisconnected ? penHistory : null,
  });
  // フリーボードの枝。たたむのは押した人の画面だけで、ほかの人の板は変えない。
  const branchAvailable = phase.kind === "free" && onGrowBranch !== undefined;
  const [collapsedBranches, setCollapsedBranches] =
    useState<ReadonlySet<string>>(NO_HIDDEN_NOTES);
  const hiddenNoteIds = branchAvailable
    ? hiddenByCollapse(branches, collapsedBranches)
    : NO_HIDDEN_NOTES;
  const toggleBranchCollapse = (noteId: string, counted = true) => {
    const collapsing = !collapsedBranches.has(noteId);
    // 隠れる付箋を選んだままにしない（見えないまま動かしたり数えたりしない）。
    if (collapsing) {
      const hiding = new Set(descendantsOf(branches, noteId));
      if (selectionIds.some((id) => hiding.has(id))) onSelect(null);
    }
    setCollapsedBranches((current) => {
      const next = new Set(current);
      if (next.has(noteId)) next.delete(noteId);
      else next.add(noteId);
      return next;
    });
    if (counted) onBranchToolUsed?.(collapsing ? "collapse" : "expand");
  };
  // 子がいなくなった付箋は、たたんだ印を外す（あとで子をつないだときにいきなり隠さない）。
  useEffect(() => {
    setCollapsedBranches((current) => {
      const parents = new Set(branches.map((branch) => branch.parentId));
      const next = new Set([...current].filter((id) => parents.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [branches]);
  // フリーボードで書いた付箋は、書いた本人の画面でだけ、書く欄のすぐ上にいったん置く（置き場所を選ぶ）。
  // 掴んで板に置けばその場所へ動かし、触らなければ約 3 秒でアプリが決めた場所へ入る様子を見せる。
  // ペンに持ち替えたら、待たずに板へ入れる。
  const holdEnabled =
    phase.kind === "free" &&
    onPlaceNotes !== undefined &&
    !penActive &&
    !freeVoting;
  const hold = useFreeBoardHold({
    createdNoteId: noteCreationReceipt?.noteId ?? null,
    enabled: holdEnabled,
  });
  const heldNote =
    hold.heldNoteId === null
      ? null
      : (notes.find(({ id }) => id === hold.heldNoteId) ?? null);
  const heldNoteRef = useRef<HTMLDivElement>(null);
  const heldFromRect = useRef<DOMRect | null>(null);
  // 人が置いた付箋は、置いた場所が届くまでも離した場所に出す。アプリの場所に一度見せたり、
  // 隠して届いた時にアプリの場所から滑らせたりしない。
  const [placingNote, setPlacingNote] = useState<{
    id: string;
    x: number;
    y: number;
  } | null>(null);
  const placingCurrent = placingNote
    ? notes.find(({ id }) => id === placingNote.id)
    : undefined;
  const placingArrived =
    placingNote === null ||
    placingCurrent === undefined ||
    (placingCurrent.x === placingNote.x && placingCurrent.y === placingNote.y);
  useEffect(() => {
    if (placingNote === null) return;
    if (placingArrived) {
      setPlacingNote(null);
      return;
    }
    // 届かなければ（サーバーが場所を整えたなど）、待たずに見せる。
    const timer = setTimeout(() => setPlacingNote(null), 2000);
    return () => clearTimeout(timer);
  }, [placingNote, placingArrived]);
  const pendingPlacement =
    placingNote !== null && !placingArrived ? placingNote : null;
  const hiddenBoardNoteId = hold.heldNoteId;
  // 手元の付箋が板へ入るときに、手元の場所から飛んでいくように見せるため、手元にある間の位置を控える。
  useLayoutEffect(() => {
    if (hold.heldNoteId !== null && heldNoteRef.current)
      heldFromRect.current = heldNoteRef.current.getBoundingClientRect();
  });
  const releasedCount = hold.released?.count ?? 0;
  const releasedNoteId = hold.released?.noteId ?? null;
  useEffect(() => {
    onFreeBoardHoldChange?.({ enabled: holdEnabled, releasedNoteId });
  }, [onFreeBoardHoldChange, holdEnabled, releasedNoteId]);
  useLayoutEffect(() => {
    const from = heldFromRect.current;
    heldFromRect.current = null;
    if (releasedCount === 0 || releasedNoteId === null || from === null) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const element = boardScrollerRef.current?.querySelector<HTMLElement>(
      `[data-testid="board-note-${releasedNoteId}"]`,
    );
    if (!element || typeof element.animate !== "function") return;
    const to = element.getBoundingClientRect();
    const zoom = element.offsetWidth > 0 ? to.width / element.offsetWidth : 0;
    if (zoom <= 0 || to.width <= 0) return;
    element.animate(
      [
        {
          transformOrigin: "0 0",
          transform: `translate(${(from.left - to.left) / zoom}px, ${(from.top - to.top) / zoom}px) scale(${from.width / to.width})`,
        },
        { transformOrigin: "0 0", transform: "none" },
      ],
      { duration: 420, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
  }, [releasedCount, releasedNoteId, boardScrollerRef]);
  function dropHeldNote(
    clientX: number,
    clientY: number,
    grab: { x: number; y: number },
  ): boolean {
    const viewport = boardScrollerRef.current;
    if (!heldNote || !viewport || !onPlaceNotes) return false;
    const rect = viewport.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    )
      return false;
    // 書く欄・道具・ダイアログの上で離したら置かない。指の下の手元の付箋そのものは除いて見る。
    const hit = document
      .elementsFromPoint?.(clientX, clientY)
      .find((element) => !heldNoteRef.current?.contains(element));
    if (
      hit?.closest(
        "[data-board-fit-edge], [data-cursor-private='true'], [role='dialog']",
      )
    )
      return false;
    const world = screenToWorld(
      { x: clientX - rect.left, y: clientY - rect.top },
      liveCamera ? liveCamera.get() : camera,
    );
    // 掴んだ所が指の下に残るよう、板に出る形（ふきだしは文字に合わせた大きさ）で戻す。
    const size =
      noteStyle === "bubble"
        ? bubbleNoteSize(heldNote.content, heldNote.fontSize, {
            bottomSpace: 8,
          })
        : {
            width: NOTE_WIDTH,
            height: getNoteHeight(heldNote.content, heldNote.fontSize),
          };
    const height = size.height;
    const x = Math.round(clampCanvasCoordinate(world.x - grab.x * size.width));
    const y = Math.round(clampCanvasCoordinate(world.y - grab.y * height));
    onPlaceNotes([{ id: heldNote.id, x, y }]);
    setPlacingNote({ id: heldNote.id, x, y });
    hold.place();
    return true;
  }
  // 取り消しを送ってまだ消えていない線。続けて押したときに同じ線を二度送らない。
  const undoingStrokeIds = useRef(new Set<string>());
  // 本人の付箋（未共有と共有済み）。書く欄が、送った文が付箋になったかを見る。
  const ownNotes = useMemo(
    () => [
      ...privateNotes,
      ...notes.filter((note) => note.authorId === currentUserId),
    ],
    [privateNotes, notes, currentUserId],
  );
  const latestOwnStroke = currentUserId
    ? findLatestStrokeBy(
        strokes.filter((stroke) => !undoingStrokeIds.current.has(stroke.id)),
        currentUserId,
      )
    : null;
  const [previewNoteId, setPreviewNoteId] = useState<string | null>(null);
  const writingKey =
    isAdditionalWritingStep && phase.kind === "step" ? phase.phase : null;
  const previousWritingKeyRef = useRef(writingKey);
  useLayoutEffect(() => {
    if (previousWritingKeyRef.current === writingKey) return;
    previousWritingKeyRef.current = writingKey;
    setWritingExpanded(false);
    setPreviewNoteId(null);
  }, [writingKey]);
  const writingCollapsed = isAdditionalWritingStep && !writingExpanded;
  useEffect(() => {
    if (!isAdditionalWritingStep || !writingExpanded) return;
    const toolbar = privateToolbarRef?.current;
    const boardFrame = toolbar?.closest<HTMLElement>(
      "[data-testid='board-frame']",
    );
    if (!toolbar || !boardFrame) return;

    const closeOnBoardPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        !(target instanceof Node) ||
        !boardFrame.contains(target) ||
        toolbar.contains(target)
      )
        return;
      setWritingExpanded(false);
      event.preventDefault();
      event.stopPropagation();
    };

    document.addEventListener("pointerdown", closeOnBoardPointerDown, true);
    return () => {
      document.removeEventListener(
        "pointerdown",
        closeOnBoardPointerDown,
        true,
      );
    };
  }, [isAdditionalWritingStep, privateToolbarRef, writingExpanded]);
  const selectionIds =
    selectedNoteIds ?? (selectedNoteId ? [selectedNoteId] : []);
  const isMultiSelected = selectionIds.length > 1;
  const selectedSharedNotes = notes.filter(
    (note) =>
      selectionIds.includes(note.id) &&
      note.visibility === "shared" &&
      !hiddenNoteIds.has(note.id),
  );
  // 選んだ付箋の操作の画面上の大きさと、置ける広さ。すぐ上の付箋を隠すなら下に出すのに使う。
  const [selectionActionsSize, setSelectionActionsSize] = useState<{
    width: number;
    height: number;
    availableWidth: number;
    availableHeight: number | undefined;
  } | null>(null);
  const [selectionActionsWrapper, setSelectionActionsWrapper] =
    useState<HTMLDivElement | null>(null);
  const bottomHudRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const wrapper = selectionActionsWrapper;
    const stack = wrapper?.lastElementChild;
    if (!wrapper || !stack) {
      setSelectionActionsSize(null);
      return;
    }
    const board =
      wrapper.offsetParent instanceof HTMLElement ? wrapper.offsetParent : null;
    const bottomHud = bottomHudRef.current;
    const update = () => {
      const { width, height } = stack.getBoundingClientRect();
      const availableWidth = wrapper.getBoundingClientRect().width;
      // 下の付箋を書く欄やペンの道具の上までを、操作を置ける高さにする。
      let availableHeight = board?.clientHeight || undefined;
      if (board && bottomHud && availableHeight !== undefined) {
        const hudBox = bottomHud.getBoundingClientRect();
        if (hudBox.height > 0)
          availableHeight = Math.min(
            availableHeight,
            hudBox.top - board.getBoundingClientRect().top,
          );
      }
      setSelectionActionsSize((previous) =>
        previous?.width === width &&
        previous.height === height &&
        previous.availableWidth === availableWidth &&
        previous.availableHeight === availableHeight
          ? previous
          : { width, height, availableWidth, availableHeight },
      );
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(stack);
    observer.observe(wrapper);
    if (board) observer.observe(board);
    if (bottomHud) observer.observe(bottomHud);
    return () => observer.disconnect();
  }, [selectionActionsWrapper]);
  // 付箋ごとの票の札の置き場（どの付箋より前の層）。付箋はここへ札を描く。
  // ref の関数を付箋ごとに保ち、描き直しのたびに置き場を付け直さない。
  const [voteBadgeHosts, setVoteBadgeHosts] = useState<
    ReadonlyMap<string, HTMLElement>
  >(() => new Map());
  const voteBadgeHostRefs = useRef(
    new Map<string, (element: HTMLElement | null) => void>(),
  );
  const voteBadgeHostRef = (noteId: string) => {
    const cached = voteBadgeHostRefs.current.get(noteId);
    if (cached) return cached;
    const ref = (element: HTMLElement | null) =>
      setVoteBadgeHosts((hosts) => {
        if (element ? hosts.get(noteId) === element : !hosts.has(noteId))
          return hosts;
        const next = new Map(hosts);
        if (element) next.set(noteId, element);
        else next.delete(noteId);
        return next;
      });
    voteBadgeHostRefs.current.set(noteId, ref);
    return ref;
  };
  // キーで選び直した付箋へ、描いた後にフォーカスを移す（付箋のキーを続けて受けるため）。
  const focusNoteRef = useRef<string | null>(null);
  const selectByKey = (noteId: string | null) => {
    onSelect(noteId);
    focusNoteRef.current = noteId;
  };
  useLayoutEffect(() => {
    const noteId = focusNoteRef.current;
    if (noteId === null) return;
    if (!selectionIds.includes(noteId)) {
      // 選び直す前の描画なら待ち、ほかの付箋が選ばれたらやめる。
      if (selectionIds.length > 0) focusNoteRef.current = null;
      return;
    }
    const surface = document.querySelector<HTMLElement>(
      `[data-note-id="${CSS.escape(noteId)}"] [data-canvas-note-surface]`,
    );
    if (!surface) return;
    focusNoteRef.current = null;
    surface.focus({ preventScroll: true });
  });
  const ownGrownNoteIdsRef = useRef(new Set<string>());
  // 枝の先の書きかけ。Tab・Enter・端の＋で、その場に書きかけの付箋を出して書き続ける。
  const draftNotes = branchAvailable
    ? notes.filter(
        (note) => note.visibility === "shared" && !hiddenNoteIds.has(note.id),
      )
    : NO_BRANCH_NOTES;
  // 枝の形で自動に並べる部屋。
  const autoLayout = branchAvailable && isAutoLayoutOn(boardFeatures?.features);
  // 自動で並べる部屋の書きかけは、並べた後の場所が決まってから見える所へ寄せる。
  const revealDraftRef = useRef(false);
  const branchDrafts = useBranchDrafts({
    notes: draftNotes,
    branches,
    left: leftBranches,
    grow: (parentId, content, onSettled, side) => {
      if (!onGrowBranch) return false;
      // 畳んだ枝に足したら、足した付箋が見えるように広げる。
      if (collapsedBranches.has(parentId))
        toggleBranchCollapse(parentId, false);
      const sent = onGrowBranch(
        parentId,
        content,
        (childId) => {
          // 自分の書きかけから届いた付箋は、書きかけと入れ替わるだけなので、ふわっと出さない。
          if (childId !== null) ownGrownNoteIdsRef.current.add(childId);
          return onSettled?.(childId) ?? [];
        },
        side,
      );
      if (sent) onBranchToolUsed?.("grow");
      return sent;
    },
    select: selectByKey,
    reveal: (bounds) => {
      if (autoLayout) revealDraftRef.current = true;
      else onRevealBounds?.(bounds);
    },
  });
  const branchDraft = branchAvailable ? branchDrafts.draft : null;
  // 枝の形で自動に並べる部屋。板の付箋はコンテナが並べ終えて渡すが、書きかけ・送ってまだ届かない付箋・
  // たたんだ枝はこの画面だけのものなので、ここで足して並べ直す（保存した位置は変えない）。
  // 掴んでいる途中の位置ではなく掴む前の位置で並べ、掴んだ枝は後で持ち運ぶ。
  const draftPending = branchAvailable ? branchDrafts.pending() : [];
  // 足して届いたが、枝がまだ届いていない付箋の枝。届いた付箋を枝の先から動かさない。
  const draftArrived = branchAvailable ? branchDrafts.arrived() : [];
  // 根の左へ伸ばした枝の子。届いた分に、この画面だけの書きかけ・届く前の付箋を足す。
  const draftLeft = autoLayout ? branchDrafts.left() : [];
  const mapLeft: ReadonlySet<string> =
    draftLeft.length > 0
      ? new Set([...leftBranches, ...draftLeft])
      : leftBranches;
  const mapPositions =
    autoLayout &&
    (branchDraft !== null ||
      draftPending.length > 0 ||
      draftArrived.length > 0 ||
      hiddenNoteIds.size > 0)
      ? layoutMindMap(
          [
            ...boardNotes
              .filter(
                (note) =>
                  note.visibility === "shared" && !hiddenNoteIds.has(note.id),
              )
              .map((note) => ({
                id: note.id,
                x: note.x,
                y: note.y,
                ...boardNoteSize(note, noteStyle),
              })),
            ...draftPending.map((note) => ({
              id: note.id,
              x: note.x,
              y: note.y,
              ...boardNoteSize(note, noteStyle),
            })),
            ...(branchDraft
              ? [
                  {
                    id: BRANCH_DRAFT_ID,
                    x: branchDraft.x,
                    y: branchDraft.y,
                    ...boardNoteSize(
                      { content: "", fontSize: NOTE_DEFAULT_FONT_SIZE },
                      noteStyle,
                    ),
                  },
                ]
              : []),
          ],
          [
            ...branches,
            ...draftArrived,
            ...draftPending.map((note) => ({
              parentId: note.parentRef,
              childId: note.id,
            })),
            ...(branchDraft
              ? [{ parentId: branchDraft.parentRef, childId: BRANCH_DRAFT_ID }]
              : []),
          ],
          { last: BRANCH_DRAFT_ID, left: mapLeft },
        )
      : null;
  const laidOutNotes = mapPositions
    ? applyMindMapLayout(notes, mapPositions)
    : notes;
  // 掴んでいる（自分・ほかの人が動かしている途中の）付箋。枝につながる付箋なら、子孫も同じだけずらして
  // 枝ごと持ち運ぶ。並べた場所（slots）は掴む前の場所で、離すと並べ替え・つなぎ直し・元へ戻すを決める。
  const branchNoteIds = new Set(
    branches.flatMap((branch) => [branch.parentId, branch.childId]),
  );
  const heldPositions = new Map<string, { x: number; y: number }>();
  const slotPositions = new Map<string, { x: number; y: number }>();
  if (autoLayout) {
    const shownById = new Map(notes.map((note) => [note.id, note]));
    for (const note of boardNotes) {
      const slot = mapPositions?.get(note.id) ?? note;
      slotPositions.set(note.id, { x: slot.x, y: slot.y });
      const shown = shownById.get(note.id);
      if (
        shown &&
        branchNoteIds.has(note.id) &&
        (shown.x !== note.x || shown.y !== note.y)
      )
        heldPositions.set(note.id, { x: shown.x, y: shown.y });
    }
  }
  const mapNotes =
    heldPositions.size > 0
      ? applyMindMapLayout(
          laidOutNotes,
          followMovingNotes(slotPositions, heldPositions, branches),
        )
      : laidOutNotes;
  // 自分が掴んでいる付箋を今離したら何をするか（並べ替え・つなぎ直し）。線や輪で先に見せ、離したときにコンテナが送る。
  const ownHeldId = draggingNoteId ?? localDraggingNoteId;
  const dropIntent: MindMapDropIntent | null =
    autoLayout && ownHeldId !== null && heldPositions.has(ownHeldId)
      ? mindMapDropIntent({
          boxes: mapNotes
            .filter(
              (note) =>
                note.visibility === "shared" && !hiddenNoteIds.has(note.id),
            )
            .map((note) => ({
              id: note.id,
              x: note.x,
              y: note.y,
              ...boardNoteSize(note, noteStyle),
            })),
          slots: slotPositions,
          branches,
          left: leftBranches,
          draggedId: ownHeldId,
        })
      : null;
  const dropIntentKey = dropIntent ? JSON.stringify(dropIntent) : "";
  const dropIntentRef = useRef(dropIntent);
  dropIntentRef.current = dropIntent;
  // 描いた直後に知らせる（次のこまより前に離されても、見えている線と同じことをする）。
  useLayoutEffect(() => {
    onMindMapDropIntent?.(dropIntentKey === "" ? null : dropIntentRef.current);
  }, [dropIntentKey, onMindMapDropIntent]);
  const branchDraftAt = branchDraft
    ? (mapPositions?.get(BRANCH_DRAFT_ID) ?? branchDraft)
    : null;
  // 確定して送り、まだ板に届いていない付箋の、盤面に描く位置と大きさ。
  const pendingBranchNotes = draftPending.map((note) => {
    const at = mapPositions?.get(note.id) ?? note;
    return {
      id: note.id,
      content: note.content,
      x: at.x,
      y: at.y,
      ...boardNoteSize(note, noteStyle),
    };
  });
  useLayoutEffect(() => {
    if (!revealDraftRef.current) return;
    revealDraftRef.current = false;
    if (branchDraftAt)
      onRevealBounds?.({
        x: branchDraftAt.x,
        y: branchDraftAt.y,
        ...boardNoteSize(
          { content: "", fontSize: NOTE_DEFAULT_FONT_SIZE },
          noteStyle,
        ),
      });
  });
  // 開いた後に新しく出た付箋（ほかの人が足した・戻した付箋）。マインドマップでは、ふわっと出す。
  // ふわっと出し終えた付箋もここに足し、たたんだ枝を開き直したときに出し直さない。
  const mountedNoteIdsRef = useRef<Set<string> | null>(null);
  if (autoLayout && mountedNoteIdsRef.current === null)
    mountedNoteIdsRef.current = new Set(notes.map((note) => note.id));
  const mountedNoteIds = mountedNoteIdsRef.current;
  const enteringNoteIds: ReadonlySet<string> =
    autoLayout && mountedNoteIds !== null
      ? new Set(
          notes
            .filter(
              (note) =>
                !mountedNoteIds.has(note.id) &&
                !ownGrownNoteIdsRef.current.has(note.id),
            )
            .map((note) => note.id),
        )
      : NO_HIDDEN_NOTES;
  // 自動で並べる部屋で枝が外れて根になる付箋は、今見えている所に置いてから外す・消す
  // （根は保存した位置に描くので、置かずに外すと前に置かれた所へ飛ぶ）。
  const pinAsRoots = (ids: readonly string[]) => {
    if (!autoLayout || !onPlaceNotes) return;
    const shown = ids.flatMap((id) => {
      const note = mapNotes.find((candidate) => candidate.id === id);
      return note ? [{ id, x: note.x, y: note.y }] : [];
    });
    if (shown.length > 0) onPlaceNotes(shown);
  };
  const pinChildrenOf = (parentIds: readonly string[]) => {
    const removing = new Set(parentIds);
    pinAsRoots(
      branches
        .filter(
          (branch) =>
            removing.has(branch.parentId) && !removing.has(branch.childId),
        )
        .map((branch) => branch.childId),
    );
  };
  const singleSelectedId =
    selectedSharedNotes.length === 1 ? selectedSharedNotes[0].id : null;
  // 枝を足すのは（キー・端の＋・真ん中の付箋のどれでも）、選ぶ道具で、つながっていて、
  // 決める・投票の間でないときだけ。
  const branchGrowAvailable =
    branchAvailable &&
    !isDisconnected &&
    !boardInteractionBlocked &&
    !freeVoting &&
    !isAdoptMode &&
    interactionTool === "select";
  const branchChildIds = new Set(branches.map((branch) => branch.childId));
  // 付箋の＋を出す側。マインドマップの根は左右の両方に出し、ほかは枝の伸びる側に出す。
  const branchSideOf = sidesOf(branches, autoLayout ? leftBranches : undefined);
  // その側に子があれば、＋は線の結び目の外に置く。
  const hasChildrenOn = (noteId: string, side: BoardBranchSide) =>
    branches.some(
      (branch) =>
        branch.parentId === noteId && branchSideOf(branch.childId) === side,
    );
  const growSidesOf = (noteId: string): readonly BoardBranchSide[] =>
    !autoLayout
      ? ["right"]
      : branchChildIds.has(noteId)
        ? [branchSideOf(noteId)]
        : ["right", "left"];
  // 選んだ付箋で押した Tab・Enter・矢印。足すか、枝をたどって選び直す。
  const onBranchKey = (noteId: string, key: NoteBranchKey): boolean => {
    if (key === "child" || key === "sibling")
      return branchGrowAvailable && branchDrafts.open(key, noteId);
    if (!branchAvailable) return false;
    const target = branchNavigationTarget(noteId, key, draftNotes, branches);
    if (target === null) return true;
    selectByKey(target);
    const note = draftNotes.find((candidate) => candidate.id === target);
    if (note)
      onRevealBounds?.({
        x: note.x,
        y: note.y,
        width: NOTE_WIDTH,
        height: getNoteHeight(note.content, note.fontSize),
      });
    return true;
  };
  // マインドマップの真ん中の付箋が板に載ったら 1 回だけ扱う。枝を使えるときだけ子の書きかけを出し、
  // どちらでも親に返す。
  const branchStartReady =
    branchStartNoteId != null &&
    notes.some((note) => note.id === branchStartNoteId)
      ? branchStartNoteId
      : null;
  // つながる前に載ったときは、つながってから出す（真ん中の付箋は書き始める所なので）。
  // ほかの理由（ペン・投票）で足せないときは待たずに済ませ、後から突然出さない。
  const branchStartToOpen =
    branchStartReady !== null && (!branchAvailable || !isDisconnected)
      ? branchStartReady
      : null;
  const openBranchStart = useEffectEvent((noteId: string) => {
    // 真ん中の付箋は部屋を開いたカメラが見せるので、ここでは寄せない（寄せる動きとぶつけない）。
    if (branchGrowAvailable)
      branchDrafts.open("child", noteId, { reveal: false });
    onBranchStartHandled?.();
  });
  useEffect(() => {
    if (branchStartToOpen !== null) openBranchStart(branchStartToOpen);
  }, [branchStartToOpen]);
  // スマホ縦のフリーボードで「付箋を足して選ぶ」を押している間。選んだ付箋が無くなったらやめる。
  const [phoneAddMode, setPhoneAddMode] = useState(false);
  const phoneAddModeOn = phoneAddMode && selectionIds.length > 0;
  useEffect(() => {
    if (phoneAddMode && selectionIds.length === 0) setPhoneAddMode(false);
  }, [phoneAddMode, selectionIds.length]);
  // マイ付箋のドラッグプレビューを、置いた後の付箋の元の大きさから拡大・縮小する倍率。
  const previewScale = dragPreview?.boardZoom ?? dragPreview?.noteDisplayScale;
  const renderGroups = getBoardRenderGroups(
    // たたんだ枝で隠した付箋は枠に含めない。
    hiddenNoteIds.size > 0
      ? notes.filter((note) => !hiddenNoteIds.has(note.id))
      : notes,
    groups,
    phase,
    isAdditionalWritingStep,
    noteStyle === "bubble"
      ? (note) =>
          bubbleNoteSize(note.content, note.fontSize, { bottomSpace: 8 })
      : undefined,
    groupingLocked,
  );
  // 候補外を先に描き、付箋単位の wrapper で重なり順を管理する。
  // カードと採用領域を同じ単位に収め、見えている候補とクリック先を一致させる。
  const peerDraggingNoteIds = usePeerDraggingNoteIds(
    remoteCursorStore,
    remoteCursors,
  );
  // 誰かが付箋を掴んでいる間は、並び替えの動きを付けない（掴んだ根と一緒に子もすぐ動かす）。
  const mapMoving =
    autoLayout &&
    draggingNoteId === null &&
    localDraggingNoteId === null &&
    peerMovingIds.size === 0 &&
    peerDraggingNoteIds.size === 0;
  const orderedNotes = mapNotes
    .filter((note) => !hiddenNoteIds.has(note.id))
    .sort((left, right) => Number(right.excluded) - Number(left.excluded));
  // 板に出た付箋の位置と、盤面に描いている大きさ（文で高さが、ふきだし型は幅も変わる）。
  // 枝の線とたたむボタン、選んだ付箋の操作の置き場所に使う。
  const sharedNoteBoxes = (
    branchAvailable ||
    // 選んだ付箋の操作の位置に使う。操作の帯はフリーボードでだけ出す（ADR 0058）。
    (phase.kind === "free" && selectedSharedNotes.length > 0)
      ? orderedNotes
      : []
  )
    .filter((note) => note.visibility === "shared")
    .map((note) => ({
      id: note.id,
      x: note.x,
      y: note.y,
      ...(noteStyle === "bubble"
        ? bubbleNoteSize(note.content, note.fontSize, { bottomSpace: 8 })
        : {
            width: NOTE_WIDTH,
            height: getNoteHeight(note.content, note.fontSize),
          }),
    }));
  const branchNotes = branchAvailable ? sharedNoteBoxes : [];
  // 付箋の＋を押したまま引くと、離した先の付箋を子としてつなぐ（線と輪で先に見せる）。
  const [linkDrag, setLinkDrag] = useState<{
    sourceId: string;
    point: { x: number; y: number };
  } | null>(null);
  const linkDraggedRef = useRef(false);
  // 引いている途中で盤面が外れたら（フェーズが変わるなど）、付けた後片付けを外す。
  const stopLinkDragRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopLinkDragRef.current?.(), []);
  const linkBoxes = () =>
    branchNotes.filter((note) => !hiddenNoteIds.has(note.id));
  const linkContextRef = useRef({ boxes: linkBoxes(), branches });
  linkContextRef.current = { boxes: linkBoxes(), branches };
  const startLinkDrag = (
    sourceId: string,
    event: ReactPointerEvent<HTMLButtonElement>,
    side: BoardBranchSide = "right",
  ) => {
    linkDraggedRef.current = false;
    if (event.button !== 0 || !onConnectBranch) return;
    const { pointerId, clientX: startX, clientY: startY } = event;
    let moved = false;
    const toWorld = (clientX: number, clientY: number) => {
      const rect = boardScrollerRef.current?.getBoundingClientRect();
      if (!rect) return null;
      return screenToWorld(
        { x: clientX - rect.left, y: clientY - rect.top },
        liveCamera ? liveCamera.get() : camera,
      );
    };
    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      stopLinkDragRef.current = null;
      setLinkDrag(null);
    };
    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return;
      if (
        !moved &&
        Math.hypot(move.clientX - startX, move.clientY - startY) <
          LINK_DRAG_THRESHOLD_PX
      )
        return;
      moved = true;
      const point = toWorld(move.clientX, move.clientY);
      if (point) setLinkDrag({ sourceId, point });
    };
    const onUp = (up: PointerEvent) => {
      if (up.pointerId !== pointerId) return;
      stop();
      if (!moved) return;
      // 離した後に＋へ届く click だけを飲み込む（届かなかったときは次のこまで戻し、後の Enter を止めない）。
      linkDraggedRef.current = true;
      setTimeout(() => {
        linkDraggedRef.current = false;
      }, 0);
      const point = toWorld(up.clientX, up.clientY);
      const targetId = point
        ? mindMapLinkTarget({
            ...linkContextRef.current,
            sourceId,
            point,
          })
        : null;
      if (!targetId) return;
      // 根の左の＋から引いたら、つないだ付箋は根の左へ伸ばす。
      onConnectBranch(
        sourceId,
        targetId,
        side === "left" && !branchChildIds.has(sourceId) ? "left" : undefined,
      );
      onBranchToolUsed?.("connect");
    };
    const onCancel = (cancel: PointerEvent) => {
      if (cancel.pointerId === pointerId) stop();
    };
    const onKey = (key: KeyboardEvent) => {
      if (key.key === "Escape") stop();
    };
    stopLinkDragRef.current?.();
    stopLinkDragRef.current = stop;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
  };
  const linkTargetId = linkDrag
    ? mindMapLinkTarget({
        boxes: linkBoxes(),
        branches,
        sourceId: linkDrag.sourceId,
        point: linkDrag.point,
      })
    : null;
  const linkSource = linkDrag
    ? branchNotes.find((note) => note.id === linkDrag.sourceId)
    : undefined;
  const linkTarget = linkTargetId
    ? (branchNotes.find((note) => note.id === linkTargetId) ?? null)
    : null;
  const linkIntent: MindMapDropIntent | null =
    linkDrag && linkSource
      ? {
          kind: "connect",
          parentId: linkDrag.sourceId,
          childId: linkTargetId ?? linkDrag.sourceId,
          from: {
            x: linkSource.x + linkSource.width,
            y: linkSource.y + linkSource.height / 2,
          },
          to: linkTarget
            ? { x: linkTarget.x, y: linkTarget.y + linkTarget.height / 2 }
            : linkDrag.point,
        }
      : null;
  const selectedSharedIds = new Set(selectedSharedNotes.map((note) => note.id));
  const selectedNoteBoxes = sharedNoteBoxes.filter((note) =>
    selectedSharedIds.has(note.id),
  );
  const otherNoteBoxes = sharedNoteBoxes.filter(
    (note) => !selectionIds.includes(note.id),
  );
  const maxNoteStackOrder = notes.reduce(
    (max, note) => Math.max(max, note.stackOrder),
    0,
  );
  const decidedNoteZIndex = Math.min(
    maxNoteStackOrder + 1,
    TEMPORARY_FRONT_Z_INDEX - 1,
  );
  // 開始待ちで投票を外したフェーズの決定では、票の結果（0票）を出さない。
  const votingSkipped =
    phase.kind === "step" && isVotingSkippedInSteps(flowSteps, phase.phase);
  const voteDisplayMode =
    isVotingStep(phase) || freeVoting
      ? "voting"
      : isResultStep(phase) && !votingSkipped
        ? "result"
        : "hidden";
  // フリーボードの投票モードの外では、票の入った付箋にだけ票の数を出す。
  function noteVoteDisplayMode(note: Note): typeof voteDisplayMode {
    if (phase.kind !== "free" || freeVoting) return voteDisplayMode;
    return (note.dotVotes.subjective.count ?? 0) +
      (note.dotVotes.objective.count ?? 0) >
      0
      ? "result"
      : "hidden";
  }
  const adoptionTargetKey =
    phase.kind === "step"
      ? phase.phase === 1
        ? "targetNote"
        : phase.phase === 2
          ? "targetQuestion"
          : "targetIdea"
      : "targetNote";
  const adoptionTargetLabel = adoptionMessages(adoptionTargetKey);
  // 3-2からボード上の2軸マップで共有・配置し、投票・決定まで同じマップを引き継ぐ。
  // 配置済みの付箋がある3-1の書き足しでも、同じマップを後ろに見せる。
  // フリーボードで始めた部屋は、投票・決定へ進んでも書いた場所の付箋のまま見せる。
  const freeBoardRoom = useFreeBoardRoom();
  const isIdeaValueFeasibilityMapVisible =
    !freeBoardRoom &&
    phase.kind === "step" &&
    ((phase.phase === 3 &&
      (!isPersonalWritingStep(phase) || notes.length > 0)) ||
      isIdeaMappingStep(phase));
  // 採用した付箋は拡大とはんこで周りへはみ出すので、隣の付箋とグループ名を避ける向きを選ぶ。
  // 2軸マップは付箋の座標が別の平面なので、既定の置き方のままにする。
  const decisionPlacement =
    decision && !isIdeaValueFeasibilityMapVisible
      ? decidedNotePlacementOnBoard(
          decision.noteId,
          notes,
          // 名前の欄は名前のあるグループにだけ描かれる（NoteGroupCard）。
          renderGroups.filter((group) => group.name !== ""),
        )
      : undefined;
  // 付箋の重なり順。札を置く順と、付箋のラッパーの zIndex で同じ値を使う。
  const noteStackZIndex = (note: Note): number =>
    note.excluded
      ? 0
      : decision?.noteId === note.id
        ? decidedNoteZIndex
        : note.stackOrder;
  // マップはボード上の決まった位置に置き、ほかのステップと同じカメラで拡大・移動する。
  const ideaMapWorldPlane = getIdeaMapWorldLayout(ideaMapSizeLevel).plane;
  // 票の札は、どの付箋でも右下に貼り、どの付箋より前の層に描く（重なった付箋の下に隠さない）。
  // 2軸マップの付箋は座標が 0〜100 で、高さを打ち切って描くので、描く位置と大きさ（盤面の px）に
  // 直してから置き方を決める。
  const voteBadgeNotes = isIdeaValueFeasibilityMapVisible
    ? orderedNotes.map((note) => {
        const { left, top } = getIdeaMapWorldNotePosition(
          { value: note.y, feasibility: note.x },
          getNoteHeight(note.content, note.fontSize),
          ideaMapWorldPlane,
        );
        return { ...note, x: left, y: top };
      })
    : orderedNotes;
  const voteBadgePlacements = voteBadgePlacementsOnBoard(voteBadgeNotes, {
    noteStyle,
    sizeOf: (note) => {
      // 決定した付箋は、はんこを避けて本文を折り返す分だけ高くなることがある（NoteCard と同じ測り方）。
      const extraRightSpace =
        decision?.noteId === note.id ? DECISION_STAMP_TEXT_SPACE : 0;
      if (!isIdeaValueFeasibilityMapVisible && noteStyle === "bubble")
        return bubbleNoteSize(note.content, note.fontSize, {
          bottomSpace: 8,
          extraRightSpace,
        });
      const height = getNoteHeight(note.content, note.fontSize, {
        extraRightSpace,
      });
      return {
        width: NOTE_WIDTH,
        height: isIdeaValueFeasibilityMapVisible
          ? Math.min(IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT, height)
          : height,
      };
    },
    countsOf: (note) => {
      const mode = noteVoteDisplayMode(note);
      if (mode === "result")
        return {
          subjective: note.dotVotes.subjective.count ?? 0,
          objective: note.dotVotes.objective.count ?? 0,
        };
      if (mode !== "voting") return null;
      const own = (kind: "subjective" | "objective") => {
        const stickers = note.dotVoteStickers.filter(
          (sticker) => sticker.kind === kind,
        ).length;
        return stickers > 0 ? stickers : note.dotVotes[kind].ownCount;
      };
      return { subjective: own("subjective"), objective: own("objective") };
    },
    zIndexOf: noteStackZIndex,
    decisionPlacementOf: (note) =>
      decision?.noteId === note.id
        ? (decisionPlacement ?? DEFAULT_DECIDED_NOTE_PLACEMENT)
        : undefined,
  });
  // 付箋の検索。全員の板に出ている付箋の本文と、グループの名前だけを見る。
  const searchOpen = noteSearch?.open === true;
  const searchOrigin = isIdeaValueFeasibilityMapVisible
    ? ideaMapWorldPlane
    : { x: 0, y: 0 };
  const searchTargets: NoteSearchTarget[] = searchOpen
    ? [
        ...(isIdeaValueFeasibilityMapVisible ? [] : renderGroups)
          .filter((group) => group.name !== "")
          .map((group) => ({
            id: group.id,
            text: group.name,
            // 名前の札は枠の上に出る。
            bounds: {
              x: group.x,
              y: group.y - GROUP_NAME_HEIGHT,
              width: group.width,
              height: group.height + GROUP_NAME_HEIGHT,
            },
          })),
        ...voteBadgeNotes
          .filter((note) => note.visibility === "shared")
          .map((note) => {
            const size = boardNoteSize(
              note,
              isIdeaValueFeasibilityMapVisible ? "sticky" : noteStyle,
            );
            return {
              id: note.id,
              text: note.content,
              // マップの付箋の位置はマップ面の左上から測っている。
              bounds: {
                x: note.x + searchOrigin.x,
                y: note.y + searchOrigin.y,
                width: size.width,
                height: isIdeaValueFeasibilityMapVisible
                  ? Math.min(IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT, size.height)
                  : size.height,
              },
            };
          }),
        ...notes
          .filter(
            (note) =>
              note.visibility === "shared" && hiddenNoteIds.has(note.id),
          )
          .map((note) => ({ id: note.id, text: note.content, bounds: null })),
      ]
    : NO_SEARCH_TARGETS;
  const search = useNoteSearch({
    open: searchOpen,
    targets: searchTargets,
    boardKey:
      phase.kind === "step" ? `${phase.phase}-${phase.step}` : phase.kind,
    liveCamera,
    onFit: (bounds) => noteSearch?.onFit(bounds) ?? null,
    onMove: (next) => noteSearch?.onMove(next) ?? false,
    onJump: noteSearch?.onJump,
    onReveal: (noteId) =>
      setCollapsedBranches(
        (current) =>
          new Set(
            [...current].filter(
              (id) => !descendantsOf(branches, id).includes(noteId),
            ),
          ),
      ),
    onActiveChange: noteSearch?.onActiveChange,
    onFindNear: noteSearch?.onFindNear,
    followsPresenter: noteSearch?.followsPresenter,
  });
  // 当たりがある間だけ、当たりでない付箋とグループを薄くする。
  const searchHitIds =
    search.hits.length > 0 ? new Set(search.hits.map((hit) => hit.id)) : null;
  // 名前が当たったグループの付箋は、グループごと見せる。
  const searchLitNoteIds =
    searchHitIds &&
    new Set([
      ...searchHitIds,
      ...renderGroups
        .filter((frame) => searchHitIds.has(frame.id))
        .flatMap(
          (frame) =>
            groups.find((group) => group.id === frame.persistentGroupId)
              ?.noteIds ?? [],
        ),
    ]);
  const returnFromSearch = () => {
    search.returnHome();
    // 押したボタンは消えるので、盤面のキー操作を続けて受ける。
    boardScrollerRef.current?.focus({ preventScroll: true });
  };
  const isIdeaMapWorkspaceStep =
    isPhaseStep(phase, 3, 2) || isIdeaMappingStep(phase);
  // マップの広さはズームと同じく「どこまで見えるか」の操作なので、左下のズームの隣に置く。
  // 3-1の書き足し中は3-2/3-3にならないので、広さ操作は常にボードの操作欄に置く。
  // スマホ縦は画面に合わせた広さのまま使い、広さの操作を出さない。
  const isPhoneBoard = usePhoneBoard();
  // スマホ縦の指では、除外・戻すを長押しのシートだけに置き、付箋の横の札を下の付箋に重ねない。
  const hidesCandidateAction = useTouchInput(isPhoneBoard);
  useRevealDecidedNote({
    enabled: isPhoneBoard,
    phaseKey:
      phase.kind === "step" ? `${phase.phase}-${phase.step}` : phase.kind,
    decidedNoteId: decision?.noteId ?? null,
    notes: voteBadgeNotes,
    origin: isIdeaValueFeasibilityMapVisible ? ideaMapWorldPlane : undefined,
    maxHeight: isIdeaValueFeasibilityMapVisible
      ? IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT
      : undefined,
    placement: decisionPlacement,
    group: isIdeaValueFeasibilityMapVisible
      ? undefined
      : decidedGroupFrame(decision?.noteId, notes, groups, renderGroups),
    onRevealBounds,
  });
  const mapSizeControls =
    isIdeaMapWorkspaceStep && !isPhoneBoard
      ? (ideaMapSizeControls ?? (
          <IdeaMapSizeControls
            sizeLevel={ideaMapSizeLevel}
            initialized={ideaMapSizeInitialized}
            isDisconnected={isDisconnected}
            isDragging={ideaMapIsDragging}
            onResize={onIdeaMapResize}
          />
        ))
      : null;
  // マップの端と角のつまみ。広さの±と同じく、変えられない間は理由を伝えて止める。
  const ideaMapResizeDisabledReason = !ideaMapSizeInitialized
    ? mapSizeMessages("disabledPreparing")
    : isDisconnected
      ? mapSizeMessages("disabledDisconnected")
      : ideaMapIsDragging
        ? mapSizeMessages("disabledDragging")
        : null;
  const isPersonalNoteEntryPhase = isPersonalWritingStep(phase);
  // 最初のステップ（1-1、アイデアから始めた部屋は 3-1）は、タイマーの前でも自分の付箋を書ける（RoomDO と同じ）。
  const isInitialPersonalEntryPhase = isPhaseStep(
    phase,
    useBoardStartPhase(),
    1,
  );
  const privateNotesInteractionBlocked =
    boardInteractionBlocked && !isInitialPersonalEntryPhase;
  // スマホ縦の共有・整理などでは、マイ付箋を右の欄ではなく画面下のシートにして盤面を隠さない（B1）。
  // 2 軸マップ（3-2）も、右の欄でマップを左へ押し込まないよう下のシートにする（E1）。
  const usesPrivateNotesSheet =
    isPhoneBoard && !isPersonalNoteEntryPhase && !isAdditionalWritingStep;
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
    !privateNotesInteractionBlocked &&
    !isSavingBeforeShare;
  // 1-1・2-1・3-1の執筆エリアは上部の操作欄の直下に固定する。
  // 右のマイ付箋の欄は、接続の案内が出ている間は案内の下から始め、案内を避けて下がったタイマーの段にも重ねない。
  // 個人ステップの枠（personalWorkspacePanel）は画面を広く使うので跳ねないよう定位置に置くが、右の欄は狭く、見出しが隠れるほうが困るので下げる。
  // 個人ステップの枠は画面に固定して置くので、スマホ縦の下端の「引き上げて次へ」のつまみの高さ
  // （盤面が持つ --board-pull-advance-space）だけ上げ、つまみに隠れないようにする。
  const privateNotesContainerClassName = isAdditionalWritingStep
    ? `${styles.personalWorkspacePanel} ${styles.additionalWritingPanel} ${writingExpanded ? styles.writingExpanded : ""} fixed inset-x-3 bottom-3 z-[39] flex min-h-0 justify-center sm:inset-x-4 lg:inset-x-5 max-[639px]:bottom-[calc(0.75rem+var(--board-pull-advance-space,0px))]`
    : isPersonalNoteEntryPhase
      ? `${styles.personalWorkspacePanel} fixed inset-x-3 bottom-3 z-[39] flex min-h-0 justify-center sm:inset-x-4 sm:bottom-4 lg:inset-x-5 lg:bottom-5 max-[639px]:bottom-[calc(0.75rem+var(--board-pull-advance-space,0px))]`
      : `pointer-events-none absolute right-3 ${isSharingStep(phase) ? "bottom-[5.25rem] lg:bottom-3" : "bottom-[5.25rem]"} top-[var(--board-timer-row-bottom,4.5rem)] min-[640px]:group-data-[connection-status=closed]/board:top-[max(7.5rem,var(--board-connection-notice-bottom,0px),var(--board-timer-row-bottom,0px))] min-[640px]:group-data-[connection-status=connecting]/board:top-[max(7.5rem,var(--board-connection-notice-bottom,0px),var(--board-timer-row-bottom,0px))] min-[640px]:group-data-[connection-status=reconnecting]/board:top-[max(7.5rem,var(--board-connection-notice-bottom,0px),var(--board-timer-row-bottom,0px))] min-[640px]:group-data-[connection-status=auth-required]/board:top-[max(7.5rem,var(--board-connection-notice-bottom,0px),var(--board-timer-row-bottom,0px))] min-[640px]:group-data-[connection-status=unavailable]/board:top-[max(7.5rem,var(--board-connection-notice-bottom,0px),var(--board-timer-row-bottom,0px))] min-[640px]:group-data-[board-failure-notice=true]/board:top-[max(7.5rem,var(--board-connection-notice-bottom,0px),var(--board-timer-row-bottom,0px))] z-30 flex w-[min(15rem,calc(100vw-1.5rem))] items-start max-[639px]:top-[calc(var(--board-timer-row-bottom,10rem)+var(--board-mobile-announcement-space,0px))] max-[639px]:h-[var(--board-private-dock-height,20rem)] ${moveHistory ? "max-[639px]:bottom-[var(--board-private-dock-bottom)] max-[639px]:max-h-[max(0px,calc(100%-var(--board-private-dock-bottom)-16.5rem))]" : isSharingStep(phase) ? "max-[639px]:bottom-[var(--board-private-dock-bottom,11.5rem)] max-[639px]:max-h-[calc(100%-16rem)]" : "max-[639px]:bottom-[var(--board-private-dock-bottom,7.5rem)] max-[639px]:max-h-[calc(100%-12rem)]"}`;
  // 下のシートは左右いっぱいに広げ、下端は右の欄と同じく下の操作の段の上にそろえる。
  // 全部見せるときも、右の欄と同じくタイマーの段と発表の案内の下で止める。
  const privateNotesSheetContainerClassName = `pointer-events-none absolute inset-x-3 top-[calc(var(--board-timer-row-bottom,10rem)+var(--board-mobile-announcement-space,0px))] z-30 flex items-end ${moveHistory ? "bottom-[var(--board-private-dock-bottom)]" : isSharingStep(phase) ? "bottom-[var(--board-private-dock-bottom,11.5rem)]" : "bottom-[var(--board-private-dock-bottom,7.5rem)]"}`;
  const adoptionPointerNoteIdRef = useRef<string | null>(null);
  // 採用の当たり判定は付箋の上に重なるので、付箋側の除外ボタンへホバーを伝える。
  const [adoptionHoverNoteId, setAdoptionHoverNoteId] = useState<string | null>(
    null,
  );
  const adoptionKeyboardNoteIdRef = useRef<string | null>(null);
  // 自分が決定するモードで見ている候補（フォーカスを乗せている候補を優先）。枠は自分の画面だけに示し、
  // ほかの参加者へは送らない（「決定する」モードは各自の画面だけが持つ）。
  const [ownAdoptionFocusNoteId, setOwnAdoptionFocusNoteId] = useState<
    string | null
  >(null);
  // 自分が今クリック（Enter）すれば決定できる付箋。キーボードの選択をポインターより優先する。
  const [adoptionKeyboardFocusNoteId, setAdoptionKeyboardFocusNoteId] =
    useState<string | null>(null);
  // 除外などで当たり判定ごと消えた付箋には blur が届かないので、候補に残る間だけ優先する。
  const keyboardDecideHintNoteId = notes.some(
    (note) =>
      note.id === adoptionKeyboardFocusNoteId &&
      note.visibility === "shared" &&
      !note.excluded,
  )
    ? adoptionKeyboardFocusNoteId
    : null;
  // マウスで重ねている候補。タッチの pointerenter はタップの瞬間だけなので、はんこのカーソルは出さない。
  const [adoptionHoverIsTouch, setAdoptionHoverIsTouch] = useState(false);
  // タブレット（スマホ縦より広いタッチ）は重ねて見る手段が無いので、1 回目のタップで
  // はんこを置いて示し、同じ付箋をもう一度タップすると決める。スマホ縦は PC と同じく 1 回のタップで決める。
  const [touchArmedNoteId, setTouchArmedNoteId] = useState<string | null>(null);
  // 置いた付箋が除外された・道具を手のひらにした・切断したなど、押せなくなったら置いた状態を捨てる。
  // 戻ったときに 1 回のタップで決まらないよう、表示を隠すだけでなく状態ごと消す。
  const isTouchArmedValid =
    touchArmedNoteId !== null &&
    interactionTool === "select" &&
    !isDisconnected &&
    notes.some(
      (note) =>
        note.id === touchArmedNoteId &&
        note.visibility === "shared" &&
        !note.excluded,
    );
  useEffect(() => {
    if (touchArmedNoteId !== null && !isTouchArmedValid)
      setTouchArmedNoteId(null);
  }, [touchArmedNoteId, isTouchArmedValid]);
  // マウスで乗せていた候補が除外されると、当たり判定ごと消えて leave が届かない。戻されたときに
  // 乗せていない付箋へ枠とはんこが出直さないよう、候補でなくなったら乗せている状態を捨てる。
  const isAdoptionHoverValid =
    adoptionHoverNoteId !== null &&
    notes.some(
      (note) =>
        note.id === adoptionHoverNoteId &&
        note.visibility === "shared" &&
        !note.excluded,
    );
  useEffect(() => {
    if (adoptionHoverNoteId === null || isAdoptionHoverValid) return;
    if (adoptionPointerNoteIdRef.current === adoptionHoverNoteId)
      adoptionPointerNoteIdRef.current = null;
    setAdoptionHoverNoteId(null);
    setOwnAdoptionFocusNoteId(
      adoptionKeyboardNoteIdRef.current ?? adoptionPointerNoteIdRef.current,
    );
  }, [adoptionHoverNoteId, isAdoptionHoverValid]);
  const adoptionPointerTypeRef = useRef<string | null>(null);
  // マウス・指で押した候補。押したことで入るフォーカスを、キーボードの操作と見分ける。
  const adoptionPressNoteIdRef = useRef<string | null>(null);
  // 決定するモードの手がかり（オーナーが選んだ案 E：はんこのカーソル）。
  // キーボードのフォーカスを優先し、次にタップで置いたはんこ、最後にマウスのカーソル。
  const decideHint: { noteId: string; kind: DecideHintKind } | null =
    !isAdoptMode
      ? null
      : keyboardDecideHintNoteId !== null
        ? { noteId: keyboardDecideHintNoteId, kind: "keyboard" }
        : touchArmedNoteId !== null && isTouchArmedValid
          ? { noteId: touchArmedNoteId, kind: "touch" }
          : adoptionHoverNoteId !== null && !adoptionHoverIsTouch
            ? { noteId: adoptionHoverNoteId, kind: "pointer" }
            : null;
  const canvasZoom = displayZoom ?? camera.zoom;
  const stableHandlers = useStableHandlers();
  const boardCanvasRef = useRef<HTMLDivElement>(null);
  const gridBackdropRef = useRef<HTMLDivElement>(null);
  // パン・ズームの途中は React を通さず、盤面の移動と方眼の位置だけを書き換える。
  useLayoutEffect(() => {
    if (!liveCamera) return;
    const apply = () => {
      const live = liveCamera.get();
      if (boardCanvasRef.current)
        boardCanvasRef.current.style.transform = cameraTransform(live);
      const grid = getCanvasGridStyle(live);
      for (const element of [
        boardScrollerRef.current,
        gridBackdropRef.current,
      ]) {
        if (!element) continue;
        element.style.backgroundPosition = grid.backgroundPosition;
        element.style.backgroundSize = grid.backgroundSize;
      }
    };
    apply();
    return liveCamera.subscribe(apply);
  }, [liveCamera, boardScrollerRef]);
  const ideaMapNoteBodyFontSize = isIdeaValueFeasibilityMapVisible
    ? getIdeaMapNoteBodyFontSize(camera.zoom)
    : undefined;
  const zoomOut = onZoomOut;

  // スマホ縦のステップは画面のふちの色を出さない（案 B）。
  const showPresenterViewFrame =
    !(isPhoneBoard && phase.kind === "step") &&
    ((isFollowingPresenterView &&
      !isPresenterViewOwner &&
      presenterViewName !== null) ||
      (isPresenterViewOwner && isPresenterViewFollowedByOthers));

  const waitingTurnHint = sharingTurnOver
    ? canvasMessages("sharingFinished")
    : privateNotePublishBlocked
      ? publishBlockedHint
      : canvasMessages("waitingYourTurn");
  // 自分の番で運ぶ付箋が残っていなければ、ドラッグではなく「次の人へ」へ目を向ける。
  // 最後の1枚を一覧の外へ運んでいる間は一覧から外れるが、まだ出し終えていない。
  const ownTurnHint = (shareHint: string) =>
    privateNotes.length === 0 && !dragPreview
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
  const presenterFrameColor =
    presenterViewColor !== null
      ? NOTE_COLOR_STYLES[presenterViewColor].accentColor
      : null;
  const resetZoom = onResetZoom;
  const zoomIn = onZoomIn;
  const fitToNotes = onFitToNotes;

  useEffect(() => {
    if (isAdoptMode) return;
    // 候補ボタンは確定・キャンセル時にアンマウントされるため、pointerleave / blur
    // が発火するとは限らない。次に選び直した候補へ前回の focus が勝たないよう、
    // 選択モードを抜けた時点で両モダリティの一時状態を破棄する。
    adoptionPointerNoteIdRef.current = null;
    adoptionKeyboardNoteIdRef.current = null;
    adoptionPressNoteIdRef.current = null;
    setAdoptionHoverNoteId(null);
    setAdoptionKeyboardFocusNoteId(null);
    setOwnAdoptionFocusNoteId(null);
    setTouchArmedNoteId(null);
  }, [isAdoptMode]);

  function syncOwnAdoptionFocus(): void {
    setOwnAdoptionFocusNoteId(
      adoptionKeyboardNoteIdRef.current ?? adoptionPointerNoteIdRef.current,
    );
  }

  function handleAdoptionPointerEnter(
    noteId: string,
    event: ReactPointerEvent<HTMLElement>,
  ): void {
    adoptionPointerNoteIdRef.current = noteId;
    setAdoptionHoverNoteId(noteId);
    setAdoptionHoverIsTouch(event.pointerType === "touch");
    if (event.pointerType !== "touch") {
      // タッチ対応の PC で、指で置いたはんこの後にマウスへ持ち替えたら、マウスの手がかりに戻す。
      setTouchArmedNoteId(null);
      moveDecideCursor(noteId, event);
    }
    syncOwnAdoptionFocus();
  }

  // はんこのカーソルの位置を、付箋の左上からの px で枠に書く。マウスの動きごとに
  // React を通さず CSS 変数だけを書き換え、盤面全体を描き直さない。
  function moveDecideCursor(
    noteId: string,
    event: ReactPointerEvent<HTMLElement>,
  ): void {
    // キーボードで選んでいる付箋のはんこは中央に留め、マウスに付いて動かさない。
    if (keyboardDecideHintNoteId === noteId) return;
    const target = event.currentTarget;
    const frame = target.parentElement;
    if (!frame) return;
    const rect = target.getBoundingClientRect();
    const scale = target.offsetWidth > 0 ? rect.width / target.offsetWidth : 1;
    if (!Number.isFinite(scale) || scale <= 0) return;
    frame.style.setProperty(
      "--decide-cursor-x",
      `${(event.clientX - rect.left) / scale}px`,
    );
    frame.style.setProperty(
      "--decide-cursor-y",
      `${(event.clientY - rect.top) / scale}px`,
    );
  }

  function clearDecideCursor(target: HTMLElement): void {
    target.parentElement?.style.removeProperty("--decide-cursor-x");
    target.parentElement?.style.removeProperty("--decide-cursor-y");
  }

  function handleAdoptionPointerLeave(noteId: string): void {
    if (adoptionPointerNoteIdRef.current === noteId) {
      adoptionPointerNoteIdRef.current = null;
    }
    setAdoptionHoverNoteId((current) => (current === noteId ? null : current));
    syncOwnAdoptionFocus();
  }

  function handleAdoptionFocus(noteId: string, target: HTMLElement): void {
    adoptionKeyboardNoteIdRef.current = noteId;
    // マウス・タッチで押してフォーカスが入ったときは、キーボードの案内に切り替えない。
    if (adoptionPressNoteIdRef.current !== noteId) {
      clearDecideCursor(target);
      setAdoptionKeyboardFocusNoteId(noteId);
    }
    syncOwnAdoptionFocus();
  }

  function handleAdoptionBlur(noteId: string): void {
    if (adoptionPressNoteIdRef.current === noteId)
      adoptionPressNoteIdRef.current = null;
    if (adoptionKeyboardNoteIdRef.current === noteId) {
      adoptionKeyboardNoteIdRef.current = null;
    }
    setAdoptionKeyboardFocusNoteId((current) =>
      current === noteId ? null : current,
    );
    syncOwnAdoptionFocus();
  }

  const adoptionDragRef = useRef<{
    noteId: string;
    pointerId: number;
    x: number;
    y: number;
    didDrag: boolean;
  } | null>(null);
  const suppressAdoptionClickRef = useRef(false);
  // キーボードで採用すると当たり判定のボタンが消え、フォーカスが body へ落ちる。
  // 採用した付箋の枠を覚えておき、描画後にその付箋のサーフェスへ戻す。
  const adoptedFocusFrameRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const frame = adoptedFocusFrameRef.current;
    if (!frame) return;
    adoptedFocusFrameRef.current = null;
    if (!frame.isConnected || frame.querySelector("[data-adopt-target]"))
      return;
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    frame
      .querySelector<HTMLElement>("[data-canvas-note-surface]")
      ?.focus({ preventScroll: true });
  });
  function finishAdoptionPointer(
    event: ReactPointerEvent,
    cancelled = false,
  ): void {
    const drag = adoptionDragRef.current;
    // click が来ない押し方（ドラッグ・取り消し）では、押した印をここで消す。
    if (cancelled || drag?.didDrag) adoptionPressNoteIdRef.current = null;
    if (drag?.pointerId !== event.pointerId) return;
    suppressAdoptionClickRef.current = cancelled || drag.didDrag;
    adoptionDragRef.current = null;
  }
  const backgroundPointerRef = useRef<{
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);

  function handleBoardPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (
      event.button === 0 &&
      (event.target === event.currentTarget ||
        (event.target as HTMLElement).dataset.canvasBackground === "true")
    ) {
      backgroundPointerRef.current = {
        x: event.clientX,
        y: event.clientY,
        moved: false,
      };
    } else backgroundPointerRef.current = null;
  }

  function handleViewportPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    handleBoardPointerDown(event);
    onCanvasPointerDown(event);
  }

  function handleViewportPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const background = backgroundPointerRef.current;
    if (
      background &&
      Math.hypot(event.clientX - background.x, event.clientY - background.y) >=
        DRAG_THRESHOLD_PX
    )
      background.moved = true;
    onCanvasPointerMove(event);
    onPresencePointerMove(event);
  }

  // フリーボードで選んだ付箋が全部自分のものなら、選択バーやキーでまとめて消せる。
  const canDeleteSelection =
    phase.kind === "free" &&
    !isDisconnected &&
    !boardInteractionBlocked &&
    permissions.canDeleteNote &&
    selectedSharedNotes.length > 0 &&
    selectedSharedNotes.every(
      (note) =>
        canDeleteBoardNote(phase, note, currentUserId) &&
        decision?.noteId !== note.id,
    );
  // フリーボードで選んだ付箋をグループにする・解く。選択バーと Ctrl / Cmd + G で使う。
  // グループにするときは、選んだ付箋を重心のあたりへ寄せる（位置は RoomDO が決め、元に戻すで戻る）。
  // 解くときは付箋を動かさない。
  // 投票中・決定中など、グループを変えられないとき（permissions.canGroupNote が偽）は出さない。
  const freeBoardGroup = (() => {
    if (
      phase.kind !== "free" ||
      !permissions.canGroupNote ||
      isDisconnected ||
      boardInteractionBlocked ||
      !onGroupArrange ||
      !onGroupDelete
    )
      return null;
    const ids = selectedSharedNotes.map((note) => note.id);
    const { canGroup, containing } = freeBoardGroupActions(ids, groups);
    const nameOf = (letter: string) =>
      selectionMessages("groupName", { letter });
    return {
      onGroup: canGroup
        ? () =>
            onGroupArrange(
              "group",
              ids,
              nameOf(nextFreeBoardGroupLetter(groups, nameOf)),
            )
        : null,
      onUngroup:
        containing.length > 0
          ? () => {
              for (const group of containing) onGroupDelete(group.id);
            }
          : null,
    };
  })();
  // 本流の整理。グループは近さで決まるので、選んだ付箋を寄せて並べる・離して並べるよう RoomDO に頼む。
  // 操作の帯は出さず（ADR 0058）、Ctrl / Cmd + G・Shift + G だけで使う。付箋を引きずって重ねる・離すのは今のまま。
  const getFlowGroup = (() => {
    // スマホ縦は、付箋を選ぶとグループへ移すシートが開くので使わない。
    if (
      !isGroupingStep(phase) ||
      isPhoneBoard ||
      !permissions.canGroupNote ||
      !permissions.canMoveNote ||
      isDisconnected ||
      boardInteractionBlocked ||
      !onGroupArrange
    )
      return null;
    const ids = selectedSharedNotes.map((note) => note.id);
    if (ids.length === 0) return null;
    return () => {
      // 画面の枠と同じ近さのまとまり（1 枚だけのものはグループでない）。
      const clusters = calculateClusters(
        notes.filter((note) => note.visibility === "shared" && !note.excluded),
      )
        .filter((cluster) => cluster.length > 1)
        .map((noteIds) => ({ id: noteIds[0] ?? "", name: "", noteIds }));
      const { canGroup, containing } = freeBoardGroupActions(ids, clusters);
      return {
        onGroup: canGroup ? () => onGroupArrange("group", ids) : null,
        onUngroup:
          containing.length > 0 ? () => onGroupArrange("ungroup", ids) : null,
      };
    };
  })();
  useGroupShortcuts({
    scopeRef: boardScrollerRef,
    getActions: freeBoardGroup ? () => freeBoardGroup : getFlowGroup,
  });
  // 消す付箋の上にフォーカスがあると、付箋が外れた後に body へ落ち、盤面の Ctrl/Cmd+Z が届かない。
  // 消す前に盤面へ移しておく（文字の入力欄にいるときは動かさない）。
  function keepFocusOnBoard() {
    const scroller = boardScrollerRef.current;
    const active = document.activeElement;
    if (
      !scroller ||
      !(active instanceof HTMLElement) ||
      active === scroller ||
      !scroller.contains(active) ||
      active.closest(
        "input, textarea:not([data-note-key-target]), [contenteditable='true']",
      )
    )
      return;
    scroller.focus({ preventScroll: true });
  }

  // 除外・戻すをマウス・タッチで済ませたら、その付箋の選択を外す（選んでいる間はボタンが出続ける）。
  // ボタンは盤面の外の層にあるので、残ったフォーカスは盤面へ戻し、Ctrl/Cmd+Z が届くようにする。
  function dismissCandidateAction(noteId: string) {
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active.closest("[data-candidate-action], [data-candidate-menu]")
    )
      boardScrollerRef.current?.focus({ preventScroll: true });
    if (selectionIds.includes(noteId)) onSelect(null);
  }

  function deleteSelection() {
    const ids = selectedSharedNotes.map((note) => note.id);
    keepFocusOnBoard();
    onSelect(null);
    pinChildrenOf(ids);
    for (const id of ids) onNoteDelete(id);
  }

  function handleNoteDelete(noteId: string) {
    keepFocusOnBoard();
    if (selectedNoteId === noteId) {
      onSelect(null);
    }
    pinChildrenOf([noteId]);
    onNoteDelete(noteId);
  }

  function renderNoteCard(
    note: Note,
    maxDisplayHeight?: number,
    displayScale: number | "responsive-map" = 1,
    isAdoptTarget = false,
  ) {
    const handler = stableHandlers;
    return (
      <BoardNoteCard
        key={`${note.id}:${rollbackRevision}`}
        note={note}
        maxDisplayHeight={
          maxDisplayHeight ??
          (isIdeaValueFeasibilityMapVisible
            ? IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT
            : undefined)
        }
        bodyFontSize={ideaMapNoteBodyFontSize}
        noteStyle={noteStyle}
        searchTerms={searchHitIds?.has(note.id) ? search.terms : undefined}
        isOwnDrag={
          draggingNoteId === note.id || localDraggingNoteId === note.id
        }
        isSelected={selectionIds.includes(note.id)}
        isMultiSelected={isMultiSelected}
        interactionTool={isAdditionalWritingStep ? "select" : interactionTool}
        // フリーボードで決めた付箋は、決定を取り消すまで書き直さず消さない（成果は決めた本文で組み立てる）。
        editingDisabled={
          isResultStep(phase) ||
          (phase.kind === "free" && decision?.noteId === note.id)
        }
        canDeleteNote={
          !boardInteractionBlocked &&
          permissions.canDeleteNote &&
          canDeleteBoardNote(phase, note, currentUserId) &&
          !(phase.kind === "free" && decision?.noteId === note.id)
        }
        deletesSharedNote={phase.kind === "free"}
        onDeleteSelection={
          canDeleteSelection && selectionIds.includes(note.id)
            ? handler("onDeleteSelection", deleteSelection)
            : undefined
        }
        // 板の付箋は、その場（付箋の中）で直す。フリーボードは誰の付箋でも、本流は書いた本人だけ。
        editsInPlace
        onBranchKey={
          branchAvailable && note.visibility === "shared"
            ? handler("onBranchKey", onBranchKey)
            : undefined
        }
        canEditNote={
          sharedNoteInlineEditing &&
          !boardInteractionBlocked &&
          permissions.canEditNote &&
          canRewriteBoardNote(phase, note, currentUserId, {
            voting: freeVoting,
            decidedNoteId: decision?.noteId,
          })
        }
        canMoveNote={!boardInteractionBlocked && permissions.canMoveNote}
        canExcludeNote={
          !boardInteractionBlocked &&
          !excludeMode &&
          runoffPicks === null &&
          !isMultiSelected &&
          interactionTool === "select" &&
          permissions.canExcludeNote &&
          !note.excluded
        }
        canRestoreNote={
          !boardInteractionBlocked &&
          !excludeMode &&
          runoffPicks === null &&
          !isMultiSelected &&
          interactionTool === "select" &&
          permissions.canRestoreNote &&
          note.excluded
        }
        hidesCandidateAction={hidesCandidateAction}
        candidatePending={pendingCandidateNoteIds.includes(note.id)}
        isDecided={decision?.noteId === note.id}
        decisionPlacement={
          decision?.noteId === note.id ? decisionPlacement : undefined
        }
        voteBadgePlacement={voteBadgePlacements.get(note.id)?.placement}
        voteBadgeLayer={voteBadgeHosts.get(note.id)}
        onClearDecision={handler("onClearDecision", onDecisionClear)}
        // 当たり判定が消えると leave / blur が届かないので、押せる間だけに絞る。
        isAdoptionFocused={
          isAdoptTarget &&
          (adoptionFocusNoteId ?? ownAdoptionFocusNoteId) === note.id
        }
        isAdoptionTargetHovered={adoptionHoverNoteId === note.id}
        isVoteTarget={voteTargetNoteId === note.id}
        // 当たり判定が消えると leave / blur が届かないので、押せる間だけに絞る。
        decideHint={
          isAdoptTarget && decideHint?.noteId === note.id
            ? decideHint.kind
            : null
        }
        disabled={isDisconnected}
        onSelect={handler(
          "onSelect",
          (
            id: string,
            options?: { shiftKey?: boolean; bringToFront?: boolean },
          ) => {
            // 付箋を押して選んだら、届いた付箋を後から選び直さない（押した付箋を奪わない）。
            branchDrafts.forgetSelection();
            if (writingCollapsed && id) setPreviewNoteId(id);
            else if (phoneAddModeOn && id)
              onSelect(id, { ...options, shiftKey: true });
            else onSelect(id, options);
          },
        )}
        onDragStart={handler("onDragStart", onNoteDragStart)}
        onContentChange={handler("onContentChange", onNoteContentChange)}
        draftValue={draftValue?.(note.id)}
        onDraftChange={handler("onDraftChange", onDraftChange)}
        onDraftCompositionStart={handler(
          "onDraftCompositionStart",
          onDraftCompositionStart,
        )}
        onDraftCompositionEnd={handler(
          "onDraftCompositionEnd",
          onDraftCompositionEnd,
        )}
        onDelete={handler("onDelete", handleNoteDelete)}
        onExclude={handler("onExclude", onNoteExclude)}
        onRestore={handler("onRestore", onNoteRestore)}
        onCandidateActionDismiss={handler(
          "onCandidateActionDismiss",
          dismissCandidateAction,
        )}
        vote={{
          phase: dotVotePhaseOf(phase),
          displayMode: noteVoteDisplayMode(note),
          selectedKind: selectedVoteKind,
          voteRemaining,
          canVote:
            !boardInteractionBlocked && permissions.canVote && !note.excluded,
          pendingOperations: pendingVoteOperations,
          // 通常のポインター投票は RoomBoardView がパレットからのドロップ座標を
          // 受けて送る。キーボードは指す位置が無いので、本文の下の余白に、
          // 貼られたシールを避けて置く。
          onVote: handler(
            `${note.id}:onVote`,
            (noteId: string, kind: DotVoteKind, noteHeightPx: number) => {
              const { x, y } = keyboardVoteStickerPosition(
                note.dotVoteStickers,
                noteHeightPx,
              );
              onNoteVote(noteId, kind, x, y);
            },
          ),
          onVoteRemove: handler("onVoteRemove", onNoteVoteRemove),
          onStickerRemove: handler("onStickerRemove", onNoteVoteStickerRemove),
          onStickerDragStart: handler(
            "onStickerDragStart",
            onNoteVoteStickerDragStart,
          ),
        }}
        className="relative pointer-events-auto"
        style={
          displayScale === 1
            ? {}
            : {
                transform:
                  displayScale === "responsive-map"
                    ? "scale(var(--idea-map-note-scale, 1))"
                    : `scale(${displayScale})`,
                transformOrigin:
                  displayScale === "responsive-map"
                    ? "bottom left"
                    : "top left",
              }
        }
      />
    );
  }

  const showsBoardMap = boardMap != null && !isPhoneBoard;
  const boardActions = boardImages?.actions;
  // 「AI に頼む」欄。選んだ物の場所によらず、下の書く欄と同じ所に出す。
  const askActions =
    phase.kind === "free" &&
    !isIdeaValueFeasibilityMapVisible &&
    !penActive &&
    boardActions?.placement === "ask" &&
    boardActions.boxes.length > 0
      ? boardActions
      : null;
  useAskReveal({
    ask: askActions,
    paused: marquee !== null,
    boardRef: boardScrollerRef,
    getCamera: () => (liveCamera ? liveCamera.get() : camera),
    onRevealBounds,
  });
  // 追加で書くステップは道具の列を持たない（書く欄が主）。コメントの道具も出さない。
  const showCommentTool =
    noteComments?.onToolToggle !== undefined && !isAdditionalWritingStep;
  const canvasZoomControls = (
    <LiveCameraView live={liveCamera} fallback={camera}>
      {(live) => (
        <BoardZoomControls
          reactionControls={reactionControls}
          moveHistory={isPhoneBoard ? undefined : moveHistory}
          showNavigationControls={!isPhoneBoard}
          showZoomBar={!showsBoardMap && !searchOpen}
          onSearchOpen={
            noteSearch
              ? stableHandlers("onNoteSearchOpen", () =>
                  noteSearch.onOpenChange(true),
                )
              : undefined
          }
          compactTools={
            isPhoneBoard && (phase.kind === "free" || showCommentTool)
          }
          showCommentTool={showCommentTool}
          commentToolActive={commentToolActive}
          onCommentToolToggle={noteComments?.onToolToggle}
          interactionTool={interactionTool}
          onToolChange={isAdditionalWritingStep ? undefined : onToolChange}
          showPenTool={penAvailable}
          penKind={penKind}
          penColor={penColor}
          showShapeTools={shapesAvailable}
          shapeKind={shapeTool.kind}
          showVoteTool={phase.kind === "free" && onFreeVoteToggle !== undefined}
          voteToolActive={freeVoting}
          onVoteToolToggle={onFreeVoteToggle}
          aiTool={phase.kind === "free" ? aiTool : undefined}
          imageTool={phase.kind === "free" ? boardImages?.tool : undefined}
          promptTool={phase.kind === "free" ? promptTool : undefined}
          moreTools={isFreeBoard ? moreTools : undefined}
          toolDisabled={toolDisabled}
          zoom={
            liveCamera
              ? displayZoom === undefined
                ? live.zoom
                : liveCamera.toDisplayZoom(live.zoom)
              : canvasZoom
          }
          onZoomOut={zoomOut}
          onResetZoom={resetZoom}
          onZoomIn={zoomIn}
          onFitToNotes={fitToNotes}
        />
      )}
    </LiveCameraView>
  );

  const noteSearchBar =
    searchOpen && noteSearch ? (
      <NoteSearchBar
        phone={isPhoneBoard}
        position={search.position}
        count={search.count}
        near={search.near}
        seeking={search.seeking}
        currentText={search.currentText}
        onSearch={search.search}
        onStep={search.step}
        onClose={() => {
          noteSearch.onOpenChange(false);
          // 閉じた後も、盤面のキー操作を続けて受ける。
          boardScrollerRef.current?.focus({ preventScroll: true });
        }}
        onKeyboardChange={search.refit}
      />
    ) : null;

  function renderPositionedNote(note: Note) {
    // 手元から人が置いた付箋は、場所が届く前から離した場所にそのまま出す。
    const placed = pendingPlacement?.id === note.id ? pendingPlacement : null;
    const position = placed
      ? { left: placed.x, top: placed.y }
      : isIdeaValueFeasibilityMapVisible
        ? getIdeaMapWorldNotePosition(
            { value: note.y, feasibility: note.x },
            getNoteHeight(note.content, note.fontSize),
            ideaMapWorldPlane,
          )
        : { left: note.x, top: note.y };
    const isAdoptTarget =
      !boardInteractionBlocked &&
      isAdoptMode &&
      !commentToolActive &&
      interactionTool === "select" &&
      !isDisconnected &&
      (isResultStep(phase) || phase.kind === "free") &&
      note.visibility === "shared" &&
      !note.excluded &&
      decision === null;
    // 除外のはんこ・決選投票の付箋選びは、決定のステップの共有の付箋に重ねる。
    const isResultSharedNote =
      isResultStep(phase) && note.visibility === "shared";
    const isExcludeTarget =
      excludeMode &&
      !commentToolActive &&
      isResultSharedNote &&
      !boardInteractionBlocked &&
      !isDisconnected &&
      interactionTool === "select" &&
      decision === null &&
      (note.excluded ? permissions.canRestoreNote : permissions.canExcludeNote);
    const isRunoffPickTarget =
      runoffPicks !== null && isResultSharedNote && !commentToolActive;
    const noteLabel = note.content || canvasMessages("noContent");
    const isRemoteDrag = !isDisconnected && peerDraggingNoteIds.has(note.id);
    const isTemporarilyFront =
      draggingNoteId === note.id ||
      isRemoteDrag ||
      voteTargetNoteId === note.id;
    // 自分が掴んでいる付箋（複数選択を含む）はポインターから遅らせない。
    // ほかの人が動かしている付箋は、もう毎コマつないだ位置で届く（useMovePreviewNotes）。
    const ownDragAnchorId = draggingNoteId ?? localDraggingNoteId;
    const isOwnMovingNote =
      ownDragAnchorId !== null &&
      (ownDragAnchorId === note.id ||
        (selectionIds.includes(ownDragAnchorId) &&
          selectionIds.includes(note.id)));
    // 手元から置いた付箋は、隠れていたアプリの場所から滑らせない。
    const positionTransition =
      isOwnMovingNote || placed || hiddenBoardNoteId === note.id
        ? ""
        : // 並べる部屋では、ほかの人が掴んだ付箋も子や線と同じく動きを付けずに動かす（根だけ遅れない）。
          autoLayout
          ? `${mapMoving ? styles.mapNote : ""}${enteringNoteIds.has(note.id) ? ` ${styles.mapNoteEnter}` : ""}`
          : peerMovingIds.has(note.id)
            ? ""
            : // フリーボードで寄せてグループにする・元に戻すときは、離れた所から滑らかに寄せる。
              phase.kind === "free" && !isRemoteDrag
              ? "transition-[left,top] duration-300 ease-out motion-reduce:transition-none"
              : "transition-[left,top] duration-100 ease-out motion-reduce:transition-none";

    const showGrowHandle =
      branchGrowAvailable &&
      !commentToolActive &&
      note.visibility === "shared" &&
      !isAdoptTarget &&
      !isExcludeTarget &&
      !isRunoffPickTarget &&
      branchDraft === null;
    // コメントは全員の板に出ている付箋にだけ付く。件数の印は 1 件以上で出し、開いている間は 0 件でも置き場を残す。
    const commentable =
      noteComments !== undefined && note.visibility === "shared";
    const commentCount = commentable ? (note.comments?.length ?? 0) : 0;
    const commentOpen = commentable && noteComments.openNoteId === note.id;
    const isSearchCurrent = search.currentId === note.id;
    const searchTone =
      searchLitNoteIds?.has(note.id) === false ? "opacity-25" : "";
    return (
      <Fragment key={note.id}>
        <div
          data-branch-host={showGrowHandle ? "" : undefined}
          // スマホ縦の長押しで、押した付箋を見分ける（案 B）。
          data-board-note-id={note.id}
          className={`isolate pointer-events-auto absolute ${positionTransition} ${searchTone} ${
            isSearchCurrent
              ? "outline-4 outline-offset-4 outline-state-focus outline-solid"
              : ""
          }`}
          data-search-current={isSearchCurrent || undefined}
          data-testid={
            isIdeaValueFeasibilityMapVisible
              ? `idea-value-feasibility-map-note-${note.id}`
              : `board-note-${note.id}`
          }
          onAnimationEnd={
            enteringNoteIds.has(note.id)
              ? (event) => {
                  if (event.target === event.currentTarget)
                    mountedNoteIdsRef.current?.add(note.id);
                }
              : undefined
          }
          data-map-x={isIdeaValueFeasibilityMapVisible ? note.x : undefined}
          data-map-y={isIdeaValueFeasibilityMapVisible ? note.y : undefined}
          style={{
            ...position,
            ...(autoLayout ? MIND_MAP_MOTION_STYLE : {}),
            zIndex: isTemporarilyFront
              ? TEMPORARY_FRONT_Z_INDEX
              : // 見ている当たりは、重なった付箋の下に隠さない。
                isSearchCurrent
                ? SEARCH_CURRENT_Z_INDEX
                : noteStackZIndex(note),
          }}
        >
          {renderNoteCard(note, undefined, 1, isAdoptTarget)}
          {showGrowHandle
            ? growSidesOf(note.id).map((side) => (
                <BranchGrowHandle
                  key={side}
                  side={side}
                  hasChildren={hasChildrenOn(note.id, side)}
                  visible={singleSelectedId === note.id}
                  onGrow={() => {
                    // ＋から線を引いてつないだ後の click では、書きかけを開かない。
                    if (linkDraggedRef.current) {
                      linkDraggedRef.current = false;
                      return;
                    }
                    branchDrafts.open("child", note.id, { side });
                  }}
                  onLinkPointerDown={(event) =>
                    startLinkDrag(note.id, event, side)
                  }
                />
              ))
            : null}
          {isExcludeTarget ? (
            <ExcludeStampTarget
              restore={note.excluded}
              label={stickyMessages(
                note.excluded ? "restoreActionFor" : "excludeActionFor",
                { content: noteLabel },
              )}
              stamp={stickyMessages(note.excluded ? "restore" : "exclude")}
              disabled={pendingCandidateNoteIds.includes(note.id)}
              onPress={() =>
                note.excluded ? onNoteRestore(note.id) : onNoteExclude(note.id)
              }
            />
          ) : null}
          {isRunoffPickTarget ? (
            <RunoffPickTarget
              picked={runoffPicks.picked.has(note.id)}
              label={noteLabel}
              disabled={runoffPicks.disabled}
              onToggle={() => runoffPicks.onToggle(note.id)}
            />
          ) : null}
          {commentable && commentToolActive ? (
            // コメントを書くモードの間の当たり判定。付箋の選択・移動・決定より前で受ける。
            <button
              type="button"
              data-comment-target="true"
              aria-label={canvasMessages("commentNoteLabel", {
                content: note.content || canvasMessages("noContent"),
              })}
              className="absolute inset-0 z-30 cursor-pointer rounded-[inherit] bg-transparent outline-none focus-visible:ring-3 focus-visible:ring-ring"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                noteComments.onOpen(note.id, true);
              }}
            />
          ) : null}
          {isAdoptTarget ? (
            <button
              type="button"
              data-adopt-target="true"
              aria-label={canvasMessages("adoptNoteLabel", {
                target: adoptionTargetLabel,
                content: note.content || canvasMessages("noContent"),
              })}
              className={`${ADOPTION_TARGET_CLASS_NAME} ${
                decideHint?.noteId === note.id && decideHint.kind === "pointer"
                  ? "cursor-none"
                  : "cursor-pointer"
              }`}
              onPointerEnter={(event) =>
                handleAdoptionPointerEnter(note.id, event)
              }
              onPointerLeave={() => handleAdoptionPointerLeave(note.id)}
              onFocus={(event) =>
                handleAdoptionFocus(note.id, event.currentTarget)
              }
              onBlur={() => handleAdoptionBlur(note.id)}
              onPointerDown={(event) => {
                if (event.button !== 0 || event.isPrimary === false) return;
                adoptionPointerTypeRef.current = event.pointerType;
                adoptionPressNoteIdRef.current = note.id;
                if (event.pointerType === "touch")
                  moveDecideCursor(note.id, event);
                suppressAdoptionClickRef.current = false;
                event.currentTarget.setPointerCapture?.(event.pointerId);
                adoptionDragRef.current = {
                  noteId: note.id,
                  pointerId: event.pointerId,
                  x: event.clientX,
                  y: event.clientY,
                  didDrag: false,
                };
              }}
              onPointerMove={(event) => {
                if (event.pointerType !== "touch")
                  moveDecideCursor(note.id, event);
                const drag = adoptionDragRef.current;
                if ((event.buttons & 1) === 0) {
                  adoptionDragRef.current = null;
                  return;
                }
                if (
                  !drag ||
                  drag.pointerId !== event.pointerId ||
                  drag.didDrag ||
                  Math.hypot(event.clientX - drag.x, event.clientY - drag.y) <
                    DRAG_THRESHOLD_PX
                )
                  return;
                drag.didDrag = true;
                event.currentTarget.releasePointerCapture?.(event.pointerId);
                // 押した位置を起点に渡し、しきい値を越えた最初の動きも付箋に乗せる。
                onNoteDragStart(note.id, event, {
                  clientX: drag.x,
                  clientY: drag.y,
                });
              }}
              onPointerUp={(event) => finishAdoptionPointer(event)}
              onPointerCancel={(event) => finishAdoptionPointer(event, true)}
              onClick={(event) => {
                // 指では pointerup の後にフォーカスが入るので、押した印は click で消す。
                adoptionPressNoteIdRef.current = null;
                if (suppressAdoptionClickRef.current && event.detail !== 0)
                  return;
                adoptionDragRef.current = null;
                // タブレットのタップは、1 回目ではんこを置いて示すだけにする。
                if (
                  event.detail !== 0 &&
                  adoptionPointerTypeRef.current === "touch" &&
                  !isPhoneBoard &&
                  touchArmedNoteId !== note.id
                ) {
                  setTouchArmedNoteId(note.id);
                  return;
                }
                // マウスで押したボタンにもフォーカスが入るブラウザがあるため、
                // キーボードで押したとき（detail が 0）だけ付箋へ戻す。
                if (
                  event.detail === 0 &&
                  event.currentTarget === document.activeElement
                )
                  adoptedFocusFrameRef.current =
                    event.currentTarget.parentElement;
                onAdoptNote(note.id);
              }}
            />
          ) : null}
        </div>
        {voteBadgePlacements.has(note.id) ? (
          // 票の札の置き場。付箋と同じ位置・動きで、どの付箋より前の層に置く。
          <div
            ref={voteBadgeHostRef(note.id)}
            data-testid={`board-vote-badge-${note.id}`}
            className={`pointer-events-none absolute ${positionTransition} ${searchTone}`}
            style={{
              ...position,
              ...(autoLayout ? MIND_MAP_MOTION_STYLE : {}),
              zIndex: isTemporarilyFront
                ? TEMPORARY_FRONT_Z_INDEX
                : VOTE_BADGE_LAYER_Z_INDEX,
            }}
          />
        ) : null}
        {commentable && (commentCount > 0 || commentOpen) ? (
          // コメントの件数の印と、開いた中身の置き場。票の札と同じく、付箋と同じ位置・動きで前の層に置く。
          <div
            data-testid={`board-note-comments-${note.id}`}
            className={`pointer-events-none absolute ${positionTransition} ${searchTone}`}
            style={{
              ...position,
              ...(autoLayout ? MIND_MAP_MOTION_STYLE : {}),
              zIndex: isTemporarilyFront
                ? TEMPORARY_FRONT_Z_INDEX
                : VOTE_BADGE_LAYER_Z_INDEX,
            }}
          >
            {commentCount > 0 ? (
              <span
                className="absolute"
                style={commentBadgeAnchor(
                  getNoteHeight(note.content, note.fontSize),
                  decision?.noteId === note.id
                    ? (decisionPlacement ?? null)
                    : null,
                )}
              >
                <NoteCommentBadge
                  count={commentCount}
                  open={commentOpen}
                  onOpen={() =>
                    commentOpen
                      ? noteComments.onClose()
                      : noteComments.onOpen(note.id, false)
                  }
                />
              </span>
            ) : null}
            {commentOpen && noteComments.inline ? (
              <NoteCommentPopover
                key={note.id}
                noteHeight={getNoteHeight(note.content, note.fontSize)}
                comments={note.comments ?? []}
                canWrite={noteComments.canWrite}
                autoFocus={noteComments.write && noteComments.canWrite}
                onAdd={(body) => noteComments.onAdd?.(note.id, body)}
                onDelete={noteComments.onDelete}
                onClose={noteComments.onClose}
              />
            ) : null}
          </div>
        ) : null}
      </Fragment>
    );
  }

  function renderIdeaMapDragGhost() {
    if (!dragGhost) return null;
    const ghostFontSize = ideaMapNoteBodyFontSize ?? dragGhost.note.fontSize;
    const ghostHeight = getNoteHeight(
      dragGhost.note.content,
      dragGhost.note.fontSize,
    );
    const ghostDisplayHeight = Math.min(
      IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT,
      ghostHeight,
    );
    const ghostLineHeight = Math.ceil(ghostFontSize * 1.5);
    // 影は票の欄を持たないので、上下の p-2 だけを除いた高さに収める。
    const ghostLines = Math.max(
      1,
      Math.floor((ghostDisplayHeight - 16) / ghostLineHeight),
    );
    const position = getIdeaMapWorldNotePosition(
      { value: dragGhost.y, feasibility: dragGhost.x },
      ghostHeight,
      ideaMapWorldPlane,
    );
    return (
      <StickyNote
        noteId={dragGhost.note.id}
        testId="idea-map-drag-ghost"
        isLifted
        color={dragGhost.note.color}
        height={ghostDisplayHeight}
        className="pointer-events-none absolute"
        style={{ ...position, zIndex: TEMPORARY_FRONT_Z_INDEX }}
      >
        <p
          className="min-h-0 overflow-hidden whitespace-pre-wrap break-words p-2"
          style={{
            color: NOTE_COLOR_STYLES[dragGhost.note.color].foregroundColor,
            fontSize: `${ghostFontSize}px`,
            lineHeight: `${ghostLineHeight}px`,
            // 置いた後の付箋と同じく、行の途中で切らずに「…」で省く。
            display: "-webkit-box",
            WebkitBoxOrient: "vertical",
            WebkitLineClamp: ghostLines,
          }}
        >
          {dragGhost.note.content || canvasMessages("notePlaceholder")}
        </p>
      </StickyNote>
    );
  }

  return (
    <div className="min-h-0 flex-1">
      <div
        className={`relative h-full min-h-80 ${isAdditionalWritingStep ? styles.additionalWritingCanvas : ""}`}
        data-testid="board-frame"
      >
        {showPresenterViewFrame && presenterFrameColor ? (
          // 視点を共有している間の外枠。外側の角は画面の端に合わせて四角くし、
          // 内側だけをパネルと同じ角丸にする（外側を丸めると四隅に後ろの白が見える）。
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[41] overflow-hidden"
            data-testid="presenter-view-frame"
          >
            <div
              className="absolute inset-[7px] rounded-lg"
              style={{ boxShadow: `0 0 0 16px ${presenterFrameColor}` }}
            />
          </div>
        ) : null}
        {isPersonalNoteEntryPhase ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-muted/20"
            data-testid="private-workspace-canvas-backdrop"
            ref={gridBackdropRef}
            style={gridStyle}
          />
        ) : null}
        {/* ヒントくんは、広い画面では左上に置く（#1680 案B）。左上に決定事項のカードがあるときはその右隣。
            狭い画面は現在地カードの隣・下。 */}
        <div
          data-testid="board-character-slot"
          data-private-writing-hint={isPersonalNoteEntryPhase || undefined}
          className="pointer-events-none fixed top-[calc(var(--board-location-bottom,4.25rem)+0.5rem)] left-3 z-[42] min-[640px]:max-[900px]:top-[var(--board-location-top,0.75rem)] min-[640px]:max-[900px]:left-[calc(var(--board-location-right,23.25rem)+0.75rem)] min-[900px]:top-3 min-[900px]:left-[var(--board-character-left,0.75rem)]"
        >
          {character}
        </div>
        <div
          className={`pointer-events-none absolute bottom-3 left-3 z-40 flex max-w-[calc(100%-1.5rem)] flex-col items-start gap-2 ${isAdditionalWritingStep ? styles.additionalWritingTools : ""}`}
          data-testid="board-tools-hud"
          data-board-fit-edge="bottom"
          data-yields-to-note-search=""
          hidden={
            isAdditionalWritingStep ||
            (isPersonalNoteEntryPhase && !writingCollapsed)
          }
        >
          <div
            data-testid="canvas-zoom-hud"
            className="flex max-w-full flex-wrap items-end gap-2"
          >
            {canvasZoomControls}
            {mapSizeControls ? (
              <div
                className="pointer-events-auto flex items-center gap-2"
                data-testid="idea-map-size-controls-hud"
              >
                {mapSizeControls}
              </div>
            ) : null}
            {!isPhoneBoard && search.canReturn ? (
              <NoteSearchReturnButton onClick={returnFromSearch} />
            ) : null}
            <span aria-live="polite" className="sr-only">
              {selectionIds.length > 0
                ? canvasMessages("selectedNotes", {
                    count: selectionIds.length,
                  })
                : ""}
            </span>
          </div>
          {!isPhoneBoard ? noteSearchBar : null}
        </div>
        {isPhoneBoard && noteSearchBar ? (
          // 使える広さを測るときに、下の占有（キーボードの高さを含む）に数える。
          <div
            // 押せる箱として数えられるのは中の欄だけにする（包みが押せると、中の欄が数えられない）。
            className="pointer-events-none contents"
            data-board-fit-edge="bottom"
          >
            {noteSearchBar}
            {/* 画面の下を検索の欄だけにする。書きかけと、高さから決まるほかの欄の場所を保つため、外さずに隠す。 */}
            <style>{"[data-yields-to-note-search]{visibility:hidden}"}</style>
          </div>
        ) : null}
        {isPhoneBoard && noteSearch?.getPhoneArea && !searchOpen ? (
          <PhoneNoteSearchControls
            camera={camera}
            getArea={noteSearch.getPhoneArea}
            onOpen={() => noteSearch.onOpenChange(true)}
            onReturn={search.canReturn ? returnFromSearch : undefined}
          />
        ) : null}
        {showsBoardMap ? (
          <div
            // 右の欄（PRD・画面の指示）を開いている間は、欄の左に寄せる。
            className="pointer-events-none absolute right-3 bottom-3 z-40 min-[1100px]:[body:has([data-board-side-panel])_&]:right-[29rem]"
            data-testid="board-map-hud"
            data-board-fit-edge="right"
          >
            {boardMap}
          </div>
        ) : null}
        <div
          className="absolute inset-0"
          hidden={
            isPersonalNoteEntryPhase &&
            !isInitialPersonalEntryPhase &&
            !isAdditionalWritingStep
          }
        >
          <div
            ref={boardScrollerRef}
            // マップより長い付箋も読む。マップ平面の外へ出た本文はカメラ側で視野を切る。
            // 指の操作は盤面が受け持つ（1本でパン、2本で拡大縮小）。ブラウザにページ全体を拡大させない。
            className={`personal-canvas-scroller relative h-full touch-none outline-none ${isInitialPersonalEntryPhase ? "overflow-clip bg-transparent" : "overflow-clip bg-muted/20"} [container-type:size] [&_[data-coordinate-range='0-100']]:overflow-visible ${
              isAdoptMode
                ? "cursor-crosshair"
                : selectedVoteKind !== null
                  ? "cursor-none"
                  : isPanning
                    ? "cursor-grabbing"
                    : interactionTool === "hand" || writingCollapsed
                      ? "cursor-grab"
                      : "cursor-default"
            }`}
            data-testid="board-scroller"
            inert={
              (isInitialPersonalEntryPhase || isAdditionalWritingStep) &&
              !writingCollapsed
            }
            data-interaction-tool={interactionTool}
            tabIndex={-1}
            role="application"
            aria-label={canvasMessages("canvasAriaLabel")}
            aria-description={
              isAdditionalWritingStep
                ? canvasMessages("additionalWritingAriaDescription")
                : isIdeaMapWorkspaceStep
                  ? canvasMessages("mapWorkspaceAriaDescription")
                  : canvasMessages("navigationAriaDescription")
            }
            data-selection-count={selectionIds.length}
            data-adopt-mode={isAdoptMode || undefined}
            style={{
              ...(isInitialPersonalEntryPhase
                ? { backgroundImage: "none" }
                : gridStyle),
              filter:
                (isInitialPersonalEntryPhase || isAdditionalWritingStep) &&
                !writingCollapsed
                  ? "blur(4px)"
                  : "none",
            }}
            onKeyDown={(event) => {
              // 範囲ドラッグで選んだ後はフォーカスが盤面に残る。付箋の上と同じく Delete・Backspace で消す。
              if (
                !canDeleteSelection ||
                (event.key !== "Delete" && event.key !== "Backspace") ||
                event.ctrlKey ||
                event.metaKey ||
                event.altKey ||
                event.repeat ||
                event.nativeEvent.isComposing ||
                (event.target !== event.currentTarget &&
                  (event.target as HTMLElement).dataset.canvasBackground !==
                    "true")
              )
                return;
              event.preventDefault();
              deleteSelection();
            }}
            onPointerDownCapture={handleViewportPointerDown}
            onPointerUp={(event) => {
              finishAdoptionPointer(event);
              const background = backgroundPointerRef.current;
              if (
                interactionTool === "select" &&
                selectedNoteIds === undefined &&
                background &&
                !background.moved &&
                (event.target === event.currentTarget ||
                  (event.target as HTMLElement).dataset.canvasBackground ===
                    "true")
              )
                onSelect(null);
              backgroundPointerRef.current = null;
              onCanvasPointerEnd(event);
            }}
            onPointerMove={handleViewportPointerMove}
            onPointerCancel={(event) => {
              finishAdoptionPointer(event, true);
              backgroundPointerRef.current = null;
              onCanvasPointerEnd(event);
            }}
            onLostPointerCapture={(event) => {
              onCanvasPointerEnd(event);
              onNotePointerCaptureLost?.(event);
            }}
            onPointerLeave={onPresencePointerLeave}
            onDoubleClick={(event) => {
              // 選択のまま何もない所をダブルクリックすると、その場で文字を打てる。
              if (
                !shapesInteractive ||
                isDisconnected ||
                !(
                  event.target === event.currentTarget ||
                  (event.target as HTMLElement).dataset.canvasBackground ===
                    "true"
                )
              )
                return;
              const rect = event.currentTarget.getBoundingClientRect();
              const live = liveCamera ? liveCamera.get() : camera;
              startNewText({
                x: (event.clientX - rect.left - live.x) / live.zoom,
                y: (event.clientY - rect.top - live.y) / live.zoom,
              });
            }}
          >
            <button
              type="button"
              aria-label={canvasMessages("canvasBackgroundAriaLabel")}
              data-canvas-background="true"
              className="absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            />
            {marquee ? (
              <div
                data-testid="canvas-marquee"
                aria-hidden="true"
                className="pointer-events-none absolute z-30 border border-state-select bg-state-select/10"
                style={marquee}
              />
            ) : null}
            {/* ステップで進める本流では、付箋を選んでも操作の帯を出さない（ADR 0058）。 */}
            {phase.kind === "free" &&
            onDuplicateNotes &&
            onPlaceNotes &&
            !penActive &&
            !marquee &&
            // 掴んで動かしている間だけ隠す。付箋を選ぶと最前面へ送るが、その返事は待たずに出す。
            localDraggingNoteId === null &&
            selectedSharedNotes.length > 0 ? (
              // 選んだ付箋のいちばん上の左端のすぐ上に出す。上に入りきらなければ下に出す。拡大しても大きさは変えない。
              <LiveCameraView live={liveCamera} fallback={camera}>
                {(liveCameraValue) => {
                  const anchor = selectionActionsAnchor(
                    selectedNoteBoxes,
                    liveCameraValue,
                    selectionActionsSize &&
                      selectionActionsSize.width > 0 &&
                      selectionActionsSize.height > 0
                      ? {
                          others: otherNoteBoxes,
                          size: selectionActionsSize,
                          availableWidth: selectionActionsSize.availableWidth,
                          availableHeight: selectionActionsSize.availableHeight,
                        }
                      : undefined,
                  );
                  return (
                    // 左右の端から 8px 内側に置き、狭い画面では左の空きが縮んで操作の列が画面からはみ出さない。
                    <div
                      ref={setSelectionActionsWrapper}
                      className="pointer-events-none absolute inset-x-2 z-30 flex"
                      data-placement={anchor.placement}
                      style={{
                        top: anchor.top,
                        transform:
                          anchor.placement === "above"
                            ? `translateY(calc(-100% - ${SELECTION_ACTIONS_OFFSET}px))`
                            : `translateY(${SELECTION_ACTIONS_OFFSET}px)`,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          flex: `0 1 ${Math.max(0, anchor.left - 8)}px`,
                        }}
                      />
                      <SelectionActions
                        count={selectedSharedNotes.length}
                        placement={anchor.placement}
                        disabled={isDisconnected}
                        addMode={phoneAddModeOn}
                        onToggleAddMode={
                          isPhoneBoard && phase.kind === "free"
                            ? () => setPhoneAddMode((on) => !on)
                            : undefined
                        }
                        onDelete={
                          canDeleteSelection ? deleteSelection : undefined
                        }
                        onDuplicate={() =>
                          onDuplicateNotes(
                            selectedSharedNotes.map((note) => note.id),
                          )
                        }
                        group={freeBoardGroup ?? undefined}
                        branch={
                          branchAvailable
                            ? {
                                actions: {
                                  ...branchActionsFor(
                                    selectedSharedNotes,
                                    branches,
                                  ),
                                  // 自動で並べる部屋では、並べ直す必要がない。
                                  ...(autoLayout ? { arrange: null } : {}),
                                },
                                onConnect: () => {
                                  const connect = branchActionsFor(
                                    selectedSharedNotes,
                                    branches,
                                  ).connect;
                                  if (!connect) return;
                                  onConnectBranch?.(
                                    connect.parentId,
                                    connect.childId,
                                  );
                                  onBranchToolUsed?.("connect");
                                },
                                onDisconnect: () => {
                                  const childId = selectedSharedNotes[0]?.id;
                                  if (!childId) return;
                                  pinAsRoots([childId]);
                                  onDisconnectBranch?.(childId);
                                  onBranchToolUsed?.("disconnect");
                                },
                                onArrange: () => {
                                  const rootId = selectedSharedNotes[0]?.id;
                                  if (!rootId) return;
                                  const shared = notes.filter(
                                    (note) => note.visibility === "shared",
                                  );
                                  // すでにその位置にある付箋は送らない。
                                  onPlaceNotes?.(
                                    arrangeBranch(
                                      rootId,
                                      shared,
                                      branches,
                                    ).filter(
                                      (next) =>
                                        !shared.some(
                                          (note) =>
                                            note.id === next.id &&
                                            note.x === next.x &&
                                            note.y === next.y,
                                        ),
                                    ),
                                  );
                                  onBranchToolUsed?.("arrange");
                                },
                              }
                            : undefined
                        }
                        onArrange={(arrangement) =>
                          // すでにその位置にある付箋は送らない。
                          onPlaceNotes(
                            arrangeNotes(
                              selectedSharedNotes,
                              arrangement,
                            ).filter(
                              (next) =>
                                !selectedSharedNotes.some(
                                  (note) =>
                                    note.id === next.id &&
                                    note.x === next.x &&
                                    note.y === next.y,
                                ),
                            ),
                          )
                        }
                      />
                    </div>
                  );
                }}
              </LiveCameraView>
            ) : null}
            {askActions &&
            // 範囲選択の途中と付箋を引きずっている間は隠す。
            !marquee &&
            localDraggingNoteId === null ? (
              <LiveCameraView live={liveCamera} fallback={camera}>
                {(liveCameraValue) => (
                  // AI に渡す物を紫の枠で光らせる（見た目だけ。読み上げは欄の札で伝える）。
                  <svg
                    aria-hidden="true"
                    data-testid="board-ask-glows"
                    className="pointer-events-none absolute inset-0 z-20 size-full overflow-visible"
                  >
                    {askActions.boxes.map((box, index) => {
                      // 回答で背が伸びるカードは、描いた高さで測る（板の座標）。
                      const height =
                        (box.pick &&
                          boardCanvasRef.current?.querySelector<HTMLElement>(
                            `[data-board-pick="${box.pick}"]`,
                          )?.offsetHeight) ||
                        box.height;
                      // 高さの無い枠（空いた区画の点から頼むとき）は、光らせる物が無いので描かない。
                      if (height <= 0) return null;
                      return (
                        <rect
                          // biome-ignore lint/suspicious/noArrayIndexKey: 選んだ物の並びは描くたびに同じ順で渡る。
                          key={index}
                          data-ask-glow=""
                          x={
                            liveCameraValue.x + box.x * liveCameraValue.zoom - 4
                          }
                          y={
                            liveCameraValue.y + box.y * liveCameraValue.zoom - 4
                          }
                          width={box.width * liveCameraValue.zoom + 8}
                          height={height * liveCameraValue.zoom + 8}
                          rx={10}
                          fill="none"
                          stroke="var(--color-ai)"
                          strokeWidth={2}
                          style={{
                            filter:
                              "drop-shadow(0 0 6px color-mix(in oklab, var(--color-ai) 45%, transparent))",
                          }}
                        />
                      );
                    })}
                  </svg>
                )}
              </LiveCameraView>
            ) : null}
            {shapesInteractive &&
            !isIdeaValueFeasibilityMapVisible &&
            !shapeDragging &&
            editingText === null &&
            selectedShapes.length > 0 ? (
              // 選んだ図形・文字のいちばん上の左端のすぐ上に出す。上に入りきらなければ下に出す（付箋の操作の列と同じ）。
              <LiveCameraView live={liveCamera} fallback={camera}>
                {(liveCameraValue) => {
                  const anchor = selectionActionsAnchor(
                    selectedShapes.map((shape) => shapeBounds(shape)),
                    liveCameraValue,
                    undefined,
                    isPhoneBoard
                      ? SHAPE_ACTIONS_PHONE_TOP_CLEARANCE
                      : undefined,
                  );
                  const texts = selectedShapes.filter(
                    (shape) => shape.kind === "text",
                  );
                  const boxes = selectedShapes.filter(isBoxShape);
                  return (
                    <div
                      className="pointer-events-none absolute inset-x-2 z-30 flex"
                      data-placement={anchor.placement}
                      data-testid="board-shape-actions-anchor"
                      style={{
                        top: anchor.top,
                        transform:
                          anchor.placement === "above"
                            ? `translateY(calc(-100% - ${SELECTION_ACTIONS_OFFSET}px))`
                            : `translateY(${SELECTION_ACTIONS_OFFSET}px)`,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          flex: `0 1 ${Math.max(0, anchor.left - 8)}px`,
                        }}
                      />
                      <BoardShapeActions
                        color={commonOf<BoardStrokeColor>(
                          selectedShapes.map((shape) => shape.color),
                        )}
                        opacity={commonOf<BoardShapeOpacity>(
                          selectedShapes.map((shape) => shape.opacity),
                        )}
                        textSize={
                          texts.length > 0
                            ? commonOf<BoardTextSize>(
                                texts.map((shape) => shape.size),
                              )
                            : undefined
                        }
                        fill={
                          boxes.length > 0
                            ? commonOf<BoardShapeFill>(
                                boxes.map((shape) => shape.fill),
                              )
                            : undefined
                        }
                        disabled={isDisconnected}
                        onColorChange={(color) =>
                          updateSelectedShapes((shape) => ({ ...shape, color }))
                        }
                        onOpacityChange={(opacity) =>
                          updateSelectedShapes((shape) => ({
                            ...shape,
                            opacity,
                          }))
                        }
                        onTextSizeChange={(size) =>
                          updateSelectedShapes((shape) =>
                            shape.kind === "text" ? { ...shape, size } : shape,
                          )
                        }
                        onFillChange={(fill) =>
                          updateSelectedShapes((shape) =>
                            isBoxShape(shape) ? { ...shape, fill } : shape,
                          )
                        }
                        onBringToFront={() =>
                          shapeBoard?.controller.bringToFront()
                        }
                        onSendToBack={() => shapeBoard?.controller.sendToBack()}
                        onDelete={() => shapeBoard?.controller.remove()}
                      />
                    </div>
                  );
                }}
              </LiveCameraView>
            ) : null}
            {phase.kind === "free" &&
            !isIdeaValueFeasibilityMapVisible &&
            !penActive &&
            boardImages?.actions &&
            boardImages.actions.placement !== "ask" &&
            boardImages.actions.boxes.length > 0 ? (
              // 選んだ画面のいちばん上の左端のすぐ上に出す。上に入りきらなければ下に出す（付箋の操作の列と同じ）。
              <LiveCameraView live={liveCamera} fallback={camera}>
                {(liveCameraValue) => {
                  const actions = boardImages.actions;
                  if (!actions) return null;
                  const anchor = selectionActionsAnchor(
                    actions.boxes,
                    liveCameraValue,
                    undefined,
                    actions.topClearance,
                  );
                  return (
                    <div
                      className="pointer-events-none absolute inset-x-2 z-30 flex"
                      data-placement={anchor.placement}
                      data-testid="board-image-actions-anchor"
                      style={{
                        top: anchor.top,
                        transform:
                          anchor.placement === "above"
                            ? `translateY(calc(-100% - ${SELECTION_ACTIONS_OFFSET}px))`
                            : `translateY(${SELECTION_ACTIONS_OFFSET}px)`,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          flex: `0 1 ${Math.max(0, anchor.left - 8)}px`,
                        }}
                      />
                      {actions.node}
                    </div>
                  );
                }}
              </LiveCameraView>
            ) : null}
            <div
              ref={boardCanvasRef}
              data-testid="board-canvas"
              data-canvas-background="true"
              className={
                isIdeaValueFeasibilityMapVisible
                  ? "absolute top-0 left-0 h-full w-full"
                  : "absolute top-0 left-0 min-h-full min-w-full"
              }
              style={{
                transform: cameraTransform(camera),
                transformOrigin: "0 0",
                willChange: "transform",
              }}
            >
              {isIdeaValueFeasibilityMapVisible ? (
                <IdeaValueFeasibilityMap
                  settings={ideaMapSettings}
                  planeRef={ideaMapPlaneRef}
                  sizeLevel={ideaMapSizeLevel}
                  cameraZoom={camera.zoom}
                  overlay={
                    <RemoteCursorsView
                      store={remoteCursorStore}
                      fallback={remoteCursors}
                    >
                      {(cursors) =>
                        cursors.length > 0 ? (
                          <LiveCameraView live={liveCamera} fallback={camera}>
                            {(liveCameraValue) =>
                              cursors.map((cursor) => (
                                <RemoteCursor
                                  key={cursor.userId}
                                  cursor={cursor}
                                  isIdle={cursor.isIdle}
                                  className="z-[2147483647]"
                                  style={{
                                    left: `${cursor.x}%`,
                                    bottom: `${cursor.y}%`,
                                    // 地図は盤面ごと拡大・縮小する。矢印と札は画面上で同じ大きさに保つ。
                                    transform: `scale(${1 / liveCameraValue.zoom})`,
                                  }}
                                />
                              ))
                            }
                          </LiveCameraView>
                        ) : null
                      }
                    </RemoteCursorsView>
                  }
                >
                  {orderedNotes.map(renderPositionedNote)}
                  {renderIdeaMapDragGhost()}
                </IdeaValueFeasibilityMap>
              ) : null}
              {isIdeaMapWorkspaceStep && !isPhoneBoard ? (
                <IdeaMapResizeFrame
                  sizeLevel={ideaMapSizeLevel}
                  cameraZoom={camera.zoom}
                  disabledReason={ideaMapResizeDisabledReason}
                  panTool={interactionTool === "hand"}
                  onResize={onIdeaMapResize}
                />
              ) : null}
              {renderGroups.map((rg) => {
                const handleUpdateName = (newName: string) => {
                  if (rg.isTemp && rg.representativeNoteId) {
                    const noteIds = rg.id.replace("temp-", "").split(",");
                    onGroupCreate?.(newName, noteIds);
                  } else if (rg.persistentGroupId) {
                    onGroupUpdateName?.(rg.persistentGroupId, newName);
                  }
                };

                return (
                  <NoteGroupCard
                    key={rg.id}
                    group={rg}
                    name={rg.name}
                    canGroupNote={
                      !boardInteractionBlocked && permissions.canGroupNote
                    }
                    locked={groupsLocked}
                    searchState={
                      searchHitIds === null
                        ? undefined
                        : search.currentId === rg.id
                          ? "current"
                          : searchHitIds.has(rg.id) ||
                              groups.some(
                                (group) =>
                                  group.id === rg.persistentGroupId &&
                                  group.noteIds.some((id) =>
                                    searchHitIds.has(id),
                                  ),
                              )
                            ? undefined
                            : "dimmed"
                    }
                    onUpdateName={handleUpdateName}
                  />
                );
              })}

              {phase.kind === "free" && continuation ? (
                <ContinuationCards
                  continuation={continuation}
                  noteStyle={noteStyle}
                  selected={continuationPick?.selected}
                  onSelect={continuationPick?.onSelect}
                />
              ) : null}
              {phase.kind === "free" &&
              !isIdeaValueFeasibilityMapVisible &&
              boardImages ? (
                // 画面のカードを押したら付箋の選びを外し、付箋と画面の操作の列を重ねない。
                <div
                  className="contents"
                  onPointerDownCapture={(event) => {
                    if (
                      (selectedNoteId !== null ||
                        selectedSharedNotes.length > 0) &&
                      event.target instanceof Element &&
                      event.target.closest("[data-board-image]")
                    )
                      onSelect(null);
                  }}
                >
                  {boardImages.layer}
                </div>
              ) : null}
              {phase.kind === "free" &&
              !isIdeaValueFeasibilityMapVisible &&
              shapeBoard ? (
                // 図形・文字を押したら付箋の選びを外し、付箋と図形の操作の列を重ねない。
                <div
                  className="contents"
                  onPointerDownCapture={(event) => {
                    if (
                      (selectedNoteId !== null ||
                        selectedSharedNotes.length > 0) &&
                      event.target instanceof Element &&
                      event.target.closest("[data-board-shape]")
                    )
                      onSelect(null);
                  }}
                >
                  <LiveCameraView live={liveCamera} fallback={camera}>
                    {(liveCameraValue) => (
                      <BoardShapeLayer
                        shapes={boardShapes}
                        selectedIds={shapeBoard.controller.selectedIds}
                        interactive={shapesInteractive}
                        disabled={isDisconnected}
                        zoom={liveCameraValue.zoom}
                        editing={editingText}
                        onSelect={shapeBoard.controller.select}
                        onClearSelection={shapeBoard.controller.clearSelection}
                        onUpdate={shapeBoard.controller.update}
                        onDelete={() => shapeBoard.controller.remove()}
                        onEditText={(shapeId) => {
                          const shape = boardShapes.find(
                            (item) => item.id === shapeId,
                          );
                          if (shape?.kind !== "text") return;
                          setEditingText({
                            id: shape.id,
                            x: shape.x,
                            y: shape.y,
                            size: shape.size,
                            color: shape.color,
                            text: shape.text,
                          });
                        }}
                        onCommitText={commitText}
                        onDraggingChange={setShapeDragging}
                      />
                    )}
                  </LiveCameraView>
                </div>
              ) : null}
              {branchAvailable && !isIdeaValueFeasibilityMapVisible ? (
                <BoardBranchLines
                  notes={
                    branchDraft
                      ? [
                          ...branchNotes,
                          ...pendingBranchNotes,
                          {
                            id: BRANCH_DRAFT_ID,
                            x: branchDraftAt?.x ?? branchDraft.x,
                            y: branchDraftAt?.y ?? branchDraft.y,
                            ...(noteStyle === "bubble"
                              ? bubbleNoteSize("", NOTE_DEFAULT_FONT_SIZE, {
                                  bottomSpace: 8,
                                })
                              : { width: NOTE_WIDTH, height: NOTE_HEIGHT }),
                          },
                        ]
                      : [...branchNotes, ...pendingBranchNotes]
                  }
                  branches={[
                    ...branches,
                    ...draftArrived,
                    ...draftPending.map((note) => ({
                      parentId: note.parentRef,
                      childId: note.id,
                    })),
                    ...(branchDraft
                      ? [
                          {
                            parentId: branchDraft.parentRef,
                            childId: BRANCH_DRAFT_ID,
                          },
                        ]
                      : []),
                  ]}
                  colorful={autoLayout}
                  left={autoLayout ? mapLeft : undefined}
                  animate={mapMoving}
                  entering={enteringNoteIds}
                  dimmed={
                    dropIntent?.kind === "connect"
                      ? dropIntent.childId
                      : undefined
                  }
                />
              ) : null}
              {!isIdeaValueFeasibilityMapVisible
                ? orderedNotes.map(renderPositionedNote)
                : null}
              {branchAvailable && !isIdeaValueFeasibilityMapVisible ? (
                <BoardBranchToggles
                  notes={branchNotes}
                  branches={branches}
                  collapsed={collapsedBranches}
                  onToggle={toggleBranchCollapse}
                  animate={mapMoving}
                  colorful={autoLayout}
                  left={autoLayout ? leftBranches : undefined}
                />
              ) : null}
              {branchAvailable && !isIdeaValueFeasibilityMapVisible ? (
                <MindMapDropPreview
                  bubble={noteStyle === "bubble"}
                  intent={linkIntent ?? dropIntent}
                  target={
                    linkIntent
                      ? linkTarget
                      : dropIntent?.kind === "connect"
                        ? (branchNotes.find(
                            (note) => note.id === dropIntent.parentId,
                          ) ?? null)
                        : null
                  }
                />
              ) : null}
              {!isIdeaValueFeasibilityMapVisible
                ? pendingBranchNotes.map((note) => (
                    // 確定して送り、まだ届いていない付箋。届くまで書きかけのあった場所に出しておく。
                    <div
                      key={note.id}
                      data-testid="branch-pending-note"
                      className={`pointer-events-none absolute ${mapMoving ? styles.mapNote : ""}`}
                      style={{
                        left: note.x,
                        top: note.y,
                        ...(autoLayout ? MIND_MAP_MOTION_STYLE : {}),
                      }}
                    >
                      <BranchPendingNote
                        color={branchDraftColor}
                        shape={noteStyle}
                        content={note.content}
                        width={note.width}
                        height={note.height}
                      />
                    </div>
                  ))
                : null}
              {branchDraft && !isIdeaValueFeasibilityMapVisible ? (
                <div
                  className={`pointer-events-auto absolute ${mapMoving ? styles.mapNote : ""}`}
                  style={{
                    left: branchDraftAt?.x ?? branchDraft.x,
                    top: branchDraftAt?.y ?? branchDraft.y,
                    ...(autoLayout ? MIND_MAP_MOTION_STYLE : {}),
                    zIndex: TEMPORARY_FRONT_Z_INDEX,
                  }}
                >
                  <BranchDraftNote
                    key={branchDraft.id}
                    color={branchDraftColor}
                    shape={noteStyle}
                    onConfirm={branchDrafts.confirm}
                    onCancel={branchDrafts.cancel}
                  />
                </div>
              ) : null}
              {isResultStep(phase) &&
              notes.length > 0 &&
              notes.every((note) => note.excluded) ? (
                <div
                  role="status"
                  className="absolute top-6 left-1/2 z-30 -translate-x-1/2 rounded-lg border bg-background/95 px-5 py-3 text-sm font-semibold shadow-tool"
                >
                  {canvasMessages("noCandidates")}
                </div>
              ) : null}
              {!isIdeaValueFeasibilityMapVisible && dragGhost ? (
                <StickyNote
                  noteId={dragGhost.note.id}
                  isLifted
                  color={dragGhost.note.color}
                  height={getNoteHeight(
                    dragGhost.note.content,
                    dragGhost.note.fontSize,
                  )}
                  className="pointer-events-none absolute"
                  style={{
                    left: dragGhost.x,
                    top: dragGhost.y,
                    zIndex: TEMPORARY_FRONT_Z_INDEX,
                  }}
                >
                  <p
                    className="min-h-0 flex-1 overflow-hidden p-2"
                    style={{
                      color:
                        NOTE_COLOR_STYLES[dragGhost.note.color].foregroundColor,
                      fontSize: `${dragGhost.note.fontSize}px`,
                      lineHeight: `${Math.ceil(dragGhost.note.fontSize * 1.5)}px`,
                    }}
                  >
                    {dragGhost.note.content ||
                      canvasMessages("notePlaceholder")}
                  </p>
                </StickyNote>
              ) : null}
              {phase.kind === "free" ? (
                <BoardStrokes strokes={strokes} />
              ) : null}
            </div>
            {/* 盤面と一緒に動かさず、上のステップの帯にも隠れない中央に出す。 */}
            {isResultStep(phase) && notes.length === 0 ? (
              <div
                role="status"
                className="pointer-events-none absolute top-1/2 left-1/2 z-30 w-max max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 text-balance rounded-lg border bg-background/95 px-5 py-3 text-center text-sm font-semibold shadow-tool"
              >
                {canvasMessages(emptyDecisionMessageKey(emptyDecisionActions))}
              </div>
            ) : null}
            {penActive ? (
              <LiveCameraView live={liveCamera} fallback={camera}>
                {(liveCameraValue) => (
                  <PenSurface
                    disabled={isDisconnected}
                    camera={liveCameraValue}
                    erasing={pen.erasing}
                    kind={penKind}
                    color={penColor}
                    width={pen.width}
                    strokes={strokes}
                    shapes={boardShapes}
                    onCommit={(points) => {
                      if (!onAddStroke) return null;
                      const id = crypto.randomUUID();
                      onAddStroke({
                        id,
                        kind: penKind,
                        color: penColor,
                        width: pen.width,
                        points,
                      });
                      penHistory.recordDraw(id);
                      return id;
                    }}
                    onErase={(strokeIds, shapeIds) => {
                      if (strokeIds.length > 0) onEraseStrokes?.(strokeIds);
                      if (shapeIds.length > 0)
                        shapeBoard?.controller.erase(shapeIds);
                      penHistory.recordErase(strokeIds, shapeIds);
                    }}
                  />
                )}
              </LiveCameraView>
            ) : null}
            {shapeToolActive && shapeBoard ? (
              <LiveCameraView live={liveCamera} fallback={camera}>
                {(liveCameraValue) => (
                  <ShapeSurface
                    disabled={isDisconnected}
                    camera={liveCameraValue}
                    mode={interactionTool === "text" ? "text" : "shape"}
                    shapeKind={shapeTool.kind}
                    color={shapeTool.shapeColor}
                    fill={shapeTool.fill}
                    onPlaceShape={(placement) => {
                      const id = crypto.randomUUID();
                      const common = {
                        id,
                        color: shapeTool.shapeColor,
                        opacity: 100 as const,
                      };
                      shapeBoard.controller.add(
                        "x1" in placement
                          ? { ...common, ...placement }
                          : { ...common, ...placement, fill: shapeTool.fill },
                      );
                      // 置いたら選択に戻り、置いた物を続けてすぐ動かせるようにする。
                      onToolChange("select");
                    }}
                    onPlaceText={(point) => {
                      onToolChange("select");
                      startNewText(point);
                    }}
                  />
                )}
              </LiveCameraView>
            ) : null}
            {!isIdeaValueFeasibilityMapVisible ? (
              <RemoteCursorsView
                store={remoteCursorStore}
                fallback={remoteCursors}
              >
                {(cursors) =>
                  cursors.length > 0 ? (
                    <LiveCameraView live={liveCamera} fallback={camera}>
                      {(liveCameraValue) =>
                        cursors.map((cursor) => (
                          <RemoteCursor
                            key={cursor.userId}
                            cursor={{
                              ...cursor,
                              ...worldToScreen(cursor, liveCameraValue),
                            }}
                            isIdle={cursor.isIdle}
                          />
                        ))
                      }
                    </LiveCameraView>
                  ) : null
                }
              </RemoteCursorsView>
            ) : null}
          </div>
          {viewportOverlay}
        </div>
        {dragPreview && typeof document !== "undefined"
          ? createPortal(
              <StickyNote
                noteId={dragPreview.note.id}
                testId="private-note-drag-preview"
                isLifted
                color={dragPreview.note.color}
                className="pointer-events-none fixed z-[60] opacity-90"
                style={{
                  left: dragPreview.left,
                  top: dragPreview.top,
                  clipPath: dragPreview.clipPath,
                  width:
                    previewScale === undefined ? dragPreview.width : NOTE_WIDTH,
                  height: dragPreview.unscaledNoteHeight ?? dragPreview.height,
                  ...(previewScale === undefined
                    ? {}
                    : {
                        transform: `scale(${previewScale})`,
                        transformOrigin: "top left",
                      }),
                }}
              >
                <p
                  className={
                    dragPreview.boardZoom === undefined
                      ? `min-h-0 flex-1 overflow-hidden p-2 text-foreground ${dragPreview.noteDisplayScale === undefined ? "text-sm" : ""}`
                      : // 盤面の付箋の本文（NoteCard の textarea）と同じ余白・折り返しにする。
                        "min-h-0 flex-1 overflow-hidden whitespace-pre-wrap break-words px-2 pt-2 text-foreground"
                  }
                  style={
                    dragPreview.boardZoom !== undefined
                      ? {
                          fontSize: `${dragPreview.note.fontSize}px`,
                          lineHeight: `${Math.ceil(dragPreview.note.fontSize * 1.5)}px`,
                        }
                      : dragPreview.noteDisplayScale === undefined
                        ? undefined
                        : getMapDragPreviewTextStyle(
                            dragPreview.noteDisplayScale,
                            dragPreview.unscaledNoteHeight ??
                              dragPreview.height,
                          )
                  }
                >
                  {/* 編集を確定した直後に運ぶと、保存の応答前は下書きだけが新しい。 */}
                  {(draftValue?.(dragPreview.note.id) ??
                    dragPreview.note.content) ||
                    canvasMessages("notePlaceholder")}
                </p>
              </StickyNote>,
              document.body,
            )
          : null}
        {writingCollapsed &&
        previewNoteId &&
        notes.some((note) => note.id === previewNoteId) ? (
          <LiveCameraView live={liveCamera} fallback={camera}>
            {(liveCameraValue) => (
              <SharedNotePreview
                note={notes.find((note) => note.id === previewNoteId) as Note}
                anchor={
                  Array.from(
                    boardScrollerRef.current?.querySelectorAll<HTMLElement>(
                      "[data-testid='note-card']",
                    ) ?? [],
                  ).find(
                    (element) => element.dataset.noteId === previewNoteId,
                  ) ?? null
                }
                viewport={boardScrollerRef.current}
                panel={privateToolbarRef.current}
                layoutKey={`${liveCameraValue.x}:${liveCameraValue.y}:${liveCameraValue.zoom}`}
                onClose={() => setPreviewNoteId(null)}
              />
            )}
          </LiveCameraView>
        ) : null}
        {writingCollapsed && notes.length === 0 ? (
          <p
            role="status"
            className="pointer-events-none absolute inset-x-4 top-1/3 text-center text-base text-muted-foreground"
          >
            {canvasMessages("noSharedNotes")}
          </p>
        ) : null}
        {hiddenBoardNoteId ? (
          // 手元に置いている付箋は、板の上では見せない。
          // 付箋カードを描き直さないよう、見た目だけを外から消す。
          <style>{`[data-testid="board-note-${hiddenBoardNoteId}"]{visibility:hidden}`}</style>
        ) : null}
        {phase.kind === "free" ? (
          // フリーボードは書いたらすぐ板に出す。下の中央に書く欄を置く。スマホ縦では
          // 左下の拡大縮小の段の上に上げ、中くらいの幅では左下の道具の右に寄せる。
          // 書く欄は盤面の下を占めるので、付箋を見せる・合わせるときの下の余白に数える。
          <div
            ref={bottomHudRef}
            data-board-fit-edge="bottom"
            data-yields-to-note-search=""
            // 左下に検索の欄・「元の場所」が伸びている間は、その段の上へ逃がす。
            // 右下の地図があるときは、地図の左までに収める（右の欄の間は欄と地図の左）。
            className={`pointer-events-none absolute inset-x-0 bottom-4 z-20 flex flex-col items-center gap-2 px-4 max-[639px]:bottom-[4.75rem] min-[640px]:[body:has([data-testid=note-search-bar],[data-testid=note-search-return])_&]:bottom-[5.25rem] ${askActions && showsBoardMap ? "min-[640px]:max-[1099px]:pl-[5.5rem]" : "min-[640px]:max-[1179px]:pl-[304px]"} ${askActions ? "min-[1100px]:[body:has([data-board-side-panel])_&]:pl-[5.5rem]" : "min-[1100px]:[body:has([data-board-side-panel])_&]:pl-[304px]"} ${showsBoardMap ? "min-[640px]:pr-[16rem] min-[1100px]:[body:has([data-board-side-panel])_&]:pr-[45rem]" : "min-[1100px]:[body:has([data-board-side-panel])_&]:pr-[29rem]"}`}
          >
            {freeFollowControl}
            {shapeToolActive ? (
              interactionTool === "text" ? (
                <ShapeToolOptions
                  mode="text"
                  textSize={shapeTool.textSize}
                  color={shapeTool.textColor}
                  disabled={isDisconnected}
                  onTextSizeChange={shapeTool.pickTextSize}
                  onColorChange={shapeTool.pickTextColor}
                />
              ) : (
                <ShapeToolOptions
                  mode="shape"
                  shapeKind={shapeTool.kind}
                  fill={shapeTool.fill}
                  color={shapeTool.shapeColor}
                  disabled={isDisconnected}
                  onShapeKindChange={shapeTool.pickKind}
                  onFillChange={shapeTool.pickFill}
                  onColorChange={shapeTool.pickShapeColor}
                />
              )
            ) : penActive ? (
              <PenToolOptions
                kind={penKind}
                color={penColor}
                width={pen.width}
                erasing={pen.erasing}
                canUndo={penHistory.canUndo || latestOwnStroke !== null}
                disabled={isDisconnected}
                onKindChange={(kind) => pen.pickKind(kind, "click")}
                onColorChange={pen.pickColor}
                onWidthChange={pen.pickWidth}
                onErasingChange={(erasing) => pen.setErasing(erasing, "click")}
                onUndo={() => {
                  // この画面で描いた・消した操作を新しい順に戻す。入り直した後などで履歴が
                  // 無ければ、自分が最後に描いてまだ板にある線を消す。
                  if (penHistory.canUndo) {
                    pen.noteUndo();
                    penHistory.undo();
                    return;
                  }
                  if (!latestOwnStroke) return;
                  pen.noteUndo();
                  undoingStrokeIds.current.add(latestOwnStroke.id);
                  setUndoCount((count) => count + 1);
                  onEraseStrokes?.([latestOwnStroke.id]);
                }}
              />
            ) : freeVoting ? null : freeModeControl ? (
              freeModeControl
            ) : (
              <>
                {heldNote ? (
                  <FreeBoardHeldNote
                    key={heldNote.id}
                    ref={heldNoteRef}
                    noteId={heldNote.id}
                    content={heldNote.content}
                    color={heldNote.color}
                    shape={noteStyle}
                    paused={hold.paused}
                    disabled={isDisconnected}
                    onGrab={hold.pause}
                    onDrop={dropHeldNote}
                    onCancel={hold.resume}
                  />
                ) : null}
                {/* 書きかけの文を残すため、「AI に頼む」欄の間は隠すだけにして外さない。 */}
                <div className={askActions ? "hidden" : "contents"}>
                  <FreeBoardComposer
                    onAdd={(content) => onAddPrivateNote(content)}
                    disabled={!permissions.canCreateNote || isDisconnected}
                    pending={noteCreationPending}
                    receipt={noteCreationReceipt}
                    noteStyle={noteStyle}
                    draftKey={composerDraftKey}
                    ownNotes={ownNotes}
                  />
                </div>
              </>
            )}
            {askActions?.node}
          </div>
        ) : null}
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
              className={`${usesPrivateNotesSheet ? privateNotesSheetContainerClassName : privateNotesContainerClassName} ${isIdeaMapWorkspaceStep ? "min-[640px]:w-56" : ""} ${isPhaseStep(phase, 2, 1) && !isAdditionalWritingStep ? "max-[639px]:bottom-[calc(7rem+var(--board-pull-advance-space,0px))]" : ""}`}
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
                isPersonalNoteEntryPhase
                  ? "private-notes-workspace"
                  : "private-notes-dock"
              }
            >
              <PrivateNotesToolbar
                rollbackRevision={rollbackRevision}
                notes={privateNotes}
                exampleNotes={exampleNotes}
                writesQuestion={
                  isPersonalNoteEntryPhase &&
                  phase.kind === "step" &&
                  phase.phase === 2
                }
                workspaceAside={privateNotesWorkspaceAside}
                disabled={isDisconnected}
                canDeleteNote={
                  !privateNotesInteractionBlocked && permissions.canDeleteNote
                }
                canCreateNote={
                  !privateNotesInteractionBlocked &&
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
                canEditNote={
                  !privateNotesInteractionBlocked && permissions.canEditNote
                }
                canMoveNote={
                  !privateNotesInteractionBlocked &&
                  (isAdditionalWritingStep || permissions.canMoveNote)
                }
                sharingHint={privateNotesSharingHint}
                sharingHintEmphasized={
                  privateNotesSharingHint === publishBlockedHint
                }
                presentation={isPersonalNoteEntryPhase ? "workspace" : "dock"}
                workspaceCollapsible={isAdditionalWritingStep}
                workspaceExpanded={writingExpanded}
                onWorkspaceExpandedChange={setWritingExpanded}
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
                  isPersonalNoteEntryPhase
                    ? `pointer-events-auto h-full w-full rounded-xl border border-border bg-muted shadow-tool ${styles.personalWorkspace}`
                    : `pointer-events-auto max-h-full ${isIdeaMapWorkspaceStep ? "min-[640px]:w-56" : ""}`
                }
                toolbarRef={privateToolbarRef}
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
      </div>
    </div>
  );
}
