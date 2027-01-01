// 画面 → RoomDO の操作。RoomDO がここで検証し、形の違う物は受けない。
// 画面は型だけを使う（room-protocol.ts の ClientMessage）。検証を画面へ送らないため、画面のコードから値を import しない。
// 操作を足すとき、作者（authorId）とルーム（roomId）を受け取る欄は作らない（room-protocol.ts の不変条件）。
import { z } from "zod";
import { AiRequestCreateSchema, AiRequestIdSchema } from "./ai-requests";
import { AutoGroupingStyleSchema } from "./auto-grouping";
import { BoardBranchSideSchema } from "./board-branch";
import { BoardFeaturesSchema } from "./board-features";
import { BOARD_IMAGE_LIMIT, BoardImagePlacementSchema } from "./board-image";
import { BoardModeSchema } from "./board-mode";
import {
  BOARD_SHAPE_LIMIT,
  BoardShapeDraftSchema,
  BoardShapeUpdateSchema,
} from "./board-shape";
import { BOARD_STROKE_LIMIT, BoardStrokeDraftSchema } from "./board-stroke";
import {
  GraphCardPositionSchema,
  OutcomeItemPositionSchema,
  PrdCardSchema,
  PrdCardWidthSchema,
} from "./canvas-continuation";
import { CardRequestCreateSchema } from "./card-requests";
import { DemoNoteSetIdSchema } from "./demo-notes";
import { DemoThemeIdSchema } from "./demo-room";
import { FlowStepsSchema } from "./flow-steps";
import {
  FreeInvestmentAmountSchema,
  FreeInvestmentBudgetSchema,
} from "./free-investment";
import {
  FREE_PRESENTATION_ORDER_MAX,
  FreePresentationOrderSchema,
  FreePresentationResultSchema,
} from "./free-presentation";
import { IdeaMapSettingsSchema } from "./idea-map-settings";
import { NoteCommentBodySchema } from "./note-comment";
import { NoteStyleSchema } from "./note-style";
import { RoomPhaseSchema } from "./phase";
import { RecipeConsultSceneSchema } from "./recipe-consult";
import { RoomNameSchema } from "./room-name";
import {
  BulkExclusionOperationIdSchema,
  DotVoteKindSchema,
  FreeBoardPlacementAreaSchema,
  GROUP_ARRANGE_NOTES_MAX,
  GroupSchema,
  IdeaMapSizeLevelSchema,
  MoveCancelReasonSchema,
  MoveDeltaSchema,
  MoveTargetSchema,
  NEAR_NOTE_QUERY_MAX_LENGTH,
  NOTE_CONTENT_MAX_LENGTH,
  NoteDragIdSchema,
  NoteFontSizeSchema,
  NotePositionSchema,
  OptimisticOperationIdSchema,
  PresenterViewSchema,
  ProtocolUserIdSchema,
  RoomDisplayNameSchema,
  RUNOFF_CANDIDATES_MAX,
  TIMER_MAX_DURATION_MS,
  VoteOperationIdSchema,
  VoteStickerCoordinateSchema,
} from "./room-protocol";
import {
  SharingReactionCountSchema,
  SharingReactionKindSchema,
} from "./sharing-reactions";
import { SkippedStepsSchema } from "./skipped-steps";
import { StartPhaseSchema } from "./start-phase";
import { StepMinutesKeySchema, StepMinutesSchema } from "./step-minutes";
import { StitchPromptDraftSchema } from "./stitch-prompt";
import { TouchOpsSchema, TouchWritingSchema } from "./touch-screen-ops";

export const ClientMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("member:cycle-avatar"),
    operationId: z.guid(),
  }),
  z.strictObject({
    type: z.literal("reaction:send"),
    kind: SharingReactionKindSchema,
    // 連打をまとめた回数。1回なら省く。
    count: SharingReactionCountSchema.optional(),
    phaseRevision: z.int().nonnegative(),
  }),
  z.strictObject({
    type: z.literal("room:rename"),
    name: RoomNameSchema,
    operationId: z.guid(),
  }),
  // 入室の締め切り（true）と解除（false）。中の参加者なら誰でもできる（ADR 0025）。
  z.strictObject({
    type: z.literal("room:entry-lock"),
    locked: z.boolean(),
    operationId: z.guid(),
  }),
  // ステップの目安の時間を変える。開始待ちの間、中の参加者なら誰でもできる（ADR 0025）。
  z.strictObject({
    type: z.literal("room:step-minutes"),
    step: StepMinutesKeySchema,
    minutes: StepMinutesSchema,
    operationId: z.guid(),
  }),
  // 2軸マップの軸の名前と背景の型を変える。開始待ちの間、中の参加者なら誰でもできる。
  z.strictObject({
    type: z.literal("room:idea-map-settings"),
    settings: IdeaMapSettingsSchema,
    operationId: z.guid(),
  }),
  // 外すステップを丸ごと送る。開始待ちの間、中の参加者なら誰でもできる（ADR 0025）。
  z.strictObject({
    type: z.literal("room:skipped-steps"),
    skippedSteps: SkippedStepsSchema,
    operationId: z.guid(),
  }),
  // ステップの並びを丸ごと送る（ADR 0045）。開始待ちの間、中の参加者なら誰でもできる（ADR 0025）。
  z.strictObject({
    type: z.literal("room:flow-steps"),
    steps: FlowStepsSchema,
    operationId: z.guid(),
  }),
  // 始めるフェーズ（課題から／アイデアから）を選ぶ。開始待ちの間、中の参加者なら誰でもできる（ADR 0025）。
  z.strictObject({
    type: z.literal("room:start-phase"),
    startPhase: StartPhaseSchema,
    operationId: z.guid(),
  }),
  // 展示のデモのルームにする。開始待ちの間、ルームを作った人だけができる。
  z.strictObject({
    type: z.literal("demo:setup"),
    theme: DemoThemeIdSchema,
  }),
  // デモの今のステップに、RoomDO が持つ見本を入れる。作った人だけができる。
  z.strictObject({
    type: z.literal("demo:fill"),
    expectedPhaseRevision: z.int().nonnegative(),
  }),
  // 進め方（流れに沿う／フリーボード）を選ぶ。開始待ちの間、中の参加者なら誰でもできる（ADR 0025）。
  z.strictObject({
    type: z.literal("room:board-mode"),
    boardMode: BoardModeSchema,
    operationId: z.guid(),
  }),
  // フリーボードで使う機能のオン・オフ。開始待ちでもその場でも、中の参加者なら誰でも切り替えられる。
  z.strictObject({
    type: z.literal("room:board-features"),
    features: BoardFeaturesSchema,
    operationId: z.guid(),
  }),
  // 盤面の付箋の形（付箋型・ふきだし型）。開始待ちの間、中の参加者なら誰でも選べる。
  z.strictObject({
    type: z.literal("room:note-style"),
    noteStyle: NoteStyleSchema,
    operationId: z.guid(),
  }),
  // フリーボードのペン。描き終えた線を 1 本ずつ送る。消すのは id で、誰の線でも消せる（消しゴム）。
  z.strictObject({
    type: z.literal("stroke:add"),
    stroke: BoardStrokeDraftSchema,
  }),
  z.strictObject({
    type: z.literal("stroke:delete"),
    strokeId: z.guid(),
  }),
  // 消しゴムの 1 なぞりで消す線をまとめて送る。取り消しは、消した線をまとめて戻す。
  // 戻すのは id だけで、線の形と描いた人は RoomDO の控えから戻す（画面に書き換えさせない）。
  z.strictObject({
    type: z.literal("stroke:erase"),
    strokeIds: z.array(z.guid()).min(1).max(BOARD_STROKE_LIMIT),
  }),
  z.strictObject({
    type: z.literal("stroke:restore"),
    strokeIds: z.array(z.guid()).min(1).max(BOARD_STROKE_LIMIT),
  }),
  // フリーボードの図形・線・矢印・文字（ADR 0060）。id は置く人の画面で作り、置いた人と重なり順は RoomDO が決める。
  // 書き換えは物ごとに全部の形を送る（後から届いたほうを残す）。消えた物・種類の違う書き換えは何もしない。
  // 戻すのは id だけで、形と置いた人は RoomDO の控えから戻す（画面に書き換えさせない）。
  z.strictObject({
    type: z.literal("shape:add"),
    shape: BoardShapeDraftSchema,
  }),
  z.strictObject({
    type: z.literal("shape:update"),
    shapes: z.array(BoardShapeUpdateSchema).min(1).max(BOARD_SHAPE_LIMIT),
  }),
  z.strictObject({
    type: z.literal("shape:delete"),
    shapeIds: z.array(z.guid()).min(1).max(BOARD_SHAPE_LIMIT),
  }),
  z.strictObject({
    type: z.literal("shape:restore"),
    shapeIds: z.array(z.guid()).min(1).max(BOARD_SHAPE_LIMIT),
  }),
  // フリーボードの画面のカード。置くのは HTTP（中身が大きい）で、ここでは動かす・並べる・消す・戻すだけ。
  // 動かすのも「横に並べる」も、その取り消しも、位置と大きさをまとめて送る。誰の画面でも動かせる。
  z.strictObject({
    type: z.literal("image:place"),
    placements: z
      .array(BoardImagePlacementSchema)
      .min(1)
      .max(BOARD_IMAGE_LIMIT),
  }),
  z.strictObject({
    type: z.literal("image:delete"),
    imageId: z.guid(),
  }),
  // 消した画面を戻す。誰が消した画面でも戻せる（取り消しは消した人の画面から送る）。
  z.strictObject({
    type: z.literal("image:undelete"),
    imageId: z.guid(),
  }),
  // フリーボードの枝。選んだ付箋（親）から枝を伸ばして子の付箋を書く。置き場所と作者はサーバーが決める。
  z.strictObject({
    type: z.literal("branch:grow"),
    parentId: z.guid(),
    content: z
      .string()
      .trim()
      .min(1)
      .max(NOTE_CONTENT_MAX_LENGTH, "本文は2000文字以内で入力してください。"),
    // 根から伸ばすとき、根の左右のどちらへ伸ばすか。無ければ右。
    side: BoardBranchSideSchema.optional(),
    operationId: OptimisticOperationIdSchema,
  }),
  // 板にある付箋どうしを枝でつなぐ。子がほかの親とつながっていれば、つなぎ直す。
  // beforeChildId を付けると、親の子のうちその子の前へ入れる（null は最後）。同じ親のままなら並べ替え。
  z.strictObject({
    type: z.literal("branch:connect"),
    parentId: z.guid(),
    childId: z.guid(),
    beforeChildId: z.guid().nullable().optional(),
    // 根のすぐ下の枝を根の左右のどちらへ置くか。同じ親のままなら向きだけ変える。
    // 無ければ、同じ親のままなら今の向きのまま、別の親へつなぎ直すなら右。
    side: BoardBranchSideSchema.optional(),
  }),
  // 子から親への枝を外す。付箋はそのまま残る。
  z.strictObject({
    type: z.literal("branch:disconnect"),
    childId: z.guid(),
  }),
  // 開始待ちで「どんな場面？」を AI に相談する。中の参加者なら誰でも、部屋で 2 回まで。
  z.strictObject({
    type: z.literal("room:recipe-consult"),
    scene: RecipeConsultSceneSchema,
    operationId: z.guid(),
  }),
  // 続きのキャンバスの PRD の札を置く（ADR 0052）。もう札があれば置かず、押した人へ今の札を返す。
  z.strictObject({
    type: z.literal("prd-card:place"),
    x: PrdCardSchema.shape.x,
    y: PrdCardSchema.shape.y,
  }),
  z.strictObject({
    type: z.literal("prd-card:move"),
    x: PrdCardSchema.shape.x,
    y: PrdCardSchema.shape.y,
  }),
  // 札の角を引いて幅を変える。左や上の角を引くと左上の位置も変わるので、一緒に送る。
  z.strictObject({
    type: z.literal("prd-card:resize"),
    x: PrdCardSchema.shape.x,
    y: PrdCardSchema.shape.y,
    width: PrdCardWidthSchema,
  }),
  // 続きのキャンバスの AI と PRD のカードを盤面で動かす。元の成果のカードの位置は変えない。
  z.strictObject({
    type: z.literal("graph-card:move"),
    cardId: GraphCardPositionSchema.shape.cardId,
    x: GraphCardPositionSchema.shape.x,
    y: GraphCardPositionSchema.shape.y,
  }),
  // 続きのキャンバスの、元の成果のまとめマップと次に試すことの札を盤面で動かす。
  z.strictObject({
    type: z.literal("outcome-item:move"),
    item: OutcomeItemPositionSchema.shape.item,
    x: OutcomeItemPositionSchema.shape.x,
    y: OutcomeItemPositionSchema.shape.y,
  }),
  // 触れる画面案を直す（ADR 0074）。部品 1 つずつの操作だけを送り、画面全体は送らない。
  z.strictObject({
    type: z.literal("touch-screen:edit"),
    operationId: OptimisticOperationIdSchema,
    cardId: TouchWritingSchema.shape.cardId,
    ops: TouchOpsSchema,
  }),
  // 今書いている文。書き終えたら null。書いている間はくり返し送る。
  z.strictObject({
    type: z.literal("touch-screen:writing"),
    writing: TouchWritingSchema.nullable(),
  }),
  // 続きのキャンバスから、本人がつないだ自分の AI に頼む（ADR 0057）。
  z.strictObject({
    type: z.literal("ai-request:create"),
    request: AiRequestCreateSchema,
  }),
  z.strictObject({
    type: z.literal("ai-request:cancel"),
    id: AiRequestIdSchema,
  }),
  // カードの答えと、触れる画面案の選んだ部品の直しを、自分の AI に頼む（ADR 0075）。
  z.strictObject({
    type: z.literal("card-request:create"),
    request: CardRequestCreateSchema,
  }),
  z.strictObject({
    type: z.literal("card-request:cancel"),
    id: AiRequestIdSchema,
  }),
  // 続きのキャンバスの依頼文の雛形。自分だけの下書きを残す（空なら消して雛形に戻す）。
  z.strictObject({
    type: z.literal("stitch-prompt:draft"),
    body: StitchPromptDraftSchema,
  }),
  // 続きのルームで、一区切りの案内を見た（人ごとに覚え、次からは出さない）。
  z.strictObject({
    type: z.literal("outcome-break:seen"),
  }),
  // 埋める所の例を Workers AI に頼む。部屋で 1 回だけ（決めた内容はサーバーが読む）。
  z.strictObject({
    type: z.literal("stitch-prompt:examples"),
    operationId: z.guid(),
  }),
  // フリーボードの発表（ADR 0048）。順番はサーバーがくじで決める。
  z.strictObject({
    type: z.literal("free-presentation:start"),
    // 発表ごとに投資する（ADR 0049）。選ばなければ投資なしの発表。
    investBudget: FreeInvestmentBudgetSchema.optional(),
  }),
  z.strictObject({
    type: z.literal("free-investment:set"),
    presentationId: z.guid(),
    turnIndex: z
      .int()
      .nonnegative()
      .max(FREE_PRESENTATION_ORDER_MAX - 1),
    amount: FreeInvestmentAmountSchema,
  }),
  z.strictObject({
    type: z.literal("free-investment:close"),
    presentationId: z.guid(),
  }),
  // まだ発表していない人の並びを送る。今の番と終わった番は動かせない。
  z.strictObject({
    type: z.literal("free-presentation:reorder"),
    revision: z.guid(),
    order: FreePresentationOrderSchema,
  }),
  // 発表者本人は「終える」（done）、ほかの人は次へ送る（passed）。
  z.strictObject({
    type: z.literal("free-presentation:advance"),
    revision: z.guid(),
    outcome: FreePresentationResultSchema,
  }),
  // いつでもやめられる。始め直した後の古い画面からは消さないよう id を照らす。
  z.strictObject({
    type: z.literal("free-presentation:stop"),
    presentationId: z.guid(),
  }),
  z.strictObject({
    type: z.literal("member:rename"),
    name: RoomDisplayNameSchema,
    operationId: z.guid(),
  }),
  z.strictObject({
    type: z.literal("sharing:start"),
    expectedHostRevision: z.int().nonnegative().optional(),
    revision: z.guid(),
    durationMs: z.int().min(1).max(TIMER_MAX_DURATION_MS),
  }),
  z.strictObject({
    type: z.literal("sharing:advance"),
    expectedHostRevision: z.int().nonnegative().optional(),
    revision: z.guid(),
    outcome: z.enum(["done", "passed"]),
  }),
  // 「次の人へ」を押し間違えた発表者が、自分の番に戻す（条件は sharing-reclaim.ts）。
  z.strictObject({
    type: z.literal("sharing:reclaim"),
    revision: z.guid(),
  }),
  // 共有に入ったとき、自分の画面で進め方の案内が開いている（true）・閉じた（false）。
  z.strictObject({
    type: z.literal("sharing:guide"),
    revision: z.guid(),
    reading: z.boolean(),
  }),
  z.object({
    type: z.literal("cursor:update"),
    // マップ表示中は左下原点の百分率。余白は0〜100の外も許可し、
    // 付箋の評価位置とは別にCanvasCoordinateSchemaの安全上限を守る。
    ...NotePositionSchema,
    // null はドラッグ終了後もカーソル自体は表示し続けることを明示する。
    draggingNoteId: z.guid().nullable().optional(),
  }),
  z.strictObject({
    type: z.literal("view:update"),
    view: PresenterViewSchema,
  }),
  z.strictObject({
    type: z.literal("presenter-follow:update"),
    isFollowing: z.boolean(),
  }),
  z.object({ type: z.literal("cursor:leave") }),
  // content はテンプレート・具体例を起点にしたプリフィル付き作成用。
  // 手動作成は operationId で成功・拒否を照合し、他タブの作成と区別する。
  // placementArea はフリーボードで書いた人の画面に見えている所（板の座標）。
  // サーバーがこの中の空いた所に置き場所を決め、全員に同じ所で配る。
  z.strictObject({
    type: z.literal("note:create"),
    content: z
      .string()
      .max(NOTE_CONTENT_MAX_LENGTH, "本文は2000文字以内で入力してください。")
      .optional(),
    operationId: OptimisticOperationIdSchema.optional(),
    placementArea: FreeBoardPlacementAreaSchema.optional(),
  }),
  z.strictObject({
    type: z.literal("note:publish"),
    noteId: z.guid(),
    ...NotePositionSchema,
    operationId: OptimisticOperationIdSchema.optional(),
    expectedPhaseRevision: z.int().nonnegative().optional(),
    expectedPositionRevision: z.int().nonnegative().optional(),
    expectedVisibilityRevision: z.int().nonnegative().optional(),
  }),
  z.strictObject({
    type: z.literal("note:unpublish"),
    noteId: z.guid(),
    privateIndex: z.int().nonnegative().optional(),
    operationId: OptimisticOperationIdSchema.optional(),
    expectedPhaseRevision: z.int().nonnegative().optional(),
    expectedPositionRevision: z.int().nonnegative().optional(),
    expectedVisibilityRevision: z.int().nonnegative().optional(),
  }),
  z.strictObject({
    type: z.literal("note:share:status"),
    operationId: OptimisticOperationIdSchema,
  }),
  z.strictObject({
    type: z.literal("note:update-content"),
    noteId: z.guid(),
    content: z
      .string()
      .max(NOTE_CONTENT_MAX_LENGTH, "本文は2000文字以内で入力してください。"),
    operationId: OptimisticOperationIdSchema,
    expectedContentRevision: z.int().nonnegative(),
    expectedPhaseRevision: z.int().nonnegative(),
  }),
  z.strictObject({
    type: z.literal("note:content-status"),
    operationId: OptimisticOperationIdSchema,
  }),
  z.strictObject({
    type: z.literal("note:update-font-size"),
    noteId: z.guid(),
    fontSize: NoteFontSizeSchema,
    operationId: OptimisticOperationIdSchema.optional(),
  }),
  z.strictObject({
    type: z.literal("note:move:start"),
    operationId: OptimisticOperationIdSchema,
    expectedPhaseRevision: z.int().nonnegative(),
    expectedGroupRevision: z.int().nonnegative(),
    expectedMapRevision: z.int().nonnegative(),
    coordinateSpace: z.enum(["canvas", "map"]),
    targets: z.array(MoveTargetSchema).min(1).max(256),
    // ステップが進む直前に離した移動だけ、離したときの工程の版を添える（#1442）。
    // RoomDO は進んだ直後に限り、タイマーが止まっていても保存する。
    releasedPhaseRevision: z.int().nonnegative().optional(),
  }),
  z.strictObject({
    type: z.literal("note:move:preview"),
    operationId: OptimisticOperationIdSchema,
    delta: MoveDeltaSchema,
  }),
  z.strictObject({
    type: z.literal("note:move:commit"),
    operationId: OptimisticOperationIdSchema,
    delta: MoveDeltaSchema,
  }),
  z.strictObject({
    type: z.literal("note:move:cancel"),
    operationId: OptimisticOperationIdSchema,
    // 通知を受けて本人側が取り消したときだけ理由の種類を添える（本番で数える、#1401）。
    // 本人の操作（Escape など）と、最新の版で掴み直すときは添えない。
    reason: MoveCancelReasonSchema.optional(),
  }),
  z.strictObject({
    type: z.literal("note:move:inverse"),
    operationId: OptimisticOperationIdSchema,
    sourceOperationId: OptimisticOperationIdSchema,
    expectedTargets: z.array(MoveTargetSchema).min(1).max(1024),
    expectedGroupRevision: z.int().nonnegative(),
  }),
  z.strictObject({
    type: z.literal("note:move:status"),
    operationId: OptimisticOperationIdSchema,
  }),
  z.object({
    type: z.literal("note:move"),
    noteId: z.guid(),
    ...NotePositionSchema,
  }),
  z.strictObject({
    type: z.literal("note:bring-to-front"),
    noteId: z.guid(),
  }),
  // フリーボードで付箋を複製する。置き場所と作者はサーバーが決める。
  z.strictObject({
    type: z.literal("note:duplicate"),
    noteId: z.guid(),
    operationId: OptimisticOperationIdSchema,
  }),
  z.strictObject({
    type: z.literal("note:drag:start"),
    noteId: z.guid(),
    dragId: NoteDragIdSchema,
  }),
  z.object({
    type: z.literal("note:drag:move"),
    noteId: z.guid(),
    dragId: NoteDragIdSchema,
    ...NotePositionSchema,
  }),
  z.object({
    type: z.literal("note:drag:end"),
    noteId: z.guid(),
    dragId: NoteDragIdSchema,
    // null は pointer cancel。最後にサーバーが受理した座標を維持する。
    position: z.object(NotePositionSchema).nullable(),
  }),
  z.object({
    type: z.literal("note:exclude"),
    noteId: z.guid(),
    operationId: OptimisticOperationIdSchema.optional(),
  }),
  z.object({
    type: z.literal("note:restore"),
    noteId: z.guid(),
    operationId: OptimisticOperationIdSchema.optional(),
    expectedExclusionOperationId: z.guid().optional(),
  }),
  // 対象は実行時のサーバー状態から再判定するため、クライアントは件数や
  // note ID 群を送らない。
  z.object({
    type: z.literal("note:bulk-exclude"),
    operationId: OptimisticOperationIdSchema.optional(),
  }),
  z.object({
    type: z.literal("note:bulk-restore"),
    operationId: BulkExclusionOperationIdSchema,
  }),
  z.object({
    type: z.literal("note:delete"),
    noteId: z.guid(),
  }),
  // フリーボードで、消した本人が消した付箋を元に戻す。位置・色・グループ・枝・票も戻す。
  z.object({
    type: z.literal("note:undelete"),
    noteId: z.guid(),
  }),
  // 付箋にコメントを書き添える（ADR 0070）。commentId はクライアントが UUID で作る。
  // 書き手は接続から決めるので、メッセージには含めない（足されたら拒む）。
  z.strictObject({
    type: z.literal("note:comment:add"),
    noteId: z.guid(),
    commentId: z.guid(),
    body: NoteCommentBodySchema,
  }),
  // 自分が書いたコメントを消す。
  z.strictObject({
    type: z.literal("note:comment:delete"),
    commentId: z.guid(),
  }),
  z.object({
    type: z.literal("group:create"),
    group: GroupSchema,
  }),
  // 1-3 に来た画面が送る。RoomDO が AI の分け方を1回だけ先に計算し、状態を返す。
  z.strictObject({ type: z.literal("group:auto:prepare") }),
  // 計算済みの分け方を当てはめる。位置とグループ名は RoomDO が決め、画面からは送らない。
  // 結果は移動と同じ note:move:result で返し、既存の「移動を元に戻す」で戻せる。
  z.strictObject({
    type: z.literal("group:auto:apply"),
    operationId: OptimisticOperationIdSchema,
    expectedPhaseRevision: z.int().nonnegative(),
    // 当てはめる案の分け方。省くと既定（似た内容）。
    style: AutoGroupingStyleSchema.optional(),
  }),
  // 発表・レビュー用に、作り物の付箋のセットを整理のステップ（1-3）の盤面へまとめて入れる。
  // 本文は RoomDO が持ち、画面はセットの ID だけを送る。付箋は送った人の共有付箋になる。
  z.strictObject({
    type: z.literal("demo:notes:add"),
    set: DemoNoteSetIdSchema,
  }),
  // 当てはめる前に、分け方の案（グループ名と所属）を押した人だけに見せる。
  // 計算済みの案があれば AI を呼ばずに返し、同じ付箋の集合では作り直さない。
  z.strictObject({
    type: z.literal("group:auto:preview"),
    operationId: OptimisticOperationIdSchema,
    expectedPhaseRevision: z.int().nonnegative(),
    // 分け方ごとに案を作って保存する。同じ付箋の集合・同じ分け方では AI を呼び直さない。
    style: AutoGroupingStyleSchema.optional(),
  }),
  // 言葉で 1 枚も当たらなかった検索で、意味の近い付箋を頼む。付箋の文は RoomDO が
  // 共有の付箋だけから読み、画面からは打った言葉だけを送る。
  z.strictObject({
    type: z.literal("note:search-near"),
    requestId: z.guid(),
    query: z.string().trim().min(1).max(NEAR_NOTE_QUERY_MAX_LENGTH),
  }),
  // 2-1 で「言葉をつまむ」を開いた。課題の文は RoomDO が決定から読むので、画面からは何も送らない。
  z.strictObject({
    type: z.literal("word-swaps:open"),
    requestId: z.guid(),
  }),
  // 本流の整理のステップで、選んだ付箋を人の手でグループにする（ほかの付箋と混ざらない所へ寄せて並べる）、
  // またはそのグループを解く（グループの付箋を離して並べる）。グループは近さで決まるので、
  // 位置は RoomDO が決めて移動として記録し、「移動を元に戻す」で戻せる。
  // フリーボードでも、選んだ付箋をグループにするときに重心のあたりへ寄せる（グループにするだけ）。
  // name はフリーボードで作るグループの名前（画面の言葉で付けるので送る側が決める）。
  z.strictObject({
    type: z.literal("group:arrange"),
    operationId: OptimisticOperationIdSchema,
    mode: z.enum(["group", "ungroup"]),
    noteIds: z.array(z.guid()).min(1).max(GROUP_ARRANGE_NOTES_MAX),
    name: z.string().max(50).optional(),
  }),
  // フリーボードでグループを解く。付箋は動かさず、枠と名前だけを消す。
  z.strictObject({
    type: z.literal("group:delete"),
    groupId: z.guid(),
  }),
  z.object({
    type: z.literal("group:update-name"),
    groupId: z.guid(),
    name: z.string().max(50, "グループ名は50文字以内で入力してください。"),
  }),
  z.object({
    type: z.literal("note:vote"),
    noteId: z.guid(),
    kind: DotVoteKindSchema,
    operationId: VoteOperationIdSchema.optional(),
  }),
  z.object({
    type: z.literal("note:vote-reset"),
    noteId: z.guid(),
    kind: DotVoteKindSchema,
    operationId: VoteOperationIdSchema.optional(),
  }),
  // 付箋に積んだ自分の票を1票だけ取り消す。客観票の一部を別の付箋へ
  // 付け替えられるよう、従来の全消去（note:vote-reset）とは分ける。
  z.object({
    type: z.literal("note:vote-remove"),
    noteId: z.guid(),
    kind: DotVoteKindSchema,
    operationId: VoteOperationIdSchema.optional(),
  }),
  // パレットから付箋へシールをドロップして投票する。stickerId はクライアントが
  // UUID で生成する表示用IDであり、authorId / roomId は含めない。
  z.object({
    type: z.literal("note:vote-sticker:add"),
    noteId: z.guid(),
    stickerId: z.guid(),
    kind: DotVoteKindSchema,
    x: VoteStickerCoordinateSchema,
    y: VoteStickerCoordinateSchema,
    operationId: VoteOperationIdSchema.optional(),
  }),
  // 自分のシールだけを別の付箋・付箋内の位置へ移せる。付け替え中も票数は
  // 変えないため、上限の再消費や他者の票への干渉を構造的に避けられる。
  z.object({
    type: z.literal("note:vote-sticker:move"),
    noteId: z.guid(),
    stickerId: z.guid(),
    x: VoteStickerCoordinateSchema,
    y: VoteStickerCoordinateSchema,
    operationId: VoteOperationIdSchema.optional(),
  }),
  z.object({
    type: z.literal("note:vote-sticker:remove"),
    stickerId: z.guid(),
    operationId: VoteOperationIdSchema.optional(),
  }),
  z.object({
    type: z.literal("note:decide"),
    expectedHostRevision: z.int().nonnegative().optional(),
    noteId: z.guid(),
  }),
  // 最終案の採用とは別に、ホストが成果画面を全員へ公開する。
  z.object({
    type: z.literal("outcome:publish"),
    expectedHostRevision: z.int().nonnegative().optional(),
  }),
  // 画面で確認した決定だけを取り消す。古いタブの要求で別の決定を消さない。
  // フェーズと権限は送らせず、RoomDO の現在状態から検証する。
  z.object({
    type: z.literal("decision:clear"),
    expectedHostRevision: z.int().nonnegative().optional(),
    noteId: z.guid(),
  }),
  // 開いたままの古い画面が送る、決定するモードで見ている候補。「決定する」モードは各自の画面だけが
  // 持つので、RoomDO は形だけ受けて捨てる（保存も配信もしない）。今の画面は送らない。
  z.object({
    type: z.literal("adoption-focus:update"),
    expectedHostRevision: z.int().nonnegative().optional(),
    noteId: z.guid().nullable(),
  }),
  // ロビーから課題整理 Step 1-1 へ。参加者が開始できる。
  z.object({
    type: z.literal("start_phase"),
    expectedHostRevision: z.int().nonnegative().optional(),
  }),
  // 旧クライアントの入力互換のみ。サーバーは状態を変更せず拒否する。
  z.strictObject({
    type: z.literal("host:transfer"),
    operationId: OptimisticOperationIdSchema.optional(),
    targetUserId: ProtocolUserIdSchema,
    expectedHostRevision: z.int().nonnegative(),
  }),
  z.strictObject({
    type: z.literal("member:remove"),
    targetUserId: ProtocolUserIdSchema,
    expectedHostRevision: z.int().nonnegative().optional(),
    operationId: OptimisticOperationIdSchema,
  }),
  // 次のステップへ。工程固有の条件を満たしていれば参加者の誰でも送れる。
  // 接続中の参加者が2人以上なら RoomDO は予告を始め、止められなければ進める。
  z.strictObject({
    type: z.literal("phase:next"),
    expectedHostRevision: z.int().nonnegative().optional(),
    expectedPhase: RoomPhaseSchema,
    expectedRevision: z.int().nonnegative(),
    // 旧クライアントの入力互換のみ。RoomDO は読まない。
    confirmedProgressRevision: z.int().nonnegative().optional(),
  }),
  // 予告を取り消す（「まって！」。押した本人も同じ）。止めた人は
  // 認証済みソケットから RoomDO が導出し、ほかの参加者へは配らない。
  z.strictObject({
    type: z.literal("phase:hold"),
    noticeId: z.guid(),
  }),
  // 旧クライアントの入力互換のみ。RoomDO は受け取っても状態を変えない。
  z.object({
    type: z.literal("phase:ready"),
    expectedPhase: RoomPhaseSchema,
    expectedRevision: z.int().nonnegative(),
    ready: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("phase:rollback"),
    expectedHostRevision: z.int().nonnegative().optional(),
    expectedPhase: RoomPhaseSchema,
    expectedRevision: z.int().nonnegative(),
  }),
  z.object({
    type: z.literal("phase:restart-writing"),
    expectedHostRevision: z.int().nonnegative().optional(),
    expectedPhase: RoomPhaseSchema,
    expectedRevision: z.int().nonnegative(),
  }),
  z.object({
    type: z.literal("phase:revote"),
    expectedHostRevision: z.int().nonnegative().optional(),
    expectedPhase: RoomPhaseSchema,
    expectedRevision: z.int().nonnegative(),
  }),
  // 決選投票。選んだ付箋だけで投票し直す。予告の帯を経てから投票へ戻り、前の票は消さずに残す。
  z.strictObject({
    type: z.literal("phase:runoff"),
    expectedPhase: RoomPhaseSchema,
    expectedRevision: z.int().nonnegative(),
    candidateNoteIds: z
      .array(z.guid())
      .min(2)
      .max(RUNOFF_CANDIDATES_MAX)
      .refine((ids) => new Set(ids).size === ids.length),
  }),
  z.strictObject({
    type: z.literal("idea-map:resize"),
    expectedHostRevision: z.int().nonnegative().optional(),
    sizeLevel: IdeaMapSizeLevelSchema,
  }),
  z.object({
    type: z.literal("timer:start"),
    expectedHostRevision: z.int().nonnegative().optional(),
    durationMs: z.int().min(1).max(TIMER_MAX_DURATION_MS),
  }),
  z.object({
    type: z.literal("timer:pause"),
    expectedHostRevision: z.int().nonnegative().optional(),
  }),
  z.object({
    type: z.literal("timer:resume"),
    expectedHostRevision: z.int().nonnegative().optional(),
  }),
  z.object({
    type: z.literal("timer:extend"),
    expectedHostRevision: z.int().nonnegative().optional(),
  }),
  z.object({
    type: z.literal("timer:stop"),
    expectedHostRevision: z.int().nonnegative().optional(),
  }),
  // フリーボードだけ：タイマーを始める前に戻す。流れに沿って進めるときは受けない。
  z.object({
    type: z.literal("timer:reset"),
  }),
]);

export type ClientMessage = z.infer<typeof ClientMessageSchema>;

export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed = ClientMessageSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
