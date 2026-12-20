import { beforeEach, expect, it, vi } from "vitest";
import {
  peekPendingRoomRecipe,
  savePendingRoomRecipe,
} from "./pending-room-recipe";
import {
  isSoloDemo,
  peekSoloDemoRequest,
  requestSoloDemo,
  takeSoloDemoRequest,
} from "./solo-demo";

beforeEach(() => {
  sessionStorage.clear();
  takeSoloDemoRequest();
});

it("押した合図は 1 回だけ受け取れる（戻るや再読み込みで、もう 1 つ作らない）", () => {
  expect(peekSoloDemoRequest()).toBeNull();
  requestSoloDemo("lunch");
  expect(peekSoloDemoRequest()).toBe("lunch");
  expect(takeSoloDemoRequest()).toBe("lunch");
  expect(takeSoloDemoRequest()).toBeNull();
});

it("タブに保存できなくても、同じ画面の中では合図が届く", () => {
  const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  requestSoloDemo("expo");
  set.mockRestore();
  expect(takeSoloDemoRequest()).toBe("expo");
});

it("1 人のデモとして作ったルームだけを覚え、展示のデモやほかのルームには当てない", () => {
  savePendingRoomRecipe("solo", { kind: "demo", theme: "lunch", solo: true });
  savePendingRoomRecipe("booth", { kind: "demo", theme: "lunch" });
  expect(peekPendingRoomRecipe("solo")).toEqual({
    kind: "demo",
    theme: "lunch",
    solo: true,
  });
  expect(isSoloDemo("solo")).toBe(true);
  expect(isSoloDemo("booth")).toBe(false);
  expect(isSoloDemo("other")).toBe(false);
});
