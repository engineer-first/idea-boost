import {
  isInviteCodeExpired,
  readAccessControls,
} from "../../contracts/access-controls";
import {
  INVITE_EXPIRED_MESSAGE,
  RoomLookupFailureSchema,
} from "../../contracts/api";
import type { RoomRecord } from "./db";

// 専用環境で招待コードの期限（INVITE_CODE_MAX_AGE_HOURS）を過ぎていれば 410 を返す。
// 期限はルームを作った時刻から数える。設定が無ければ切れない。
export function expiredInviteResponse(
  env: object,
  room: RoomRecord,
): Response | null {
  const { inviteCodeMaxAgeMs } = readAccessControls(env);
  if (
    room.createdAt === undefined ||
    !isInviteCodeExpired(room.createdAt, inviteCodeMaxAgeMs)
  )
    return null;
  return Response.json(
    RoomLookupFailureSchema.parse({
      reason: "invite_expired",
      error: INVITE_EXPIRED_MESSAGE,
    }),
    { status: 410, headers: { "Cache-Control": "private, no-store" } },
  );
}
