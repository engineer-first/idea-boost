import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountDeletionMenuItem } from "./account-deletion-menu-item";

const storage = vi.hoisted(() => ({ clearStoredLastRoom: vi.fn() }));
vi.mock("@/lib/room-client/last-room-storage-cleanup", () => storage);
beforeEach(() => storage.clearStoredLastRoom.mockReset());

const principal = "11111111-1111-4111-8111-111111111111";

describe("AccountDeletionMenuItem", () => {
  it("確認で「削除する」を押したときだけ本人のIDで削除し、やめたら何も消さない", async () => {
    const user = userEvent.setup();
    const deleteAction = vi.fn().mockResolvedValue(undefined);
    render(
      <AccountDeletionMenuItem
        principal={principal}
        deleteAction={deleteAction}
      />,
    );
    await user.click(screen.getByRole("button", { name: "アカウントを削除" }));
    const dialog = screen.getByRole("alertdialog", {
      name: "アカウントを削除しますか？",
    });
    expect(dialog).toHaveTextContent("取り消せません");
    await user.click(screen.getByRole("button", { name: "やめる" }));
    expect(deleteAction).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "アカウントを削除" }));
    await user.click(screen.getByRole("button", { name: "削除する" }));
    await waitFor(() => expect(deleteAction).toHaveBeenCalledWith(principal));
    expect(storage.clearStoredLastRoom).toHaveBeenCalled();
  });

  it("削除できなかったときは確認を開いたまま理由を出し、もう一度押せる", async () => {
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
  });
});
