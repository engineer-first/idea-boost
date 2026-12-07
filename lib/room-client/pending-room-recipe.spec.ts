import { afterEach, describe, expect, it, vi } from "vitest";
import {
  savePendingRoomRecipe,
  takePendingRoomRecipe,
} from "./pending-room-recipe";

const roomId = "11111111-1111-4111-8111-111111111111";
const otherRoomId = "22222222-2222-4222-8222-222222222222";

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("作った部屋に当てる流れの見本の控え", () => {
  it("作った部屋の ID で控え、1 回だけ取り出せる", () => {
    savePendingRoomRecipe(roomId, "quick");
    expect(takePendingRoomRecipe(otherRoomId)).toBeNull();
    expect(takePendingRoomRecipe(roomId)).toBe("quick");
    expect(takePendingRoomRecipe(roomId)).toBeNull();
  });

  it("知らない見本の ID は取り出さない", () => {
    sessionStorage.setItem(`idea-boost:room-recipe:${roomId}`, "kanban");
    expect(takePendingRoomRecipe(roomId)).toBeNull();
  });

  it("流れを決めないフリーボードも控えて取り出せる", () => {
    savePendingRoomRecipe(roomId, "free-board");
    expect(takePendingRoomRecipe(roomId)).toBe("free-board");
  });

  it("ストレージが使えなくても例外を出さず、控えなしとして扱う", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => savePendingRoomRecipe(roomId, "quick")).not.toThrow();
    expect(takePendingRoomRecipe(roomId)).toBeNull();
  });
});
