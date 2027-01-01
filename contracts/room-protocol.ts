// ルーム内 WebSocket プロトコルのコントラクト。
// クライアント（lib/room-client）と RoomDO の両方がこのスキーマを import し、
// 境界を流れるメッセージはすべてここで検証される。
//
// 設計上の不変条件:
// - authorId を書き換えるメッセージは存在しない（構造的に不可能にする）。
// - roomId はプロトコルに現れない（1 RoomDO = 1 ルーム）。
// - 共有付箋のドラッグは UUID の dragId で相関し、RoomDO が排他所有する。
//
// フェーズモデル:
// - lobby: 開始前ロビー（メンバー確認・招待）。
// - step: phase × step の進行状態。現在は課題整理の phase1 step1-5 のみ。

import { z } from "zod";
import {
  AiRequestCreateSchema,
  AiRequestIdSchema,
  AiRequestsStateSchema,
} from "./ai-requests";
import {
  AUTO_GROUPING_PROPOSAL_MAX_GROUPS,
  AutoGroupingRejectReasonSchema,
  AutoGroupingStatusSchema,
  AutoGroupingStyleSchema,
  AutoGroupSchema,
} from "./auto-grouping";
import {
  CANVAS_COORDINATE_LIMIT,
  IDEA_MAP_SIZE_LEVEL_RANGE,
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_FONT_SIZE_RANGE,
} from "./board";
import { BoardBranchSchema, BoardBranchSideSchema } from "./board-branch";
import {
  BoardFeaturesSchema,
  BoardFeaturesStateSchema,
} from "./board-features";
import {
  BOARD_IMAGE_LIMIT,
  BoardImagePlacementSchema,
  BoardImageSchema,
} from "./board-image";
import { BoardModeSchema } from "./board-mode";
import {
  BOARD_SHAPE_LIMIT,
  BoardShapeDraftSchema,
  BoardShapeSchema,
  BoardShapeUpdateSchema,
} from "./board-shape";
import {
  BOARD_STROKE_LIMIT,
  BoardStrokeDraftSchema,
  BoardStrokeSchema,
} from "./board-stroke";
import {
  GraphCardPositionSchema,
  GraphCardPositionsSchema,
  OutcomeItemPositionSchema,
  OutcomeItemPositionsSchema,
  PrdCardSchema,
  PrdCardWidthSchema,
  RoomContinuationSchema,
} from "./canvas-continuation";
import { CardRequestCreateSchema, CardRequestsSchema } from "./card-requests";
import { DemoNoteSetIdSchema } from "./demo-notes";
import { DemoRoomSchema, DemoThemeIdSchema } from "./demo-room";
import { FlowStepsSchema } from "./flow-steps";
import {
  FreeInvestmentAmountSchema,
  FreeInvestmentBudgetSchema,
  FreeInvestmentEntrySchema,
  FreeInvestmentResultSchema,
  FreeInvestmentSnapshotSchema,
} from "./free-investment";
import {
  FREE_PRESENTATION_ORDER_MAX,
  FreePresentationOrderSchema,
  FreePresentationResultSchema,
  FreePresentationStateSchema,
} from "./free-presentation";
import { IdeaMapSettingsSchema } from "./idea-map-settings";
import { UUID_PATTERN } from "./ids";
import { MemberAvatarIdSchema } from "./member-avatar";
import { NoteCommentBodySchema, NoteCommentSchema } from "./note-comment";
import { NoteStyleSchema } from "./note-style";
import { RoomPhaseSchema } from "./phase";
import {
  RecipeConsultSceneSchema,
  RecipeConsultStateSchema,
} from "./recipe-consult";
import { RoomNameSchema } from "./room-name";
import {
  SHARING_REACTION_FAIR_SHARE,
  SharingReactionCountSchema,
  SharingReactionKindSchema,
} from "./sharing-reactions";
import { SkippedStepsSchema } from "./skipped-steps";
import { StartPhaseSchema } from "./start-phase";
import {
  StepMinutesKeySchema,
  StepMinutesMapSchema,
  StepMinutesSchema,
} from "./step-minutes";
import {
  StitchPromptDraftSchema,
  StitchPromptExamplesSchema,
  StitchPromptStateSchema,
} from "./stitch-prompt";
import {
  TouchOpsSchema,
  TouchScreenStateSchema,
  TouchScreenStatesSchema,
  TouchWritingSchema,
  TouchWritingsSchema,
} from "./touch-screen-ops";
import { WordSwapPartsSchema } from "./word-swaps";
import {
  WRITING_INTERVIEW_ROOM_LIMIT,
  WritingInterviewSchema,
} from "./writing-interview";

// 既存 ID の受理範囲を Zod のバージョンに依存させない。
const ProtocolUserIdSchema = z.string().regex(UUID_PATTERN);

export const NOTE_CONTENT_MAX_LENGTH = 2000;

export const IdeaMapSizeLevelSchema = z
  .int()
  .min(IDEA_MAP_SIZE_LEVEL_RANGE.min)
  .max(IDEA_MAP_SIZE_LEVEL_RANGE.max);
export type IdeaMapSizeLevel = z.infer<typeof IdeaMapSizeLevelSchema>;

export const DOT_VOTE_LIMITS = {
  subjective: 1,
  objective: 3,
} as const;

export const DotVoteKindSchema = z.enum(["subjective", "objective"]);
export type DotVoteKind = z.infer<typeof DotVoteKindSchema>;

// クライアント操作と、RoomDO から返る確定・拒否応答を対応付けるID。
// 旧クライアントとの段階的な入れ替えを許すため、ワイヤ上では省略も受け入れる。
// guid は既存の UUID 形式を維持し、Zod 4 の uuid による RFC variant の制限を加えない。
export const OptimisticOperationIdSchema = z.guid();

// 意味の近い付箋の検索（note:search-near）で送れる言葉の長さと、返す付箋の数。
export const NEAR_NOTE_QUERY_MAX_LENGTH = 50;
export const NEAR_NOTES_MAX = 3;
/** 本流の整理で、人の手で 1 度にグループにする・解く付箋の上限。 */
export const GROUP_ARRANGE_NOTES_MAX = 200;
/** 決選投票で一度に選べる付箋の上限。 */
export const RUNOFF_CANDIDATES_MAX = 200;
export const VoteOperationIdSchema = OptimisticOperationIdSchema;
export const BulkExclusionOperationIdSchema = z.guid();

export const PhaseProgressSchema = z.object({
  phaseRevision: z.int().nonnegative(),
  progressRevision: z.int().nonnegative(),
  connectedUserIds: z.array(z.guid()),
  // 完了の表明（「できた！」）は廃止した（ADR 0037）。以下の4つは、開いたままの
  // 旧クライアントが snapshot を解釈できるように形だけ残す。RoomDO は接続中の
  // 全員を完了済みとして返し、新しいクライアントは読まない。
  readyUserIds: z.array(z.guid()),
  notReadyUserIds: z.array(z.guid()),
  canAdvance: z.boolean(),
  allReady: z.boolean(),
});
export type PhaseProgress = z.infer<typeof PhaseProgressSchema>;

export const PhaseProgressMessageSchema = z.object({
  type: z.literal("phase:progress"),
  progress: PhaseProgressSchema,
});

// シールは付箋内の相対座標で保存する。画面のズームや付箋サイズが変わっても
// 同じ位置に復元でき、クライアントがボード座標を推測する必要もない。
export const VoteStickerCoordinateSchema = z.number().finite().min(0).max(1);

export const DotVoteStickerSchema = z.object({
  id: z.guid(),
  kind: DotVoteKindSchema,
  x: VoteStickerCoordinateSchema,
  y: VoteStickerCoordinateSchema,
  // 参加者がつないだ AI の席（ADR 0055）が貼ったシール。RoomDO が射影で付ける。誰の AI かは含めない。
  ai: z.literal(true).optional(),
});
export type DotVoteSticker = z.infer<typeof DotVoteStickerSchema>;

const DotVoteSummarySchema = z.object({
  // 投票中は受信者向け射影で総数自体を除外する。
  count: z.int().min(0).optional(),
  votedByMe: z.boolean(),
  ownCount: z.int().min(0),
});

export const NOTE_COLOR_PALETTE = [
  "yellow",
  "green",
  "blue",
  "pink",
  "orange",
  "purple",
  "red",
  "lime",
  "teal",
  "cyan",
  "indigo",
  "violet",
  "fuchsia",
  "rose",
  "amber",
  "emerald",
  "sky",
  "slate",
  "stone",
  "zinc",
] as const;

export const NoteColorSchema = z.enum(NOTE_COLOR_PALETTE);
export type NoteColor = z.infer<typeof NoteColorSchema>;

// 新規メンバーへ割り当てる色の優先順。色IDの保存・通信上の集合とは分けて管理し、
// 既存の割り当て履歴を変えずに、少人数で異なる色系統を先に使う。
export const MEMBER_COLOR_ASSIGNMENT_ORDER = [
  "yellow",
  "blue",
  "pink",
  "green",
  "purple",
  "orange",
  "teal",
  "red",
  "indigo",
  "lime",
  "fuchsia",
  "cyan",
  "amber",
  "emerald",
  "violet",
  "rose",
  "sky",
  "stone",
  "slate",
  "zinc",
] as const satisfies readonly NoteColor[];

export const CanvasCoordinateSchema = z
  .number()
  .finite()
  .min(-CANVAS_COORDINATE_LIMIT)
  .max(CANVAS_COORDINATE_LIMIT);

export const NoteFontSizeSchema = z
  .int()
  .min(NOTE_FONT_SIZE_RANGE.min)
  .max(NOTE_FONT_SIZE_RANGE.max);

export const NoteSchema = z.object({
  id: z.guid(),
  authorId: z.guid(),
  content: z.string(),
  contentRevision: z.int().nonnegative(),
  positionRevision: z.int().nonnegative().optional(),
  visibilityRevision: z.int().nonnegative().optional(),
  visibility: z.enum(["private", "shared"]),
  color: NoteColorSchema,
  // プロトコル入力での省略時は新規作成と同じ16px。保存行のない古い付箋の14px補完はWorkerで行う。
  fontSize: NoteFontSizeSchema.default(NOTE_DEFAULT_FONT_SIZE),
  x: CanvasCoordinateSchema,
  y: CanvasCoordinateSchema,
  // 決定ステップで一時的に候補から外す状態。削除とは異なり、付箋の内容・
  // 票・グループ・座標はそのまま保持する。
  excluded: z.boolean().default(false),
  exclusionOperationId: z.guid().nullable().optional(),
  stackOrder: z.int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
  dotVotes: z.object({
    subjective: DotVoteSummarySchema,
    objective: DotVoteSummarySchema,
  }),
  // 投票中は受信者本人のシールだけ、結果ステップでは全シールを返す。
  // 票数を使う従来の結果UIは dotVotes を引き続き読む。
  dotVoteStickers: z.array(DotVoteStickerSchema).default([]),
  // 決選投票の前の回の票の数。決選投票をしても前の結果を消さずに見せる。
  previousVotes: z
    .object({
      subjective: z.int().min(0),
      objective: z.int().min(0),
    })
    .optional(),
  // 参加者がつないだ AI の席（ADR 0055）が書いた付箋。人が書き直しても残る。誰の AI かは含めない。
  aiAuthored: z.literal(true).optional(),
  // 中身をもう直せない付箋。票と決定が指す本文を変えないため、RoomDO が射影で付ける。
  // フリーボードは票が入った・決めた付箋、本流はそのフェーズの評価（投票・2 軸・決定）が始まった付箋。
  contentLocked: z.literal(true).optional(),
  // 付箋のコメント（ADR 0070）。書いた順。書き手は含めず、受け取る本人の分にだけ mine が付く。
  // 省略はコメントの無い付箋か、コメントを配らない旧サーバー。
  comments: z.array(NoteCommentSchema).optional(),
});

export type ProtocolNote = z.infer<typeof NoteSchema>;

export const GroupSchema = z.object({
  id: z.guid(),
  name: z.string().max(50, "グループ名は50文字以内で入力してください。"),
  noteIds: z.array(z.guid()).min(2),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type ProtocolGroup = z.infer<typeof GroupSchema>;

// 確定座標とpreviewは別の境界。deltaだけを受け、固定集合の相対位置を保つ。
const MoveDeltaCoordinateSchema = z
  .number()
  .finite()
  .min(-2 * CANVAS_COORDINATE_LIMIT)
  .max(2 * CANVAS_COORDINATE_LIMIT);
export const MoveDeltaSchema = z.strictObject({
  x: MoveDeltaCoordinateSchema,
  y: MoveDeltaCoordinateSchema,
});
export const MoveTargetSchema = z.strictObject({
  noteId: z.guid(),
  positionRevision: z.int().nonnegative(),
  visibilityRevision: z.int().nonnegative(),
});
export const MoveReceiptSchema = z.object({
  operationId: OptimisticOperationIdSchema,
  phaseRevision: z.int().nonnegative(),
  coordinateSpace: z.enum(["canvas", "map"]),
  before: z.array(
    z.object({
      ...MoveTargetSchema.shape,
      x: CanvasCoordinateSchema,
      y: CanvasCoordinateSchema,
    }),
  ),
  after: z.array(
    z.object({
      ...MoveTargetSchema.shape,
      x: CanvasCoordinateSchema,
      y: CanvasCoordinateSchema,
    }),
  ),
  groupsBefore: z.array(GroupSchema),
  groupsAfter: z.array(GroupSchema),
  groupRevisionBefore: z.int().nonnegative(),
  groupRevisionAfter: z.int().nonnegative(),
  mapRevision: z.int().nonnegative(),
  // group副作用で位置を変えない付箋も逆操作の検査対象となる。
  affected: z.array(MoveTargetSchema),
  changed: z.boolean(),
});
export type MoveReceipt = z.infer<typeof MoveReceiptSchema>;

export const TIMER_MAX_DURATION_MS = 5_999_000;
const TimerMillisecondsSchema = z.int().finite().min(0);
const TimerDurationSchema = TimerMillisecondsSchema.max(TIMER_MAX_DURATION_MS);

export const TimerStateSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("idle") }),
  z.object({
    status: z.literal("running"),
    endsAt: TimerMillisecondsSchema,
    durationMs: TimerDurationSchema,
    extensionUsed: z.boolean().optional(),
  }),
  z.object({
    status: z.literal("paused"),
    remainingMs: TimerDurationSchema,
    durationMs: TimerDurationSchema,
    extensionUsed: z.boolean().optional(),
  }),
  z.strictObject({
    // 手動終了・時間切れ後も参加者全員が同じ 00:00 と再設定導線を見る。
    status: z.literal("ended"),
    durationMs: TimerDurationSchema,
    extensionUsed: z.boolean().optional(),
  }),
]);
export type TimerState = z.infer<typeof TimerStateSchema>;

// 次のステップへ進む前に全員へ出す予告。残り時間と取り消しの真実は RoomDO が持つ。
// 予告の長さはここだけで決める。きっかけ（押した・投票がそろった・時間切れ）、ステップ、
// 移動先（同じフェーズ・次のフェーズ）、流れの並びによって変えない。RoomDO は終了時刻を、
// 画面は帯の輪の減り方を、どちらもこの定数から出す。
export const ADVANCE_NOTICE_MS = 5_000;
// 文言で「5秒の予告」と言うときの秒数。文に数字を直接書かず、ここから差し込む。
export const ADVANCE_NOTICE_SECONDS = ADVANCE_NOTICE_MS / 1000;

export const AdvanceNoticeSchema = z.object({
  noticeId: z.guid(),
  phaseRevision: z.int().nonnegative(),
  // member: 参加者が「次のステップへ」を押した / votes: 全員が票を使い切った /
  // timer: 時間切れ / sharing: 共有のステップで全員の発表が終わった。
  trigger: z.enum(["member", "votes", "timer", "sharing"]),
  // 押した人。member のときだけ入る。止めた人は配らない。
  initiatorUserId: z.guid().nullable(),
  endsAt: TimerMillisecondsSchema,
  // 予告ごとの長さは持たない（長さは ADVANCE_NOTICE_MS）。この欄は、開いたままの古い画面が
  // 受信を検証できるように RoomDO が同じ定数を入れて配るだけで、今の画面は読まない。
  durationMs: TimerMillisecondsSchema.optional(),
  // 決選投票へ戻る予告。次のステップへ進む予告と同じ帯と「まって！」で止められる。
  runoff: z.literal(true).optional(),
  // 完了（outcome:publish）の予告。時間が過ぎたら、次のステップへ進まずにアイデアの決定で終える（ADR 0072）。
  completes: z.literal(true).optional(),
});
export type AdvanceNotice = z.infer<typeof AdvanceNoticeSchema>;

// 予告が進行以外で消えた理由。held: 誰かが「まって！」を押した /
// withdrawn: 押した本人がやめた / extended: 「＋1分」で延長した /
// unmet: 工程固有の条件を満たさなくなった。誰が止めたかは含めない。
export const AdvanceNoticeEndReasonSchema = z.enum([
  "held",
  "withdrawn",
  "extended",
  "unmet",
]);
export type AdvanceNoticeEndReason = z.infer<
  typeof AdvanceNoticeEndReasonSchema
>;

// メンバー一覧スナップショットの単位。
export const MemberSchema = z.object({
  userId: z.guid(),
  name: z.string(),
  color: NoteColorSchema,
  // 段階的なWorker更新中は、顔IDを持たないスナップショットも読める。
  avatarId: MemberAvatarIdSchema.optional(),
});
export type ProtocolMember = z.infer<typeof MemberSchema>;

// 参加者がつないだ AI の席（ADR 0055）。全員に配る。名前も持ち主も持たない。
export const AiSeatSchema = z.strictObject({ seatId: z.guid() });
export type AiSeat = z.infer<typeof AiSeatSchema>;

// 共有順・発表進捗は全員共有。付箋や非公開の作業情報は含めない。
export const SharingStateSchema = z.object({
  revision: z.guid(),
  order: z.array(MemberSchema),
  status: z.enum(["inactive", "ready", "active", "complete"]),
  currentIndex: z.int().nonnegative().nullable(),
  results: z.array(z.enum(["done", "passed"])),
  durationMs: z.int().min(1).max(TIMER_MAX_DURATION_MS),
  startsAt: TimerMillisecondsSchema.nullable(),
  // 1人目の番を、進め方の案内を読んでいる人のために待たせているか。誰が読んでいるかは入れない。
  // reading：待っている（startsAt は待つ上限） / done：計時が始まったか上限まで待った（もう待たせない）。
  guide: z.enum(["reading", "done"]).optional(),
  // 最初に待たせた時に決める、待つ上限の時刻。後から読み始めた人がいても延ばさない。
  guideUntil: TimerMillisecondsSchema.optional(),
});
/** 共有に入ったとき、案内を読んでいる人を待つ上限。読み終えない人がいても、ここで始める。 */
export const SHARING_GUIDE_WAIT_MAX_MS = 30_000;
export type SharingState = z.infer<typeof SharingStateSchema>;

// カーソルは RoomDO が永続化しない presence。クライアント入力には userId / name /
// color を持たせず、認証済みソケットと members からサーバーが付与する。
export const CursorPresenceSchema = z.object({
  userId: z.guid(),
  name: z.string(),
  color: NoteColorSchema,
  x: CanvasCoordinateSchema,
  y: CanvasCoordinateSchema,
  draggingNoteId: z.guid().nullable(),
});
export type CursorPresence = z.infer<typeof CursorPresenceSchema>;

// 発表者が現在見ているホワイトボードの視点。
// 付箋の座標やサイズそのものではなく、表示の中心とズーム倍率だけを扱う。
export const PresenterViewSchema = z.discriminatedUnion("coordinateSpace", [
  z.strictObject({
    coordinateSpace: z.literal("canvas"),
    centerX: CanvasCoordinateSchema,
    centerY: CanvasCoordinateSchema,
    zoom: z.number().finite().positive().max(4),
  }),
  z.strictObject({
    coordinateSpace: z.literal("map"),
    centerX: CanvasCoordinateSchema,
    centerY: CanvasCoordinateSchema,
    zoom: z.number().finite().positive().max(4),
  }),
]);
export type PresenterView = z.infer<typeof PresenterViewSchema>;

export const DecisionSchema = z.object({
  phase: z.int().min(1).max(3),
  noteId: z.guid(),
  decidedBy: z.guid(),
});
export type Decision = z.infer<typeof DecisionSchema>;

// フェーズをまたいで引き継ぐ確定情報（前フェーズで決定された付箋）。
// content は決定時点のコピーで、元付箋の後からの編集・削除に影響されない。
// フェーズ2の「決定した課題」表示が最初の利用者で、フェーズ3の決定した問い
// 表示でも同じ形を再利用する。
export const CarryoverSchema = z.strictObject({
  phase: z.int().min(1).max(3),
  noteId: z.guid(),
  // サーバーが note.content（入力時に上限検証済み）をコピーする値だが、
  // コントラクト単体でも他スキーマと同じ上限で有界にしておく。
  content: z.string().max(NOTE_CONTENT_MAX_LENGTH),
  color: NoteColorSchema.nullable(),
  fontSize: z
    .int()
    .min(NOTE_FONT_SIZE_RANGE.min)
    .max(NOTE_FONT_SIZE_RANGE.max)
    .nullable(),
  // 集計だけを共有し、個人の投票先・シールや投票者は含めない。
  dotVotes: z
    .strictObject({
      subjective: z.int().nonnegative(),
      objective: z.int().nonnegative(),
    })
    .nullable(),
});
export type Carryover = z.infer<typeof CarryoverSchema>;

// 見えている所の幅・高さの上限。とても引いた画面では、書く側が中央をこの大きさに切る。
export const FREE_BOARD_PLACEMENT_AREA_MAX_SIZE = 50_000;
const PlacementAreaSizeSchema = z
  .number()
  .finite()
  .positive()
  .max(FREE_BOARD_PLACEMENT_AREA_MAX_SIZE);
export const FreeBoardPlacementAreaSchema = z
  .strictObject({
    x: CanvasCoordinateSchema,
    y: CanvasCoordinateSchema,
    width: PlacementAreaSizeSchema,
    height: PlacementAreaSizeSchema,
  })
  // 右下の端も板の座標の範囲に収める（範囲外の付箋を作らせない）。
  .refine(
    (area) =>
      area.x + area.width <= CANVAS_COORDINATE_LIMIT &&
      area.y + area.height <= CANVAS_COORDINATE_LIMIT,
  );

const NotePositionSchema = {
  x: CanvasCoordinateSchema,
  y: CanvasCoordinateSchema,
};

export const NoteDragIdSchema = z.guid();

// ---------------------------------------------------------------
// クライアント → サーバー
// ---------------------------------------------------------------

// 表示名の入力は前後空白を除いて15 UTF-16コード単位まで。
export const ROOM_DISPLAY_NAME_MAX_LENGTH = 15;
export const RoomDisplayNameSchema = z
  .string()
  .trim()
  .min(1, "表示名を入力してください。")
  .max(
    ROOM_DISPLAY_NAME_MAX_LENGTH,
    `表示名は${ROOM_DISPLAY_NAME_MAX_LENGTH}文字以内で入力してください。`,
  );

// 本人側が移動を取り消した理由の種類。決まった語だけで、付箋やルームの情報を含めない。
export const MoveCancelReasonSchema = z.enum([
  // 掴んでいる付箋が、相手の操作で消えた・非公開になった・載せ替えられなくなった
  "note-changed",
  "phase-changed",
  // マップの広さが変わった
  "map-changed",
  // タイマーが一時停止・停止した
  "timer-stopped",
  // アイデアが決まった・成果が公開された
  "decided",
  // 接続中に盤面の全体（snapshot）を受け取り直した
  "resynced",
]);
export type MoveCancelReason = z.infer<typeof MoveCancelReasonSchema>;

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

// ---------------------------------------------------------------
// サーバー → クライアント
// ---------------------------------------------------------------

export const WS_CLOSE_LEFT_ROOM = 4000;
export const WS_CLOSE_LEFT_ROOM_REASON = "left the room";
// ほかの参加者に外されたときも code は個人退出と同じにし、旧クライアントでも
// 再接続せずホームへ戻す。reason だけで本人への案内を出し分ける。
export const WS_CLOSE_REMOVED_FROM_ROOM_REASON = "removed from the room";
export const WS_CLOSE_ROOM_DISBANDED = 4001;
export const WS_CLOSE_ROOM_DISBANDED_REASON = "room disbanded";

export const PendingPhaseTransitionSchema = z.object({
  transitionId: z.guid(),
  expectedPhase: RoomPhaseSchema,
  expectedRevision: z.int().nonnegative(),
  deadlineAt: TimerMillisecondsSchema,
  serverNow: TimerMillisecondsSchema,
  confirmedProgressRevision: z.int().nonnegative().nullable().optional(),
});

export const ShareReceiptSchema = z.object({
  operationId: OptimisticOperationIdSchema,
  noteId: z.guid(),
  phaseRevision: z.int().nonnegative(),
  before: z.object({
    visibility: z.enum(["private", "shared"]),
    ...NotePositionSchema,
    positionRevision: z.int().nonnegative(),
    visibilityRevision: z.int().nonnegative(),
  }),
  after: z.object({
    visibility: z.enum(["private", "shared"]),
    ...NotePositionSchema,
    positionRevision: z.int().nonnegative(),
    visibilityRevision: z.int().nonnegative(),
  }),
  privateIndex: z.int().nonnegative().optional(),
});
export type ShareReceipt = z.infer<typeof ShareReceiptSchema>;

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
  // 持ち主が AI を外した（ADR 0055）。席は参加者の一覧から消えるが、付箋と票の AI の印は残る。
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

export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed = ClientMessageSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function parseServerMessage(raw: unknown): ServerMessage | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed = ServerMessageSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// 認証期限切れは退出・解散と別の終端。
export const WS_CLOSE_AUTH_REQUIRED = 4002;
export const WS_CLOSE_AUTH_REQUIRED_REASON = "authentication required";
