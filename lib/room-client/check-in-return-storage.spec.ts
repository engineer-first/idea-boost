import { beforeEach, expect, it, vi } from "vitest";
import {
  consumeCheckInReturn,
  rememberCheckInReturn,
} from "./check-in-return-storage";

const origin = "44444444-4444-4444-8444-444444444444";
const other = "55555555-5555-4555-8555-555555555555";
beforeEach(() => sessionStorage.clear());

it("カレンダーから戻った成果の印を、その成果の盤面で 1 度だけ読む", () => {
  rememberCheckInReturn(origin);
  expect(consumeCheckInReturn(other)).toBe(false);
  expect(consumeCheckInReturn(origin)).toBe(true);
  expect(consumeCheckInReturn(origin)).toBe(false);
});

it("ID でない値は覚えず、保存できない環境でも止めない", () => {
  rememberCheckInReturn("not-a-room");
  expect(consumeCheckInReturn("not-a-room")).toBe(false);
  const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("denied");
  });
  expect(() => rememberCheckInReturn(origin)).not.toThrow();
  spy.mockRestore();
  expect(consumeCheckInReturn(origin)).toBe(false);
});
