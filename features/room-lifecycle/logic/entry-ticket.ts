import type { VerifiedSession } from "@/contracts/session";
import {
  entersWithoutTicket,
  issueRoomEntry,
  type RoomEntryStage,
} from "@/lib/session/room-entry";

// 移動先の画面へ渡す入室の控え。セッションを更新せずに済み、残りが十分なら、移動先は控えなしで
// 入れる（allowFreshEntry）。そのときは発行せず、結び付けと確認の往復（Server Action 2 回）を省く。
export async function entryTicket(
  roomId: string,
  user: VerifiedSession,
  prepared: VerifiedSession,
  stage: RoomEntryStage,
): Promise<{ entryToken?: string }> {
  if (prepared.exp === user.exp && entersWithoutTicket(prepared)) return {};
  return { entryToken: await issueRoomEntry(roomId, prepared, stage) };
}
