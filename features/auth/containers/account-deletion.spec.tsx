import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountDeletion } from "./account-deletion";

const storage = vi.hoisted(() => ({ clearStoredLastRoom: vi.fn() }));
vi.mock("@/lib/room-client/last-room-storage-cleanup", () => storage);
const landing = vi.hoisted(() => ({ leaveToLanding: vi.fn() }));
vi.mock("../logic/leave-to-landing", () => landing);
beforeEach(() => {
  storage.clearStoredLastRoom.mockReset();
  landing.leaveToLanding.mockReset();
});

const principal = "11111111-1111-4111-8111-111111111111";

describe("AccountDeletion", () => {
  it("確認で「削除する」を押したときだけ本人のIDで削除する", async () => {
    const user = userEvent.setup();
    const deleteAction = vi.fn().mockResolvedValue({ ok: true });
    render(
      <AccountDeletion
        principal={principal}
        sessionKind="account"
        deleteAction={deleteAction}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: "アカウントを削除する" }),
    );
    expect(screen.getByRole("alertdialog")).toHaveTextContent("取り消せません");
    await user.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(deleteAction).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole("button", { name: "アカウントを削除する" }),
    );
    await user.click(screen.getByRole("button", { name: "削除する" }));
    await waitFor(() => expect(landing.leaveToLanding).toHaveBeenCalledOnce());
    expect(deleteAction).toHaveBeenCalledWith(principal);
    expect(storage.clearStoredLastRoom).toHaveBeenCalled();
  });

  it("削除できなかったときは理由を出し、最後のルームの記録を残したまま、もう一度押せる", async () => {
    const user = userEvent.setup();
    const deleteAction = vi
      .fn()
      .mockResolvedValue({ ok: false, error: "もう一度お試しください。" });
    render(
      <AccountDeletion
        principal={principal}
        sessionKind="guest"
        deleteAction={deleteAction}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: "アカウントを削除する" }),
    );
    await user.click(screen.getByRole("button", { name: "削除する" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "もう一度お試しください。",
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "アカウントを削除する" }),
      ).toBeEnabled(),
    );
    expect(storage.clearStoredLastRoom).not.toHaveBeenCalled();
    expect(landing.leaveToLanding).not.toHaveBeenCalled();
  });

  it("ゲストにはGoogleの情報を削除するものとして出さない", () => {
    render(
      <AccountDeletion
        principal={principal}
        sessionKind="guest"
        deleteAction={vi.fn()}
      />,
    );
    expect(screen.queryByText(/Googleのメールアドレス/)).toBeNull();
    expect(screen.getByText("仲間に表示される名前")).toBeVisible();
  });

  it("削除するもの・残るものを、押す前に画面に出す", () => {
    render(
      <AccountDeletion
        principal={principal}
        sessionKind="account"
        deleteAction={vi.fn()}
      />,
    );
    expect(screen.getByRole("heading", { name: "削除するもの" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "残るもの" })).toBeVisible();
    expect(
      screen.getByText(
        /共有した付箋の本文・決定・票は、ほかの参加者の成果として/,
      ),
    ).toBeVisible();
  });
});
