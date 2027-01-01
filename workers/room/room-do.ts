import type { AiRoomView, AiSeatResult } from "../../contracts/ai-participant";
import type { AiRequest } from "../../contracts/ai-requests";
import type { AppLocale } from "../../contracts/app-locale";
import { CONTINUATION_NAME_SUFFIX } from "../../contracts/canvas-continuation";
import { readDeploymentSettings } from "../../contracts/deployment-settings";
import type {
  FollowThroughResponse,
  FollowThroughUpdate,
} from "../../contracts/outcome-follow-through";
import type {
  GraphAction,
  GraphCard,
  GraphCardContext,
  GraphResponse,
} from "../../contracts/outcome-graph";
import type {
  AiOutcome,
  PrdAuthor,
  PrdResponse,
  PrdUpdate,
} from "../../contracts/outcome-prd";
import type { PrdCursorUser } from "../../contracts/outcome-prd-doc";
import type {
  ReflectionRequest,
  ReflectionResponse,
} from "../../contracts/outcome-reflection";
import type { PrdBoardMaterials } from "../../contracts/prd-board-materials";
import {
  type CreationIdentity,
  type CreationInspection,
  creationIssuedAt,
  ROOM_CREATION_FUTURE_MS,
  ROOM_CREATION_NAME_MAX,
  ROOM_CREATION_WINDOW_MS,
} from "../../contracts/room-creation";
import {
  PARTICIPATION_RESERVATION_MS,
  type ParticipationSource,
} from "../../contracts/room-participation";
import { SessionExpiresAtSchema } from "../../contracts/session";
import { meteredAi } from "../ai-usage";
import { namedDurableObject } from "../lib/durable-object-location";
import {
  AiRequestService,
  aiRequestHandlers,
  type TakenAiRequest,
} from "./ai-requests";
import {
  graphPositionHandlers,
  graphPositionsForSnapshot,
  outcomeItemPositionHandlers,
  outcomeItemPositionsForSnapshot,
} from "./continuation-board-positions";
import { entryLockHandlers, isEntryLocked } from "./entry-lock";
import { memberAvatarHandlers } from "./member-avatar-handlers";
import { applyAccountName, memberNameHandlers } from "./member-name";
import {
  FollowThroughConflict,
  OutcomeFollowThroughStorage,
} from "./outcome-follow-through";
import {
  type GraphActionResult,
  type GraphAnswerResult,
  OutcomeGraphStorage,
} from "./outcome-graph";
import { OutcomePrdStorage, type PrdUpdateResult } from "./outcome-prd";
import { OutcomePrdDoc, PRD_SOCKET_TAG } from "./outcome-prd-doc";
import {
  generateReflection,
  OutcomeReflectionStorage,
} from "./outcome-reflection";
import { readPrdBoardMaterials } from "./prd-board-materials";
import { prdCardForSnapshot, prdCardHandlers } from "./prd-card";
import {
  markDeletionRequested,
  sharedOutcomeDisplayId,
  syncRetentionFromEnv,
} from "./retention";
import { getRoomName, roomNameHandlers } from "./room-name";

// 1ルーム = 1 Durable Object の権威サーバー（façade）。
// エントリポイント（RPC / WebSocket）と横断ガード（phase ゲート）だけを持ち、
// ドメインロジックは workers/room/ の各モジュールに委譲する:
// - members.ts … メンバーシップ・表示色の真実
// - phase.ts   … 進行状態 (lobby / phase1-4) の真実と phase ゲート判定
// - timer.ts   … ルーム共有タイマーの真実（遷移は純粋関数）
// - notes.ts / note-handlers.ts … 付箋の確定状態の真実と操作
// - groups.ts  … グルーピングの真実と自動再編成
// - votes.ts   … ドット投票の集計・ポリシー
// - broadcast.ts … 配信。ノートは必ず visibleTo（workers/visibility.ts）を
//   通し（選択的送信）、メンバー参加・進行状態・タイマーのように参加者全員が
//   受け取る情報は broadcastToAll という別経路で送る
//
// D1 の rooms 行は「招待コード → ルーム解決」のためのディレクトリにすぎない。
// 同期transactionで状態遷移を原子的に決める。await後は別イベントが進み得るため、
// 外部I/O後の投影やackではidentity・現在状態を再照合する。
// ハイバネーションでインメモリ状態は消える（次のイベントで constructor が再実行
// される）ため、状態は毎回 SQL から導出し、各モジュールにキャッシュを持たせない。

import { DurableObject } from "cloudflare:workers";
import type {
  BoardImageDraft,
  BoardImageUploadResponse,
} from "../../contracts/board-image";
import type {
  CompletedBoardResponse,
  CompletedRoom,
  CompletedSceneKind,
  LeaveOutcomeAccess,
} from "../../contracts/completed-rooms";
import { isGroupingLockedStep } from "../../contracts/flow-steps";
import {
  isLobby,
  isSharingStep,
  isVotingStep,
  notePhaseOf,
  type RoomPhase,
} from "../../contracts/phase";
import {
  type ClientMessage,
  type DotVoteKind,
  type ProtocolMember,
  parseClientMessage,
  type ServerMessage,
  type TimerState,
  WS_CLOSE_AUTH_REQUIRED,
  WS_CLOSE_AUTH_REQUIRED_REASON,
  WS_CLOSE_LEFT_ROOM,
  WS_CLOSE_LEFT_ROOM_REASON,
  WS_CLOSE_REMOVED_FROM_ROOM_REASON,
  WS_CLOSE_ROOM_DISBANDED,
  WS_CLOSE_ROOM_DISBANDED_REASON,
} from "../../contracts/room-protocol";
import type {
  ProgressHistoryRecord,
  ProgressHistoryResponse,
  SharedOutcomeRecord,
  SharedOutcomeSnapshot,
} from "../../contracts/shared-outcomes";
import {
  type TouchPage,
  type TouchPart,
  toTouchWire,
} from "../../contracts/touch-screen";
import {
  LEGACY_ROOM_DO_MIGRATION_IDS,
  migrateRoomStorage,
  ROOM_DO_BASELINE,
  ROOM_DO_MIGRATIONS,
} from "../room-do-migrations";
import { filterVisible, projectNoteForViewer } from "../visibility";
import { adoptionFocusHandlers } from "./adoption-focus-handlers";
import { broadcastAdvanceNotice, getAdvanceNotice } from "./advance-notice";
import {
  detachAiSeat,
  forgetAiSeatOwner,
  isAiSeatUsable,
  joinAiSeat,
  listAiSeats,
  readAiRoom,
  voteAiNote,
  writeAiNote,
} from "./ai-seats";
import { syncRoomAlarm } from "./alarms";
import {
  AutoGroupingService,
  autoGroupingHandlers,
  generateAutoGrouping,
} from "./auto-grouping";
import {
  boardBranchHandlers,
  listBoardBranches,
  listLeftBranches,
} from "./board-branches";
import { boardFeatureHandlers } from "./board-features";
import { getBoardFeatures } from "./board-features-store";
import {
  addBoardImage,
  boardImageHandlers,
  listBoardImages,
  readBoardImage,
  readBoardImageBody,
} from "./board-images";
import { boardModeHandlers } from "./board-mode";
import { getBoardMode } from "./board-mode-store";
import { boardShapeHandlers, listBoardShapes } from "./board-shapes";
import { boardStrokeHandlers, listBoardStrokes } from "./board-strokes";
import { RoomBroadcaster, type SocketAttachment } from "./broadcast";
import {
  attachContinuation,
  type ContinuationClaim,
  type ContinuationSeed,
  claimContinuation,
  continuationExpiresAt,
  continuationRoomOf,
  isContinuationRoom,
  mayEnterContinuation,
  readContinuation,
  takeOverContinuation,
  writeContinuation,
} from "./canvas-continuation";
import type { CardRequestStore } from "./card-requests";
import {
  CompletedRoomStorage,
  fixCompletion,
  isRoomClosed,
  readCompletion,
} from "./completed-rooms";
import { decisionHandlers } from "./decision-handlers";
import { getCarryovers, getDecision, isDecisionLocked } from "./decisions";
import { demoNoteHandlers } from "./demo-notes";
import { demoRoomHandlers } from "./demo-room";
import { getDemoTheme, isDemoRoom, readDemoRoom } from "./demo-room-store";
import { flowStepsHandlers, getFlowSteps } from "./flow-steps";
import {
  broadcastInvestmentResult,
  forgetInvestmentPresenterName,
  forgetInvestor,
  getInvestmentResult,
  isInvestmentEligible,
  myInvestments,
} from "./free-investment";
import {
  appendFreePresentationMember,
  broadcastFreePresentation,
  currentFreePresenterId,
  departFreePresenter,
  freePresentationHandlers,
  getFreePresentation,
} from "./free-presentation";
import { groupArrangeHandlers } from "./group-arrange";
import { groupHandlers, listBoardGroups } from "./groups";
import type { HandlerCtx, MessageHandlers } from "./handler-context";
import { hostHandlers } from "./host-transfer";
import {
  broadcastIdeaMapState,
  buildIdeaMapServerState,
  ideaMapHandlers,
  isIdeaMapVisiblePhase,
} from "./idea-map";
import {
  getIdeaMapSettings,
  ideaMapSettingsHandlers,
} from "./idea-map-settings";
import { memberRemovalHandlers } from "./member-removal";
import {
  findMember,
  isMember,
  listMembers,
  removeMember,
  type UpsertMemberResult,
  upsertMember,
} from "./members";
import {
  expireMoveOperations,
  isReleasedBeforeStepAdvance,
  moveHandlers,
  moveRevisions,
  releaseConnectionMoves,
  syncMovePresence,
} from "./move-operations";
import {
  generateNearNotes,
  NearNoteSearchService,
  nearNoteSearchHandlers,
} from "./near-note-search";
import { noteCommentHandlers } from "./note-comments";
import { noteHandlers } from "./note-handlers";
import { noteStyleHandlers } from "./note-style";
import { getNoteStyle } from "./note-style-store";
import { noteUndeleteHandlers } from "./note-undelete";
import { broadcastNoteUpdated, findNote, listNotes } from "./notes";
import { outcomeBreakHandlers, outcomeBreakSeenFor } from "./outcome-break";
import { canPublishOutcome } from "./outcome-publish";
import {
  completeDueAdvanceNotice,
  completeExpiredPhaseTransition,
  getBoardMutationForbiddenMessage,
  getPendingPhaseTransition,
  getPhase,
  getPhaseRevision,
  isBoardMutation,
  isTimerExemptPersonalNoteMutation,
  phaseHandlers,
  reconcileAdvanceNotice,
  savePhase,
  startCompletionNotice,
  takeDueCompletionNotice,
} from "./phase";
import { getRollbackTarget, rollbackHandlers } from "./phase-rollback";
import { presenceHandlers } from "./presence";
import {
  broadcastProgress,
  bumpProgressRevision,
  getProgressState,
  syncProgressConnectedUsers,
} from "./progress";
import {
  isAdditionalWriting,
  ProgressHistoryStorage,
  recordProgressTransition,
} from "./progress-history";
import {
  generateRecipeConsult,
  RecipeConsultService,
  recipeConsultHandlers,
} from "./recipe-consult";
import { replyShareStatus } from "./share-operations";
import { SharedOutcomeStorage } from "./shared-outcome-storage";
import { captureSharedOutcome, readOutcomeState } from "./shared-outcomes";
import {
  broadcastSharing,
  passDepartedPresenter,
  releaseSharingGuideWait,
  sharingHandlers,
  startPendingSharingTurn,
} from "./sharing";
import { sharingReactionHandlers } from "./sharing-reactions";
import {
  appendSharingMember,
  completeSharingWithoutTurns,
  getSharingState,
  resetSharingForPhase,
} from "./sharing-state";
import { getSkippedSteps, skippedStepsHandlers } from "./skipped-steps";
import { startPhaseHandlers } from "./start-phase";
import { getStartPhase } from "./start-phase-store";
import { getStepMinutes, stepMinutesHandlers } from "./step-minutes";
import {
  generateStitchPromptExamples,
  StitchPromptService,
  stitchPromptHandlers,
} from "./stitch-prompt";
import { getTimerState, handleTimerAlarm, timerHandlers } from "./timer";
import { applyAiEdit } from "./touch-ai-edit";
import {
  createTouchScreen,
  readTouchScreen,
  saveTouchPages,
  touchScreenHandlers,
  touchScreensForSnapshot,
} from "./touch-screens";
import { listCompletedVoterIds } from "./votes";
import {
  generateWordSwaps,
  WordSwapService,
  wordSwapHandlers,
} from "./word-swaps";
import {
  generateWritingInterview,
  WritingInterviewService,
} from "./writing-interview";

// api-worker がセッション検証済みのユーザーIDを DO へ引き継ぐヘッダー。
// DO は外部から直接到達できないため、これは常に api-worker が設定する。
export const SESSION_EXPIRES_AT_HEADER = "X-Idea-Boost-Session-Expires-At";
export const USER_ID_HEADER = "X-Idea-Boost-User-Id";

// 旧api-workerとの入力互換用。ルーム認可には使用しない。
export const HOST_ID_HEADER = "X-Idea-Boost-Host-Id";

const clientMessageHandlers: MessageHandlers<ClientMessage["type"]> = {
  ...hostHandlers,
  ...memberRemovalHandlers,
  ...memberNameHandlers,
  ...memberAvatarHandlers,
  ...roomNameHandlers,
  ...entryLockHandlers,
  ...stepMinutesHandlers,
  ...ideaMapSettingsHandlers,
  ...skippedStepsHandlers,
  ...flowStepsHandlers,
  ...boardModeHandlers,
  ...startPhaseHandlers,
  ...boardFeatureHandlers,
  ...noteStyleHandlers,
  ...boardStrokeHandlers,
  ...boardShapeHandlers,
  ...noteCommentHandlers,
  ...boardImageHandlers,
  ...boardBranchHandlers,
  ...noteUndeleteHandlers,
  ...recipeConsultHandlers,
  ...stitchPromptHandlers,
  ...outcomeBreakHandlers,
  ...prdCardHandlers,
  ...graphPositionHandlers,
  ...outcomeItemPositionHandlers,
  ...touchScreenHandlers,
  ...aiRequestHandlers,
  ...freePresentationHandlers,
  ...adoptionFocusHandlers,
  ...noteHandlers,
  ...moveHandlers,
  "note:share:status": (ctx, message) => {
    if (!replyShareStatus(ctx, message.operationId))
      ctx.reply({
        type: "note:share:result",
        operationId: message.operationId,
        status: "unknown",
      });
  },
  ...decisionHandlers,
  ...groupHandlers,
  ...autoGroupingHandlers,
  ...nearNoteSearchHandlers,
  ...wordSwapHandlers,
  ...groupArrangeHandlers,
  ...demoNoteHandlers,
  ...demoRoomHandlers,
  ...ideaMapHandlers,
  ...phaseHandlers,
  ...rollbackHandlers,
  ...timerHandlers,
  ...sharingHandlers,
  ...presenceHandlers,
  ...sharingReactionHandlers,
};

function optimisticOperationIdOf(message: ClientMessage): string | undefined {
  switch (message.type) {
    case "host:transfer":
    case "member:remove":
    case "room:rename":
    case "room:entry-lock":
    case "room:step-minutes":
    case "room:idea-map-settings":
    case "room:skipped-steps":
    case "room:flow-steps":
    case "room:recipe-consult":
    case "stitch-prompt:examples":
    case "room:board-mode":
    case "room:start-phase":
    case "room:board-features":
    case "room:note-style":
    case "member:rename":
    case "member:cycle-avatar":
    case "note:create":
    case "note:duplicate":
    case "note:exclude":
    case "note:restore":
    case "note:bulk-exclude":
    case "note:bulk-restore":
    case "note:update-font-size":
    case "note:vote":
    case "note:vote-reset":
    case "note:vote-remove":
    case "note:vote-sticker:add":
    case "note:vote-sticker:move":
    case "note:vote-sticker:remove":
    case "note:move:inverse":
    case "note:move:start":
    case "note:move:preview":
    case "note:move:cancel":
    case "note:move:commit":
    case "note:publish":
    case "note:unpublish":
    case "note:share:status":
    case "note:move:status":
    case "note:update-content":
    case "group:auto:preview":
    case "group:auto:apply":
    case "group:arrange":
    case "touch-screen:edit":
      return message.operationId;
    // 付箋のコメントは楽観しないので操作の ID を付けない。上限などで断ったときは、帯（kind: "failure"）で本人に知らせる。
    default:
      return undefined;
  }
}

// 投票・2軸・決定を通った後の整理で受けない操作（handleClientMessage の前段）。
const GROUPING_LOCKED_MESSAGES: ReadonlySet<ClientMessage["type"]> = new Set([
  "group:create",
  "group:update-name",
  "group:delete",
  "group:auto:apply",
  "group:arrange",
  "note:move",
  "note:move:start",
  "note:move:preview",
  "note:move:commit",
  "note:drag:start",
  "note:drag:move",
  "note:drag:end",
]);

// ドラッグ中の途中位置・カーソル・発表者の視点は、毎秒数十件届き、位置も票も確定しない
// （途中位置が書くのは移動のロックの期限だけ）。これらにまでアカウントへの参加確認
// （別の Durable Object への往復）を 1 件ずつ待つと、往復が送る間隔より遅いとき接続ごとの列に
// 溜まり、見ている側で動きが大きく遅れて再生される。参加者であることはこの後で確かめ、
// 移動は開始と確定のときに参加確認を通す。確定する種類をこの集合に入れない。
const TRANSIENT_PRESENCE_MESSAGES: ReadonlySet<ClientMessage["type"]> = new Set(
  ["note:move:preview", "cursor:update", "view:update"],
);

const OUTCOME_PRESERVE_FAILED = {
  type: "error",
  code: "invalid-message",
  kind: "failure",
  message:
    "完了時点の内容を保全できませんでした。接続を確認してもう一度お試しください。",
} as const satisfies ServerMessage;

export class RoomDO extends DurableObject {
  private readonly reflection: OutcomeReflectionStorage;
  private readonly autoGrouping: AutoGroupingService;
  private readonly nearNoteSearch: NearNoteSearchService;
  private readonly wordSwaps: WordSwapService;
  private readonly recipeConsult: RecipeConsultService;
  private readonly stitchPrompt: StitchPromptService;
  private readonly writingInterviews: WritingInterviewService;
  private readonly aiRequests: AiRequestService;
  /** カード・依頼ごとの、崩れた画面を送り直させた回数。 */
  private readonly touchTries = new Map<string, number>();
  private readonly followThrough: OutcomeFollowThroughStorage;
  private readonly prd: OutcomePrdStorage;
  private readonly prdDoc: OutcomePrdDoc;
  private readonly graph: OutcomeGraphStorage;
  private readonly broadcaster: RoomBroadcaster;
  private readonly outcomes: SharedOutcomeStorage;
  private readonly history: ProgressHistoryStorage;
  private readonly completed: CompletedRoomStorage;
  // ディレクトリに公開済みの同一roomIdがある事実のみ。操作権は毎回AccountDOで確認する。
  private directoryRoomId?: string;
  // 外部I/Oで受信順が逆転しないよう接続ごとに処理を連ねる。
  // 未完了のイベントだけを保持し、共有状態・移動結果は従来どおりSQLが持つ。
  private readonly socketMessages = new WeakMap<WebSocket, Promise<void>>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // PRD の同時編集の接続は部屋の配信・在室に数えない。
    this.broadcaster = new RoomBroadcaster(
      { getWebSockets: () => this.roomSockets() },
      (socket) => {
        this.ctx.waitUntil(
          this.webSocketClose(
            socket,
            WS_CLOSE_AUTH_REQUIRED,
            WS_CLOSE_AUTH_REQUIRED_REASON,
            true,
          ),
        );
      },
    );
    const settings = readDeploymentSettings(env);
    this.history = new ProgressHistoryStorage(
      ctx,
      env.DB,
      (id, snapshot, expiresAt) =>
        this.writeProgressHistoryProjection(id, snapshot, expiresAt),
      settings.operatorOutcomeAccess,
    );
    this.outcomes = new SharedOutcomeStorage(
      ctx,
      env.DB,
      (snapshot) => this.writeSharedOutcomeProjection(snapshot),
      settings.operatorOutcomeAccess,
    );
    this.completed = new CompletedRoomStorage(ctx, env.DB, this.history);
    this.followThrough = new OutcomeFollowThroughStorage(ctx, this.completed);
    this.prd = new OutcomePrdStorage(ctx, this.completed);
    this.prdDoc = new OutcomePrdDoc(ctx, this.completed, this.prd, (userId) =>
      this.cursorIdentity(userId),
    );
    this.graph = new OutcomeGraphStorage(ctx, this.completed);
    // 声を送ってよいかを決めるため、使った量を数える（ADR 0076）。env.AI を直接呼ばない。
    const ai = () =>
      meteredAi(env.AI, env.DB, (promise) => this.ctx.waitUntil(promise));
    this.reflection = new OutcomeReflectionStorage(
      ctx,
      this.completed,
      (mode, input, locale) => {
        // API でも拒否する。RPC を直接呼ばれても AI へ本文を渡さない。
        if (!settings.aiFeatures)
          throw new Error("AI_FEATURES=disabled の環境では AI を使えません。");
        return generateReflection(ai(), mode, input, locale);
      },
    );
    this.autoGrouping = new AutoGroupingService({
      storage: ctx.storage,
      broadcaster: this.broadcaster,
      // AI_FEATURES=disabled の環境では付箋の本文を AI に渡さない。
      generate: settings.aiFeatures
        ? (request) => generateAutoGrouping(ai(), request)
        : null,
      waitUntil: (promise) => this.ctx.waitUntil(promise),
      onApplied: () =>
        this.ctx.waitUntil(this.preserveSharedOutcome().catch(() => {})),
    });
    this.nearNoteSearch = new NearNoteSearchService({
      sql: this.sql,
      // AI_FEATURES=disabled の環境では付箋の本文も探した言葉も AI に渡さない。
      generate: settings.aiFeatures
        ? (request) => generateNearNotes(ai(), request)
        : null,
      waitUntil: (promise) => this.ctx.waitUntil(promise),
    });
    this.wordSwaps = new WordSwapService({
      sql: this.sql,
      // AI_FEATURES=disabled の環境では課題の文を AI に渡さない。
      generate: settings.aiFeatures
        ? (sentence) => generateWordSwaps(ai(), sentence)
        : null,
      waitUntil: (promise) => this.ctx.waitUntil(promise),
    });
    this.recipeConsult = new RecipeConsultService({
      storage: ctx.storage,
      broadcaster: this.broadcaster,
      // AI_FEATURES=disabled の環境では場面の文を AI に渡さない。
      generate: settings.aiFeatures
        ? (request) => generateRecipeConsult(ai(), request)
        : null,
      waitUntil: (promise) => this.ctx.waitUntil(promise),
    });
    this.stitchPrompt = new StitchPromptService({
      storage: ctx.storage,
      broadcaster: this.broadcaster,
      // AI_FEATURES=disabled の環境では決めた内容を AI に渡さず、例の欄を出さない。
      generate: settings.aiFeatures
        ? (request) => generateStitchPromptExamples(ai(), request)
        : null,
      waitUntil: (promise) => this.ctx.waitUntil(promise),
    });
    this.writingInterviews = new WritingInterviewService({
      storage: ctx.storage,
      broadcaster: this.broadcaster,
      // AI_FEATURES=disabled の環境では付箋の文を AI に渡さず、インタビューを出さない。
      generate: settings.aiFeatures
        ? (request) => generateWritingInterview(ai(), request)
        : null,
      waitUntil: (promise) => this.ctx.waitUntil(promise),
    });
    this.aiRequests = new AiRequestService({
      storage: ctx.storage,
      broadcaster: this.broadcaster,
    });
    // スキーマは room-do-migrations/ の版管理で管理する。
    // マイグレーション完了までイベント配信を止め、移行中のストレージに
    // 古い・新しいスキーマ前提の操作が届かないようにする。
    this.ctx.blockConcurrencyWhile(async () => {
      migrateRoomStorage(
        this.ctx.storage,
        ROOM_DO_MIGRATIONS,
        LEGACY_ROOM_DO_MIGRATION_IDS,
        ROOM_DO_BASELINE,
      );
      // 環境の保存期間（OUTCOME_RETENTION_DAYS）を、期限の計算に使う表へ写す。
      syncRetentionFromEnv(this.sql, env);
      // 段階デプロイ前から生きる旧attachmentにも、最初の復帰時に有限leaseを与える。
      for (const socket of this.roomSockets()) {
        const attachment =
          socket.deserializeAttachment() as SocketAttachment | null;
        if (!attachment?.activeDrag) continue;
        const leaseUntil =
          attachment.activeDrag.leaseUntil ?? Date.now() + 15_000;
        socket.serializeAttachment({
          ...attachment,
          activeDrag: { ...attachment.activeDrag, leaseUntil },
        } satisfies SocketAttachment);
        this.sql.exec(
          "INSERT OR REPLACE INTO legacy_note_drag_leases(user_id,drag_id,lease_until) VALUES (?1,?2,?3)",
          attachment.userId,
          attachment.activeDrag.dragId,
          leaseUntil,
        );
      }
      this.syncIdleDeadline();
      if (
        this.sql.exec("SELECT 1 FROM room_idle_deadline LIMIT 1").toArray()
          .length > 0 ||
        this.sql.exec("SELECT 1 FROM legacy_note_drag_leases LIMIT 1").toArray()
          .length > 0
      )
        await syncRoomAlarm(this.ctx.storage, this.sql);
    });
  }

  private get sql(): SqlStorage {
    return this.ctx.storage.sql;
  }

  // ------------------------------------------------------------
  // RPC（api-worker からのみ呼ばれる）
  // ------------------------------------------------------------

  // 作成の前に起こすだけ。constructor がテーブルを作り終えるのを待つ。在籍者・作成の印は作らない。
  async prepareForCreation(): Promise<void> {}

  async upsertMember(
    userId: string,
    name: string | undefined,
  ): Promise<UpsertMemberResult> {
    if (!this.isJoinable()) return { ok: false, reason: "room-closed" };
    const result = upsertMember(this.sql, this.broadcaster, userId, name);
    const member = result.ok ? findMember(this.sql, userId) : null;
    if (member && appendSharingMember(this.sql, member)) {
      // 展示のデモは発表の番を作らない。途中で入った人がいても、次へ進めるままにする。
      if (isDemoRoom(this.sql) && isSharingStep(getPhase(this.sql)))
        completeSharingWithoutTurns(this.sql);
      broadcastSharing({ sql: this.sql, broadcaster: this.broadcaster });
    }
    if (member)
      appendFreePresentationMember(this.sql, this.broadcaster, member);
    return result;
  }

  syncAccountDisplayName(
    userId: string,
    name: string,
    revision: number,
  ): boolean {
    if (
      isRoomClosed(this.sql) ||
      this.isCompleted() ||
      (readOutcomeState(this.sql)?.expires_at ?? Infinity) <= Date.now()
    )
      return false;
    if (!isMember(this.sql, userId)) return false;
    const member = this.ctx.storage.transactionSync(() =>
      applyAccountName(this.sql, userId, name, revision),
    );
    if (member)
      this.broadcaster.broadcastToAll({
        type: "member:renamed",
        member,
        operationId: crypto.randomUUID(),
      });
    return true;
  }

  // 旧callerは初回初期化できない。既存markerの照合だけに縮退。
  async initializeNewRoom(
    hostId: string,
    _hostName: string | undefined,
    _identity?: { roomId: string; name?: string },
  ): Promise<void> {
    const marker = this.sql
      .exec<{ host_id: string }>(
        "SELECT host_id FROM room_creation_marker WHERE id=1",
      )
      .toArray()[0];
    if (
      !marker ||
      marker.host_id !== hostId ||
      isRoomClosed(this.sql) ||
      (readOutcomeState(this.sql)?.expires_at ?? Infinity) <= Date.now()
    )
      throw new Error("終了したルーム、または旧作成プロトコルです。");
  }
  async resumeRoomCreation(
    hostId: string,
    hostName: string | undefined,
    identity: { roomId: string; name?: string },
  ): Promise<"ready" | "closed"> {
    try {
      await this.initializeNewRoom(hostId, hostName, identity);
      return "ready";
    } catch {
      return "closed";
    }
  }

  private decideCreation(
    identity: CreationIdentity,
    closeOnly: boolean,
    hostName?: string,
    name?: string,
  ): CreationInspection {
    return this.ctx.storage.transactionSync(() => {
      const issued = creationIssuedAt(identity.requestId);
      if (
        issued !== null &&
        ((!identity.legacy &&
          identity.expiresAt !== issued + ROOM_CREATION_WINDOW_MS) ||
          (!identity.legacy && issued > Date.now() + ROOM_CREATION_FUTURE_MS))
      )
        throw new Error("作成期限が不正です。");
      const marker = this.sql
        .exec<{
          host_id: string;
          request_id: string | null;
          room_id: string | null;
          expires_at: number | null;
          closed: number;
        }>("SELECT * FROM room_creation_marker WHERE id=1")
        .toArray()[0];
      if (marker) {
        if (
          marker.host_id !== identity.creator ||
          (marker.request_id !== null &&
            (marker.request_id !== identity.requestId ||
              marker.room_id !== identity.roomId ||
              marker.expires_at !== identity.expiresAt))
        )
          throw new Error("作成identityが一致しません。");
        if (
          marker.closed === 1 ||
          isRoomClosed(this.sql) ||
          (readOutcomeState(this.sql)?.expires_at ?? Infinity) <= Date.now()
        )
          return "closed";
        // 旧markerは既存初期化の事実のみ引き継ぐ。状態は書き直さない。
        if (marker.request_id === null)
          this.sql.exec(
            "UPDATE room_creation_marker SET request_id=?,room_id=?,expires_at=? WHERE id=1",
            identity.requestId,
            identity.roomId,
            identity.expiresAt,
          );
        return "ready";
      }
      // 旧ルームのstateありmarkerなしを空ルームと解釈しない。
      if (
        this.sql.exec("SELECT 1 FROM members LIMIT 1").toArray().length ||
        readOutcomeState(this.sql) ||
        Number(
          this.sql
            .exec("SELECT phase_revision FROM room_state WHERE id=1")
            .one().phase_revision,
        ) > 0 ||
        this.sql.exec("SELECT 1 FROM notes LIMIT 1").toArray().length > 0 ||
        isRoomClosed(this.sql)
      )
        throw new Error("既存ルームは再初期化できません。");
      if (Date.now() >= identity.expiresAt) {
        this.sql.exec(
          "INSERT INTO room_creation_marker(id,host_id,closed,request_id,room_id,expires_at) VALUES(1,?,1,?,?,?)",
          identity.creator,
          identity.requestId,
          identity.roomId,
          identity.expiresAt,
        );
        return "closed";
      }
      if (closeOnly) return "pending";
      const member = upsertMember(
        this.sql,
        this.broadcaster,
        identity.creator,
        hostName,
      );
      if (!member.ok) throw new Error("作成者を登録できません。");
      savePhase(this.sql, { kind: "lobby" });
      this.outcomes.initializeSharedOutcomeState(identity.roomId, name);
      this.sql.exec(
        "INSERT INTO room_creation_marker(id,host_id,request_id,room_id,expires_at) VALUES(1,?,?,?,?)",
        identity.creator,
        identity.requestId,
        identity.roomId,
        identity.expiresAt,
      );
      if (Date.now() >= identity.expiresAt)
        throw new Error("作成受付の期限が過ぎました。");
      return "ready";
    });
  }
  async initializeCreation(
    identity: CreationIdentity,
    hostName?: string,
    name?: string,
  ): Promise<CreationInspection> {
    const result = this.decideCreation(identity, false, hostName, name);
    await this.ctx.storage.sync();
    if (result === "ready") {
      this.syncIdleDeadline();
      await syncRoomAlarm(this.ctx.storage, this.sql);
      await this.outcomes.flushSharedOutcome();
    }
    return result;
  }
  async inspectOrCloseExpiredCreation(
    identity: CreationIdentity,
  ): Promise<CreationInspection> {
    const result = this.decideCreation(identity, true);
    await this.ctx.storage.sync();
    return result;
  }

  async closeCreationForParticipation(
    identity: CreationIdentity,
  ): Promise<void> {
    this.ctx.storage.transactionSync(() => {
      const marker = this.sql
        .exec(
          "SELECT host_id,request_id,room_id FROM room_creation_marker WHERE id=1",
        )
        .toArray()[0];
      if (
        marker &&
        (marker.host_id !== identity.creator ||
          (marker.request_id !== null &&
            (marker.request_id !== identity.requestId ||
              marker.room_id !== identity.roomId)))
      )
        throw new Error("作成identityが一致しません。");
      if (
        !marker &&
        (this.sql.exec("SELECT 1 FROM members LIMIT 1").toArray().length ||
          readOutcomeState(this.sql))
      )
        throw new Error("既存ルームの作成は取り消せません。");
      this.sql.exec(
        "INSERT INTO room_creation_marker(id,host_id,closed,request_id,room_id,expires_at) VALUES(1,?,1,?,?,?) ON CONFLICT(id) DO UPDATE SET closed=1",
        identity.creator,
        identity.requestId,
        identity.roomId,
        identity.expiresAt,
      );
    });
    // 取消のclosed markerが遅延initializeを止める。完了成果の閲覧権はdisbandが維持する。
    await this.disband(undefined, identity.creator);
    await this.ctx.storage.sync();
  }

  isCompleted(): boolean {
    // 再訪記録を持たない導入前のルームも、公開済みなら完了として扱う。
    return (
      this.sql.exec("SELECT outcome_published FROM room_state WHERE id=1").one()
        .outcome_published === 1
    );
  }

  isJoinable(): boolean {
    this.closeExpiredIdleRoom();
    return !isRoomClosed(this.sql);
  }

  isMember(userId: string): boolean {
    return (
      (readOutcomeState(this.sql)?.expires_at ?? Infinity) > Date.now() &&
      !readCompletion(this.sql)?.deleted &&
      (readCompletion(this.sql)?.expires_at ?? Infinity) > Date.now() &&
      isMember(this.sql, userId)
    );
  }

  // 招待コード照会で、参加前の人に締め切りを先に伝える。
  isEntryLocked(): boolean {
    return isEntryLocked(this.sql);
  }

  // 招待コード照会で参加前の人に見せるテーマ。未設定は null（招待文と同じ範囲）。
  lookupRoomName(): string | null {
    return getRoomName(this.sql);
  }

  participationName(inviteCode: string): string {
    const identity = this.sql
      .exec("SELECT room_name FROM shared_outcome_identity WHERE id=1")
      .toArray()[0];
    return String(identity?.room_name || `ルーム ${inviteCode}`);
  }
  participationPreview(
    userId: string,
    roomId: string,
    inviteCode: string,
    _creatorSeed: string,
  ): ParticipationSource | null {
    if (!this.isMember(userId) || isRoomClosed(this.sql)) return null;
    const identity = this.sql
      .exec("SELECT room_name FROM shared_outcome_identity WHERE id=1")
      .toArray()[0];
    return {
      roomId,
      inviteCode,
      name: String(identity?.room_name || `ルーム ${inviteCode}`),
      action: "leave",
    };
  }

  canAcceptParticipation(
    userId: string,
  ): "ok" | "room-full" | "room-closed" | "room-locked" {
    if (!this.isJoinable()) return "room-closed";
    if (isMember(this.sql, userId)) return "ok";
    // 続きのルームは、元の成果を見返せる人だけが入れる（招待コードでも同じ、ADR 0044）。
    if (!mayEnterContinuation(this.sql, userId)) return "room-locked";
    // 締め切り後は、在籍していない人（退出した人を含む）を新しく入れない。
    if (isEntryLocked(this.sql)) return "room-locked";
    const assigned = this.sql
      .exec("SELECT 1 FROM member_color_assignments WHERE user_id=?", userId)
      .toArray().length;
    return assigned ||
      Number(
        this.sql
          .exec("SELECT COUNT(*) AS n FROM member_color_assignments")
          .one().n,
      ) < 20
      ? "ok"
      : "room-full";
  }

  reserveParticipation(
    userId: string,
    operationId: string,
    generation: number,
  ): "ok" | "room-full" | "room-closed" | "room-locked" | "stale" {
    return this.ctx.storage.transactionSync(() => {
      this.sql.exec(
        "DELETE FROM room_participation_reservations WHERE expires_at<=?",
        Date.now(),
      );
      const fence = this.sql
        .exec(
          "SELECT generation,operation_id FROM room_participation_fences WHERE user_id=?",
          userId,
        )
        .toArray()[0];
      if (
        fence &&
        (Number(fence.generation) > generation ||
          (Number(fence.generation) === generation &&
            fence.operation_id !== operationId))
      )
        return "stale";
      const accepted = this.canAcceptParticipation(userId);
      if (accepted !== "ok") return accepted;
      const ownsColor = this.sql
        .exec("SELECT 1 FROM member_color_assignments WHERE user_id=?", userId)
        .toArray().length;
      const occupied =
        Number(
          this.sql
            .exec("SELECT COUNT(*) AS n FROM member_color_assignments")
            .one().n,
        ) +
        Number(
          this.sql
            .exec(
              "SELECT COUNT(*) AS n FROM room_participation_reservations r WHERE user_id<>? AND NOT EXISTS(SELECT 1 FROM member_color_assignments c WHERE c.user_id=r.user_id)",
              userId,
            )
            .one().n,
        );
      if (!ownsColor && occupied >= 20) return "room-full";
      this.sql.exec(
        "INSERT INTO room_participation_reservations(user_id,operation_id,generation,expires_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET operation_id=excluded.operation_id,generation=excluded.generation,expires_at=excluded.expires_at",
        userId,
        operationId,
        generation,
        Date.now() + PARTICIPATION_RESERVATION_MS,
      );
      this.sql.exec(
        "INSERT INTO room_participation_fences(user_id,generation,operation_id) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET generation=excluded.generation,operation_id=excluded.operation_id,joined=0 WHERE generation<excluded.generation",
        userId,
        generation,
        operationId,
      );
      return "ok";
    });
  }

  participationAdmission(
    userId: string,
    operationId: string,
    generation: number,
  ): "joined" | "prepared" | "stale" | "missing" {
    const fence = this.sql
      .exec(
        "SELECT generation,operation_id,joined FROM room_participation_fences WHERE user_id=?",
        userId,
      )
      .toArray()[0];
    if (!fence) return "missing";
    if (fence.generation !== generation || fence.operation_id !== operationId)
      return "stale";
    if (fence.joined === 1) return "joined";
    return this.participationReservationExpiresAt(
      userId,
      operationId,
      generation,
    ) !== null
      ? "prepared"
      : "missing";
  }
  participationReservationExpiresAt(
    userId: string,
    operationId: string,
    generation: number,
  ): number | null {
    const row = this.sql
      .exec(
        "SELECT expires_at FROM room_participation_reservations WHERE user_id=? AND operation_id=? AND generation=? AND expires_at>?",
        userId,
        operationId,
        generation,
        Date.now(),
      )
      .toArray()[0];
    return row ? Number(row.expires_at) : null;
  }
  async cancelParticipation(
    userId: string,
    operationId: string,
    generation: number,
  ): Promise<void> {
    // 取消しも単調なfenceとして残し、先に照合したreceiptの後に届く旧RPCを拒否する。
    this.ctx.storage.transactionSync(() => {
      this.cancelParticipationReservation(userId, operationId);
      const fence = this.sql
        .exec(
          "SELECT generation FROM room_participation_fences WHERE user_id=?",
          userId,
        )
        .toArray()[0];
      if (!fence || Number(fence.generation) <= generation)
        this.sql.exec(
          "INSERT INTO room_participation_fences(user_id,generation,operation_id,joined) VALUES(?,?,?,0) ON CONFLICT(user_id) DO UPDATE SET generation=excluded.generation,operation_id=excluded.operation_id,joined=0",
          userId,
          generation + 1,
          `cancel:${operationId}`,
        );
    });
    await this.ctx.storage.sync();
  }
  cancelParticipationReservation(userId: string, operationId: string): void {
    this.sql.exec(
      "DELETE FROM room_participation_reservations WHERE user_id=? AND operation_id=?",
      userId,
      operationId,
    );
  }

  async commitParticipation(
    userId: string,
    name: string,
    operationId: string,
    generation: number,
  ): Promise<"ok" | "stale" | "unavailable"> {
    const fence = this.sql
      .exec(
        "SELECT generation,operation_id,joined FROM room_participation_fences WHERE user_id=?",
        userId,
      )
      .toArray()[0];
    if (
      !fence ||
      fence.generation !== generation ||
      fence.operation_id !== operationId
    )
      return "stale";
    // 再送では会員を再作成しない。退出・除外後もreceiptは操作の終端として残る。
    if (fence.joined === 1) return "ok";
    const reservation = this.sql
      .exec(
        "SELECT expires_at FROM room_participation_reservations WHERE user_id=? AND operation_id=?",
        userId,
        operationId,
      )
      .toArray()[0];
    if (
      !reservation ||
      Number(reservation.expires_at) <= Date.now() ||
      !this.isJoinable() ||
      // 予約の後に締め切られたら、まだ在籍していない人は確定させない。
      (isEntryLocked(this.sql) && !isMember(this.sql, userId)) ||
      // 予約の後に元の成果を見返せなくなった人も確定させない（ADR 0044）。
      (!mayEnterContinuation(this.sql, userId) && !isMember(this.sql, userId))
    )
      return "unavailable";
    const result = this.ctx.storage.transactionSync(() => {
      const joined = upsertMember(this.sql, this.broadcaster, userId, name);
      if (!joined.ok) return "unavailable" as const;
      this.sql.exec(
        "UPDATE room_participation_fences SET joined=1 WHERE user_id=?",
        userId,
      );
      this.cancelParticipationReservation(userId, operationId);
      return "ok" as const;
    });
    const member = result === "ok" ? findMember(this.sql, userId) : null;
    if (member && appendSharingMember(this.sql, member))
      broadcastSharing({ sql: this.sql, broadcaster: this.broadcaster });
    if (member)
      appendFreePresentationMember(this.sql, this.broadcaster, member);
    await this.ctx.storage.sync();
    return result;
  }

  participationReceipt(
    userId: string,
    operationId: string,
  ): "left" | "disbanded" | null {
    const row = this.sql
      .exec(
        "SELECT result FROM room_participation_receipts WHERE operation_id=? AND user_id=?",
        operationId,
        userId,
      )
      .toArray()[0];
    return row ? (row.result as "left" | "disbanded") : null;
  }

  async leaveForParticipation(
    userId: string,
    operationId: string,
    expected: ParticipationSource,
    creatorSeed: string,
    _outcomeAccess: LeaveOutcomeAccess,
    generation: number,
    destinationLeaseExpiresAt?: number,
  ): Promise<
    "left" | "disbanded" | "changed" | "busy" | "reservation-expired"
  > {
    const receipt = this.participationReceipt(userId, operationId);
    if (receipt) {
      await this.ctx.storage.sync();
      await this.flushLeave();
      return receipt;
    }
    const fence = this.sql
      .exec(
        "SELECT generation FROM room_participation_fences WHERE user_id=?",
        userId,
      )
      .toArray()[0];
    if (fence && Number(fence.generation) > generation) return "changed";
    if (
      destinationLeaseExpiresAt !== undefined &&
      Date.now() >= destinationLeaseExpiresAt
    )
      return "reservation-expired";
    const current = this.participationPreview(
      userId,
      expected.roomId,
      expected.inviteCode,
      creatorSeed,
    );
    if (JSON.stringify(current) !== JSON.stringify(expected)) return "changed";
    if (getPendingPhaseTransition(this.sql)) return "busy";
    // 閲覧権・在籍・receiptを同じ同期transactionで確定する。
    this.leaveMember(userId, "retain", () => {
      this.sql.exec(
        "INSERT INTO room_participation_receipts(operation_id,user_id,result) VALUES(?,?,'left')",
        operationId,
        userId,
      );
    });
    await this.ctx.storage.sync();
    await this.flushLeave();
    return "left";
  }

  // 旧intent・ホスト世代は無視し、本人の在籍だけを外す。
  async leaveOrDisband(
    userId: string,
    _creatorSeed: string,
    _intent?: "self" | "disband",
    _expectedHostRevision?: number,
    outcomeAccess?: LeaveOutcomeAccess,
  ): Promise<"left" | "disbanded" | "not-member" | "forbidden"> {
    if (!isMember(this.sql, userId)) return "not-member";
    await this.leave(userId, outcomeAccess);
    return "left";
  }

  // 本人退出は旧クライアントのdiscard指定でも閲覧権を残す。
  async leave(
    userId: string,
    _outcomeAccess?: LeaveOutcomeAccess,
  ): Promise<void> {
    this.leaveMember(userId, "retain");
    await this.flushLeave();
  }

  /**
   * 退会した本人をこのルームから消す。在籍・見返しの権利・途中退出の保持・
   * 未共有メモ（本人にしか見えない）・ルーム内の表示名を消す。共有した付箋・票・
   * 決定は、ほかの参加者の成果としてそのまま残す（付箋に名前は付かない）。
   * 何度呼んでも同じ結果になる。
   */
  async forgetAccount(userId: string): Promise<void> {
    // 盤面を抜けた後の退会は、元の成果（見返せる人の一覧に残る）にしか届かない。ここから盤面へ届ける。
    // 見返せる人から外す前に届ける。届かなければ何も消さずに失敗し、再試行でもう一度ここへ届く。
    const continuation = continuationRoomOf(this.sql);
    if (continuation)
      await namedDurableObject(this.env.ROOM_DO, continuation).forgetAccount(
        userId,
      );
    this.leaveMember(userId, "discard");
    this.ctx.storage.transactionSync(() => {
      this.completed.revokeViewer(userId);
      this.sql.exec(
        "DELETE FROM retained_outcome_participants WHERE user_id=?",
        userId,
      );
      this.sql.exec(
        "DELETE FROM notes WHERE author_id=? AND visibility='private'",
        userId,
      );
      this.sql.exec("DELETE FROM member_display_names WHERE user_id=?", userId);
      // つないだ AI の席は付箋の印のために残し、本人とのつながりだけを切る（ADR 0055）。
      forgetAiSeatOwner(this.sql, userId);
      // 本人が消した付箋の控え。戻せるのは本人だけなので、退会したら残さない。
      this.sql.exec("DELETE FROM deleted_notes WHERE deleted_by=?", userId);
      // 付箋のコメントは付箋の中身として残し、本人とのつながりだけを切る（ADR 0070）。
      this.sql.exec(
        "UPDATE note_comments SET author_id='' WHERE author_id=?",
        userId,
      );
      // 依頼文の雛形の、自分だけの下書き（ADR 0047）。
      this.sql.exec("DELETE FROM stitch_prompt_drafts WHERE user_id=?", userId);
      // 自分の AI へのカードの依頼。本人にだけ見える（ADR 0075）。
      this.sql.exec("DELETE FROM ai_card_requests WHERE user_id=?", userId);
      // 一区切りの案内を見た印。退会したら残さない。
      this.sql.exec("DELETE FROM outcome_break_seen WHERE user_id=?", userId);
      // 発表ごとの投資の途中の額は、本人とつながらない形にして合計に残す（ADR 0049）。
      forgetInvestor(this.sql, userId);
      // 成果から続けたルームの、入れる人の写しと受付の作った人からも外す（ADR 0044）。
      this.sql.exec(
        "DELETE FROM room_continuation_viewers WHERE user_id=?",
        userId,
      );
      this.sql.exec(
        "UPDATE outcome_continuation SET creator_id='' WHERE creator_id=?",
        userId,
      );
    });
    await this.flushLeave();
  }

  private async flushLeave(): Promise<void> {
    this.syncIdleDeadline();
    await this.completed.flush();
    // 案内を読んでいた人が抜けたら、その人を待ち続けない。
    await releaseSharingGuideWait({
      sql: this.sql,
      storage: this.ctx.storage,
      broadcaster: this.broadcaster,
    });
    await this.advanceSharingAfterExtendedTimer();
    await this.reconcileAdvanceNotice();
    await syncRoomAlarm(this.ctx.storage, this.sql);
  }

  private leaveMember(
    userId: string,
    outcomeAccess: LeaveOutcomeAccess,
    beforeRemove?: () => void,
    removedByUserId?: string,
  ): void {
    if (!isMember(this.sql, userId)) return;
    let presenterPassed = false;
    let freePresentation: ReturnType<typeof departFreePresenter> = {
      changed: false,
      timer: null,
    };
    let investmentResult: ReturnType<typeof forgetInvestmentPresenterName> =
      null;
    this.ctx.storage.transactionSync(() => {
      const completion = readCompletion(this.sql);
      if (outcomeAccess === "discard") this.completed.revokeViewer(userId);
      if (
        !completion &&
        outcomeAccess === "retain" &&
        !isRoomClosed(this.sql) &&
        (readOutcomeState(this.sql)?.expires_at ?? 0) > Date.now()
      )
        this.sql.exec(
          "INSERT INTO retained_outcome_participants(user_id) VALUES(?) ON CONFLICT(user_id) DO NOTHING",
          userId,
        );
      else
        this.sql.exec(
          "DELETE FROM retained_outcome_participants WHERE user_id=?",
          userId,
        );
      beforeRemove?.();
      removeMember(this.sql, userId);
      // 依頼文の雛形の、自分だけの下書き（ADR 0047）。抜けた後の退会はこのルームに届かないことがあるので、ここで消す。
      // 一区切りの案内を見た印は、別のルームに移って盤面に戻っても出さないよう残す（退会は元の成果から届ける）。
      this.sql.exec("DELETE FROM stitch_prompt_drafts WHERE user_id=?", userId);
      // 発表中の人が抜けても共有が止まらないよう、同じtransactionで交代する。
      presenterPassed = passDepartedPresenter(this.sql, userId);
      // フリーボードの発表も、発表中の人が抜けたら次へ送り、順番から名前を消す（ADR 0048）。
      freePresentation = departFreePresenter(this.sql, userId);
      // 締め切った投資の結果からも、抜けた発表者の名前を消す（ADR 0049）。
      investmentResult = forgetInvestmentPresenterName(this.sql, userId);
      // 投資の途中の額は、本人とつながらない形にして合計に残す（ADR 0049）。
      forgetInvestor(this.sql, userId);
    });
    const progressConnectionsChanged = syncProgressConnectedUsers(
      this.sql,
      this.broadcaster,
    );
    syncMovePresence(this.sql, this.broadcaster);
    const retiredSharedNotes = new Set<string>();
    const followedPresenterIds = new Set<string>();
    let hadPresence = false;
    let hadTouchWriting = false;
    for (const socket of this.roomSockets()) {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      if (attachment?.userId !== userId) continue;

      hadTouchWriting ||= attachment.touchWriting !== undefined;
      // attachmentを削除する前に、フォロー先の発表者IDを退避する。
      if (attachment.followingPresenterUserId) {
        followedPresenterIds.add(attachment.followingPresenterUserId);
      }

      hadPresence ||= Boolean(attachment.hasCursor || attachment.activeDrag);
      const active = this.broadcaster.retireActiveDrag(socket);
      if (active) retiredSharedNotes.add(active.noteId);
      // closeイベントの到着・同じIDの再参加を待たずに旧タブを無効にする。
      socket.serializeAttachment(null);
      try {
        socket.close(
          WS_CLOSE_LEFT_ROOM,
          removedByUserId
            ? WS_CLOSE_REMOVED_FROM_ROOM_REASON
            : WS_CLOSE_LEFT_ROOM_REASON,
        );
      } catch {
        // 既に閉じている接続も会員削除を妨げない。
      }
    }
    this.broadcaster.broadcastToAllExcept(
      removedByUserId
        ? { type: "member_left", userId, removedByUserId }
        : { type: "member_left", userId },
      userId,
    );
    // 本人の接続を閉じた後に、残った参加者へ交代を知らせる。
    if (presenterPassed)
      broadcastSharing({ sql: this.sql, broadcaster: this.broadcaster });
    if (freePresentation.changed)
      broadcastFreePresentation(this.sql, this.broadcaster);
    if (investmentResult)
      broadcastInvestmentResult(this.broadcaster, investmentResult);
    // 計り直したタイマーの alarm は、続く flushLeave で合わせる。
    if (freePresentation.timer)
      this.broadcaster.broadcastToAll({
        type: "timer:updated",
        timer: freePresentation.timer,
        serverNow: Date.now(),
      });
    // 抜けた人が書いていた、触れる画面案の印を残った人の画面から外す。
    if (hadTouchWriting)
      this.broadcaster.broadcastTouchWritings((viewerId) =>
        isMember(this.sql, viewerId),
      );
    // 退出によってフォロー接続がなくなった発表者へ状態を再通知する。
    for (const presenterUserId of followedPresenterIds) {
      this.broadcaster.broadcastPresenterFollowStatus(presenterUserId);
    }
    if (progressConnectionsChanged)
      broadcastProgress(
        this.sql,
        this.broadcaster,
        getPhase(this.sql),
        getPhaseRevision(this.sql),
      );
    for (const noteId of retiredSharedNotes) {
      const row = findNote(this.sql, noteId);
      if (row?.visibility === "shared")
        broadcastNoteUpdated(this.sql, this.broadcaster, row);
    }
    if (hadPresence)
      this.broadcaster.broadcastToAllExcept(
        { type: "cursor:left", userId },
        userId,
      );
    if (retiredSharedNotes.size > 0) {
      this.ctx.waitUntil(this.preserveSharedOutcome());
      if (isIdeaMapVisiblePhase(getPhase(this.sql)))
        this.broadcaster.broadcastToAll(
          buildIdeaMapServerState(this.sql, this.broadcaster),
        );
    }
    // 本人の接続は先に退出として閉じる。このメソッドはawaitを挟まないため、
    // 最後の在籍削除から閉鎖まで別の参加要求は入り込まない。
    // 続きのルームは全員が抜けても閉じず、元の成果の見返し期限まで板を残す（ADR 0044）。
    if (
      !isRoomClosed(this.sql) &&
      listMembers(this.sql).length === 0 &&
      !isContinuationRoom(this.sql)
    )
      this.closeRoom();
  }

  // 運営の即時削除。進行中なら閉じて作業中のデータも消し、共有成果・進行記録・
  // 完了ルームは期限切れと同じ経路で消す（削除の記録は cause=requested）。冪等。
  async purgeRoomData(requestedBy: string): Promise<void> {
    const now = Date.now();
    // 成果から続けたルームを先に閉じる（ADR 0044）。閉じられなければ何も消さずに失敗を返し、
    // 運営がやり直せるようにする（消した後だと、続きのルームの ID が残らない）。
    const continuation = continuationRoomOf(this.sql);
    const originRoomId = readCompletion(this.sql)?.room_id;
    if (continuation && originRoomId)
      await namedDurableObject(
        this.env.ROOM_DO,
        continuation,
      ).closeContinuation(originRoomId);
    this.ctx.storage.transactionSync(() => {
      markDeletionRequested(this.sql, now, requestedBy);
      this.sql.exec(
        "UPDATE shared_outcome_state SET expires_at=MIN(expires_at,?) WHERE id=1",
        now,
      );
      this.sql.exec(
        "UPDATE completed_room SET expires_at=MIN(expires_at,?) WHERE id=1 AND deleted=0",
        now,
      );
    });
    if (!readCompletion(this.sql)) this.closeRoom();
    await this.ctx.storage.sync();
    await this.flushSharedOutcome();
    await syncRoomAlarm(this.ctx.storage, this.sql);
    // 閉じている間に別の人が作り直して結んだルームも閉じる（入るときの確認でも閉じる）。
    const recreated = continuationRoomOf(this.sql);
    if (recreated && recreated !== continuation && originRoomId)
      await namedDurableObject(this.env.ROOM_DO, recreated)
        .closeContinuation(originRoomId)
        .catch(() => undefined);
  }

  /**
   * 今見返せる人と見返しの期限（完了していない・期限切れ・消し済みなら null）。読むだけ。
   * 利用者の ID をそのまま返すので、運営の即時削除で管理者の権限を確かめた後にだけ呼ぶ。
   */
  async getCompletedViewers(): Promise<{
    userIds: string[];
    expiresAt: number;
  } | null> {
    return this.completed.liveViewers();
  }

  // ルーム解散。参加・編集用の状態を消去し、期限内の成果と再試行だけ残す。
  async disband(
    byUserId?: string,
    _creatorId?: string,
    operationId?: string,
  ): Promise<boolean> {
    if (
      readCompletion(this.sql) ||
      this.sql.exec("SELECT outcome_published FROM room_state WHERE id=1").one()
        .outcome_published === 1
    )
      return false;
    if (
      byUserId &&
      !isMember(this.sql, byUserId) &&
      !readOutcomeState(this.sql)?.disbanded
    )
      return false;
    this.closeRoom(operationId, byUserId);
    await this.ctx.storage.sync();
    await syncRoomAlarm(this.ctx.storage, this.sql);
    return true;
  }

  // 閉鎖と在籍消去は、参加要求と競合しないようawaitより前に確定する。
  private closeRoom(operationId?: string, byUserId?: string): void {
    for (const socket of this.roomSockets()) {
      try {
        socket.close(WS_CLOSE_ROOM_DISBANDED, WS_CLOSE_ROOM_DISBANDED_REASON);
      } catch {
        // 既に閉じている等のエラーは握りつぶす
      }
    }
    // 保全済みデータと outbox は解散後も維持し、自動再試行を継続する。
    this.ctx.storage.transactionSync(() => {
      if (operationId && byUserId)
        this.sql.exec(
          "INSERT INTO room_participation_receipts(operation_id,user_id,result) VALUES(?,?,'disbanded')",
          operationId,
          byUserId,
        );
      this.sql.exec("DELETE FROM room_idle_deadline");
      // 成果未初期化でも、閉鎖と参加状態の消去を同時に永続化する。
      this.sql.exec("UPDATE room_creation_marker SET closed=1 WHERE id=1");
      this.sql.exec(
        "UPDATE shared_outcome_identity SET disbanded = 1 WHERE id = 1",
      );
      for (const table of [
        "notes",
        "members",
        "retained_outcome_participants",
        "groups",
        "decisions",
        "note_votes",
        "note_vote_stickers",
        "note_previous_votes",
        "runoff_candidates",
        "note_comments",
        "note_content_receipts",
        "used_note_drag_ids",
        "legacy_note_drag_leases",
        "note_move_locks",
        "note_move_operations",
        "note_share_operations",
        "member_avatar_assignments",
        "member_color_assignments",
        "member_display_names",
        "member_account_name_revisions",
        "pending_phase_transition",
        "sharing_state",
        "phase_rollback_checkpoints",
        "recipe_consultations",
        "writing_interviews",
        // writing_interviews の元の表（写した後も行が残っている）。
        "perspective_questions",
        "auto_groupings",
        "near_note_searches",
        "word_swaps",
        "ai_requests",
        "ai_listeners",
        "board_strokes",
        "board_shapes",
        "board_branches",
        "note_content_history",
        "deleted_notes",
        // 成果から続けたルームの、引き継いだ決定の写しと入れる人（ADR 0044）。
        "room_continuation",
        "room_continuation_viewers",
        "board_images",
        "board_image_counter",
        "stitch_prompt_drafts",
        "stitch_prompt_examples",
        "outcome_break_seen",
        "free_presentation",
        "free_investment_entries",
        "free_investment_eligible",
        "free_investment_result",
        "free_investment_departed",
        "continuation_board_positions",
        "touch_screens",
        "ai_card_requests",
      ]) {
        const exists = this.sql
          .exec(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
            table,
          )
          .toArray().length;
        if (exists) this.sql.exec(`DELETE FROM ${table}`);
      }
      this.sql.exec(
        "UPDATE timer_state SET status = 'idle', ends_at = NULL, remaining_ms = NULL, duration_ms = NULL WHERE id = 1",
      );
      // D1削除失敗時の本人による解散再試行に使う。期限後の完全削除で消去する。
      // 閉鎖済みのDOではこのIDから操作権を復活させない。
    });
  }

  private closeExpiredIdleRoom(): void {
    const idle = this.sql
      .exec("SELECT expires_at FROM room_idle_deadline WHERE id=1")
      .toArray()[0];
    if (
      typeof idle?.expires_at !== "number" ||
      idle.expires_at > Date.now() ||
      isRoomClosed(this.sql)
    )
      return;
    this.syncIdleDeadline();
    if (
      this.sql
        .exec(
          "SELECT 1 FROM room_idle_deadline WHERE expires_at<=?",
          Date.now(),
        )
        .toArray().length > 0
    ) {
      this.closeRoom();
      this.ctx.waitUntil(syncRoomAlarm(this.ctx.storage, this.sql));
    }
  }

  private syncIdleDeadline(exclude?: WebSocket): void {
    if (isRoomClosed(this.sql)) {
      this.sql.exec("DELETE FROM room_idle_deadline");
      return;
    }
    // 続きのルームは使っていない間も閉じず、元の成果の見返し期限で閉じる（ADR 0044）。
    const continuationDeadline = continuationExpiresAt(this.sql);
    if (continuationDeadline !== null) {
      this.sql.exec(
        "INSERT INTO room_idle_deadline(id,expires_at) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET expires_at=excluded.expires_at",
        continuationDeadline,
      );
      return;
    }
    const connected = this.roomSockets().some((socket) => {
      if (socket === exclude || !this.broadcaster.isAuthorized(socket))
        return false;
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      return attachment !== null && isMember(this.sql, attachment.userId);
    });
    if (connected) this.sql.exec("DELETE FROM room_idle_deadline");
    else if (
      this.sql.exec("SELECT 1 FROM members LIMIT 1").toArray().length > 0
    )
      this.sql.exec(
        "INSERT INTO room_idle_deadline(id,expires_at) VALUES(1,?) ON CONFLICT(id) DO NOTHING",
        Date.now() + 24 * 60 * 60 * 1000,
      );
  }

  async ensureSharedOutcome(roomId: string, createdAt?: number): Promise<void> {
    await this.outcomes.ensureSharedOutcome(roomId, createdAt);
    await this.ctx.storage.sync();
  }

  protected async initializeSharedOutcome(
    roomId: string,
    name?: string,
    createdAt = Date.now(),
  ): Promise<void> {
    await this.outcomes.initializeSharedOutcome(roomId, name, createdAt);
  }

  protected async preserveSharedOutcome(
    confirmed = false,
    now = Date.now(),
    participantCompletion = false,
  ): Promise<void> {
    await this.outcomes.preserveSharedOutcome(
      confirmed,
      now,
      participantCompletion
        ? (snapshot, time) => fixCompletion(this.sql, snapshot, time)
        : undefined,
    );
  }

  protected async writeSharedOutcomeProjection(
    snapshot: SharedOutcomeSnapshot | null,
  ): Promise<void> {
    await this.outcomes.writeSharedOutcomeProjection(snapshot);
  }

  protected async flushSharedOutcome(): Promise<void> {
    await this.outcomes.flushSharedOutcome();
    await this.history.flush();
    await this.completed.flush();
  }

  async getCompletedRoom(userId: string): Promise<CompletedRoom | null> {
    return this.completed.get(userId);
  }

  // ------------------------------------------------------------
  // キャンバスで続ける（ADR 0044）
  // ------------------------------------------------------------

  /** 元の成果の側。見返せる人の押下を受け付け、続きのルームを 1 つだけ作る順番を決める。 */
  async claimContinuation(userId: string): Promise<ContinuationClaim> {
    const result = this.ctx.storage.transactionSync(() =>
      claimContinuation(this.sql, userId, this.continuationSeed(userId)),
    );
    await this.ctx.storage.sync();
    return result;
  }

  async takeOverContinuation(
    userId: string,
    staleRequestId: string,
  ): Promise<string | null> {
    if (!this.continuationSeed(userId)) return null;
    const result = this.ctx.storage.transactionSync(() =>
      takeOverContinuation(this.sql, userId, staleRequestId),
    );
    await this.ctx.storage.sync();
    return result;
  }

  async attachContinuation(
    requestId: string,
    roomId: string,
    inviteCode: string,
  ): Promise<{ roomId: string; inviteCode: string } | null> {
    if (!readCompletion(this.sql)) return null;
    const result = this.ctx.storage.transactionSync(() =>
      attachContinuation(this.sql, requestId, roomId, inviteCode),
    );
    await this.ctx.storage.sync();
    return result;
  }

  // 決めた課題・問い・アイデアと、見返せる人・期限。見返せない人には null。
  private continuationSeed(userId: string): ContinuationSeed | null {
    const viewer = this.completed.viewer(userId);
    const viewers = this.completed.liveViewers();
    if (!viewer || !viewers) return null;
    const name = getRoomName(this.sql)?.trim() || "キャンバス";
    return {
      originRoomId: viewer.roomId,
      originExpiresAt: viewer.expiresAt,
      name: `${name.slice(0, ROOM_CREATION_NAME_MAX - CONTINUATION_NAME_SUFFIX.length)}${CONTINUATION_NAME_SUFFIX}`,
      cards: viewer.decisions
        .filter(
          (decision): decision is typeof decision & { phase: 1 | 2 | 3 } =>
            decision.phase === 1 ||
            decision.phase === 2 ||
            decision.phase === 3,
        )
        .map((decision) => ({
          phase: decision.phase,
          content: decision.content,
        })),
      viewers: viewers.userIds,
      demoTheme: getDemoTheme(this.sql) ?? undefined,
    };
  }

  /**
   * 続きのルームの側。作ったばかりのルームを、決めた 3 件の札だけを置いたフリーボードにする。
   * 開始待ちを飛ばしてフリーボードから始める。何度呼んでも同じ結果になる。
   */
  async setupContinuation(seed: ContinuationSeed): Promise<boolean> {
    if (!this.isJoinable()) return false;
    const written = this.ctx.storage.transactionSync(() => {
      if (!writeContinuation(this.sql, seed)) return false;
      this.sql.exec(
        "INSERT INTO board_mode(id, mode) VALUES(1, 'free') ON CONFLICT(id) DO UPDATE SET mode = excluded.mode",
      );
      // フリーボードで書くのは吹き出し。
      this.sql.exec(
        "INSERT INTO note_style(id, style) VALUES(1, 'bubble') ON CONFLICT(id) DO UPDATE SET style = excluded.style",
      );
      const phase = getPhase(this.sql);
      if (isLobby(phase)) {
        const free: RoomPhase = { kind: "free" };
        recordProgressTransition(this.sql, phase, free, "next");
        savePhase(this.sql, free);
      }
      return true;
    });
    if (written) {
      this.syncIdleDeadline();
      await this.ctx.storage.sync();
      await syncRoomAlarm(this.ctx.storage, this.sql);
      this.refreshSnapshots();
    }
    if (isContinuationRoom(this.sql)) {
      await this.outcomes.recordContinuationOrigin();
      return true;
    }
    return false;
  }

  /** 元の成果を消したときに、続きのルームも閉じる。 */
  async closeContinuation(originRoomId: string): Promise<void> {
    if (readContinuation(this.sql)?.originRoomId !== originRoomId) return;
    if (!isRoomClosed(this.sql)) this.closeRoom();
    await this.ctx.storage.sync();
    await syncRoomAlarm(this.ctx.storage, this.sql);
  }

  /** 元の成果の側。続きのルームへ入るときに、成果が残っていて本人が見返せるかを答える。 */
  async continuationAccess(
    userId: string,
  ): Promise<"ok" | "gone" | "forbidden"> {
    if (!this.completed.liveViewers()) return "gone";
    return this.completed.viewer(userId) ? "ok" : "forbidden";
  }

  /** 元の成果の側。閉じてしまった続きのルームを外し、次に押した人が作り直せるようにする。 */
  async detachContinuation(roomId: string): Promise<void> {
    this.sql.exec("DELETE FROM outcome_continuation WHERE room_id=?", roomId);
    await this.ctx.storage.sync();
  }

  /** 続きのルームか（招待コードの期限を当てない判断に使う）。 */
  isContinuation(): boolean {
    return isContinuationRoom(this.sql);
  }

  async getOutcomeReflection(
    userId: string,
    request: ReflectionRequest | null,
    locale: AppLocale = "ja",
  ): Promise<ReflectionResponse | null> {
    return this.reflection.readOrGenerate(userId, request, locale);
  }

  async getOutcomeFollowThrough(
    userId: string,
  ): Promise<FollowThroughResponse | null> {
    return this.followThrough.get(userId);
  }

  /** 版が古いときは conflict と最新を返す（RPC で例外の型が失われるため値で返す）。 */
  async updateOutcomeFollowThrough(
    userId: string,
    update: FollowThroughUpdate,
  ): Promise<
    | { kind: "saved"; value: FollowThroughResponse }
    | { kind: "conflict"; latest: FollowThroughResponse }
    | null
  > {
    try {
      const value = this.followThrough.update(userId, update);
      return value ? { kind: "saved", value } : null;
    } catch (cause) {
      if (cause instanceof FollowThroughConflict)
        return { kind: "conflict", latest: cause.latest };
      throw cause;
    }
  }

  async getOutcomePrd(userId: string): Promise<PrdResponse | null> {
    return this.prdDoc.get(userId);
  }

  /** PRD の 1 つの節に版を足す。書き手（人か、本人がつないだ AI か）は呼び出す境界が決める。 */
  async updateOutcomePrd(
    userId: string,
    update: PrdUpdate,
    author: PrdAuthor,
  ): Promise<PrdUpdateResult | null> {
    return this.prdDoc.update(userId, update, author);
  }

  async getOutcomeGraph(userId: string): Promise<GraphResponse | null> {
    return this.graph.get(userId);
  }

  /** グラフへの人の操作（カードを置く・動かす）。回答は answerGraphCard だけが入れる。 */
  async actOnOutcomeGraph(
    userId: string,
    action: GraphAction,
  ): Promise<GraphActionResult | null> {
    return this.graph.act(userId, action);
  }

  /**
   * フリーボードの画面を置く・読む人を確かめる。WS の接続と同じく、在籍していて、ルームが閉じておらず、
   * 続きのルームなら元の成果を今も見返せる人だけ（ADR 0044・0046）。
   */
  private async mayUseBoardImages(userId: string): Promise<boolean> {
    if (isRoomClosed(this.sql) || !isMember(this.sql, userId)) return false;
    const originRoomId = readContinuation(this.sql)?.originRoomId;
    if (!originRoomId) return true;
    try {
      const access = await namedDurableObject(
        this.env.ROOM_DO,
        originRoomId,
      ).continuationAccess(userId);
      if (access !== "ok") return false;
    } catch {
      // 通信の失敗では止めない（WS の接続と同じ）。
    }
    // 問い合わせの間に抜けた・閉じた場合は受け入れない。
    return !isRoomClosed(this.sql) && isMember(this.sql, userId);
  }

  /**
   * フリーボードに画面を置く（ADR 0046）。在籍者だけが置ける。中身の形式と大きさもここで確かめる。
   * 在籍していなければ null（呼ぶ側は存在しないルームと同じ 404 にする）。
   */
  async addBoardImage(
    userId: string,
    draft: BoardImageDraft,
    contentType: string,
    body: ArrayBuffer,
  ): Promise<BoardImageUploadResponse | null> {
    if (!(await this.mayUseBoardImages(userId))) return null;
    const read = readBoardImageBody(
      draft.kind,
      contentType,
      new Uint8Array(body),
    );
    if (!read.ok) return read;
    return this.ctx.storage.transactionSync(() =>
      addBoardImage(this.sql, this.broadcaster, userId, draft, read),
    );
  }

  /** フリーボードの画面の中身。在籍者だけが読める。 */
  async getBoardImage(
    userId: string,
    imageId: string,
  ): Promise<{ type: string; bytes: ArrayBuffer } | null> {
    if (!(await this.mayUseBoardImages(userId))) return null;
    return readBoardImage(this.sql, imageId);
  }

  /** モックアップの画面の縮小画像。閲覧者でなければ null、画像が無ければ undefined。 */
  async getOutcomeGraphMockupImage(
    userId: string,
    cardId: string,
  ): Promise<{ type: string; bytes: ArrayBuffer } | null | undefined> {
    return this.graph.mockupImage(userId, cardId);
  }

  /** 本人がつないだ AI の回答を、指示のカードに 1 度だけ入れる。 */
  async answerGraphCard(
    userId: string,
    cardId: string,
    body: string,
    model: string | null,
  ): Promise<GraphAnswerResult | null> {
    return this.graph.answer(userId, cardId, body, model);
  }

  /** AI に渡す経路。閲覧者でない・カードが無いときは null。 */
  async getGraphCardContext(
    userId: string,
    cardId: string,
  ): Promise<GraphCardContext | null> {
    const context = this.graph.context(userId, cardId);
    if (!context) return null;
    const outcome = await this.completed.aiOutcome(userId);
    if (!outcome) return null;
    const items = context.card.context;
    // 添えた PRD は、頼んだときの写しではなく今の下書きを渡す（書いた節だけ）。
    if (!items?.some((item) => item.kind === "prd"))
      return { ...context, outcome };
    const prd = await this.prdDoc.get(userId);
    const prdText = (prd?.sections ?? [])
      .filter((section) => section.body.trim() !== "")
      .map((section) => `## ${section.key}\n${section.body}`)
      .join("\n\n");
    return {
      ...context,
      outcome,
      card: {
        ...context.card,
        context: items.map((item) =>
          item.kind === "prd" ? { ...item, text: prdText } : item,
        ),
      },
    };
  }

  /** 本人がつないだ AI に渡す、決めた内容（決めていない項目は入れない）。閲覧者でなければ null。 */
  async getOutcomeForAi(userId: string): Promise<AiOutcome | null> {
    return this.completed.aiOutcome(userId);
  }

  /**
   * 元の成果の閲覧者が、つないだ AI に渡す続きのキャンバスの材料（ADR 0052）。
   * 閲覧者でない・続きのルームが無いときは null。続きのルームの側でも、この成果の続きかを確かめる。
   */
  async getContinuationPrdMaterials(
    userId: string,
  ): Promise<PrdBoardMaterials | null> {
    const viewer = this.completed.viewer(userId);
    if (!viewer) return null;
    const roomId = continuationRoomOf(this.sql);
    if (!roomId) return null;
    return namedDurableObject(this.env.ROOM_DO, roomId).getPrdBoardMaterials(
      viewer.roomId,
    );
  }

  /** 元の成果の閲覧者に、続きのルームがあればその ID を返す。閲覧者でなければ null（成果を開いたときの入り方の判断に使う）。 */
  async continuationOfViewer(
    userId: string,
  ): Promise<{ roomId: string | null } | null> {
    if (!this.completed.viewer(userId)) return null;
    return { roomId: continuationRoomOf(this.sql) };
  }

  /** 元の成果の閲覧者に、続きのルームの ID を返す（ADR 0057 の待ち受けの道具から）。閲覧者でなければ null。 */
  async getContinuationRoomForViewer(userId: string): Promise<string | null> {
    if (!this.completed.viewer(userId)) return null;
    return continuationRoomOf(this.sql);
  }

  /** 続きのルームの側。本人の AI の待ち受け。この成果の続きで、本人が中の人のときだけ依頼を渡す。 */
  async waitForAiRequest(
    userId: string,
    originRoomId: string,
    waitMs: number,
  ): Promise<TakenAiRequest | null | "forbidden"> {
    return this.aiRequests.waitFor(userId, originRoomId, waitMs);
  }

  /** 受け取った依頼を、答えを届けられなかったときに待ちへ戻す。 */
  async releaseAiRequest(
    userId: string,
    originRoomId: string,
    requestId: string,
  ): Promise<void> {
    this.aiRequests.release(userId, originRoomId, requestId);
  }

  async getWorkingAiRequest(
    userId: string,
    originRoomId: string,
    requestId: string,
  ): Promise<AiRequest | "missing" | "already"> {
    return this.aiRequests.working(userId, originRoomId, requestId);
  }

  async finishAiRequest(
    userId: string,
    originRoomId: string,
    requestId: string,
    answer: { reply: string; draft?: string },
  ): Promise<AiRequest | "missing" | "already"> {
    return this.aiRequests.finish(userId, originRoomId, requestId, answer);
  }

  async getGraphCardAsk(
    userId: string,
    cardId: string,
  ): Promise<{ open: boolean; fromIdea: boolean } | null> {
    return this.graph.ask(userId, cardId);
  }

  // ---- 触れる画面案と本人の AI（ADR 0075）。どれも続きのルームの側で、この成果の続きの、今の中の人だけが使える。 ----

  /** 本人の AI に渡す、カードごとの今の画面（JSON の文字列）。画面案の無いカードは入れない。 */
  async getTouchScreensForAi(
    userId: string,
    originRoomId: string,
    cardIds: string[],
  ): Promise<Record<string, string> | null> {
    if (!this.aiRequests.mayServe(userId, originRoomId)) return null;
    return Object.fromEntries(
      cardIds.flatMap((cardId) => {
        const screen = readTouchScreen(this.sql, cardId);
        return screen
          ? [[cardId, JSON.stringify(toTouchWire(screen.pages))]]
          : [];
      }),
    );
  }

  /** 崩れた画面を送り直させた回数を数える。DO が入れ替わると 0 に戻るが、直す機会が増えるだけ。 */
  async countTouchTry(
    userId: string,
    originRoomId: string,
    key: string,
  ): Promise<number | null> {
    if (!this.aiRequests.mayServe(userId, originRoomId)) return null;
    const tries = (this.touchTries.get(key) ?? 0) + 1;
    this.touchTries.set(key, tries);
    return tries;
  }

  /** カードに答えが入った。添えた画面があれば作り、在籍者に知らせ、本人の依頼を片付ける。 */
  async cardAnswered(
    userId: string,
    originRoomId: string,
    cardId: string,
    pages: TouchPage[] | null,
  ): Promise<{ screen: boolean } | null> {
    if (!this.aiRequests.mayServe(userId, originRoomId)) return null;
    this.touchTries.delete(cardId);
    const screen = pages ? createTouchScreen(this.sql, cardId, pages) : null;
    const canView = (viewerId: string) => isMember(this.sql, viewerId);
    if (screen)
      this.broadcaster.broadcastGroup(
        { type: "touch-screen:updated", screen },
        canView,
      );
    this.broadcaster.broadcastGroup({ type: "outcome-graph:changed" }, canView);
    this.aiRequests.cards.settleCard(userId, cardId, "answered");
    return { screen: screen !== null };
  }

  /** もう答えられないカードの、開いたままの依頼を片付ける。答えが入っていれば「答えた」、無ければ「やめた」。 */
  async settleCardRequest(
    userId: string,
    originRoomId: string,
    cardId: string,
    status: "answered" | "canceled",
  ): Promise<void> {
    if (this.aiRequests.mayServe(userId, originRoomId))
      this.aiRequests.cards.settleCard(userId, cardId, status);
  }

  /** 答えは元の成果に入ったのに、cardAnswered が届く前に止まった依頼か。 */
  async isCardRequestOpen(
    userId: string,
    originRoomId: string,
    cardId: string,
  ): Promise<boolean> {
    return (
      this.aiRequests.mayServe(userId, originRoomId) &&
      this.aiRequests.cards.isOpen(userId, { kind: "card", cardId })
    );
  }

  async getWorkingCardRequest(
    userId: string,
    originRoomId: string,
    requestId: string,
  ): Promise<ReturnType<CardRequestStore["working"]>> {
    return this.aiRequests.mayServe(userId, originRoomId)
      ? this.aiRequests.cards.working(userId, requestId)
      : "missing";
  }

  /** 選んだ部品の直しを、今の画面に部品 1 つずつ当てる。待つ間に人が書いた文は残す。当てた操作の数を返す。 */
  async finishTouchEdit(
    userId: string,
    originRoomId: string,
    requestId: string,
    answer: { reply: string; part: TouchPart | null; add: TouchPart[] },
  ): Promise<{ applied: number } | "missing" | "already"> {
    if (!this.aiRequests.mayServe(userId, originRoomId)) return "missing";
    const { cards } = this.aiRequests;
    const working = cards.working(userId, requestId);
    if (typeof working === "string") return working;
    this.touchTries.delete(requestId);
    const { cardId } = working.request;
    // 盤面が決定の工程へ進んでいれば、直しは入れずに依頼だけ終える。
    const screen =
      getPhase(this.sql).kind === "free"
        ? readTouchScreen(this.sql, cardId)
        : null;
    const edited =
      screen && working.base
        ? applyAiEdit(
            screen.pages,
            working.base,
            answer.part,
            answer.add,
            this.broadcaster
              .touchWritings()
              .filter((writing) => writing.cardId === cardId)
              .map((writing) => writing.key),
          )
        : null;
    const undo = edited?.undo ?? [];
    const saved = this.ctx.storage.transactionSync(() => {
      cards.finish(userId, requestId, answer.reply, undo);
      return screen && edited && undo.length > 0
        ? saveTouchPages(this.sql, screen, edited.pages)
        : null;
    });
    // 保存できてから、在籍者に画面を、本人に取り消す操作を届ける。
    if (saved)
      this.broadcaster.broadcastGroup(
        { type: "touch-screen:updated", screen: saved },
        (viewerId) => isMember(this.sql, viewerId),
      );
    cards.send(userId);
    return { applied: undo.length };
  }

  /** この画面案から前に企画書へ入れた文。画面案が無い・使えない人なら null。 */
  async getTouchPrdText(
    userId: string,
    originRoomId: string,
    cardId: string,
  ): Promise<{ text: string | null } | null> {
    if (!this.aiRequests.mayServe(userId, originRoomId)) return null;
    const row = this.sql
      .exec<{ prd_text: string | null }>(
        "SELECT prd_text FROM touch_screens WHERE card_id=?",
        cardId,
      )
      .toArray()[0];
    return row ? { text: row.prd_text } : null;
  }

  async rememberTouchPrdText(
    userId: string,
    originRoomId: string,
    cardId: string,
    text: string,
  ): Promise<void> {
    if (this.aiRequests.mayServe(userId, originRoomId))
      this.sql.exec(
        "UPDATE touch_screens SET prd_text=? WHERE card_id=?",
        text,
        cardId,
      );
  }

  /** 続きのルームの側。頼んだ成果の続きで、閉じていないときだけ材料を返す。 */
  async getPrdBoardMaterials(
    originRoomId: string,
  ): Promise<PrdBoardMaterials | null> {
    const continuation = readContinuation(this.sql);
    if (
      !continuation ||
      continuation.originRoomId !== originRoomId ||
      isRoomClosed(this.sql)
    )
      return null;
    return readPrdBoardMaterials(this.sql);
  }

  async listWaitingGraphCards(userId: string): Promise<GraphCard[] | null> {
    return this.graph.waiting(userId);
  }

  /**
   * 参加者がつないだ AI を、このルームの AI の席に入れる（ADR 0055）。もう席があれば同じ席を返す。
   * member：本人がこのルームの参加者のとき。invite：本人が招待コードを知っているとき（ゲストで入っている人など）。
   * 招待コードで入るときは、締め切ったルームには入れない（人の参加と同じ）。
   */
  async joinAiSeat(
    ownerUserId: string,
    via: "member" | "invite",
    connectedAt: number | null,
  ): Promise<AiSeatResult<{ seatId: string }>> {
    this.closeExpiredIdleRoom();
    if (via === "member" && !this.isMember(ownerUserId))
      return {
        kind: "refused",
        reason: "あなたが参加している進行中のルームが見つかりません。",
      };
    if (via === "invite" && !this.mayUseAiSeat(ownerUserId, "invite"))
      return {
        kind: "refused",
        reason: isEntryLocked(this.sql)
          ? "このルームは参加を締め切っています。"
          : "このルームには入れません。",
      };
    return this.ctx.storage.transactionSync(() =>
      joinAiSeat(
        this.sql,
        this.broadcaster,
        ownerUserId,
        isMember(this.sql, ownerUserId) ? "member" : via,
        connectedAt,
      ),
    );
  }

  /** 持ち主が AI を外した。席は付箋と票の印のために残し、参加者の一覧から外す（ADR 0055）。 */
  async detachAiSeat(ownerUserId: string): Promise<void> {
    this.ctx.storage.transactionSync(() =>
      detachAiSeat(this.sql, this.broadcaster, ownerUserId),
    );
  }

  /**
   * AI の席の持ち主が、今もその形でルームに入れるか。参加者なら使える。招待コードで作った席は、
   * 人が招待コードで入るときと同じく、締め切り前で、続きのルームなら元の成果を見返せる人だけ（ADR 0044）。
   * 抜けた・外された人の、参加者として作った席は使えない。
   */
  private mayUseAiSeat(ownerUserId: string, via: "member" | "invite"): boolean {
    return (
      this.isMember(ownerUserId) ||
      (!isMember(this.sql, ownerUserId) &&
        isAiSeatUsable(this.sql, ownerUserId, via))
    );
  }

  /** AI の席から見た今のルーム。count が false の読み直し（待つ間）は回数に数えない。 */
  async readAiRoom(
    ownerUserId: string,
    roomId: string,
    count: boolean,
  ): Promise<AiSeatResult<AiRoomView>> {
    return this.ctx.storage.transactionSync(() =>
      readAiRoom(this.sql, roomId, ownerUserId, count, (owner, via) =>
        this.mayUseAiSeat(owner, via),
      ),
    );
  }

  async writeAiNote(
    ownerUserId: string,
    roomId: string,
    content: string,
  ): Promise<AiSeatResult<AiRoomView>> {
    return this.ctx.storage.transactionSync(() =>
      writeAiNote(this.sql, roomId, ownerUserId, content, (owner, via) =>
        this.mayUseAiSeat(owner, via),
      ),
    );
  }

  async voteAiNote(
    ownerUserId: string,
    roomId: string,
    noteId: string,
    kind: DotVoteKind,
  ): Promise<AiSeatResult<AiRoomView>> {
    return this.ctx.storage.transactionSync(() =>
      voteAiNote(this.sql, roomId, ownerUserId, noteId, kind, (owner, via) =>
        this.mayUseAiSeat(owner, via),
      ),
    );
  }

  async getCompletedBoard(
    userId: string,
    kind: CompletedSceneKind,
  ): Promise<CompletedBoardResponse | null> {
    return this.completed.board(userId, kind);
  }

  async getSharedOutcome(): Promise<SharedOutcomeRecord | null> {
    return this.outcomes.getSharedOutcome();
  }

  /** 共有成果の一覧・詳細と同じ表示 ID。運営の閲覧記録に写す。読むだけ。 */
  async getSharedOutcomeDisplayId(): Promise<string | null> {
    return sharedOutcomeDisplayId(this.sql);
  }

  async getProgressHistory(
    cursor = 0,
  ): Promise<ProgressHistoryResponse | null> {
    return this.history.list(cursor);
  }
  async getProgressHistoryRecord(
    id: string,
  ): Promise<ProgressHistoryRecord | null> {
    return this.history.get(id);
  }
  protected async writeProgressHistoryProjection(
    id: string,
    snapshot: string,
    expiresAt: number,
  ): Promise<void> {
    await this.history.writeProjection(id, snapshot, expiresAt);
  }

  listMembers(): ProtocolMember[] {
    return listMembers(this.sql);
  }

  getPhase(): RoomPhase {
    return getPhase(this.sql);
  }

  getTimerState(): TimerState {
    return getTimerState(this.sql);
  }

  // テスト用途限定の RPC。phase 順序や Step 1-4 の投票ゲートを通らず任意の
  // フェーズへ移動できるため、api-worker のエンドポイントなどクライアント
  // 到達経路には載せない（載せるとゲートが無言で無効化される）。
  async setPhase(phase: RoomPhase, byUserId: string): Promise<void> {
    if (isRoomClosed(this.sql) || !isMember(this.sql, byUserId)) {
      throw new Error("進行状態を変更する権限がありません。");
    }
    savePhase(this.sql, phase);
  }

  // ------------------------------------------------------------
  // WebSocket 接続
  // ------------------------------------------------------------

  private isPrdSocket(ws: WebSocket): boolean {
    try {
      return this.ctx.getTags(ws).includes(PRD_SOCKET_TAG);
    } catch {
      // acceptWebSocket で受けていない接続（印を持たない）は部屋の接続として扱う。
      return false;
    }
  }

  /** 部屋の接続だけ。PRD の同時編集の接続（印 prd）は含めない。 */
  private roomSockets(): WebSocket[] {
    return this.ctx
      .getWebSockets()
      .filter((socket) => !this.isPrdSocket(socket));
  }

  /** PRD のカーソルに出す名前と色。ルームの参加者名と付箋の色で、抜けた人は表示名の記録から引く。 */
  private cursorIdentity(userId: string): PrdCursorUser {
    const row =
      this.sql
        .exec<{ name: string }>(
          "SELECT name FROM members WHERE user_id=?",
          userId,
        )
        .toArray()[0] ??
      this.sql
        .exec<{ name: string }>(
          "SELECT name FROM member_display_names WHERE user_id=?",
          userId,
        )
        .toArray()[0];
    const color = this.sql
      .exec<{ color: string }>(
        "SELECT color FROM member_color_assignments WHERE user_id=?",
        userId,
      )
      .toArray()[0];
    return { name: row?.name ?? "", colorId: color?.color ?? null };
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("expected websocket", { status: 426 });
    }

    const expiryHeader = request.headers.get(SESSION_EXPIRES_AT_HEADER);
    const expiry = SessionExpiresAtSchema.safeParse(
      expiryHeader && /^\d+$/.test(expiryHeader) ? Number(expiryHeader) : null,
    );
    if (!expiry.success || expiry.data <= Math.floor(Date.now() / 1000))
      return new Response("authentication required", { status: 401 });
    // 完了した成果の PRD を同時に書く接続。閲覧者だけで、部屋のメンバーかは問わない。
    if (new URL(request.url).pathname.endsWith("/prd/ws")) {
      const userId = request.headers.get(USER_ID_HEADER);
      if (!userId) return new Response("not found", { status: 404 });
      return this.prdDoc.accept(userId, expiry.data);
    }
    this.closeExpiredIdleRoom();
    if (!(await this.processExpiredTransition()))
      return new Response("保存期限後の削除を再試行しています。", {
        status: 503,
      });
    if (readCompletion(this.sql))
      return new Response("not found", { status: 404 });
    const userId = request.headers.get(USER_ID_HEADER);
    if (!userId || !isMember(this.sql, userId)) {
      return new Response("forbidden", { status: 403 });
    }
    // 成果から続けたルームは、入るたびに元の成果が残っていて本人が見返せるかを確かめる。
    // 元の成果が消えていたら、閉じる知らせが届いていなくても、ここで閉じる（ADR 0044）。
    const originRoomId = readContinuation(this.sql)?.originRoomId;
    if (originRoomId) {
      let access: "ok" | "gone" | "forbidden" = "ok";
      try {
        access = await namedDurableObject(
          this.env.ROOM_DO,
          originRoomId,
        ).continuationAccess(userId);
      } catch {
        // 通信の失敗では閉じない。押したときの確認と期限で守る。
      }
      if (access === "gone") {
        if (!isRoomClosed(this.sql)) this.closeRoom();
        await this.ctx.storage.sync();
        await syncRoomAlarm(this.ctx.storage, this.sql);
        return new Response("not found", { status: 404 });
      }
      if (access === "forbidden")
        return new Response("forbidden", { status: 403 });
      // 問い合わせの間に抜けた・閉じた場合は受け入れない。
      if (isRoomClosed(this.sql))
        return new Response("not found", { status: 404 });
      if (!isMember(this.sql, userId))
        return new Response("forbidden", { status: 403 });
    }

    // awaitを含む引継ぎの間に期限をまたいだ接続も受理しない。
    if (expiry.data <= Math.floor(Date.now() / 1000))
      return new Response("authentication required", { status: 401 });
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    const attachment: SocketAttachment = {
      userId,
      sessionExpiresAt: expiry.data,
    };
    server.serializeAttachment(attachment);
    this.syncIdleDeadline();
    this.ctx.waitUntil(syncRoomAlarm(this.ctx.storage, this.sql));

    const progressConnectionsChanged = syncProgressConnectedUsers(
      this.sql,
      this.broadcaster,
    );
    this.sendSnapshot(server, userId);
    if (progressConnectionsChanged)
      this.broadcaster.broadcastToAllExceptSocket(
        {
          type: "phase:progress",
          progress: getProgressState(
            this.sql,
            this.broadcaster,
            getPhase(this.sql),
            getPhaseRevision(this.sql),
          ),
        },
        server,
      );
    // 時間切れのまま誰もいなかったルームでは、戻ってきた人に予告を出す。
    await this.reconcileAdvanceNotice();

    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(
    ws: WebSocket,
    raw: ArrayBuffer | string,
  ): Promise<void> {
    if (this.isPrdSocket(ws)) {
      this.prdDoc.message(ws, raw);
      return;
    }
    const previous = this.socketMessages.get(ws) ?? Promise.resolve();
    const current = previous.then(() => this.processSocketMessage(ws, raw));
    // 失敗した要求は呼び出し元へ返し、後続要求の処理は継続する。
    const settled = current.catch(() => {});
    this.socketMessages.set(ws, settled);
    try {
      await current;
    } finally {
      if (this.socketMessages.get(ws) === settled)
        this.socketMessages.delete(ws);
    }
  }

  private async processSocketMessage(
    ws: WebSocket,
    raw: ArrayBuffer | string,
  ): Promise<void> {
    if (!this.broadcaster.authorize(ws)) return;
    const parsedMessage = parseClientMessage(raw);
    if (
      !(await this.processExpiredTransition()) &&
      parsedMessage?.type !== "note:move:status" &&
      parsedMessage?.type !== "note:share:status"
    ) {
      this.broadcaster.sendTo(ws, {
        type: "error",
        code: "invalid-message",
        kind: "failure",
        message:
          "保存期限後の削除を再試行しています。時間をおいてもう一度お試しください。",
      });
      return;
    }
    const attachment = ws.deserializeAttachment() as SocketAttachment | null;
    if (!attachment || ws.readyState !== WebSocket.OPEN) {
      ws.close(1011, "missing attachment");
      return;
    }

    if (!this.broadcaster.authorize(ws)) return;
    const message = parsedMessage;
    if (!message) {
      this.broadcaster.sendTo(ws, {
        type: "error",
        code: "invalid-message",
        message: "メッセージ形式が不正です。",
      });
      return;
    }

    try {
      await this.handleClientMessage(ws, attachment, message);
    } catch (error) {
      if (message.type !== "start_phase" && !message.type.startsWith("phase:"))
        throw error;
      this.broadcaster.sendTo(ws, {
        type: "error",
        code: "invalid-message",
        kind: "failure",
        message: "進行の記録を保存できませんでした。もう一度お試しください。",
      });
    }
  }

  override async webSocketClose(
    ws: WebSocket,
    _code: number,
    _reason: string,
    _wasClean: boolean,
  ): Promise<void> {
    if (this.isPrdSocket(ws)) {
      this.prdDoc.close(ws);
      return;
    }
    // メンバーシップ自体は REST leave まで維持するが、一時カーソルと
    // 付箋の移動者表示は切断時に消す。
    const previousAttachment =
      ws.deserializeAttachment() as SocketAttachment | null;
    // closeイベントの再到達より前に接続単位の所有権を外す。
    // 同じ本人の新接続には触れず、二重cleanupも共有状態を消さない。
    this.syncIdleDeadline(ws);
    this.ctx.waitUntil(syncRoomAlarm(this.ctx.storage, this.sql));
    if (!previousAttachment) return;
    const followingPresenterUserId =
      previousAttachment.followingPresenterUserId;
    const {
      moveConnectionId: _connectionId,
      activeMoveOperationId: _operationId,
      movePreviewSequence: _sequence,
      hasCursor: _cursor,
      activeDrag: _drag,
      followingPresenterUserId: _followingPresenterUserId,
      sharingGuideRevision,
      touchWriting,
      ...identity
    } = previousAttachment;
    ws.serializeAttachment(identity);
    if (sharingGuideRevision)
      await releaseSharingGuideWait(
        {
          sql: this.sql,
          storage: this.ctx.storage,
          broadcaster: this.broadcaster,
        },
        ws,
      );
    if (touchWriting)
      this.broadcaster.setTouchWriting(ws, null, (viewerId) =>
        isMember(this.sql, viewerId),
      );
    if (followingPresenterUserId) {
      this.broadcaster.broadcastPresenterFollowStatus(followingPresenterUserId);
    }
    if (previousAttachment?.moveConnectionId) {
      releaseConnectionMoves(this.sql, previousAttachment.moveConnectionId);
      syncMovePresence(this.sql, this.broadcaster);
      // close対象は一覧から消えていることがある。他接続のretire件数によらず
      // この操作自身を終了する。重複通知もoperation IDで安全に除去できる。
      if (previousAttachment.activeMoveOperationId) {
        this.broadcaster.broadcastMoveEnded(
          previousAttachment.activeMoveOperationId,
          (viewerId) => isMember(this.sql, viewerId),
        );
        if (
          !this.broadcaster.hasOtherDragForUser(previousAttachment.userId, ws)
        )
          this.broadcaster.broadcastToAll({
            type: "cursor:drag-ended",
            userId: previousAttachment.userId,
          });
        broadcastIdeaMapState(this.sql, this.broadcaster);
      }
    }
    if (previousAttachment?.activeDrag)
      this.sql.exec(
        "DELETE FROM legacy_note_drag_leases WHERE user_id=?1 AND drag_id=?2",
        previousAttachment.userId,
        previousAttachment.activeDrag.dragId,
      );

    const progressConnectionsChanged = syncProgressConnectedUsers(
      this.sql,
      this.broadcaster,
    );
    if (previousAttachment?.moveConnectionId || previousAttachment?.activeDrag)
      this.ctx.waitUntil(syncRoomAlarm(this.ctx.storage, this.sql));
    if (previousAttachment?.hasCursor || previousAttachment?.activeDrag) {
      const active = previousAttachment.activeDrag;
      const attachment = previousAttachment;
      if (active) {
        const row = findNote(this.sql, active.noteId);
        if (row?.visibility === "shared") {
          // 終了メッセージが届かない切断でも、最後に受理した座標を保全する。
          await this.preserveSharedOutcome();
          broadcastNoteUpdated(this.sql, this.broadcaster, row);
        }
        if (isIdeaMapVisiblePhase(getPhase(this.sql))) {
          this.broadcaster.broadcastToAll(
            buildIdeaMapServerState(this.sql, this.broadcaster),
          );
        }
      }
      if (this.broadcaster.hasOtherPresenceForUser(attachment.userId, ws)) {
        if (
          active &&
          !this.broadcaster.hasOtherDragForUser(attachment.userId, ws)
        ) {
          this.broadcaster.broadcastToAllExcept(
            { type: "cursor:drag-ended", userId: attachment.userId },
            attachment.userId,
          );
        }
        return;
      }
      this.broadcaster.broadcastToAllExcept(
        { type: "cursor:left", userId: attachment.userId },
        attachment.userId,
      );
    }
    if (progressConnectionsChanged)
      broadcastProgress(
        this.sql,
        this.broadcaster,
        getPhase(this.sql),
        getPhaseRevision(this.sql),
      );
    await this.advanceSharingAfterExtendedTimer();
    await this.reconcileAdvanceNotice();
  }

  override async webSocketError(ws: WebSocket, _error: unknown): Promise<void> {
    if (this.isPrdSocket(ws)) {
      this.prdDoc.close(ws);
      return;
    }
    ws.close(1011, "websocket error");
    await this.webSocketClose(ws, 1011, "websocket error", false);
  }

  override async alarm(): Promise<void> {
    this.syncIdleDeadline();
    this.closeExpiredIdleRoom();
    expireMoveOperations(this.sql);
    syncMovePresence(this.sql, this.broadcaster);
    const expiredDrags = this.broadcaster.expireActiveDrags();
    this.sql.exec(
      "DELETE FROM legacy_note_drag_leases WHERE lease_until<=?1",
      Date.now(),
    );
    for (const drag of expiredDrags)
      if (
        !this.broadcaster.hasOtherDragForUser(
          drag.attachment.userId,
          drag.socket,
        )
      )
        this.broadcaster.broadcastToAll({
          type: "cursor:drag-ended",
          userId: drag.attachment.userId,
        });
    if (expiredDrags.length > 0)
      broadcastIdeaMapState(this.sql, this.broadcaster);

    if (!(await this.processExpiredTransition())) return;
    if (isRoomClosed(this.sql)) {
      // 導入前の完了では fixCompletion を通っていないため、残った進行予約も止める。
      this.ctx.storage.transactionSync(() => {
        this.sql.exec("DELETE FROM pending_phase_transition");
        this.sql.exec("DELETE FROM advance_notice");
        this.sql.exec("DELETE FROM sharing_state");
        this.sql.exec("DELETE FROM free_presentation");
        this.sql.exec("DELETE FROM free_investment_entries");
        this.sql.exec("DELETE FROM free_investment_eligible");
        this.sql.exec("DELETE FROM free_investment_departed");
        this.sql.exec(
          "UPDATE timer_state SET status='idle',ends_at=NULL,remaining_ms=NULL,duration_ms=NULL WHERE id=1",
        );
      });
      await this.flushSharedOutcome();
      await syncRoomAlarm(this.ctx.storage, this.sql);
      return;
    }
    await startPendingSharingTurn({
      sql: this.sql,
      storage: this.ctx.storage,
      broadcaster: this.broadcaster,
    });
    // 予告の時間が過ぎていれば工程を進める。進んだ工程ではタイマーは idle に戻る。
    const internalCtx: HandlerCtx = {
      ...this.createHandlerCtx({} as WebSocket, ""),
      authorizeMutation: undefined,
      reply: () => {},
    };
    const completion = await takeDueCompletionNotice(internalCtx);
    if (completion) {
      if (await this.publishOutcome()) return;
      // 保全できなかったときは予告だけが消え、もう一度押せる。理由は押した人にだけ返す。
      broadcastAdvanceNotice(this.broadcaster, null, "unmet");
      if (completion.initiatorUserId)
        this.broadcaster.sendToUser(
          completion.initiatorUserId,
          OUTCOME_PRESERVE_FAILED,
        );
    }
    if (await completeDueAdvanceNotice(internalCtx)) await this.recordAdvance();
    await handleTimerAlarm(this.sql, this.broadcaster);
    await this.advanceSharingAfterExtendedTimer();
    await this.reconcileAdvanceNotice();
    await this.flushSharedOutcome();
    await syncRoomAlarm(this.ctx.storage, this.sql);
  }

  // 予告を今の共有状態に合わせる（phase.ts）。クライアントの要求ではない内部操作
  // として呼ぶので、期限・在籍の再検査（authorizeMutation）は付けない。
  private async reconcileAdvanceNotice(
    options: { votesJustCompleted?: boolean } = {},
  ): Promise<boolean> {
    if (isRoomClosed(this.sql)) return false;
    const advanced = await reconcileAdvanceNotice(
      {
        ...this.createHandlerCtx({} as WebSocket, ""),
        authorizeMutation: undefined,
        reply: () => {},
      },
      options,
    );
    if (advanced) await this.recordAdvance();
    return advanced;
  }

  // 同じ瞬間の盤面と再試行情報を永続化してから、完了を全員へ配る。保全できなければ false。
  private async publishOutcome(): Promise<boolean> {
    try {
      await this.preserveSharedOutcome(true, Date.now(), true);
    } catch {
      return false;
    }
    syncMovePresence(this.sql, this.broadcaster);
    this.broadcaster.broadcastToAll({
      type: "outcome:published",
      published: true,
    });
    return true;
  }

  // 工程が進んだ後の、共有の活動の記録と成果の保全。
  private async recordAdvance(): Promise<void> {
    await this.outcomes.recordSharedActivity();
    try {
      await this.preserveSharedOutcome();
    } catch {
      /* 工程の履歴は遷移と同じtransactionで保全済み。 */
    }
  }

  // 共有で延長した1分が終わったら、発表者を交代する。工程は進めない
  // （共有以外の工程の時間切れは、予告を経て進む）。
  private async advanceSharingAfterExtendedTimer(): Promise<boolean> {
    const timer = getTimerState(this.sql);
    const phase = getPhase(this.sql);
    if (
      isRoomClosed(this.sql) ||
      !isSharingStep(phase) ||
      timer.status !== "ended" ||
      !timer.extensionUsed
    )
      return false;

    const sharing = getSharingState(this.sql);
    if (sharing?.status !== "active" || sharing.currentIndex === null)
      return false;
    const presenter = sharing.order[sharing.currentIndex];
    if (!presenter) return false;
    // 期限到来はRoomDOの内部操作として、通常の交代と同じ検査を通す。
    await sharingHandlers["sharing:advance"](
      {
        ...this.createHandlerCtx({} as WebSocket, presenter.userId),
        authorizeMutation: undefined,
        reply: () => {},
      },
      {
        type: "sharing:advance",
        revision: sharing.revision,
        outcome: "done",
      },
    );
    if (getSharingState(this.sql)?.revision === sharing.revision) return false;
    await this.recordAdvance();
    return true;
  }

  private async processExpiredTransition(): Promise<boolean> {
    const outcome = readOutcomeState(this.sql);
    if (outcome && outcome.expires_at <= Date.now()) {
      // 期限後の再開が未削除の過去記録を延命しないよう、共有操作より先に削除する。
      await this.flushSharedOutcome();
      const remaining = readOutcomeState(this.sql);
      if (
        remaining?.saved_json ||
        remaining?.pending_json ||
        this.sql.exec("SELECT 1 FROM progress_history LIMIT 1").toArray()
          .length > 0
      )
        return false;
    }
    if (isRoomClosed(this.sql)) return true;
    const ctx = this.createHandlerCtx({} as WebSocket, "");
    const before = getPhaseRevision(this.sql);
    try {
      await completeExpiredPhaseTransition({
        ...ctx,
        authorizeMutation: undefined,
        reply: () => {},
      });
    } catch {
      this.sql.exec("DELETE FROM pending_phase_transition WHERE id=1");
      this.broadcaster.broadcastToAll({
        type: "error",
        code: "invalid-message",
        kind: "failure",
        message: "進行の記録を保存できませんでした。もう一度お試しください。",
      });
      await syncRoomAlarm(this.ctx.storage, this.sql);
      return true;
    }
    if (getPhaseRevision(this.sql) !== before) {
      await this.outcomes.recordSharedActivity();
      try {
        await this.preserveSharedOutcome();
      } catch {
        /* 履歴の保全は移行と同時に成立済み */
      }
    }
    return true;
  }

  // ------------------------------------------------------------
  // プロトコル処理
  // ------------------------------------------------------------

  private async handleClientMessage(
    ws: WebSocket,
    attachment: SocketAttachment,
    message: ClientMessage,
  ): Promise<void> {
    if (
      !TRANSIENT_PRESENCE_MESSAGES.has(message.type) &&
      isMember(this.sql, attachment.userId) &&
      !isRoomClosed(this.sql)
    ) {
      const identity = this.sql
        .exec("SELECT room_id FROM shared_outcome_identity WHERE id=1")
        .toArray()[0];
      if (identity?.room_id) {
        let allowed = false;
        try {
          const roomId = String(identity.room_id);
          if (
            this.directoryRoomId !== roomId &&
            (await this.env.DB.prepare("SELECT 1 FROM rooms WHERE id=?")
              .bind(roomId)
              .first())
          )
            this.directoryRoomId = roomId;
          // 直接構築する内部fixtureはディレクトリを持たない。
          allowed =
            this.directoryRoomId !== roomId ||
            (await namedDurableObject(
              this.env.ACCOUNT_DO,
              attachment.userId,
            ).mayOperate(attachment.userId, roomId));
        } catch {
          // 通信不明では変更を拒否し、WSを維持して再試行できるようにする。
        }
        if (!allowed) {
          // 検索は何も変えないので、断ったことを帯で知らせず「見つからない」にする。
          if (message.type === "note:search-near") {
            this.broadcaster.sendTo(ws, {
              type: "note:search-near:result",
              requestId: message.requestId,
              noteIds: [],
            });
            return;
          }
          this.broadcaster.sendTo(ws, {
            type: "error",
            code: "forbidden",
            kind: "failure",
            message:
              "参加状況を確認できません。ホームからルームを開き直して確認できます。",
            ...(optimisticOperationIdOf(message) === undefined
              ? {}
              : { operationId: optimisticOperationIdOf(message) }),
          });
          return;
        }
      }
    }
    if (!isMember(this.sql, attachment.userId)) {
      if (message.type === "note:move:inverse") {
        // 失効した接続の新しい逆操作は専用の終端を返す。履歴の存在・内容は返さない。
        this.broadcaster.sendTo(ws, {
          type: "note:move:result",
          operationId: message.operationId,
          status: "rejected",
          reason: "ルームに参加していません。",
        });
        return;
      }
      if (message.type === "note:share:status") {
        this.broadcaster.sendTo(ws, {
          type: "note:share:result",
          operationId: message.operationId,
          status: "unknown",
        });
        return;
      }
      if (message.type === "note:move:status") {
        // 除外・期限削除後も結果不明を終端にする。存在/所有/内容は一切返さない。
        this.broadcaster.sendTo(ws, {
          type: "note:move:result",
          operationId: message.operationId,
          status: "unknown",
        });
        return;
      }
      this.broadcaster.sendTo(ws, {
        type: "error",
        code: "forbidden",
        message: "ルームに参加していません。",
        ...(optimisticOperationIdOf(message) === undefined
          ? {}
          : { operationId: optimisticOperationIdOf(message) }),
      });
      return;
    }
    const ctx = this.createHandlerCtx(
      ws,
      attachment.userId,
      optimisticOperationIdOf(message),
    );
    if (message.type === "note:share:status") {
      clientMessageHandlers["note:share:status"](ctx, message);
      return;
    }
    if (
      (message.type === "note:publish" || message.type === "note:unpublish") &&
      message.operationId &&
      replyShareStatus(ctx, message.operationId)
    )
      return;
    if (message.type === "note:move:status") {
      moveHandlers["note:move:status"](ctx, message);
      syncMovePresence(this.sql, this.broadcaster);
      return;
    }
    // inverseは専用ハンドラで現在認可を検査し、拒否も照会可能な結果として保存する。
    if (
      isRoomClosed(this.sql) &&
      message.type !== "outcome:publish" &&
      message.type !== "note:move:inverse"
    ) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: "完了したルームは変更できません。",
      });
      return;
    }
    const phase = getPhase(this.sql);
    const timerBlocked =
      isBoardMutation(message) &&
      message.type !== "note:update-font-size" &&
      message.type !== "idea-map:resize" &&
      !isTimerExemptPersonalNoteMutation(
        phase,
        message,
        getStartPhase(this.sql),
      ) &&
      !["running", "ended"].includes(getTimerState(this.sql).status) &&
      // ステップが進む直前に離した移動は、進んだ直後に限り保存する（#1442）。
      !isReleasedBeforeStepAdvance(this.sql, message);

    // inverse の拒否は専用ハンドラで終端結果として保存する。
    if (timerBlocked && message.type !== "note:move:inverse") {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: "タイマーが動作していないため、ボードを操作できません。",
      });
      return;
    }
    const forbiddenMessage =
      phase.kind === "step" &&
      isDecisionLocked(this.sql, phase) &&
      isBoardMutation(message) &&
      message.type !== "decision:clear" &&
      // 採用結果は固定し、共有付箋の配置・重なり順だけは引き続き変更できる。
      ![
        "note:move",
        "note:move:start",
        "note:move:preview",
        "note:move:commit",
        "note:move:inverse",
        "note:bring-to-front",
        "note:drag:start",
        "note:drag:move",
        "note:drag:end",
      ].includes(message.type)
        ? "採用確定後はボードを変更できません。"
        : getBoardMutationForbiddenMessage(phase, message);
    if (forbiddenMessage && message.type !== "note:move:inverse") {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: forbiddenMessage,
      });
      return;
    }
    // 同じフェーズで投票・2軸・決定を通った後の整理では、票と決定が指す物を変えないよう、
    // グループの中身と名前を変えない。本流のグループは近さで決まるので、付箋の移動も受けない。
    if (
      GROUPING_LOCKED_MESSAGES.has(message.type) &&
      isGroupingLockedStep(phase, getFlowSteps(this.sql))
    ) {
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: "投票の後の整理では、グループを変えられません。",
      });
      return;
    }
    // message.type とペイロード型の相関は TS がインデックスアクセス越しに
    // 追えないため、呼び出し時だけ widening する。網羅性は
    // clientMessageHandlers の型注釈で担保済み。
    const handler = clientMessageHandlers[message.type] as (
      ctx: HandlerCtx,
      message: ClientMessage,
    ) => void | Promise<void>;
    // 完了も、次のステップへ進むときと同じ予告を出してから確定する（alarm の takeDueCompletionNotice）。
    if (
      message.type === "outcome:publish" &&
      canPublishOutcome(this.sql, phase)
    ) {
      if (
        this.sql
          .exec("SELECT outcome_published FROM room_state WHERE id=1")
          .one().outcome_published === 1
      ) {
        ctx.reply({ type: "outcome:published", published: true });
        return;
      }
      if (await startCompletionNotice(ctx)) return;
      if (!(await this.publishOutcome())) ctx.reply(OUTCOME_PRESERVE_FAILED);
      return;
    }
    const affectsOutcome =
      (isBoardMutation(message) || message.type === "demo:fill") &&
      !message.type.startsWith("note:drag:") &&
      (!message.type.startsWith("note:move:") ||
        message.type === "note:move:commit" ||
        message.type === "note:move:inverse");
    const phaseBefore = getPhaseRevision(this.sql);
    const votingProgressBefore = (() => {
      const phase = getPhase(this.sql);
      return phase.kind === "step" && isVotingStep(phase)
        ? JSON.stringify(listCompletedVoterIds(this.sql, phase.phase).sort())
        : null;
    })();
    const before = affectsOutcome
      ? JSON.stringify(captureSharedOutcome(this.sql, 0))
      : null;
    const affectsSharedActivity =
      message.type === "room:rename" ||
      message.type.startsWith("timer:") ||
      message.type.startsWith("sharing:");
    const activityBefore = affectsSharedActivity
      ? JSON.stringify({
          timer: getTimerState(this.sql),
          sharing: getSharingState(this.sql),
          roomName: getRoomName(this.sql),
        })
      : null;
    let rejected = false;
    const reply = ctx.reply;
    ctx.reply = (response) => {
      if (response.type === "error") rejected = true;
      reply(response);
    };
    let sharedDragEnded = false;
    ctx.onSharedDragEnd = () => {
      sharedDragEnded = true;
    };
    await handler(ctx, message);
    // 1 人のルームで書いた枚数がそろったら、インタビューを 1 回作る（ADR 0056）。
    if (
      !rejected &&
      !isDemoRoom(this.sql) &&
      (message.type === "note:create" || message.type === "note:update-content")
    )
      this.writingInterviews.maybeGenerate(ctx.userId);
    const votingProgressChanged = (() => {
      if (rejected || votingProgressBefore === null) return false;
      const phase = getPhase(this.sql);
      return (
        phase.kind === "step" &&
        isVotingStep(phase) &&
        JSON.stringify(listCompletedVoterIds(this.sql, phase.phase).sort()) !==
          votingProgressBefore
      );
    })();
    if (
      !rejected &&
      (message.type.startsWith("note:vote") || message.type === "demo:fill")
    ) {
      const currentProgressPhase = getPhase(this.sql);
      if (
        currentProgressPhase.kind === "step" &&
        isVotingStep(currentProgressPhase)
      ) {
        if (votingProgressChanged) bumpProgressRevision(this.sql);
        broadcastProgress(
          this.sql,
          this.broadcaster,
          currentProgressPhase,
          getPhaseRevision(this.sql),
        );
      }
    }
    if (isBoardMutation(message) || message.type === "member:remove")
      syncMovePresence(this.sql, this.broadcaster);
    if (
      message.type.startsWith("note:move:") ||
      message.type.startsWith("note:drag:")
    )
      await syncRoomAlarm(this.ctx.storage, this.sql);
    // 延長の期限切れで交代したら、一巡した時の予告を出してから終える。
    if (!rejected && (await this.advanceSharingAfterExtendedTimer())) {
      await this.reconcileAdvanceNotice();
      return;
    }
    // 票の出し入れ・採用の取り消し・延長などで、予告の前提が変わっていれば合わせる。
    // 工程が進んだ後の記録は reconcile 側で済ませる。
    if (
      await this.reconcileAdvanceNotice({
        votesJustCompleted: votingProgressChanged,
      })
    )
      return;
    const after = affectsOutcome
      ? JSON.stringify(captureSharedOutcome(this.sql, 0))
      : null;
    const sharedVote =
      message.type.startsWith("note:vote") &&
      "noteId" in message &&
      typeof message.noteId === "string" &&
      findNote(this.sql, message.noteId)?.visibility === "shared";
    if (getPhaseRevision(this.sql) !== phaseBefore) {
      await this.outcomes.recordSharedActivity();
      try {
        await this.preserveSharedOutcome();
      } catch {
        /* 履歴は移行と同時に保全済み */
      }
    } else if (
      before !== after ||
      (!rejected && (sharedVote || sharedDragEnded))
    )
      await this.preserveSharedOutcome();
    else if (!rejected && affectsSharedActivity) {
      const activityAfter = JSON.stringify({
        timer: getTimerState(this.sql),
        sharing: getSharingState(this.sql),
        roomName: getRoomName(this.sql),
      });
      if (activityBefore !== activityAfter)
        await this.outcomes.recordSharedActivity();
    }
  }

  private createHandlerCtx(
    ws: WebSocket,
    userId: string,
    operationId?: string,
  ): HandlerCtx {
    return {
      sql: this.sql,
      storage: this.ctx.storage,
      userId,
      ws,
      reply: (message) =>
        this.broadcaster.sendTo(
          ws,
          message.type === "error" && operationId !== undefined
            ? { ...message, operationId }
            : message,
        ),
      operationId,
      broadcaster: this.broadcaster,
      autoGrouping: this.autoGrouping,
      nearNoteSearch: this.nearNoteSearch,
      wordSwaps: this.wordSwaps,
      recipeConsult: this.recipeConsult,
      stitchPrompt: this.stitchPrompt,
      aiRequests: this.aiRequests,
      authorizeMutation: () =>
        this.broadcaster.isAuthorized(ws) && isMember(this.sql, userId),
      refreshSnapshots: () => this.refreshSnapshots(),
      leaveMember: (targetUserId, removedByUserId) => {
        this.leaveMember(targetUserId, "discard", undefined, removedByUserId);
        this.ctx.waitUntil(this.flushLeave());
      },
    };
  }

  // 結果ステップへ進んだ既存接続も、再接続時と同じ受信者別 snapshot で
  // ノートの射影を更新する。添付情報がないソケットは有効な Room 接続ではない
  // ためスキップする。
  private refreshSnapshots(): void {
    for (const socket of this.roomSockets()) {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      if (!attachment) continue;
      this.sendSnapshot(socket, attachment.userId);
    }
  }

  // 接続直後に現在状態を丸ごと届ける（再接続の復帰パスも兼ねる）。
  private sendSnapshot(ws: WebSocket, userId: string): void {
    const phase = getPhase(this.sql);
    // 更新前から共有中のルームも、最初の接続で一度だけ順番を作る。
    if (isSharingStep(phase) && !getSharingState(this.sql)) {
      resetSharingForPhase(this.sql, phase);
    }
    const ideaMapState = buildIdeaMapServerState(
      this.sql,
      this.broadcaster,
      phase,
    );
    const notes = filterVisible(
      { viewerId: userId },
      listNotes(this.sql, userId, notePhaseOf(phase) ?? undefined),
    ).map((note) => projectNoteForViewer({ viewerId: userId, phase }, note));

    this.broadcaster.sendTo(ws, {
      type: "snapshot",
      roomName: getRoomName(this.sql),
      entryLocked: isEntryLocked(this.sql),
      stepMinutes: getStepMinutes(this.sql),
      ideaMapSettings: getIdeaMapSettings(this.sql),
      skippedSteps: getSkippedSteps(this.sql),
      flowSteps: getFlowSteps(this.sql),
      boardMode: getBoardMode(this.sql),
      startPhase: getStartPhase(this.sql),
      demo: readDemoRoom(this.sql, userId) ?? undefined,
      boardFeatures: getBoardFeatures(this.sql),
      noteStyle: getNoteStyle(this.sql),
      strokes: phase.kind === "free" ? listBoardStrokes(this.sql) : undefined,
      shapes: phase.kind === "free" ? listBoardShapes(this.sql) : undefined,
      images: phase.kind === "free" ? listBoardImages(this.sql) : undefined,
      branches:
        phase.kind === "free" ? listBoardBranches(this.sql, userId) : undefined,
      leftBranches:
        phase.kind === "free" ? listLeftBranches(this.sql, userId) : undefined,
      continuation: readContinuation(this.sql) ?? undefined,
      ...prdCardForSnapshot(this.sql),
      graphPositions: graphPositionsForSnapshot(this.sql),
      outcomeItemPositions: outcomeItemPositionsForSnapshot(this.sql),
      ...touchScreensForSnapshot(this.sql, this.broadcaster, userId),
      recipeConsult: this.recipeConsult.state(),
      // 下書きは本人の分だけ入れる。
      stitchPrompt:
        phase.kind === "free" ? this.stitchPrompt.state(userId) : undefined,
      // 一区切りの案内を見たかは、本人の分だけ入れる。
      outcomeBreakSeen: outcomeBreakSeenFor(this.sql, userId),
      // 個人の付箋から作るインタビューなので、本人の分だけ入れる。
      writingInterviews: this.writingInterviews.list(userId),
      aiRequests:
        phase.kind === "free" ? this.aiRequests.state(userId) : undefined,
      cardRequests:
        phase.kind === "free" && isContinuationRoom(this.sql)
          ? this.aiRequests.cards.list(userId)
          : undefined,
      freePresentation:
        phase.kind === "free" ? getFreePresentation(this.sql) : undefined,
      // 途中の額は本人の分だけ。ほかの人の額と途中の合計は入れない（ADR 0049）。
      // 結果は、フリーボードから決定へ進んだ後も見返せるよう、フェーズを問わず入れる。
      freeInvestment: {
        mine: myInvestments(this.sql, userId),
        eligible: isInvestmentEligible(this.sql, userId),
        result: getInvestmentResult(this.sql),
      },
      moveProtocolVersion: 1,
      shareProtocolVersion: 1,
      noteCreateProtocolVersion: 1,
      ...moveRevisions(this.sql),
      sharing: getSharingState(this.sql),
      notes,
      // フェーズ2では既存のフェーズ1グループも表示しない。
      groups: listBoardGroups(this.sql, userId, phase),
      members: listMembers(this.sql),
      aiSeats: listAiSeats(this.sql),
      phase,
      phaseRevision: getPhaseRevision(this.sql),
      ...(isAdditionalWriting(this.sql, phase)
        ? { isAdditionalWriting: true }
        : {}),
      pendingPhaseTransition: getPendingPhaseTransition(this.sql),
      rollbackTarget: getRollbackTarget(this.sql),
      rollbackRevision: Number(
        this.sql
          .exec("SELECT rollback_revision FROM room_state WHERE id=1")
          .one().rollback_revision,
      ),
      ideaMapSizeLevel: ideaMapState.sizeLevel,
      ideaMapSizeInitialized: ideaMapState.initialized,
      ideaMapDragging: ideaMapState.isDragging,
      decision:
        phase.kind === "step"
          ? getDecision(this.sql, phase.phase)
          : phase.kind === "free"
            ? getDecision(this.sql, 3)
            : null,
      outcomePublished:
        this.sql
          .exec("SELECT outcome_published FROM room_state WHERE id = 1")
          .one().outcome_published === 1,
      carryovers:
        phase.kind === "step" ? getCarryovers(this.sql, phase.phase) : [],
      completedVoterIds:
        phase.kind === "step" && isVotingStep(phase)
          ? listCompletedVoterIds(this.sql, phase.phase)
          : [],
      progress: getProgressState(
        this.sql,
        this.broadcaster,
        phase,
        getPhaseRevision(this.sql),
      ),
      advanceNotice: getAdvanceNotice(this.sql),
      timer: getTimerState(this.sql),
      serverNow: Date.now(),
    });
    // 今の発表者。フリーボードは発表（ADR 0048）の今の番の人、それ以外は共有の発表者。
    const sharing = getSharingState(this.sql);
    const activePresenterId =
      phase.kind === "free"
        ? currentFreePresenterId(this.sql)
        : sharing?.status === "active" &&
            sharing.startsAt === null &&
            sharing.currentIndex !== null
          ? (sharing.order[sharing.currentIndex]?.userId ?? null)
          : null;
    if (activePresenterId) {
      this.broadcaster.sendTo(ws, {
        type: "presenter-follow:status",
        presenterUserId: activePresenterId,
        isFollowed: this.broadcaster.isPresenterFollowed(activePresenterId),
      });
    }
    // フリーボードの発表では、入り直した聞く人へ今の視点を渡す（ADR 0048）。
    const presenterView =
      phase.kind === "free" && activePresenterId && activePresenterId !== userId
        ? this.broadcaster.presenterViewOf(activePresenterId)
        : null;
    if (activePresenterId && presenterView)
      this.broadcaster.sendTo(ws, {
        type: "view:updated",
        userId: activePresenterId,
        view: presenterView,
      });
  }
}
