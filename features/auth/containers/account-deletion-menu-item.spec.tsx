import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountDeletionMenuItem } from "./account-deletion-menu-item";

const storage = vi.hoisted(() => ({ clearStoredLastRoom: vi.fn() }));
vi.mock("@/lib/room-client/last-room-storage-cleanup", () => storage);
const landing = vi.hoisted(() => ({ leaveToLanding: vi.fn() }));
vi.mock("../logic/leave-to-landing", () => landing);
beforeEach(() => {
  storage.clearStoredLastRoom.mockReset();
  landing.leaveToLanding.mockReset();
});

const principal = "11111111-1111-4111-8111-111111111111";

describe("AccountDeletionMenuItem", () => {
  it("確認で「削除する」を押したときだけ本人のIDで削除し、最後のルームの記録を消して LP へ移る", async () => {
    const user = userEvent.setup();
    const deleteAction = vi.fn().mockResolvedValue({ ok: true });
    const onConfirmationClosed = vi.fn();
    render(
      <AccountDeletionMenuItem
        principal={principal}
        deleteAction={deleteAction}
        onConfirmationClosed={onConfirmationClosed}
      />,
    );
    await user.click(screen.getByRole("button", { name: "アカウントを削除" }));
    const dialog = screen.getByRole("alertdialog", {
      name: "アカウントを削除しますか？",
    });
    expect(dialog).toHaveTextContent("取り消せません");
    await user.click(screen.getByRole("button", { name: "やめる" }));
    expect(deleteAction).not.toHaveBeenCalled();
    expect(onConfirmationClosed).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "アカウントを削除" }));
    await user.click(screen.getByRole("button", { name: "削除する" }));
    await waitFor(() => expect(landing.leaveToLanding).toHaveBeenCalledOnce());
    expect(deleteAction).toHaveBeenCalledWith(principal);
    expect(storage.clearStoredLastRoom).toHaveBeenCalled();
    // ページが移るまでの間に、もう一度押したり閉じたりできない。
    expect(screen.getByRole("button", { name: "削除する" })).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("削除の返事を待つ間は、Escape でも確認を閉じず二度押せない", async () => {
    const user = userEvent.setup();
    let finish: (value: { ok: true }) => void = () => {};
    const deleteAction = vi.fn(
      () => new Promise<{ ok: true }>((resolve) => (finish = resolve)),
    );
    render(
      <AccountDeletionMenuItem
        principal={principal}
        deleteAction={deleteAction}
      />,
    );
    await user.click(screen.getByRole("button", { name: "アカウントを削除" }));
    await user.click(screen.getByRole("button", { name: "削除する" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "削除する" })).toBeDisabled(),
    );
    await user.keyboard("{Escape}");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(deleteAction).toHaveBeenCalledOnce();
    finish({ ok: true });
    await waitFor(() => expect(landing.leaveToLanding).toHaveBeenCalledOnce());
  });

  it("削除できなかったときは確認を開いたまま理由を出し、記録を残してもう一度押せる", async () => {
    const user = userEvent.setup();
    const deleteAction = vi
      .fn()
      .mockResolvedValue({ ok: false, error: "もう一度お試しください。" });
    render(
      <AccountDeletionMenuItem
        principal={principal}
        deleteAction={deleteAction}
      />,
    );
    await user.click(screen.getByRole("button", { name: "アカウントを削除" }));
    await user.click(screen.getByRole("button", { name: "削除する" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "もう一度お試しください。",
    );
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "削除する" })).toBeEnabled(),
    );
    expect(storage.clearStoredLastRoom).not.toHaveBeenCalled();
    expect(landing.leaveToLanding).not.toHaveBeenCalled();
  });
});

describe("AccountDeletionMenuItem（英語の画面）", () => {
  it("ログイン中の本人が変わったときは押し直しではなく読み直しを勧める", async () => {
    const intl = await import("next-intl");
    const spy = vi.spyOn(intl, "useLocale").mockReturnValue("en");
    const user = userEvent.setup();
    render(
      <AccountDeletionMenuItem
        principal={principal}
        deleteAction={vi.fn().mockResolvedValue({
          ok: false,
          reason: "principal-changed",
          error: "ログイン状態が変わりました。再読み込みしてください。",
        })}
      />,
    );
    await user.click(screen.getByRole("button", { name: "アカウントを削除" }));
    await user.click(screen.getByRole("button", { name: "削除する" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("再読み込み");
    spy.mockRestore();
  });
});
