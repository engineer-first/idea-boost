// roomNotify ヘルパの単体テスト。sonner の toast 関数をモックして、
// ルーム内通知の文言と呼び出しが期待通りであることを検証する。
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  toast: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock("sonner", () => ({
  // toast は関数 + success/error プロパティを持つオブジェクト
  toast: Object.assign(mocks.toast, {
    success: mocks.success,
    error: mocks.error,
  }),
}));

import { roomNotify } from "./room-notify";

describe("roomNotify", () => {
  beforeEach(() => {
    mocks.toast.mockReset();
    mocks.success.mockReset();
    mocks.error.mockReset();
  });

  it("removedFromRoom は外された本人に外されたことを伝える", () => {
    roomNotify.removedFromRoom();
    expect(mocks.toast).toHaveBeenCalledWith(
      "ほかの参加者にルームから外されました",
    );
  });
});
