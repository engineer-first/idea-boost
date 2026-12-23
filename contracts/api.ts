// api-worker の REST 境界スキーマ。Next の Server Actions（クライアント側）と
// api-worker（サーバー側）の両方が参照するコントラクト層。
import { z } from "zod";
import { RoomPhaseSchema } from "./phase";
import {
  CreationRequestIdSchema,
  ROOM_CREATION_NAME_MAX,
} from "./room-creation";
import { MemberSchema } from "./room-protocol";

export const SyncUserResponseSchema = z.object({
  userId: z.guid(),
});

// 作成・再送の結果。現在の進行状態は既存のルーム情報取得で確認する。
export const RoomSummarySchema = z.object({
  operationId: z.guid().optional(),
  exitedRoomNames: z.array(z.string()).optional(),
  roomId: z.guid(),
  inviteCode: z.string(),
});

export const CreateRoomResponseSchema = RoomSummarySchema;

export const CreateRoomInputSchema = z.strictObject({
  requestId: CreationRequestIdSchema,
  expectedPrincipal: z.guid(),
  name: z.string().trim().max(ROOM_CREATION_NAME_MAX).optional(),
});

export const JoinRoomResponseSchema = z.object({
  operationId: z.guid().optional(),
  exitedRoomNames: z.array(z.string()).optional(),
  roomId: z.guid(),
});

// 在籍者だけに現在の進行状態を返す。非在籍者には存在を公開しない。
export const RoomInfoResponseSchema = RoomSummarySchema.extend({
  phase: RoomPhaseSchema,
  name: z.string().nullable().optional(),
  displayId: z.string().optional(),
});

// メンバー一覧のレスポンス。SSR で初期表示を組み立てるために使う。
// Realtime での member_joined は WS 側で別途配信する。
export const RoomMemberSchema = MemberSchema;
export const RoomMembersResponseSchema = z.object({
  members: z.array(RoomMemberSchema),
});

// GET /api/rooms/lookup?code= のレスポンス。招待確認 Dialog のホスト名表示用。
export const RoomLookupResponseSchema = z.object({
  roomId: z.guid(),
  inviteCode: z.string(),
  hostName: z.string(),
  // 参加前の確認で入る先を確かめるためのテーマ。未設定は null。
  // 招待を受けた人へは招待文でも渡している情報で、在籍者向けの盤面は含めない。
  // 旧 api-worker との入れ替え中でも照会を壊さないよう、欠落は未設定として扱う。
  roomName: z.string().nullable().optional(),
});

// 410で返す照会失敗。入れない理由だけを知らせ、ルームや招待の情報は含めない。
// invite_expired: 専用環境で招待コードの期限（INVITE_CODE_MAX_AGE_HOURS）を過ぎた。
// entry_locked: 中の参加者が入室を締め切った。
export const RoomLookupFailureSchema = z.object({
  reason: z.enum(["ended", "invite_expired", "entry_locked"]),
  error: z.string(),
  // 終わったルームの成果を見返せる本人にだけ返す行き先。ほかの人には付けない。
  completedRoomId: z.guid().optional(),
});
export type RoomLookupFailureReason = z.infer<
  typeof RoomLookupFailureSchema
>["reason"];

export const INVITE_EXPIRED_MESSAGE =
  "この招待コードは有効期限が切れています。ルームの参加者に、新しいルームの招待を頼んでください。";
export const ENTRY_LOCKED_MESSAGE =
  "このルームは入室を締め切っています。参加するときは、ルームの参加者に締め切りの解除を頼んでください。";

// 復帰確認の結果だけを返す。認可済み情報や盤面は既存APIに留める。
export const ReturnToRoomResultSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("ready"),
    href: z.string(),
    entryToken: z.string().optional(),
  }),
  z.object({ kind: z.literal("unavailable_room") }),
  z.object({ kind: z.literal("retry") }),
  z.object({ kind: z.literal("reauth_required") }),
  z.object({ kind: z.literal("identity_unavailable") }),
]);
export type ReturnToRoomResult = z.infer<typeof ReturnToRoomResultSchema>;
