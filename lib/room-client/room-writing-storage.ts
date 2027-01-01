// 書きかけの文を、その人のタブの中（sessionStorage）だけに残すときの鍵と後始末。
// サーバーへは送らない。鍵に人とルームを入れ、ほかの人・ほかのルームには出さない。
const PREFIX = "idea-boost:";
const KINDS = ["note-drafts:v1", "composer:v1"] as const;
export type RoomWritingKind = (typeof KINDS)[number];

export function roomWritingStorageKey(
  kind: RoomWritingKind,
  userId: string,
  roomId: string,
): string {
  return `${PREFIX}${kind}:${userId}:${roomId}`;
}

/** ルームを渡すとその分だけ、渡さなければ（ログアウト・アカウントの削除）全部を消す。 */
export function clearRoomWriting(roomId?: string): void {
  try {
    for (const key of Object.keys(sessionStorage))
      if (
        KINDS.some((kind) => key.startsWith(`${PREFIX}${kind}:`)) &&
        (roomId === undefined || key.endsWith(`:${roomId}`))
      )
        sessionStorage.removeItem(key);
  } catch {
    /* 利用できない保存領域に依存しない。 */
  }
}
