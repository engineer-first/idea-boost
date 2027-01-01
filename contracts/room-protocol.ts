// ルーム内 WebSocket プロトコルのコントラクト。
// 境界を流れるメッセージはすべて zod で検証する。画面 → RoomDO は client-messages.ts、
// RoomDO → 画面は server-messages.ts。ここには、メッセージを組み立てる部品と上限、接続を閉じる理由を置く。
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
  CANVAS_COORDINATE_LIMIT,
  IDEA_MAP_SIZE_LEVEL_RANGE,
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_FONT_SIZE_RANGE,
} from "./board";
import { UUID_PATTERN } from "./ids";
import { MemberAvatarIdSchema } from "./member-avatar";
import { NoteCommentSchema } from "./note-comment";
import { RoomPhaseSchema } from "./phase";

export type { ClientMessage } from "./client-messages";
export type { ServerMessage } from "./server-messages";

// 既存 ID の受理範囲を Zod のバージョンに依存させない。
export const ProtocolUserIdSchema = z.string().regex(UUID_PATTERN);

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
export const TimerMillisecondsSchema = z.int().finite().min(0);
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

export const NotePositionSchema = {
  x: CanvasCoordinateSchema,
  y: CanvasCoordinateSchema,
};

export const NoteDragIdSchema = z.guid();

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

// 認証期限切れは退出・解散と別の終端。
export const WS_CLOSE_AUTH_REQUIRED = 4002;
export const WS_CLOSE_AUTH_REQUIRED_REASON = "authentication required";
