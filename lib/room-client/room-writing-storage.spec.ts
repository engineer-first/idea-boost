import { beforeEach, describe, expect, it } from "vitest";
import { clearLastRoom } from "./last-room-storage";
import { clearStoredLastRoom } from "./last-room-storage-cleanup";
import { roomWritingStorageKey } from "./room-writing-storage";

const USER = "11111111-1111-4111-8111-111111111111";
const ROOM = "33333333-3333-4333-8333-333333333333";
const OTHER_ROOM = "44444444-4444-4444-8444-444444444444";

describe("端末に残した書きかけの文の後始末", () => {
  beforeEach(() => {
    sessionStorage.clear();
    for (const roomId of [ROOM, OTHER_ROOM])
      for (const kind of ["note-drafts:v1", "composer:v1"] as const)
        sessionStorage.setItem(roomWritingStorageKey(kind, USER, roomId), "文");
    sessionStorage.setItem("ほかの記録", "残す");
  });

  it("ルームを退出した・外されたときは、そのルームの分だけを消す", () => {
    clearLastRoom(ROOM);
    expect(Object.keys(sessionStorage).sort()).toEqual(
      [
        roomWritingStorageKey("note-drafts:v1", USER, OTHER_ROOM),
        roomWritingStorageKey("composer:v1", USER, OTHER_ROOM),
        "ほかの記録",
      ].sort(),
    );
  });

  it("ログアウト・アカウントの削除では、全部のルームの分を消す", () => {
    clearStoredLastRoom();
    expect(Object.keys(sessionStorage)).toEqual(["ほかの記録"]);
  });
});
