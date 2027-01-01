import type {
  GraphCardPosition,
  OutcomeItemPosition,
  PrdCard,
  RoomContinuation,
} from "@/contracts/canvas-continuation";
import type { WritingInterview } from "@/contracts/writing-interview";
// ルームの「ノート以外」の状態（メンバー一覧・進行状態・タイマー）に対する純粋関数群。
// ノート (notes) は notes-reducer.ts が担当し、責務を分離する。
//
// 設計:
// - members は参加順を維持する（snapshot.members / member_joined の双方が
//   同じ順序規約に従う前提）。同一 userId の重複は作らない。
// - phase はサーバーが真実を持つ。lobby がデフォルト。
// - timer は serverNow と受信時刻の差でクライアント時計を補正する。

import type { BoardBranch } from "@/contracts/board-branch";
import {
  type BoardFeatures,
  DEFAULT_BOARD_FEATURES,
} from "@/contracts/board-features";
import type { BoardImage } from "@/contracts/board-image";
import { type BoardMode, DEFAULT_BOARD_MODE } from "@/contracts/board-mode";
import { type BoardShape, sortBoardShapes } from "@/contracts/board-shape";
import type { BoardStroke } from "@/contracts/board-stroke";
import type { FlowSteps } from "@/contracts/flow-steps";
import {
  DEFAULT_IDEA_MAP_SETTINGS,
  type IdeaMapSettings,
} from "@/contracts/idea-map-settings";
import { DEFAULT_NOTE_STYLE, type NoteStyle } from "@/contracts/note-style";
import type { RoomPhase } from "@/contracts/phase";
import type {
  AdvanceNotice,
  AiSeat,
  PhaseProgress,
  Carryover as ProtocolCarryover,
  Decision as ProtocolDecision,
  ProtocolMember,
  ServerMessage,
  SharingState,
  TimerState,
} from "@/contracts/room-protocol";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import { DEFAULT_START_PHASE, type StartPhase } from "@/contracts/start-phase";
import type { StepMinutesMap } from "@/contracts/step-minutes";
import type { SizedPrdCard } from "./prd-card-size";

export type Member = ProtocolMember;
// 接続中の参加者と、その一覧の更新番号。完了の表明は廃止したので（ADR 0037）、
// サーバーが旧クライアント向けに残している完了のフィールドは取り込まない。
export type PhaseProgressState = Pick<
  PhaseProgress,
  "progressRevision" | "connectedUserIds"
>;

export const INITIAL_PHASE_PROGRESS: PhaseProgressState = {
  progressRevision: 0,
  connectedUserIds: [],
};

function toProgressState(progress: PhaseProgress): PhaseProgressState {
  return {
    progressRevision: progress.progressRevision,
    connectedUserIds: progress.connectedUserIds,
  };
}

export function applyPhaseProgressServerMessage(
  state: PhaseProgressState,
  message: ServerMessage,
): PhaseProgressState {
  if (message.type === "snapshot")
    return message.progress ? toProgressState(message.progress) : state;
  if (message.type === "phase:progress")
    return toProgressState(message.progress);
  return state;
}

// 次のステップへ進む前の予告。残り時間の真実は RoomDO にあり、ここでは配られた
// 終了時刻と、表示に使うサーバー時刻との差だけを持つ。
export type AdvanceNoticeClientState = {
  notice: AdvanceNotice | null;
  serverOffsetMs: number;
};

export const INITIAL_ADVANCE_NOTICE: AdvanceNoticeClientState = {
  notice: null,
  serverOffsetMs: 0,
};

export function applyAdvanceNoticeServerMessage(
  state: AdvanceNoticeClientState,
  message: ServerMessage,
  receivedAt: number,
): AdvanceNoticeClientState {
  if (message.type === "snapshot" || message.type === "phase:notice") {
    const notice =
      message.type === "snapshot"
        ? (message.advanceNotice ?? null)
        : message.notice;
    if (notice === null && state.notice === null) return state;
    return { notice, serverOffsetMs: message.serverNow - receivedAt };
  }
  // 進んだときは phase:updated、完了したときは outcome:published だけが配られる。どちらでも予告は終わり。
  if (
    (message.type === "phase:updated" ||
      message.type === "outcome:published") &&
    state.notice !== null
  )
    return { ...state, notice: null };
  return state;
}
// 待機室で変えたステップの時間。真実は RoomDO にあり、配られた形をそのまま持つ。
export function applyStepMinutesServerMessage(
  state: StepMinutesMap,
  message: ServerMessage,
): StepMinutesMap {
  if (message.type === "snapshot") return message.stepMinutes ?? {};
  if (message.type === "room:step-minutes-changed") return message.stepMinutes;
  return state;
}

// 開始待ちで変えた2軸マップの設定。真実は RoomDO にあり、配られた形をそのまま持つ。
export function applyIdeaMapSettingsServerMessage(
  state: IdeaMapSettings,
  message: ServerMessage,
): IdeaMapSettings {
  if (message.type === "snapshot")
    return message.ideaMapSettings ?? DEFAULT_IDEA_MAP_SETTINGS;
  if (message.type === "room:idea-map-settings-changed")
    return message.ideaMapSettings;
  return state;
}

// 開始待ちで外したステップ。真実は RoomDO にあり、配られた形をそのまま持つ。
export function applySkippedStepsServerMessage(
  state: SkippedSteps,
  message: ServerMessage,
): SkippedSteps {
  if (message.type === "snapshot") return message.skippedSteps ?? [];
  if (message.type === "room:skipped-steps-changed")
    return message.skippedSteps;
  return state;
}

// ルームのステップの並び（ADR 0045）。真実は RoomDO にあり、配られた形をそのまま持つ。
// 並びを配らない旧サーバーは null とし、画面は外したステップと始めるフェーズから描く。
export function applyFlowStepsServerMessage(
  state: FlowSteps | null,
  message: ServerMessage,
): FlowSteps | null {
  if (message.type === "snapshot") return message.flowSteps ?? null;
  if (message.type === "room:flow-steps-changed") return message.steps;
  return state;
}

// 進め方。真実は RoomDO にあり、欠落（旧サーバー）は流れに沿って進める。
export function applyBoardModeServerMessage(
  state: BoardMode,
  message: ServerMessage,
): BoardMode {
  if (message.type === "snapshot")
    return message.boardMode ?? DEFAULT_BOARD_MODE;
  if (message.type === "room:board-mode-changed") return message.boardMode;
  return state;
}

// 始めるフェーズ。真実は RoomDO にあり、欠落（旧サーバー）は課題から始める。
export function applyStartPhaseServerMessage(
  state: StartPhase,
  message: ServerMessage,
): StartPhase {
  if (message.type === "snapshot")
    return message.startPhase ?? DEFAULT_START_PHASE;
  if (message.type === "room:start-phase-changed") return message.startPhase;
  return state;
}

// 参加者がつないだ AI の席（ADR 0055）。席の ID だけで、名前も持ち主も持たない。欠落（旧サーバー）は席なし。
export function applyAiSeatsServerMessage(
  state: readonly AiSeat[],
  message: ServerMessage,
): readonly AiSeat[] {
  if (message.type === "snapshot") return message.aiSeats ?? [];
  if (message.type === "ai-seat:joined")
    return state.some(({ seatId }) => seatId === message.seat.seatId)
      ? state
      : [...state, message.seat];
  if (message.type === "ai-seat:left")
    return state.filter(({ seatId }) => seatId !== message.seatId);
  return state;
}

// 出たインタビュー（ADR 0056）。一度出たステップの分は置き換えない。
export function applyWritingInterviewServerMessage(
  state: readonly WritingInterview[],
  message: ServerMessage,
): readonly WritingInterview[] {
  if (message.type === "snapshot") return message.writingInterviews ?? [];
  if (message.type === "writing-interview:ready")
    return state.some(
      ({ phase, step }) =>
        phase === message.interview.phase && step === message.interview.step,
    )
      ? state
      : [...state, message.interview];
  return state;
}

// 盤面の付箋の形。欠落（旧サーバー）は付箋型。
export function applyNoteStyleServerMessage(
  state: NoteStyle,
  message: ServerMessage,
): NoteStyle {
  if (message.type === "snapshot")
    return message.noteStyle ?? DEFAULT_NOTE_STYLE;
  if (message.type === "room:note-style-changed") return message.noteStyle;
  return state;
}

// フリーボードで使う機能。欠落（旧サーバー）は既定のとおり使える。
export function applyBoardFeaturesServerMessage(
  state: BoardFeatures,
  message: ServerMessage,
): BoardFeatures {
  if (message.type === "snapshot")
    return message.boardFeatures ?? DEFAULT_BOARD_FEATURES;
  if (message.type === "room:board-features-changed") return message.features;
  return state;
}

// 成果から続けたルームの、引き継いだ札と元の成果。snapshot だけが運ぶ（ADR 0044）。
export function applyContinuationServerMessage(
  state: RoomContinuation | null,
  message: ServerMessage,
): RoomContinuation | null {
  if (message.type === "snapshot") return message.continuation ?? null;
  return state;
}

// 続きのキャンバスの PRD の札の位置と幅（ADR 0052・0068）。真実は RoomDO にある。
// 幅は札とは別の項目で届く。位置だけの知らせ（置いた・動かした）では、持っている幅を保つ。
export function applyPrdCardServerMessage(
  state: SizedPrdCard | null,
  message: ServerMessage,
): SizedPrdCard | null {
  if (message.type === "snapshot")
    return message.prdCard
      ? sizedPrdCard(message.prdCard, message.prdCardWidth)
      : null;
  if (message.type === "prd-card:updated")
    return sizedPrdCard(message.card, state?.width);
  if (message.type === "prd-card:resized")
    return sizedPrdCard(message.card, message.width);
  return state;
}

function sizedPrdCard(card: PrdCard, width: number | undefined): SizedPrdCard {
  return width === undefined ? card : { ...card, width };
}

// 続きのキャンバスの AI と PRD のカードの盤面の位置（ADR 0059）。真実は RoomDO にある。
export function applyGraphPositionsServerMessage(
  state: GraphCardPosition[],
  message: ServerMessage,
): GraphCardPosition[] {
  if (message.type === "snapshot") return message.graphPositions ?? [];
  if (message.type !== "graph-card:moved") return state;
  const { position } = message;
  return state.some((item) => item.cardId === position.cardId)
    ? state.map((item) => (item.cardId === position.cardId ? position : item))
    : [...state, position];
}

// 続きのキャンバスのまとめマップと次に試すことの札の盤面の位置。真実は RoomDO にある。
export function applyOutcomeItemPositionsServerMessage(
  state: OutcomeItemPosition[],
  message: ServerMessage,
): OutcomeItemPosition[] {
  if (message.type === "snapshot") return message.outcomeItemPositions ?? [];
  if (message.type !== "outcome-item:moved") return state;
  const { position } = message;
  return state.some((item) => item.item === position.item)
    ? state.map((item) => (item.item === position.item ? position : item))
    : [...state, position];
}

// フリーボードのペンの線。真実は RoomDO にあり、描いた人の画面も届いた線で描く。
export function applyBoardStrokeServerMessage(
  state: BoardStroke[],
  message: ServerMessage,
): BoardStroke[] {
  if (message.type === "snapshot") return message.strokes ?? [];
  if (message.type === "stroke:added")
    return state.some((stroke) => stroke.id === message.stroke.id)
      ? state
      : [...state, message.stroke];
  if (message.type === "stroke:deleted")
    return state.filter((stroke) => stroke.id !== message.strokeId);
  return state;
}

// フリーボードの図形・線・矢印・文字（ADR 0060）。真実は RoomDO にあり、置いた人の画面も届いた物で描く。
// 並びは重なり順（後ろから前へ）。板に無い物の書き換え（消した後に届いた書き換え）は足さない。
export function applyBoardShapeServerMessage(
  state: BoardShape[],
  message: ServerMessage,
): BoardShape[] {
  if (message.type === "snapshot") return sortBoardShapes(message.shapes ?? []);
  if (message.type === "shape:added")
    return state.some((shape) => shape.id === message.shape.id)
      ? state
      : sortBoardShapes([...state, message.shape]);
  if (message.type === "shape:updated") {
    const updated = new Map(message.shapes.map((shape) => [shape.id, shape]));
    return sortBoardShapes(
      state.map((shape) => updated.get(shape.id) ?? shape),
    );
  }
  if (message.type === "shape:deleted") {
    const deleted = new Set(message.shapeIds);
    return state.filter((shape) => !deleted.has(shape.id));
  }
  return state;
}

// フリーボードの画面のカード。真実は RoomDO にあり、置いた人の画面も届いた位置で描く（ADR 0046）。
export function applyBoardImageServerMessage(
  state: BoardImage[],
  message: ServerMessage,
): BoardImage[] {
  if (message.type === "snapshot") return message.images ?? [];
  if (message.type === "image:added") {
    if (state.some((image) => image.id === message.image.id)) return state;
    return [...state, message.image].sort((a, b) => a.seq - b.seq);
  }
  if (message.type === "image:placed") {
    const placed = new Map(
      message.placements.map((placement) => [placement.imageId, placement]),
    );
    return state.map((image) => {
      const placement = placed.get(image.id);
      if (!placement) return image;
      const { imageId: _, ...position } = placement;
      return { ...image, ...position };
    });
  }
  if (message.type === "image:deleted")
    return state.filter((image) => image.id !== message.imageId);
  return state;
}

// フリーボードの枝。真実は RoomDO にあり、引いた人の画面も届いた枝で描く。子は親を 1 つだけ持つ。
export function applyBoardBranchServerMessage(
  state: BoardBranch[],
  message: ServerMessage,
): BoardBranch[] {
  if (message.type === "snapshot") return message.branches ?? [];
  // 枝の並びがそのまま兄弟の順（上から）。足した枝は最後に足す。
  if (message.type === "branch:added")
    return [
      ...state.filter((branch) => branch.childId !== message.branch.childId),
      message.branch,
    ];
  if (message.type === "branch:reordered") {
    const moving = state.find((branch) => branch.childId === message.childId);
    if (!moving) return state;
    const rest = state.filter((branch) => branch !== moving);
    const index =
      message.beforeChildId === null
        ? -1
        : rest.findIndex((branch) => branch.childId === message.beforeChildId);
    return index < 0
      ? [...rest, moving]
      : [...rest.slice(0, index), moving, ...rest.slice(index)];
  }
  if (message.type === "branch:deleted")
    return state.filter((branch) => branch.childId !== message.childId);
  // 付箋が消えたら、その付箋につながる枝も描かない（RoomDO も同時に消す）。
  if (message.type === "note:deleted")
    return state.filter(
      (branch) =>
        branch.childId !== message.noteId && branch.parentId !== message.noteId,
    );
  return state;
}

// 根の左へ伸ばした枝の子。真実は RoomDO にあり、向きは branch:sided で届く（branch:added より先に届く）。
export function applyBoardBranchSideServerMessage(
  state: ReadonlySet<string>,
  message: ServerMessage,
): ReadonlySet<string> {
  if (message.type === "snapshot") return new Set(message.leftBranches ?? []);
  const forget = (childId: string) => {
    if (!state.has(childId)) return state;
    const next = new Set(state);
    next.delete(childId);
    return next;
  };
  if (message.type === "branch:sided")
    return message.side === "left"
      ? state.has(message.childId)
        ? state
        : new Set([...state, message.childId])
      : forget(message.childId);
  if (message.type === "branch:deleted") return forget(message.childId);
  if (message.type === "note:deleted") return forget(message.noteId);
  return state;
}

export type Decision = ProtocolDecision;
export type Carryover = ProtocolCarryover;

export type IdeaMapClientState = {
  sizeLevel: number;
  initialized: boolean;
  isDragging: boolean;
};

export const INITIAL_IDEA_MAP_STATE: IdeaMapClientState = {
  sizeLevel: 0,
  initialized: false,
  isDragging: false,
};

export function applyIdeaMapServerMessage(
  state: IdeaMapClientState,
  message: ServerMessage,
): IdeaMapClientState {
  if (message.type === "snapshot") {
    return {
      sizeLevel: message.ideaMapSizeLevel ?? 0,
      initialized: message.ideaMapSizeInitialized ?? false,
      isDragging: message.ideaMapDragging ?? false,
    };
  }
  if (message.type === "idea-map:state") {
    return {
      sizeLevel: message.sizeLevel,
      initialized: message.initialized,
      isDragging: message.isDragging,
    };
  }
  return state;
}

// snapshot / member_joined / member_left を受けて members state を更新する純粋関数。
// 進行状態メッセージは早期 return。
export function applyMemberServerMessage(
  members: Member[],
  message: ServerMessage,
): Member[] {
  switch (message.type) {
    case "snapshot": {
      return message.members.map((member) => ({ ...member }));
    }
    case "member:renamed":
    case "member:avatar-updated":
      return members.map((m) =>
        m.userId === message.member.userId ? message.member : m,
      );
    case "member_joined": {
      const exists = members.some((m) => m.userId === message.member.userId);
      if (exists) {
        // 同一ユーザーの再参加は name を最新化して反映。
        return members.map((m) =>
          m.userId === message.member.userId ? message.member : m,
        );
      }
      return [...members, message.member];
    }
    case "member_left": {
      // 退出者を members から取り除く。
      // サーバ側で broadcastToAllExcept により本人には届かないため、
      // ここで受け取る userId は常に「他人の退出」を意味する。
      return members.filter((m) => m.userId !== message.userId);
    }
    case "member_vote_status":
    case "phase:progress":
    case "phase:notice":
    case "note:inserted":
    case "note:updated":
    case "note:deleted":
    case "note:bulk-excluded":
    case "note:bulk-restored":
    case "note:content-saved":
    case "note:content-status-result":
    case "phase:save-requested":
    case "notes:moved":
    case "notes:move-preview":
    case "notes:move-ended":
    case "group:revision":
    case "note:share:result":
    case "note:move:result":
    case "note:drag:result":
    case "idea-map:state":
    case "phase:updated":
    case "sharing:updated":
    case "timer:updated":
    case "group:updated":
    case "group:deleted":
    case "decision:updated":
    case "outcome:published":
    case "cursor:updated":
    case "cursor:drag-ended":
    case "cursor:left":
    case "view:updated":
    case "presenter-follow:status":
    case "reaction:received":
    case "member:removed":
    case "room:renamed":
    case "room:entry-lock-changed":
    case "room:step-minutes-changed":
    case "room:idea-map-settings-changed":
    case "room:skipped-steps-changed":
    case "room:flow-steps-changed":
    case "room:board-mode-changed":
    case "room:start-phase-changed":
    case "room:board-features-changed":
    case "room:note-style-changed":
    case "stroke:added":
    case "stroke:deleted":
    case "shape:added":
    case "shape:updated":
    case "shape:deleted":
    case "image:added":
    case "image:placed":
    case "image:deleted":
    case "branch:added":
    case "branch:reordered":
    case "branch:sided":
    case "branch:deleted":
    case "room:recipe-consulted":
    case "stitch-prompt:examples-updated":
    case "outcome-break:updated":
    case "writing-interview:ready":
    case "free-presentation:updated":
    case "free-investment:mine":
    case "free-investment:result":
    case "prd-card:updated":
    case "prd-card:resized":
    case "graph-card:moved":
    case "outcome-item:moved":
    case "touch-screen:updated":
    case "touch-screen:writings":
    case "ai-requests:updated":
    case "card-requests:updated":
    case "outcome-graph:changed":
    case "group:auto:state":
    case "group:auto:proposal":
    case "note:search-near:result":
    case "word-swaps:result":
    case "ai-seat:joined":
    case "ai-seat:left":
    case "error":
      return members;
    default: {
      const _exhaustive: never = message;
      return _exhaustive;
    }
  }
}

// 受信済みの作者名を表示用に保持する。参加者一覧とは分け、退出や
// 再接続で消さず、サーバーから受け取った最新名だけで更新する。
export function applyAuthorNamesServerMessage(
  names: ReadonlyMap<string, string>,
  message: ServerMessage,
): ReadonlyMap<string, string> {
  const members =
    message.type === "snapshot"
      ? message.members
      : message.type === "member_joined" || message.type === "member:renamed"
        ? [message.member]
        : [];
  if (members.length === 0) return names;
  const next = new Map(names);
  for (const member of members) next.set(member.userId, member.name);
  return next;
}

// 投票完了状態は userId の集合だけをサーバーから畳み込む。投票先や票種別の
// 残数はこの state に存在しないため、投票中の秘匿境界を越えない。
export function applyVotingCompletionServerMessage(
  completedVoterIds: string[],
  message: ServerMessage,
): string[] {
  switch (message.type) {
    case "snapshot":
      return message.completedVoterIds;
    case "member_vote_status":
      return message.isComplete
        ? completedVoterIds.includes(message.userId)
          ? completedVoterIds
          : [...completedVoterIds, message.userId]
        : completedVoterIds.filter((userId) => userId !== message.userId);
    case "phase:updated":
      return [];
    case "member_left":
      return completedVoterIds.filter((userId) => userId !== message.userId);
    case "note:inserted":
    case "note:updated":
    case "note:deleted":
    case "note:bulk-excluded":
    case "note:bulk-restored":
    case "note:content-saved":
    case "note:content-status-result":
    case "phase:save-requested":
    case "notes:moved":
    case "notes:move-preview":
    case "notes:move-ended":
    case "group:revision":
    case "note:share:result":
    case "note:move:result":
    case "note:drag:result":
    case "idea-map:state":
    case "member_joined":
    case "group:updated":
    case "group:deleted":
    case "decision:updated":
    case "outcome:published":
    case "sharing:updated":
    case "timer:updated":
    case "cursor:updated":
    case "cursor:drag-ended":
    case "cursor:left":
    case "view:updated":
    case "presenter-follow:status":
    case "reaction:received":
    case "member:renamed":
    case "member:avatar-updated":
    case "member:removed":
    case "phase:progress":
    case "phase:notice":
    case "room:renamed":
    case "room:entry-lock-changed":
    case "room:step-minutes-changed":
    case "room:idea-map-settings-changed":
    case "room:skipped-steps-changed":
    case "room:flow-steps-changed":
    case "room:board-mode-changed":
    case "room:start-phase-changed":
    case "room:board-features-changed":
    case "room:note-style-changed":
    case "stroke:added":
    case "stroke:deleted":
    case "shape:added":
    case "shape:updated":
    case "shape:deleted":
    case "image:added":
    case "image:placed":
    case "image:deleted":
    case "branch:added":
    case "branch:reordered":
    case "branch:sided":
    case "branch:deleted":
    case "room:recipe-consulted":
    case "stitch-prompt:examples-updated":
    case "outcome-break:updated":
    case "writing-interview:ready":
    case "free-presentation:updated":
    case "free-investment:mine":
    case "free-investment:result":
    case "prd-card:updated":
    case "prd-card:resized":
    case "graph-card:moved":
    case "outcome-item:moved":
    case "touch-screen:updated":
    case "touch-screen:writings":
    case "ai-requests:updated":
    case "card-requests:updated":
    case "outcome-graph:changed":
    case "group:auto:state":
    case "group:auto:proposal":
    case "note:search-near:result":
    case "word-swaps:result":
    case "ai-seat:joined":
    case "ai-seat:left":
    case "error":
      return completedVoterIds;
    default: {
      const _exhaustive: never = message;
      return _exhaustive;
    }
  }
}

export type TimerClientState = {
  timer: TimerState;
  serverOffsetMs: number;
  // snapshot は現在状態の復元だけに使い、timer:updated だけをイベントとして数える。
  timerUpdateVersion: number;
};

export function applyTimerServerMessage(
  state: TimerClientState,
  message: ServerMessage,
  clientNow = Date.now(),
): TimerClientState {
  if (
    message.type !== "snapshot" &&
    message.type !== "timer:updated" &&
    message.type !== "sharing:updated"
  ) {
    return state;
  }
  return {
    timer: message.timer,
    serverOffsetMs: message.serverNow - clientNow,
    timerUpdateVersion:
      state.timerUpdateVersion + (message.type !== "snapshot" ? 1 : 0),
  };
}

// 決定状態はフェーズ単位のサーバー権威。snapshot で再接続を復元し、
// フェーズが進んだら前フェーズの決定を表示し続けないようクリアする。
export function applyDecisionServerMessage(
  decision: Decision | null,
  message: ServerMessage,
): Decision | null {
  switch (message.type) {
    case "decision:updated":
      return message.decision;
    case "snapshot":
      return message.decision;
    case "phase:updated":
      return message.decision ?? null;
    case "note:inserted":
    case "note:updated":
    case "note:deleted":
    case "note:bulk-excluded":
    case "note:bulk-restored":
    case "note:content-saved":
    case "note:content-status-result":
    case "phase:save-requested":
    case "notes:moved":
    case "notes:move-preview":
    case "notes:move-ended":
    case "group:revision":
    case "note:share:result":
    case "note:move:result":
    case "note:drag:result":
    case "idea-map:state":
    case "member_joined":
    case "member_left":
    case "member_vote_status":
    case "group:updated":
    case "group:deleted":
    case "sharing:updated":
    case "timer:updated":
    case "outcome:published":
    case "cursor:updated":
    case "cursor:drag-ended":
    case "cursor:left":
    case "view:updated":
    case "presenter-follow:status":
    case "reaction:received":
    case "member:renamed":
    case "member:avatar-updated":
    case "member:removed":
    case "phase:progress":
    case "phase:notice":
    case "room:renamed":
    case "room:entry-lock-changed":
    case "room:step-minutes-changed":
    case "room:idea-map-settings-changed":
    case "room:skipped-steps-changed":
    case "room:flow-steps-changed":
    case "room:board-mode-changed":
    case "room:start-phase-changed":
    case "room:board-features-changed":
    case "room:note-style-changed":
    case "stroke:added":
    case "stroke:deleted":
    case "shape:added":
    case "shape:updated":
    case "shape:deleted":
    case "image:added":
    case "image:placed":
    case "image:deleted":
    case "branch:added":
    case "branch:reordered":
    case "branch:sided":
    case "branch:deleted":
    case "room:recipe-consulted":
    case "stitch-prompt:examples-updated":
    case "outcome-break:updated":
    case "writing-interview:ready":
    case "free-presentation:updated":
    case "free-investment:mine":
    case "free-investment:result":
    case "prd-card:updated":
    case "prd-card:resized":
    case "graph-card:moved":
    case "outcome-item:moved":
    case "touch-screen:updated":
    case "touch-screen:writings":
    case "ai-requests:updated":
    case "card-requests:updated":
    case "outcome-graph:changed":
    case "group:auto:state":
    case "group:auto:proposal":
    case "note:search-near:result":
    case "word-swaps:result":
    case "ai-seat:joined":
    case "ai-seat:left":
    case "error":
      return decision;
    default: {
      const _exhaustive: never = message;
      return _exhaustive;
    }
  }
}

export function applyOutcomePublishedServerMessage(
  published: boolean,
  message: ServerMessage,
): boolean {
  if (message.type === "snapshot") return message.outcomePublished ?? false;
  if (message.type === "outcome:published") return true;
  if (message.type === "phase:updated") return false;
  return published;
}

// 持ち越し（前フェーズで確定した決定）はサーバー権威で、snapshot だけが
// 真実を運ぶ。decision と違い phase:updated ではクリアしない: フェーズ境界を
// 越える遷移ではサーバーが snapshot を再送するため、そこで置き換わる。
export function applyCarryoverServerMessage(
  carryovers: Carryover[],
  message: ServerMessage,
): Carryover[] {
  if (message.type === "snapshot") return message.carryovers;
  return carryovers;
}

// phase state を更新する純粋関数。phase 以外のメッセージは何もしない。
export function applyPhaseServerMessage(
  phase: RoomPhase,
  message: ServerMessage,
): RoomPhase {
  switch (message.type) {
    case "phase:updated": {
      // start_phase / phase:next の両方で配信される。
      return message.phase;
    }
    case "snapshot": {
      // 再接続時の復帰パス。切断中に進んだ phase もここで取り込む。
      return message.phase;
    }
    case "note:inserted":
    case "note:updated":
    case "note:deleted":
    case "note:bulk-excluded":
    case "note:bulk-restored":
    case "note:content-saved":
    case "note:content-status-result":
    case "phase:save-requested":
    case "notes:moved":
    case "notes:move-preview":
    case "notes:move-ended":
    case "group:revision":
    case "note:share:result":
    case "note:move:result":
    case "note:drag:result":
    case "idea-map:state":
    case "member_joined":
    case "member_left":
    case "member_vote_status":
    case "group:updated":
    case "group:deleted":
    case "sharing:updated":
    case "timer:updated":
    case "decision:updated":
    case "outcome:published":
    case "cursor:updated":
    case "cursor:drag-ended":
    case "cursor:left":
    case "view:updated":
    case "presenter-follow:status":
    case "reaction:received":
    case "member:renamed":
    case "member:avatar-updated":
    case "member:removed":
    case "phase:progress":
    case "phase:notice":
    case "room:renamed":
    case "room:entry-lock-changed":
    case "room:step-minutes-changed":
    case "room:idea-map-settings-changed":
    case "room:skipped-steps-changed":
    case "room:flow-steps-changed":
    case "room:board-mode-changed":
    case "room:start-phase-changed":
    case "room:board-features-changed":
    case "room:note-style-changed":
    case "stroke:added":
    case "stroke:deleted":
    case "shape:added":
    case "shape:updated":
    case "shape:deleted":
    case "image:added":
    case "image:placed":
    case "image:deleted":
    case "branch:added":
    case "branch:reordered":
    case "branch:sided":
    case "branch:deleted":
    case "room:recipe-consulted":
    case "stitch-prompt:examples-updated":
    case "outcome-break:updated":
    case "writing-interview:ready":
    case "free-presentation:updated":
    case "free-investment:mine":
    case "free-investment:result":
    case "prd-card:updated":
    case "prd-card:resized":
    case "graph-card:moved":
    case "outcome-item:moved":
    case "touch-screen:updated":
    case "touch-screen:writings":
    case "ai-requests:updated":
    case "card-requests:updated":
    case "outcome-graph:changed":
    case "group:auto:state":
    case "group:auto:proposal":
    case "note:search-near:result":
    case "word-swaps:result":
    case "ai-seat:joined":
    case "ai-seat:left":
    case "error":
      return phase;
    default: {
      const _exhaustive: never = message;
      return _exhaustive;
    }
  }
}

export function applySharingServerMessage(
  state: SharingState | null,
  message: ServerMessage,
): SharingState | null {
  if (message.type === "snapshot") return message.sharing ?? null;
  if (message.type === "sharing:updated") return message.sharing;
  if (message.type === "member:renamed" && state)
    return {
      ...state,
      order: state.order.map((m) =>
        m.userId === message.member.userId ? message.member : m,
      ),
    };
  return state;
}
