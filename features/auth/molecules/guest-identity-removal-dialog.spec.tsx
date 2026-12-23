import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { expect, it, vi } from "vitest";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import { GuestIdentityRemovalDialog } from "./guest-identity-removal-dialog";

vi.unmock("next-intl");

// 同じ参加者に戻れないことは、ゲストがログアウトする前にここでしか伝わらない。
it.each([
  {
    locale: "ja",
    messages: appJa,
    title: "ログアウトしますか？",
    notice: /同じ参加者として.*戻れなくなります/,
    cancel: "キャンセル",
    confirm: "ログアウト",
  },
  {
    locale: "en",
    messages: appEn,
    title: "Sign out?",
    notice: /won't be able to return.*as the same participant/,
    cancel: "Cancel",
    confirm: "Sign out",
  },
] as const)(
  "$locale では確認の題・注意・ボタンがその言語で出て、最初はキャンセルを選んでいる",
  ({ locale, messages, title, notice, cancel, confirm }) => {
    render(
      <NextIntlClientProvider locale={locale} messages={{ app: messages }}>
        <GuestIdentityRemovalDialog
          open
          onOpenChange={vi.fn()}
          onConfirm={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    const dialog = within(screen.getByRole("alertdialog", { name: title }));
    expect(dialog.getByText(notice)).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: confirm })).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: cancel })).toHaveFocus();
  },
);
