// 入れるルームを探し、入れないときは理由を返す。作成の失敗も、同じ形の返事に直す。
import {
  isInviteCodeExpired,
  readAccessControls,
} from "../../contracts/access-controls";
import {
  ENTRY_LOCKED_MESSAGE,
  INVITE_EXPIRED_MESSAGE,
} from "../../contracts/api";
import type {
  ParticipationResult,
  ParticipationTarget,
} from "../../contracts/room-participation";
import { findRoomByCode, findRoomById, type RoomRecord } from "../lib/db";
import {
  CreationConflict,
  CreationExpired,
  CreationGone,
  CreationUpdateRequired,
} from "../lib/room-creation";
import type { RoomDO } from "../room/room-do";

class ParticipationDestinationUnavailable extends Error {
  constructor(
    readonly reason:
      | "destination_unavailable"
      | "destination_full"
      | "destination_closed"
      | "destination_locked"
      | "invite_expired",
    message: string,
  ) {
    super(message);
  }
}
export function creationFailure(cause: unknown): ParticipationResult | null {
  const reason =
    cause instanceof ParticipationDestinationUnavailable
      ? cause.reason
      : cause instanceof CreationConflict
        ? "input_conflict"
        : cause instanceof CreationExpired
          ? "expired"
          : cause instanceof CreationGone
            ? "closed"
            : cause instanceof CreationUpdateRequired
              ? "update_required"
              : null;
  return reason
    ? {
        kind: "rejected",
        reason,
        error:
          cause instanceof ParticipationDestinationUnavailable
            ? cause.message
            : reason === "expired"
              ? "作成受付の期限が過ぎました。結果を確認してください。"
              : reason === "closed"
                ? "この作成要求のルームは終了または削除されています。"
                : "作成要求を確認してください。",
      }
    : null;
}
export function participationUnavailable(): ParticipationResult {
  return {
    kind: "rejected",
    reason: "participation_unavailable",
    error: "参加状況を確認できません。もう一度お試しください。",
  };
}

export async function findDestination(
  env: Env,
  roomOf: (roomId: string) => DurableObjectStub<RoomDO>,
  userId: string,
  target: ParticipationTarget,
): Promise<RoomRecord | null> {
  if (target.kind === "create") return null;
  const room =
    target.kind === "join"
      ? await findRoomByCode(env.DB, target.code)
      : await findRoomById(env.DB, target.roomId);
  if (!room)
    throw new ParticipationDestinationUnavailable(
      "destination_unavailable",
      "参加できるルームが見つかりません。招待元に確認してください。",
    );
  if (
    target.kind === "join" &&
    room.createdAt !== undefined &&
    isInviteCodeExpired(
      room.createdAt,
      readAccessControls(env).inviteCodeMaxAgeMs,
    ) &&
    // 成果から続けたルームは招待を出さず、元の成果の見返し期限で閉じる（ADR 0044）。
    !(await roomOf(room.roomId).isContinuation())
  )
    throw new ParticipationDestinationUnavailable(
      "invite_expired",
      INVITE_EXPIRED_MESSAGE,
    );
  if (
    target.kind === "revisit" &&
    !(await roomOf(room.roomId).isMember(userId))
  )
    throw new ParticipationDestinationUnavailable(
      "destination_unavailable",
      "参加できるルームが見つかりません。招待元に確認してください。",
    );
  const accepted = await roomOf(room.roomId).canAcceptParticipation(userId);
  if (accepted === "room-locked")
    throw new ParticipationDestinationUnavailable(
      "destination_locked",
      ENTRY_LOCKED_MESSAGE,
    );
  if (accepted !== "ok")
    throw new ParticipationDestinationUnavailable(
      accepted === "room-full" ? "destination_full" : "destination_closed",
      accepted === "room-full"
        ? "このルームは20人までです。"
        : "終了したルームには参加できません。",
    );
  return room;
}
