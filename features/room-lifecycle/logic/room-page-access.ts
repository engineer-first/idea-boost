import type { z } from "zod";
import { RoomInfoResponseSchema } from "@/contracts/api";
import { CompletedRoomDeletedSchema } from "@/contracts/completed-rooms";
import { readParticipationRecovery } from "./participation-recovery";
import { participationSwitchProps } from "./participation-switch-props";

// ルームの URL を開いたときの、サーバーの返事の読み方。
// 「完了した」「見られない」と「今は確かめられない」（時間切れ・5xx・読めない本文）を分ける。
// 確かめられないだけなのを終わった・権限が無いと読むと、進行中のルームへ戻れなくなる。

// 画面では読み直しだけを案内するので、つながらなかった理由はサーバーのログに残す。
function reportUnreachable(cause: unknown): null {
  console.warn(
    "ルームの問い合わせがつながりませんでした:",
    cause instanceof Error ? cause.name : "unknown",
  );
  return null;
}

/** 完了した成果（GET /api/completed-rooms/:id）の返事。completed には、管理者が消した知らせも含む（成果の画面が日時を出す）。 */
export type RoomCompletion =
  "completed" | "not-completed" | "denied" | "unconfirmed";

export async function readRoomCompletion(
  request: Promise<Response>,
): Promise<RoomCompletion> {
  const response = await request.catch(reportUnreachable);
  if (!response) return "unconfirmed";
  if (response.ok) return "completed";
  if (response.status === 404) return "not-completed";
  if (response.status === 401 || response.status === 403) return "denied";
  if (response.status === 410) {
    const body: unknown = await response.json().catch(() => null);
    if (CompletedRoomDeletedSchema.safeParse(body).success) return "completed";
  }
  return "unconfirmed";
}

// 在籍は確かめたが、参加先の記録を今は確かめられないときの断り（workers/account/）。
const UNCONFIRMED_REASONS: ReadonlySet<string> = new Set([
  "participation_unavailable",
  "destination_unavailable",
  "busy",
]);

/** ルーム（GET /api/rooms/:id）の返事。無いルームと参加していないルームは、同じ missing。 */
export type RoomPageAccess =
  | { kind: "ready"; room: z.infer<typeof RoomInfoResponseSchema> }
  | {
      kind: "switching";
      switchProps: ReturnType<typeof participationSwitchProps>;
    }
  | { kind: "missing" }
  | { kind: "unconfirmed" };

export async function readRoomPageAccess(
  request: Promise<Response>,
): Promise<RoomPageAccess> {
  const response = await request.catch(reportUnreachable);
  if (!response) return { kind: "unconfirmed" };
  if ([401, 403, 404].includes(response.status)) return { kind: "missing" };
  const recovery = await readParticipationRecovery(response);
  if (recovery?.kind === "confirmation")
    return {
      kind: "switching",
      switchProps: participationSwitchProps(recovery.confirmation),
    };
  if (recovery?.kind === "pending" || recovery?.failure)
    return {
      kind: "switching",
      switchProps: participationSwitchProps(recovery),
    };
  if (recovery)
    return {
      kind: UNCONFIRMED_REASONS.has(recovery.reason)
        ? "unconfirmed"
        : "missing",
    };
  if (!response.ok) return { kind: "unconfirmed" };
  const room = RoomInfoResponseSchema.safeParse(
    await response.json().catch(() => null),
  );
  return room.success
    ? { kind: "ready", room: room.data }
    : { kind: "unconfirmed" };
}
