import { act, render, screen } from "@testing-library/react";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import { Suspense } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { toPublicMessages } from "@/lib/i18n/public-messages";
import appJa from "@/messages/ja/app.json";
import { AppMessages } from "./app-messages";

const location = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => location.pathname }));
vi.unmock("next-intl");

function Login() {
  return <p>{useTranslations("app.login")("google")}</p>;
}

function Page({
  all = false,
  children,
}: {
  all?: boolean;
  children?: React.ReactNode;
}) {
  const messages = { app: appJa };
  return (
    <NextIntlClientProvider
      locale="ja"
      messages={all ? messages : toPublicMessages(messages)}
      // 文言が足りないときは、テストを落とす。
      onError={(error) => {
        throw error;
      }}
    >
      <Suspense fallback={<p>読み込み中</p>}>
        <AppMessages>{children}</AppMessages>
      </Suspense>
    </NextIntlClientProvider>
  );
}

beforeEach(() => {
  location.pathname = "/";
});

it("公開ページは、文言を待たずにそのまま描く", () => {
  render(
    <Page>
      <h1>トップ</h1>
    </Page>,
  );
  expect(screen.getByRole("heading").textContent).toBe("トップ");
});

it("公開ページからアプリの画面へ移ると、全部の文言を読んでから描く", async () => {
  const { rerender } = render(<Page />);
  location.pathname = "/login";
  await act(async () => {
    rerender(
      <Page>
        <Login />
      </Page>,
    );
  });
  expect(await screen.findByText(appJa.login.google)).toBeTruthy();
});

it("全部の文言が届いている画面は、読み込みを挟まずに描く", () => {
  location.pathname = "/login";
  render(
    <Page all>
      <Login />
    </Page>,
  );
  expect(screen.getByText(appJa.login.google)).toBeTruthy();
});
