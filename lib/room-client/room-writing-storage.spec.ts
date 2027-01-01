import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearLastRoom } from "./last-room-storage";
import { clearStoredLastRoom } from "./last-room-storage-cleanup";
import {
  openRoomWriting,
  roomWritingStorageKey,
  saveRoomWriting,
} from "./room-writing-storage";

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

  it("消した後に画面が残っていても書き戻さず、ルームを開き直したらまた残せる", () => {
    const key = roomWritingStorageKey("composer:v1", USER, ROOM);
    openRoomWriting(key);
    clearLastRoom(ROOM);
    saveRoomWriting(key, "移る前の続き");
    expect(sessionStorage.getItem(key)).toBeNull();
    openRoomWriting(key);
    saveRoomWriting(key, "入り直した後の文");
    expect(sessionStorage.getItem(key)).toBe("入り直した後の文");
  });

  it("ほかのタブでログアウト・退出したら、このタブの分も消す", () => {
    const told: StorageEvent[] = [];
    const setItem = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation((key, newValue) => {
        told.push(new StorageEvent("storage", { key, newValue }));
      });
    clearLastRoom(ROOM);
    clearStoredLastRoom();
    setItem.mockRestore();
    const own = (roomId: string) =>
      sessionStorage.setItem(
        roomWritingStorageKey("composer:v1", USER, roomId),
        "文",
      );
    own(ROOM);
    own(OTHER_ROOM);
    window.dispatchEvent(told[0]);
    expect(Object.keys(sessionStorage).sort()).toEqual(
      [
        roomWritingStorageKey("composer:v1", USER, OTHER_ROOM),
        "ほかの記録",
      ].sort(),
    );
    window.dispatchEvent(told[1]);
    expect(Object.keys(sessionStorage)).toEqual(["ほかの記録"]);
  });
});
