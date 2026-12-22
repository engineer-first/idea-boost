import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { InviteCodeDialogView } from "./invite-code-dialog-view";

function setup(
  overrides: Partial<Parameters<typeof InviteCodeDialogView>[0]> = {},
) {
  const props = {
    inviteCode: "ABC234",
    hostName: "田中太郎",
    open: true,
    pending: false,
    onOpenChange: vi.fn(),
    onConfirm: vi.fn(),
    ...overrides,
  };
  render(<InviteCodeDialogView {...props} />);
  return props;
}

describe("InviteCodeDialogView", () => {
  it("招待コードをダイアログの説明として関連付ける", () => {
    setup();

    expect(screen.getByRole("alertdialog")).toHaveAccessibleDescription(
      "ABC234",
    );
  });

  it("招待コードとホスト名付きタイトルを表示する", () => {
    setup();

    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByText("ABC234")).toBeInTheDocument();
    expect(
      screen.getByText("田中太郎 さんが作成したルームに参加しますか？"),
    ).toBeInTheDocument();
  });

  it("テーマがあれば招待コードの代わりにテーマを説明として出す", () => {
    setup({ roomName: "部活の連絡が届かない" });

    expect(screen.getByRole("alertdialog")).toHaveAccessibleDescription(
      "テーマ：部活の連絡が届かない",
    );
    expect(screen.queryByText("ABC234")).not.toBeInTheDocument();
  });

  it("テーマ未設定（null・空白）なら今までどおり招待コードを出す", () => {
    setup({ roomName: "  " });

    expect(screen.getByRole("alertdialog")).toHaveAccessibleDescription(
      "ABC234",
    );
  });

  it("open=false のときは何も表示しない", () => {
    setup({ open: false });

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("「参加する」で onConfirm を呼ぶ", () => {
    const { onConfirm } = setup();

    fireEvent.click(screen.getByTestId("invite-join-action"));

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("開いた直後に Enter を押すと参加できる", async () => {
    const { onConfirm, onOpenChange } = setup();

    expect(screen.getByRole("button", { name: "参加する" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("開いた直後に Esc を押すと、参加せずに閉じる", async () => {
    const { onConfirm, onOpenChange } = setup();

    await userEvent.keyboard("{Escape}");

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("pending 中はボタンが無効になり文言が「参加中…」になる", () => {
    setup({ pending: true });

    const join = screen.getByTestId("invite-join-action");
    expect(join).toBeDisabled();
    expect(join).toHaveTextContent("参加中…");
    expect(screen.getByRole("button", { name: "キャンセル" })).toBeDisabled();
  });
});
