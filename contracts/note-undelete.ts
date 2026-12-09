// フリーボードで消した付箋を、消した本人が元に戻せる間。
// 元に戻すは消した直後の取り消しで、ごみ箱ではない。RoomDO も画面もこの長さで扱う。
export const NOTE_UNDELETE_WINDOW_MS = 30 * 60_000;
