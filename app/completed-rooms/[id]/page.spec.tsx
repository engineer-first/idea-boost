import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  locale: vi.fn(async () => "ja"),
  user: vi.fn(),
  redirect: vi.fn(() => {
    throw new Error("redirect");
  }),
  notFound: vi.fn(() => {
    throw new Error("notFound");
  }),
}));
vi.mock("next-intl/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next-intl/server")>()),
  getLocale: mocks.locale,
}));
vi.mock("@/lib/session/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  notFound: mocks.notFound,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/features/room-lifecycle", async (original) => ({
  ...(await original<typeof import("@/features/room-lifecycle")>()),
  OpenOutcomeBoard: ({
    fallback,
    checkInReturn,
  }: {
    fallback: ReactNode;
    checkInReturn?: boolean;
  }) => (
    <div>
      盤面へ入る{checkInReturn ? "（チェックインの戻り）" : ""}
      <div hidden>{fallback}</div>
    </div>
  ),
}));
vi.mock("@/features/completed-rooms", async (original) => ({
  ...(await original<typeof import("@/features/completed-rooms")>()),
  CompletedOutcome: ({
    roomId,
    openBoard,
  }: {
    roomId: string;
    openBoard: ReactNode;
  }) => (
    <div>
      読むだけの成果 {roomId}
      {openBoard}
    </div>
  ),
}));

import Page, { generateMetadata } from "./page";

const id = "11111111-1111-4111-8111-111111111111";
beforeEach(() => vi.clearAllMocks());
it("成果を開いたら、最初から盤面へ入る。入らない人には成果を読むだけの形と、移って盤面を開くボタンを用意する", async () => {
  mocks.user.mockResolvedValue({ kind: "account", sub: "account" });
  render(
    await Page({
      searchParams: Promise.resolve({}),
      params: Promise.resolve({ id }),
    }),
  );
  expect(screen.getByText("盤面へ入る")).toBeVisible();
  expect(screen.getByText(/読むだけの成果/)).not.toBeVisible();
  expect(
    screen.getByRole("button", { name: "盤面を開く", hidden: true }),
  ).toBeInTheDocument();
});
it.each([
  [{ view: "page" }],
  [{ step: "canvas" }],
  [{ step: "mockup" }],
  [{ account_link: "linked" }],
  [{ account_link: "google_account_in_use" }],
  [{ view: "page", checkin: "1", account_link: "linked" }],
])("古いアドレスの印（%o）が付いていても、盤面へ入る", async (query) => {
  mocks.user.mockResolvedValue({ kind: "guest", sub: "guest" });
  render(
    await Page({
      searchParams: Promise.resolve(query),
      params: Promise.resolve({ id }),
    }),
  );
  expect(screen.getByText(/盤面へ入る/)).toBeVisible();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
it("カレンダーの予定の戻り（?checkin=1）は、盤面で次の一歩の欄を開けるよう渡す", async () => {
  mocks.user.mockResolvedValue({ kind: "account", sub: "account" });
  render(
    await Page({
      searchParams: Promise.resolve({ checkin: "1" }),
      params: Promise.resolve({ id }),
    }),
  );
  expect(screen.getByText("盤面へ入る（チェックインの戻り）")).toBeVisible();
});
it("本人情報が無いときは自動遷移せず、Googleは元の成果へ・ゲストはホームへ進む始め方の選択へ案内する", async () => {
  mocks.user.mockResolvedValue(null);
  render(
    await Page({
      searchParams: Promise.resolve({}),
      params: Promise.resolve({ id }),
    }),
  );
  expect(mocks.redirect).not.toHaveBeenCalled();
  expect(
    screen.queryByRole("region", { name: "Googleとの連携" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "成果を表示できません" }),
  ).toBeVisible();
  expect(
    screen.getByText(
      "成果を残したときと同じブラウザで開いてください。Googleで使っていた場合はGoogleを選ぶと、この成果に戻れます。ゲストで新しく始めても、以前の成果は表示されません。",
    ),
  ).toBeVisible();
  expect(screen.getByRole("link", { name: "始め方を選ぶ" })).toHaveAttribute(
    "href",
    `/login?next=${encodeURIComponent(`/completed-rooms/${id}`)}&guest_next=%2Fhome`,
  );
  expect(
    screen.queryByRole("link", { name: "ホームへ戻る" }),
  ).not.toBeInTheDocument();
});
it("不正IDは本人情報が無くてもnotFoundにする", async () => {
  mocks.user.mockResolvedValue(null);
  await expect(
    Page({
      searchParams: Promise.resolve({}),
      params: Promise.resolve({ id: "invalid" }),
    }),
  ).rejects.toThrow("notFound");
  expect(mocks.user).not.toHaveBeenCalled();
});

it.each([
  ["ja", "過去の成果 | Idea Boost"],
  ["en", "Past outcomes | Idea Boost"],
])("タブ名を表示言語 %s で返す", async (locale, title) => {
  mocks.locale.mockResolvedValue(locale);
  await expect(generateMetadata()).resolves.toEqual({ title });
});
