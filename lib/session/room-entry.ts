import { RoomInfoResponseSchema } from "@/contracts/api";
import {
  ROOM_ENTRY_AUDIENCE,
  ROOM_ENTRY_MIN_SECONDS,
  ROOM_REAUTH_TTL_SECONDS,
  RoomAdmissionSchema,
  RoomEntryTicketSchema,
} from "@/contracts/room-entry";
import type { VerifiedSession } from "@/contracts/session";
import { apiFetch } from "@/lib/api-client";
import { getSessionSecret } from "./env";
import { signToken, verifyToken } from "./token";

// 入室証明に必要なのは本人 ID とセッション期限だけ。メールや本人種別には依存しない。
type RoomEntryPrincipal = Pick<VerifiedSession, "sub" | "exp">;

export type RoomEntryStage = "lobby" | "board";
export type ConsumeRoomEntryResult =
  | { ok: true; admission?: string }
  | { ok: false };
export function hasRoomEntryTime(
  user: RoomEntryPrincipal | null,
  now = Math.floor(Date.now() / 1000),
): boolean {
  // PreviewはAccessが各リクエストで本人を検証し、最大1時間のセッションを渡す。
  if (process.env.PREVIEW_ENABLED === "true") {
    return user !== null && user.exp > now;
  }
  return user !== null && user.exp - now >= ROOM_ENTRY_MIN_SECONDS;
}
// 控えを省くと決めてから、移動先の画面が同じ判断をするまでの余裕。
const FRESH_ENTRY_MARGIN_SECONDS = 60;
/**
 * 部屋の画面が控えなしで入れると判断し続ける残り秒数（余裕を引いた値）。
 * 残っている間は、入室の控えの発行・結び付け・確認の往復を省いてよい。
 */
export function freshEntrySeconds(
  user: RoomEntryPrincipal | null,
  now = Math.floor(Date.now() / 1000),
): number {
  if (!user) return 0;
  const until =
    process.env.PREVIEW_ENABLED === "true"
      ? user.exp
      : user.exp - ROOM_ENTRY_MIN_SECONDS;
  return Math.max(0, until - FRESH_ENTRY_MARGIN_SECONDS - now);
}
export function entersWithoutTicket(
  user: RoomEntryPrincipal | null,
  now = Math.floor(Date.now() / 1000),
): boolean {
  return hasRoomEntryTime(user, now + FRESH_ENTRY_MARGIN_SECONDS);
}
export async function issueRoomEntry(
  roomId: string,
  user: RoomEntryPrincipal,
  stage: RoomEntryStage = "board",
  tabId?: string,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return signToken(
    {
      ticketId: crypto.randomUUID(),
      principal: user.sub,
      roomId,
      sessionExp: user.exp,
      stage,
      ...(tabId ? { tabId } : {}),
    },
    {
      secret: getSessionSecret(),
      audience: tabId
        ? ROOM_ENTRY_AUDIENCE.entry
        : ROOM_ENTRY_AUDIENCE.admission,
      expiresInSeconds: tabId
        ? Math.min(ROOM_REAUTH_TTL_SECONDS, user.exp - now)
        : user.exp - now,
    },
  );
}
export async function bindRoomEntry(
  admission: string,
  roomId: string,
  user: RoomEntryPrincipal,
  tabId: string,
): Promise<string | null> {
  const ticket = await verifyToken(admission, RoomAdmissionSchema, {
    secret: getSessionSecret(),
    audience: ROOM_ENTRY_AUDIENCE.admission,
  });
  if (
    !ticket ||
    ticket.principal !== user.sub ||
    ticket.sessionExp !== user.exp ||
    ticket.roomId !== roomId
  )
    return null;
  try {
    const response = await apiFetch(`/api/rooms/${roomId}`, {
      cache: "no-store",
    });
    const room = response.ok
      ? RoomInfoResponseSchema.safeParse(
          await response.json().catch(() => null),
        )
      : null;
    if (!room?.success || room.data.roomId !== roomId) return null;
    const consumed = await apiFetch("/api/auth/consume-ticket", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket: admission }),
    });
    if (!consumed.ok) return null;
  } catch {
    return null;
  }
  return issueRoomEntry(roomId, user, ticket.stage, tabId);
}
export async function verifyRoomEntry(
  token: string | undefined,
  roomId: string,
  user: RoomEntryPrincipal,
  tabId: string,
  stage: RoomEntryStage = "board",
): Promise<ConsumeRoomEntryResult> {
  if (!token) return { ok: false };
  const ticket = await verifyToken(token, RoomEntryTicketSchema, {
    secret: getSessionSecret(),
    audience: ROOM_ENTRY_AUDIENCE.entry,
  });
  if (
    !ticket ||
    ticket.principal !== user.sub ||
    ticket.sessionExp !== user.exp ||
    ticket.roomId !== roomId ||
    ticket.tabId !== tabId ||
    (ticket.stage === "board" && stage !== "board")
  )
    return { ok: false };
  try {
    const response = await apiFetch(`/api/rooms/${roomId}`, {
      cache: "no-store",
    });
    const room = response.ok
      ? RoomInfoResponseSchema.safeParse(
          await response.json().catch(() => null),
        )
      : null;
    if (!room?.success || room.data.roomId !== roomId) return { ok: false };
    const consumed = await apiFetch("/api/auth/consume-ticket", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket: token }),
    });
    if (!consumed.ok) return { ok: false };
    return {
      ok: true,
      ...(ticket.stage === "lobby" && stage === "lobby"
        ? { admission: await issueRoomEntry(roomId, user, "board") }
        : {}),
    };
  } catch {
    return { ok: false };
  }
}
