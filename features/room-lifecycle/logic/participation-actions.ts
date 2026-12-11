"use server";

import { ContinueOnCanvasRequestSchema } from "@/contracts/canvas-continuation";
import { isUuid } from "@/contracts/ids";
import {
  ParticipationCommitSchema,
  type ParticipationResult,
  ParticipationResultSchema,
} from "@/contracts/room-participation";
import { apiFetch } from "@/lib/api-client";
import { getCurrentUser } from "@/lib/session/current-user";
import { issueRoomEntry } from "@/lib/session/room-entry";
import { prepareRoomEntrySession } from "@/lib/session/room-entry-session";
import { GUEST_IDENTITY_UNAVAILABLE_ACTION_MESSAGE } from "./guest-identity-message";
export type ParticipationActionResult = ParticipationResult & {
  entryToken?: string;
};
async function requestParticipation(
  path: string,
  expectedPrincipal: string,
  body?: unknown,
): Promise<ParticipationActionResult> {
  const user = await getCurrentUser();
  if (!user || user.sub !== expectedPrincipal)
    return {
      kind: "rejected",
      reason: "actor_mismatch",
      error: "アカウントが変わりました。ログイン状態を確認してください。",
    };
  const prepared = await prepareRoomEntrySession(user);
  if (!prepared.ok)
    return {
      kind: "rejected",
      reason: prepared.reason,
      error:
        prepared.reason === "identity_unavailable"
          ? GUEST_IDENTITY_UNAVAILABLE_ACTION_MESSAGE
          : prepared.reason === "retry"
            ? "通信を確認して、もう一度お試しください。"
            : "ログインし直して続けてください。",
    };
  const response = await apiFetch(
    path,
    body === undefined
      ? { cache: "no-store" }
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const result = ParticipationResultSchema.parse(await response.json());
  return result.kind === "ready"
    ? {
        ...result,
        entryToken: await issueRoomEntry(result.roomId, prepared.user, "lobby"),
      }
    : result;
}
export async function commitParticipation(
  operationId: string,
  expectedPrincipal: string,
  outcomeAccess: "retain" | "discard",
  confirmationVersion: number,
): Promise<ParticipationActionResult> {
  const body = ParticipationCommitSchema.parse({
    operationId,
    expectedPrincipal,
    outcomeAccess,
    confirmationVersion,
  });
  return requestParticipation(
    "/api/room-participation/commit",
    expectedPrincipal,
    body,
  );
}
export async function queryParticipation(
  operationId: string,
  expectedPrincipal: string,
): Promise<ParticipationActionResult> {
  if (
    !ParticipationCommitSchema.omit({
      outcomeAccess: true,
      confirmationVersion: true,
    }).safeParse({ operationId, expectedPrincipal }).success
  )
    return {
      kind: "rejected",
      reason: "invalid_request",
      error: "確認内容を読み直してください。",
    };
  return requestParticipation(
    `/api/room-participation/${operationId}?expectedPrincipal=${encodeURIComponent(expectedPrincipal)}`,
    expectedPrincipal,
  );
}

/**
 * 成果の画面の「キャンバスで続ける」（ADR 0044）。元の成果を見返せる人だけが、
 * 続きのルームを作る・入る。結果は参加の流れと同じ形で返す。
 */
export async function continueOnCanvas(
  originRoomId: string,
  expectedPrincipal: string,
  options?: { whenFree: true },
): Promise<ParticipationActionResult> {
  const failed: ParticipationActionResult = {
    kind: "rejected",
    reason: "unavailable",
    // 画面では reason を見て言語に合う案内に置き換える。
    error: "continue_on_canvas_unavailable",
  };
  if (!isUuid(originRoomId)) return failed;
  try {
    return await requestParticipation(
      `/api/completed-rooms/${originRoomId}/continue`,
      expectedPrincipal,
      ContinueOnCanvasRequestSchema.parse({
        expectedPrincipal,
        ...(options?.whenFree ? { whenFree: true } : {}),
      }),
    );
  } catch {
    // 見返せない成果（404）・通信の失敗は、参加の結果の形にならないので同じ案内にする。
    return failed;
  }
}
