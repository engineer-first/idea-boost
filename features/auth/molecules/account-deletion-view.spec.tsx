import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { AccountDeletionView } from "./account-deletion-view";

it("削除を始めるボタンと確認の実行ボタンは、どちらも危険を表す赤で示す", () => {
  render(
    <AccountDeletionView
      sessionKind="account"
      confirming
      pending={false}
      error={null}
      onConfirmingChange={() => {}}
      onConfirm={() => {}}
    />,
  );
  for (const name of ["アカウントを削除する", "削除する"]) {
    expect(screen.getByRole("button", { name, hidden: true })).toHaveClass(
      "bg-destructive",
      "text-white",
    );
  }
});
