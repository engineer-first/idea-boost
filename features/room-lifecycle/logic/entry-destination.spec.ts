import { expect, it, vi } from "vitest";

const bind = vi.hoisted(() => vi.fn());
const early = vi.hoisted(() => vi.fn());
const discard = vi.hoisted(() => vi.fn());
vi.mock("@/features/auth", () => ({ bindRoomEntryContinuation: bind }));
vi.mock("@/lib/room-client/room-client", () => ({
  openRoomSocketEarly: early,
  discardEarlyRoomSockets: discard,
}));

import { entryDestination } from "./entry-destination";

it("作成参加の成功証跡を同じタブへ結び一回入室ticketで遷移する", async () => {
  bind.mockResolvedValue("bound-ticket");
  expect(
    await entryDestination("/rooms/example/start", "example", "admission"),
  ).toBe("/rooms/example/start?entry=bound-ticket");
  expect(bind).toHaveBeenCalledWith("admission", "example", expect.any(String));
});
it("入室証跡を確認できない場合にURLだけで不足判定を省略しない", async () => {
  bind.mockResolvedValue(null);
  await expect(
    entryDestination("/rooms/example/start", "example", "admission"),
  ).rejects.toThrow();
});

// 握手と最初の状態の受信を、画面の移動・描画と並べて進める。
it.each([
  "/rooms/example/start",
  "/rooms/example",
  "/rooms/example?verify=follow",
])("ルームの画面 %s へ移るときは、移る前に接続を張り始める", async (href) => {
  early.mockClear();
  expect(await entryDestination(href, "example")).toBe(href);
  expect(early).toHaveBeenCalledTimes(1);
  expect(early.mock.calls[0][0]).toMatch(/\/api\/rooms\/example\/ws$/);
});
it.each(["/completed-rooms/example", "/rooms/other/start", "/home"])(
  "ルームの画面でない %s へ移るときは、接続を張らない",
  async (href) => {
    early.mockClear();
    expect(await entryDestination(href, "example")).toBe(href);
    expect(early).not.toHaveBeenCalled();
  },
);
it("入室を確認できず移らないときは、先に張った接続を捨てる", async () => {
  discard.mockClear();
  bind.mockResolvedValue(null);
  await expect(
    entryDestination("/rooms/example/start", "example", "admission"),
  ).rejects.toThrow();
  expect(discard).toHaveBeenCalledTimes(1);
  expect(discard.mock.calls[0][0]).toMatch(/\/api\/rooms\/example\/ws$/);
});
it("入室の確認そのものが失敗して移らないときも、先に張った接続を捨てる", async () => {
  discard.mockClear();
  bind.mockRejectedValue(new Error("通信に失敗"));
  await expect(
    entryDestination("/rooms/example/start", "example", "admission"),
  ).rejects.toThrow("通信に失敗");
  expect(discard).toHaveBeenCalledTimes(1);
});
