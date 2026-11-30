// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  currentUser: vi.fn(),
  clearSessionCookie: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/api-client", () => ({ apiFetch: mocks.apiFetch }));
vi.mock("@/lib/session/current-user", () => ({
  getCurrentUser: mocks.currentUser,
}));
vi.mock("@/lib/session/cookie", () => ({
  clearSessionCookie: mocks.clearSessionCookie,
}));

import { deleteAccount } from "./account-deletion-actions";

const principal = "11111111-1111-4111-8111-111111111111";
beforeEach(() => {
  vi.resetAllMocks();
  mocks.currentUser.mockResolvedValue({ sub: principal });
});

describe("deleteAccount", () => {
  it("画面を開いた本人のIDを送り、削除できたらこの端末のログインも消す", async () => {
    mocks.apiFetch.mockResolvedValue(Response.json({ deleted: true }));
    await expect(deleteAccount(principal)).resolves.toEqual({ ok: true });
    expect(mocks.apiFetch).toHaveBeenCalledWith(
      "/api/me/account",
      expect.objectContaining({
        method: "DELETE",
        body: JSON.stringify({ expectedPrincipal: principal }),
      }),
    );
    expect(mocks.clearSessionCookie).toHaveBeenCalled();
    // 再検証すると完了の画面を出す前にログイン画面へ移ってしまう。
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("ログイン中の本人が変わっていたらAPIを呼ばずに再読み込みを案内する", async () => {
    mocks.currentUser.mockResolvedValue({ sub: "someone-else" });
    await expect(deleteAccount(principal)).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining("再読み込み"),
    });
    expect(mocks.apiFetch).not.toHaveBeenCalled();
    expect(mocks.clearSessionCookie).not.toHaveBeenCalled();
  });

  it("削除できなかったときはAPIの案内を伝え、ログインを残して再試行できるようにする", async () => {
    const error = "ルームを作成している途中です。";
    mocks.apiFetch.mockResolvedValue(Response.json({ error }, { status: 409 }));
    await expect(deleteAccount(principal)).resolves.toEqual({
      ok: false,
      error,
    });
    mocks.apiFetch.mockRejectedValue(new Error("network"));
    await expect(deleteAccount(principal)).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining("もう一度"),
    });
    expect(mocks.clearSessionCookie).not.toHaveBeenCalled();
  });
});
