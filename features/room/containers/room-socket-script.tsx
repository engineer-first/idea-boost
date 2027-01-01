"use client";

import { useServerInsertedHTML } from "next/navigation";
import { useRef } from "react";
import { documentRoomSocketScript } from "@/lib/room-client/document-room-socket";

export type RoomSocketScriptProps = {
  /** UUID だと確かめ、本人が入れると分かったルームの ID。 */
  roomId: string;
};

/**
 * ルームの画面を URL から開いた・読み直したときに、JS の読み込みを待たずに接続を張り始める。
 * サーバーで作る HTML にだけ入れる。画面の中の移動では、移る前に張る接続（entryDestination）が受け持つ。
 */
export function RoomSocketScript({ roomId }: RoomSocketScriptProps) {
  const inserted = useRef(false);
  useServerInsertedHTML(() => {
    // HTML は分けて送られ、そのたびに呼ばれる。入れるのは 1 回だけ。
    if (inserted.current) return null;
    inserted.current = true;
    // 確かめた UUID だけを入れる固定の script。React は script の中身を逃がさずに出す。
    return <script>{documentRoomSocketScript(roomId)}</script>;
  });
  return null;
}
