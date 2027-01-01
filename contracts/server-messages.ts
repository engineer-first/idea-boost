// RoomDO → 画面の知らせ。画面（lib/room-client）がここで検証し、読めない物は捨てる。
import { z } from "zod";
import { AiRequestsStateSchema } from "./ai-requests";
import {
  AUTO_GROUPING_PROPOSAL_MAX_GROUPS,
  AutoGroupingRejectReasonSchema,
  AutoGroupingStatusSchema,
  AutoGroupingStyleSchema,
  AutoGroupSchema,
} from "./auto-grouping";
import { BoardBranchSchema, BoardBranchSideSchema } from "./board-branch";
import { BoardFeaturesStateSchema } from "./board-features";
import {
  BOARD_IMAGE_LIMIT,
  BoardImagePlacementSchema,
  BoardImageSchema,
} from "./board-image";
import { BoardModeSchema } from "./board-mode";
import { BOARD_SHAPE_LIMIT, BoardShapeSchema } from "./board-shape";
import { BoardStrokeSchema } from "./board-stroke";
import {
  GraphCardPositionSchema,
  GraphCardPositionsSchema,
  OutcomeItemPositionSchema,
  OutcomeItemPositionsSchema,
  PrdCardSchema,
  PrdCardWidthSchema,
  RoomContinuationSchema,
} from "./canvas-continuation";
import { CardRequestsSchema } from "./card-requests";
import { DemoRoomSchema } from "./demo-room";
import { FlowStepsSchema } from "./flow-steps";
import {
  FreeInvestmentEntrySchema,
  FreeInvestmentResultSchema,
  FreeInvestmentSnapshotSchema,
} from "./free-investment";
import { FreePresentationStateSchema } from "./free-presentation";
import { IdeaMapSettingsSchema } from "./idea-map-settings";
import { NoteStyleSchema } from "./note-style";
import { RoomPhaseSchema } from "./phase";
import { RecipeConsultStateSchema } from "./recipe-consult";
import { RoomNameSchema } from "./room-name";
import {
  AdvanceNoticeEndReasonSchema,
  AdvanceNoticeSchema,
  AiSeatSchema,
  BulkExclusionOperationIdSchema,
  CarryoverSchema,
  CursorPresenceSchema,
  DecisionSchema,
  GroupSchema,
  IdeaMapSizeLevelSchema,
  MemberSchema,
  MoveReceiptSchema,
  NEAR_NOTES_MAX,
  NoteDragIdSchema,
  NoteSchema,
  OptimisticOperationIdSchema,
  PendingPhaseTransitionSchema,
  PhaseProgressMessageSchema,
  PhaseProgressSchema,
  PresenterViewSchema,
  ProtocolUserIdSchema,
  ShareReceiptSchema,
  SharingStateSchema,
  TimerMillisecondsSchema,
  TimerStateSchema,
} from "./room-protocol";
import {
  SHARING_REACTION_FAIR_SHARE,
  SharingReactionCountSchema,
  SharingReactionKindSchema,
} from "./sharing-reactions";
import { SkippedStepsSchema } from "./skipped-steps";
import { StartPhaseSchema } from "./start-phase";
import { StepMinutesMapSchema } from "./step-minutes";
import {
  StitchPromptExamplesSchema,
  StitchPromptStateSchema,
} from "./stitch-prompt";
import {
  TouchScreenStateSchema,
  TouchScreenStatesSchema,
  TouchWritingsSchema,
} from "./touch-screen-ops";
import { WordSwapPartsSchema } from "./word-swaps";
import {
  WRITING_INTERVIEW_ROOM_LIMIT,
  WritingInterviewSchema,
} from "./writing-interview";

export const ServerMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("reaction:received"),
    id: z.guid(),
    // 誰の反応かは載せない。送った人も受け取る人も、匿名のまま見る。
    kind: SharingReactionKindSchema,
    // 連打をまとめた回数。1回なら省く。
    count: SharingReactionCountSchema.optional(),
    // 同じ人が直近3秒に押した回数（上限で止める。0なら省く）。1人の連打で、ほかの人の場所をふさがないために使う。
    recent: z.int().min(1).max(SHARING_REACTION_FAIR_SHARE).optional(),
    phaseRevision: z.int().nonnegative(),
  }),
  z.object({
    type: z.literal("room:renamed"),
    name: RoomNameSchema,
    operationId: z.guid(),
  }),
  z.object({
    type: z.literal("room:entry-lock-changed"),
    locked: z.boolean(),
    operationId: z.guid(),
  }),
  z.object({
    type: z.literal("room:step-minutes-changed"),
    stepMinutes: StepMinutesMapSchema,
    operationId: z.guid(),
  }),
  z.object({
    type: z.literal("room:idea-map-settings-changed"),
    ideaMapSettings: IdeaMapSettingsSchema,
    operationId: z.guid(),
  }),
  z.object({
    type: z.literal("room:skipped-steps-changed"),
    skippedSteps: SkippedStepsSchema,
    operationId: z.guid(),
  }),
  // ステップの並びが変わった（並べ替え、または外すステップ・始めるフェーズの選び直し）。
  z.strictObject({
    type: z.literal("room:flow-steps-changed"),
    steps: FlowStepsSchema,
    operationId: z.guid(),
  }),
  z.strictObject({
    type: z.literal("room:start-phase-changed"),
    startPhase: StartPhaseSchema,
    operationId: z.guid(),
  }),
  z.strictObject({
    type: z.literal("room:board-mode-changed"),
    boardMode: BoardModeSchema,
    operationId: z.guid(),
  }),
  z.strictObject({
    type: z.literal("room:board-features-changed"),
    features: BoardFeaturesStateSchema,
    operationId: z.guid(),
  }),
  z.strictObject({
    type: z.literal("room:note-style-changed"),
    noteStyle: NoteStyleSchema,
    operationId: z.guid(),
  }),
  z.strictObject({
    type: z.literal("stroke:added"),
    stroke: BoardStrokeSchema,
  }),
  z.strictObject({
    type: z.literal("stroke:deleted"),
    strokeId: z.guid(),
  }),
  z.strictObject({
    type: z.literal("shape:added"),
    shape: BoardShapeSchema,
  }),
  z.strictObject({
    type: z.literal("shape:updated"),
    shapes: z.array(BoardShapeSchema).min(1).max(BOARD_SHAPE_LIMIT),
  }),
  z.strictObject({
    type: z.literal("shape:deleted"),
    shapeIds: z.array(z.guid()).min(1).max(BOARD_SHAPE_LIMIT),
  }),
  z.strictObject({
    type: z.literal("image:added"),
    image: BoardImageSchema,
  }),
  z.strictObject({
    type: z.literal("image:placed"),
    placements: z
      .array(BoardImagePlacementSchema)
      .min(1)
      .max(BOARD_IMAGE_LIMIT),
  }),
  z.strictObject({
    type: z.literal("image:deleted"),
    imageId: z.guid(),
  }),
  z.strictObject({
    type: z.literal("branch:added"),
    branch: BoardBranchSchema,
  }),
  // 兄弟の順を変えた。子を兄弟のうち beforeChildId の前へ動かす（null は最後）。
  // branch:added と分けて送るので、これを知らない古いタブも枝の形は合う（順だけ読み込み直しまで前のまま）。
  z.strictObject({
    type: z.literal("branch:reordered"),
    childId: z.guid(),
    beforeChildId: z.guid().nullable(),
  }),
  z.strictObject({
    type: z.literal("branch:deleted"),
    childId: z.guid(),
  }),
  // 根のすぐ下の枝の向きを変えた。左へ伸ばした枝は branch:added より先に送り、右に一度出さない。
  // branch:added と分けて送るので、これを知らない古いタブも枝の形は合う（向きは右のまま）。
  z.strictObject({
    type: z.literal("branch:sided"),
    childId: z.guid(),
    side: BoardBranchSideSchema,
  }),
  // AI への相談の結果。相談した人の操作 ID を付けて全員へ送る。
  z.strictObject({
    type: z.literal("room:recipe-consulted"),
    recipeConsult: RecipeConsultStateSchema,
    operationId: z.guid(),
  }),
  // インタビューが出た（ADR 0056）。付箋を書いた本人だけへ。聞くことだけを運ぶ。
  z.strictObject({
    type: z.literal("writing-interview:ready"),
    interview: WritingInterviewSchema,
  }),
  // 一区切りの案内を見たことを覚えた。本人の接続にだけ返す。
  z.strictObject({
    type: z.literal("outcome-break:updated"),
    seen: z.literal(true),
  }),
  // 依頼文の雛形の、埋める所の例の状態。頼んだ人の操作 ID を付けて中の参加者全員へ送る。
  z.strictObject({
    type: z.literal("stitch-prompt:examples-updated"),
    examples: StitchPromptExamplesSchema,
    operationId: z.guid(),
  }),
  // フリーボードの発表。やめたら null。参加者全員へ同じ形で配る。
  z.strictObject({
    type: z.literal("free-presentation:updated"),
    presentation: FreePresentationStateSchema.nullable(),
  }),
  // 自分が入れた額。本人の接続にだけ送る。
  z.strictObject({
    type: z.literal("free-investment:mine"),
    presentationId: z.guid(),
    entries: z.array(FreeInvestmentEntrySchema).max(100),
  }),
  // 続きのキャンバスの PRD の札の位置（ADR 0052）。幅は入れない（前の版の画面が読める形のまま）。
  z.strictObject({
    type: z.literal("prd-card:updated"),
    card: PrdCardSchema,
  }),
  // PRD の札の幅を変えた（ADR 0068）。位置と幅を一度に運ぶ。幅を知らない前の版の画面は読み飛ばし、
  // 続けて送る prd-card:updated で位置だけ受け取る。
  z.strictObject({
    type: z.literal("prd-card:resized"),
    card: PrdCardSchema,
    width: PrdCardWidthSchema,
  }),
  // 続きのキャンバスの AI と PRD のカードの盤面の位置。在籍者全員に送る。
  z.strictObject({
    type: z.literal("graph-card:moved"),
    position: GraphCardPositionSchema,
  }),
  // 続きのキャンバスのまとめマップと次に試すことの札の盤面の位置。在籍者全員に送る。
  z.strictObject({
    type: z.literal("outcome-item:moved"),
    position: OutcomeItemPositionSchema,
  }),
  // 触れる画面案の今の形（ADR 0074）。在籍者全員に送る。だれが直したかは入れない。
  z.strictObject({
    type: z.literal("touch-screen:updated"),
    screen: TouchScreenStateSchema,
    operationId: OptimisticOperationIdSchema.optional(),
  }),
  // ほかの人が今書いている文の一覧。受け取る人ごとに、自分の分を除いて送る。
  z.strictObject({
    type: z.literal("touch-screen:writings"),
    writings: TouchWritingsSchema,
  }),
  // 自分の AI への依頼と、自分の AI が待ち受けているか（ADR 0057）。本人にだけ送る。
  z.strictObject({
    type: z.literal("ai-requests:updated"),
    state: AiRequestsStateSchema,
  }),
  // カードについての自分の AI への依頼（ADR 0075）。本人にだけ送る。
  z.strictObject({
    type: z.literal("card-requests:updated"),
    requests: CardRequestsSchema,
  }),
  // 元の成果のグラフのカードに答えが入った。中身は入れず、画面が読み直す合図だけを在籍者全員に送る。
  z.strictObject({ type: z.literal("outcome-graph:changed") }),
  // 全部締め切った後の案ごとの合計。次の発表を始めると null。
  z.strictObject({
    type: z.literal("free-investment:result"),
    result: FreeInvestmentResultSchema.nullable(),
  }),
  z.strictObject({
    type: z.literal("note:share:result"),
    operationId: OptimisticOperationIdSchema,
    status: z.enum(["committed", "rejected", "unknown", "expired"]),
    reason: z.string().optional(),
    receipt: ShareReceiptSchema.optional(),
  }),
  z.strictObject({
    type: z.literal("member:removed"),
    targetUserId: ProtocolUserIdSchema,
    operationId: OptimisticOperationIdSchema,
  }),

  z.object({
    type: z.literal("sharing:updated"),
    sharing: SharingStateSchema,
    timer: TimerStateSchema,
    serverNow: TimerMillisecondsSchema,
  }),
  z.object({
    type: z.literal("snapshot"),
    roomName: z.string().nullable().optional(),
    // 入室を締め切っているか。旧サーバーとの入れ替え中は欠落を「締め切っていない」とする。
    entryLocked: z.boolean().optional(),
    // 変えたステップだけの目安の時間。欠落は「すべて既定」とする。
    stepMinutes: StepMinutesMapSchema.optional(),
    // 2軸マップの設定。欠落は旧サーバーで、変えられない（既定のまま）とする。
    ideaMapSettings: IdeaMapSettingsSchema.optional(),
    // 開始待ちで外したステップ。欠落は旧サーバーで、外せない（すべて行う）とする。
    skippedSteps: SkippedStepsSchema.optional(),
    // ステップの並び（ADR 0045）。欠落は旧サーバーで、外したステップと始めるフェーズから読む。
    flowSteps: FlowStepsSchema.optional(),
    // AI への流れの相談。欠落は旧サーバーか AI を使えない環境で、相談の欄を出さない。
    recipeConsult: RecipeConsultStateSchema.optional(),
    // 続きのルームのフリーボードで、本人の下書きと例の状態。ほかの人の下書きは入らない。
    stitchPrompt: StitchPromptStateSchema.optional(),
    // 続きのルームで、本人が一区切りの案内をもう見たか。欠落は続きのルームでないか旧サーバー。
    outcomeBreakSeen: z.boolean().optional(),
    // 本人に出たインタビュー（ADR 0056）。欠落は旧サーバーか、まだ出ていない。
    writingInterviews: z
      .array(WritingInterviewSchema)
      .max(WRITING_INTERVIEW_ROOM_LIMIT)
      .optional(),
    /** 続きのキャンバスの PRD の札（ADR 0052）。続きのルームのフリーボードだけ。まだ置いていなければ null。 */
    prdCard: PrdCardSchema.nullable().optional(),
    /** 角を引いて変えた PRD の札の幅（ADR 0068）。欠落は変えていない札か、旧サーバー。 */
    prdCardWidth: PrdCardWidthSchema.optional(),
    /** 続きのキャンバスで動かした AI と PRD のカードの位置。続きのルームのフリーボードだけ。 */
    graphPositions: GraphCardPositionsSchema.optional(),
    /** 続きのキャンバスで動かしたまとめマップと次に試すことの札の位置。続きのルームのフリーボードだけ。 */
    outcomeItemPositions: OutcomeItemPositionsSchema.optional(),
    /** 触れる画面案（ADR 0074）と、ほかの人が今書いている文。続きのルームのフリーボードだけ。 */
    touchScreens: TouchScreenStatesSchema.optional(),
    touchWritings: TouchWritingsSchema.optional(),
    /** 自分の AI への依頼（ADR 0057）。続きのルームのフリーボードで、本人の分だけ。 */
    aiRequests: AiRequestsStateSchema.optional(),
    /** カードについての自分の AI への依頼（ADR 0075）。本人の分だけ。 */
    cardRequests: CardRequestsSchema.optional(),
    // フリーボードの発表。欠落は旧サーバーかフリーボード以外、null は発表していない。
    freePresentation: FreePresentationStateSchema.nullable().optional(),
    freeInvestment: FreeInvestmentSnapshotSchema.optional(),
    // 進め方。欠落は旧サーバーで、流れに沿って進める（選べない）とする。
    boardMode: BoardModeSchema.optional(),
    // 始めるフェーズ。欠落は旧サーバーで、課題から始める（選べない）とする。
    startPhase: StartPhaseSchema.optional(),
    // 展示のデモのルーム。欠落はふつうのルーム。
    demo: DemoRoomSchema.optional(),
    // フリーボードで使う機能。欠落は旧サーバーで、既定のとおり使える（切り替えられない）。
    boardFeatures: BoardFeaturesStateSchema.optional(),
    // 盤面の付箋の形。欠落は旧サーバーで、付箋型のまま（選べない）。
    noteStyle: NoteStyleSchema.optional(),
    // フリーボードのペンの線。欠落は旧サーバーかフリーボード以外。
    strokes: z.array(BoardStrokeSchema).optional(),
    // フリーボードの図形・線・矢印・文字（ADR 0060）。欠落は旧サーバーかフリーボード以外。
    shapes: z.array(BoardShapeSchema).optional(),
    // フリーボードの画面のカード。欠落は旧サーバーかフリーボード以外。
    images: z.array(BoardImageSchema).optional(),
    // フリーボードの枝。欠落は旧サーバーかフリーボード以外。
    branches: z.array(BoardBranchSchema).optional(),
    // 根の左へ伸ばした枝の子。欠落は旧サーバーかフリーボード以外で、どれも右。
    leftBranches: z.array(z.guid()).optional(),
    // 成果から続けたルームの、引き継いだ札と元の成果（ADR 0044）。欠落は続きのルームではない。
    continuation: RoomContinuationSchema.optional(),
    moveProtocolVersion: z.literal(1).optional(),
    shareProtocolVersion: z.literal(1).optional(),
    noteCreateProtocolVersion: z.literal(1).optional(),
    groupRevision: z.int().nonnegative().optional(),
    mapRevision: z.int().nonnegative().optional(),
    sharing: SharingStateSchema.nullable().optional(),
    notes: z.array(NoteSchema),
    groups: z.array(GroupSchema).optional(),
    members: z.array(MemberSchema),
    // 欠落は旧サーバー。AI の席は members に入れない（発表順・接続中に数えない）。
    aiSeats: z.array(AiSeatSchema).optional(),
    phase: RoomPhaseSchema,
    phaseRevision: z.int().nonnegative().default(0),
    // RoomDOの工程履歴に基づく現在フェーズの追加執筆。開閉状態は同期しない。
    isAdditionalWriting: z.boolean().optional(),
    rollbackTarget: RoomPhaseSchema.nullable().optional(),
    rollbackRevision: z.int().nonnegative().optional(),
    pendingPhaseTransition: PendingPhaseTransitionSchema.nullable().optional(),
    decision: DecisionSchema.nullable(),
    outcomePublished: z.boolean().optional(),
    // 個人付箋の本文・作者別枚数は含めず、マップの共有状態だけを復元する。
    ideaMapSizeLevel: IdeaMapSizeLevelSchema.optional(),
    ideaMapSizeInitialized: z.boolean().optional(),
    ideaMapDragging: z.boolean().optional(),
    // 現在フェーズより前のフェーズで確定した決定の一覧（フェーズ昇順）。
    carryovers: z.array(CarryoverSchema),
    // 投票中に全票を使い切ったメンバーの userId だけを共有する。
    // 投票先・票種別ごとの残数・カーソル位置は含めない。
    completedVoterIds: z.array(z.guid()),
    progress: PhaseProgressSchema.optional(),
    // 進行中の予告。再接続した人にも残り時間を同じに見せる。
    advanceNotice: AdvanceNoticeSchema.nullable().optional(),
    timer: TimerStateSchema,
    serverNow: TimerMillisecondsSchema,
  }),
  z.object({
    type: z.literal("note:inserted"),
    note: NoteSchema,
    operationId: OptimisticOperationIdSchema.optional(),
  }),
  z.strictObject({
    type: z.literal("note:content-saved"),
    operationId: OptimisticOperationIdSchema,
    noteId: z.guid(),
    contentRevision: z.int().nonnegative(),
  }),
  PhaseProgressMessageSchema,
  z.strictObject({
    type: z.literal("note:content-status-result"),
    operationId: OptimisticOperationIdSchema,
    status: z.enum(["accepted", "unknown"]),
    noteId: z.guid().optional(),
    contentRevision: z.int().nonnegative().optional(),
  }),
  z.object({
    type: z.literal("note:updated"),
    note: NoteSchema,
    operationId: OptimisticOperationIdSchema.optional(),
  }),
  z.object({ type: z.literal("note:deleted"), noteId: z.guid() }),
  z.object({
    type: z.literal("note:bulk-excluded"),
    operationId: BulkExclusionOperationIdSchema,
    count: z.int().nonnegative(),
    // 段階デプロイ中に旧 Worker の手動確定通知も受け取れるよう、
    // source がない既存形式は manual として補完する。
    source: z.enum(["manual", "phase-transition"]).default("manual"),
  }),
  z.object({
    type: z.literal("note:bulk-restored"),
    operationId: BulkExclusionOperationIdSchema,
    count: z.int().nonnegative(),
  }),
  z.strictObject({
    type: z.literal("note:move:result"),
    operationId: OptimisticOperationIdSchema,
    status: z.enum([
      "active",
      "accepted",
      "rejected",
      "cancelled",
      "expired",
      "unknown",
    ]),
    reason: z.string().optional(),
    receipt: MoveReceiptSchema.optional(),
  }),
  // 非永続の途中位置。本文・投票・分類を含めない。
  z.strictObject({
    type: z.literal("notes:move-preview"),
    operationId: OptimisticOperationIdSchema,
    userId: z.guid(),
    phaseRevision: z.int().nonnegative(),
    sequence: z.int().positive(),
    leaseMs: z.int().positive().max(15000),
    positions: z
      .array(
        z.strictObject({
          noteId: z.guid(),
          x: z.number().finite(),
          y: z.number().finite(),
          positionRevision: z.int().nonnegative(),
          visibilityRevision: z.int().nonnegative(),
        }),
      )
      .min(1)
      .max(256),
  }),
  z.strictObject({
    type: z.literal("notes:move-ended"),
    operationId: OptimisticOperationIdSchema,
  }),
  z.strictObject({
    type: z.literal("notes:moved"),
    operationId: OptimisticOperationIdSchema.optional(),
    notes: z.array(NoteSchema),
    groups: z.array(GroupSchema),
    groupRevision: z.int().nonnegative(),
  }),
  z.object({
    type: z.literal("note:drag:result"),
    dragId: NoteDragIdSchema,
    accepted: z.boolean(),
  }),
  z.object({
    type: z.literal("group:updated"),
    groupRevision: z.int().nonnegative().optional(),
    group: GroupSchema,
  }),
  z.object({
    type: z.literal("group:deleted"),
    groupRevision: z.int().nonnegative().optional(),
    groupId: z.guid(),
  }),
  // AI でグループ分けの準備状態。付箋の本文や分け方は含めない。
  z.strictObject({
    type: z.literal("group:auto:state"),
    status: AutoGroupingStatusSchema,
    reason: z.enum(["disabled", "limit"]).optional(),
  }),
  // 案を見る要求への返事。押した人だけに送る。本文と位置は含めず、画面が持つ共有付箋の ID で示す。
  // 出せないときは groups を空にして reason で理由の種類を返す。
  z.strictObject({
    type: z.literal("group:auto:proposal"),
    operationId: OptimisticOperationIdSchema,
    groups: z
      .array(z.strictObject(AutoGroupSchema.shape))
      .max(AUTO_GROUPING_PROPOSAL_MAX_GROUPS),
    reason: AutoGroupingRejectReasonSchema.optional(),
    style: AutoGroupingStyleSchema.optional(),
  }),
  // 意味の近い付箋（近い順）。頼んだ接続だけに送り、本文は含めない。
  // 見つからない・遅い・失敗・上限は、どれも空にして区別しない。
  z.strictObject({
    type: z.literal("note:search-near:result"),
    requestId: z.guid(),
    noteIds: z.array(z.guid()).max(NEAR_NOTES_MAX),
  }),
  // 「言葉をつまむ」の言葉。頼んだ接続だけに送る。retryable は、もう一度頼めるか。
  z.discriminatedUnion("status", [
    z.strictObject({
      type: z.literal("word-swaps:result"),
      requestId: z.guid(),
      status: z.literal("ready"),
      parts: WordSwapPartsSchema,
    }),
    z.strictObject({
      type: z.literal("word-swaps:result"),
      requestId: z.guid(),
      status: z.literal("failed"),
      retryable: z.boolean(),
    }),
  ]),
  // 分類内容が不可視でも、共有の競合検査版は現在memberへ同期する。
  z.strictObject({
    type: z.literal("group:revision"),
    groupRevision: z.int().nonnegative(),
  }),
  z.strictObject({
    type: z.literal("member:renamed"),
    member: MemberSchema,
    operationId: z.guid(),
  }),
  z.object({
    type: z.literal("member_joined"),
    member: MemberSchema,
  }),
  z.strictObject({
    type: z.literal("ai-seat:joined"),
    seat: AiSeatSchema,
  }),
  // 持ち主かルームの参加者が AI の席を外した（ADR 0055）。席は参加者の一覧から消えるが、付箋と票の AI の印は残る。
  z.strictObject({
    type: z.literal("ai-seat:left"),
    seatId: z.guid(),
  }),
  z.strictObject({
    type: z.literal("member:avatar-updated"),
    member: MemberSchema,
    operationId: z.guid(),
  }),
  z.object({
    type: z.literal("member_left"),
    userId: z.guid(),
    // ほかの参加者に外された場合だけ、外した人を載せる。自分で退出した場合は無い。
    removedByUserId: z.guid().optional(),
  }),
  z.strictObject({
    type: z.literal("member_vote_status"),
    userId: z.guid(),
    isComplete: z.boolean(),
  }),
  z.object({ type: z.literal("cursor:updated"), cursor: CursorPresenceSchema }),
  z.object({
    type: z.literal("cursor:drag-ended"),
    userId: z.guid(),
  }),
  z.object({ type: z.literal("cursor:left"), userId: z.guid() }),
  // 発表者の視点を参加者へ一時的に中継する。視点は永続化しない。
  z.strictObject({
    type: z.literal("view:updated"),
    userId: z.guid(),
    view: PresenterViewSchema,
  }),
  z.strictObject({
    type: z.literal("presenter-follow:status"),
    presenterUserId: z.guid(),
    isFollowed: z.boolean(),
  }),
  // start_phase 成功時（ロビー離脱）にも phase:next 成功時にも使う。
  z.object({
    type: z.literal("phase:updated"),
    groupRevision: z.int().nonnegative().optional(),
    mapRevision: z.int().nonnegative().optional(),
    phase: RoomPhaseSchema,
    phaseRevision: z.int().nonnegative().default(0),
    // RoomDOの工程履歴に基づく現在フェーズの追加執筆。開閉状態は同期しない。
    isAdditionalWriting: z.boolean().optional(),
    rollbackTarget: RoomPhaseSchema.nullable().optional(),
    rollbackRevision: z.int().nonnegative().optional(),
    // 決定の後に同じフェーズのステップが続く並びで、進んだ後も残っている決定。無ければ未決定。
    decision: DecisionSchema.nullable().optional(),
  }),
  // 予告の開始（notice あり）と、進行以外での終了（notice: null と理由）。
  // 進んだときは phase:updated だけを配り、クライアントは工程の更新で予告を消す。
  z.strictObject({
    type: z.literal("phase:notice"),
    notice: AdvanceNoticeSchema.nullable(),
    reason: AdvanceNoticeEndReasonSchema.optional(),
    serverNow: TimerMillisecondsSchema,
  }),
  z.strictObject({
    type: z.literal("phase:save-requested"),
    ...PendingPhaseTransitionSchema.shape,
  }),
  z.object({
    type: z.literal("decision:updated"),
    decision: DecisionSchema.nullable(),
  }),
  z.object({
    type: z.literal("outcome:published"),
    published: z.literal(true),
  }),
  z.strictObject({
    type: z.literal("idea-map:state"),
    mapRevision: z.int().nonnegative().optional(),
    sizeLevel: IdeaMapSizeLevelSchema,
    initialized: z.boolean(),
    isDragging: z.boolean(),
  }),
  z.object({
    type: z.literal("timer:updated"),
    timer: TimerStateSchema,
    serverNow: TimerMillisecondsSchema,
  }),
  z.object({
    type: z.literal("error"),
    code: z.enum([
      "invalid-message",
      "forbidden",
      "not-found",
      "phase-not-ready",
      "phase-confirmation-required",
      "phase-confirmation-stale",
      "content-conflict",
    ]),
    message: z.string(),
    // 楽観操作に起因する拒否だけが持つ。汎用エラーは省略する。
    operationId: OptimisticOperationIdSchema.optional(),
    // 本人が知って直す必要のある失敗（保存できない・上限）だけが持つ。クライアントは直るまで画面に出す。
    // 持たない断りは、遅れて届いた操作などの行き違いで、人は何もしなくてよい（画面に出さない）。
    kind: z.literal("failure").optional(),
  }),
]);

export type ServerMessage = z.infer<typeof ServerMessageSchema>;

export function parseServerMessage(raw: unknown): ServerMessage | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed = ServerMessageSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
