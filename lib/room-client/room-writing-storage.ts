// 書きかけの文を、その人のタブの中（sessionStorage）だけに残すときの鍵と後始末。
// サーバーへは送らない。鍵に人とルームを入れ、ほかの人・ほかのルームには出さない。
const PREFIX = "idea-boost:";
const KINDS = ["note-drafts:v1", "composer:v1"] as const;
export type RoomWritingKind = (typeof KINDS)[number];

// sessionStorage はタブごとなので、消したことをほかのタブへ伝える合図。文は入れない。
const CLEARED_SIGNAL = `${PREFIX}room-writing-cleared`;
const EVERY_ROOM = "*";

// 画面が使っている鍵と、消した後の鍵。消した後に画面が残っていても、書き戻さない。
const openKeys = new Set<string>();
const closedKeys = new Set<string>();

export function roomWritingStorageKey(
  kind: RoomWritingKind,
  userId: string,
  roomId: string,
): string {
  return `${PREFIX}${kind}:${userId}:${roomId}`;
}

/** ルームの画面が読み始める時に呼ぶ。入り直したルームでは、また残せるようにする。 */
export function openRoomWriting(key: string): void {
  openKeys.add(key);
  closedKeys.delete(key);
}

/** 文を残す。null なら消す。保存できない環境では投げる。 */
export function saveRoomWriting(key: string, value: string | null): void {
  if (value === null) sessionStorage.removeItem(key);
  else if (!closedKeys.has(key)) sessionStorage.setItem(key, value);
}

function clearThisTab(roomId?: string): void {
  const matches = (key: string) =>
    KINDS.some((kind) => key.startsWith(`${PREFIX}${kind}:`)) &&
    (roomId === undefined || key.endsWith(`:${roomId}`));
  for (const key of openKeys) if (matches(key)) closedKeys.add(key);
  try {
    for (const key of Object.keys(sessionStorage))
      if (matches(key)) sessionStorage.removeItem(key);
  } catch {
    /* 利用できない保存領域に依存しない。 */
  }
}

/** ルームを渡すとその分だけ、渡さなければ（ログアウト・アカウントの削除）全部を、どのタブからも消す。 */
export function clearRoomWriting(roomId?: string): void {
  clearThisTab(roomId);
  try {
    localStorage.setItem(CLEARED_SIGNAL, roomId ?? EVERY_ROOM);
    localStorage.removeItem(CLEARED_SIGNAL);
  } catch {
    /* 利用できない保存領域に依存しない。 */
  }
}

if (typeof window !== "undefined")
  window.addEventListener("storage", ({ key, newValue }) => {
    if (key === CLEARED_SIGNAL && newValue !== null)
      clearThisTab(newValue === EVERY_ROOM ? undefined : newValue);
  });
