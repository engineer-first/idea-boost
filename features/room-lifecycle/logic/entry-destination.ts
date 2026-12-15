import { bindRoomEntryContinuation } from "@/features/auth";
import { rememberPendingRoomEntry } from "@/lib/room-client/entry-tab-storage";
import {
  discardEarlyRoomSockets,
  openRoomSocketEarly,
} from "@/lib/room-client/room-client";
import { roomWebSocketUrl } from "@/lib/room-client/ws-url";
import { getRoomEntryTabId } from "./room-entry-tab";
export async function entryDestination(
  href: string,
  roomId: string,
  admission?: string,
): Promise<string> {
  // ルームの画面（開始待ち・盤面）へ移るなら、画面の移動と描画を待たずに接続を張り始める。
  // 移った先の画面が同じ接続を引き継ぐ。入れるかどうかは、サーバーが今までどおり確かめる。
  const path = href.split(/[?#]/)[0];
  const socketUrl =
    path === `/rooms/${roomId}` || path === `/rooms/${roomId}/start`
      ? roomWebSocketUrl(roomId)
      : null;
  if (socketUrl) openRoomSocketEarly(socketUrl);
  if (!admission) return href;
  try {
    const token = await bindRoomEntryContinuation(
      admission,
      roomId,
      getRoomEntryTabId(),
    );
    if (!token) throw new Error("入室を確認できませんでした。");
    rememberPendingRoomEntry(token);
    return `${href}${href.includes("?") ? "&" : "?"}entry=${encodeURIComponent(token)}`;
  } catch (error) {
    // 移らないので、先に張った接続は捨てる。
    if (socketUrl) discardEarlyRoomSockets(socketUrl);
    throw error;
  }
}
