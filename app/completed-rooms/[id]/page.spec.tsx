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
  OpenOutcomeBoard: ({ page }: { page: ReactNode }) => (
    <div>
      盤面へ入る
      <div hidden>{page}</div>
    </div>
  ),
}));
vi.mock("@/features/completed-rooms", async (original) => ({
  ...(await original<typeof import("@/features/completed-rooms")>()),
  CompletedRooms: ({ accountLink }: { accountLink?: ReactNode }) => (
    <div>一覧コンテナ{accountLink}</div>
  ),
  CompletedRoomDetail: ({
    roomId,
    accountLink,
    continueEntry,
  }: {
    roomId: string;
    accountLink?: ReactNode;
    continueEntry?: ReactNode;
  }) => (
    <div>
      詳細コンテナ {roomId}
      {accountLink}
      {continueEntry}
    </div>
  ),
}));

import Page, { generateMetadata } from "./page";

const id = "11111111-1111-4111-8111-111111111111";
beforeEach(() => vi.clearAllMocks());
it("ゲスト本人は ?view=page で成果コンテナを描画する", async () => {
  mocks.user.mockResolvedValue({ kind: "guest", sub: "guest", email: null });
  render(
    await Page({
      searchParams: Promise.resolve({ view: "page" }),
      params: Promise.resolve({ id }),
    }),
  );
  expect(screen.getByText(/詳細コンテナ/)).toBeVisible();
  expect(
    screen.getByRole("button", {
      name: "Googleと連携",
    }),
  ).toBeVisible();
  // 見返せる本人は、決めた 3 件を置いたフリーボードで続けられる。
  expect(
    screen.getByRole("button", { name: "続きのキャンバスを開く" }),
  ).toBeVisible();
  expect(mocks.redirect).not.toHaveBeenCalled();
});
it("成果を開いたら、最初から盤面へ入る（入らないときはページの形を見せる）", async () => {
  mocks.user.mockResolvedValue({ kind: "account", sub: "account" });
  render(
    await Page({
      searchParams: Promise.resolve({}),
      params: Promise.resolve({ id }),
    }),
  );
  expect(screen.getByText("盤面へ入る")).toBeVisible();
  expect(screen.getByText(/詳細コンテナ/)).not.toBeVisible();
});
it.each([
  [{ view: "page" }],
  [{ checkin: "1" }],
  [{ step: "canvas" }],
  [{ account_link: "linked" }],
])(
  "ページの形の印（%o）があれば、盤面へ入らずページの形を見せる",
  async (query) => {
    mocks.user.mockResolvedValue({ kind: "account", sub: "account" });
    render(
      await Page({
        searchParams: Promise.resolve(query),
        params: Promise.resolve({ id }),
      }),
    );
    expect(screen.queryByText("盤面へ入る")).not.toBeInTheDocument();
    expect(screen.getByText(/詳細コンテナ/)).toBeVisible();
  },
);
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
      "本人情報を確認できないため、成果を表示できません。成果を残したときと同じブラウザで開いてください。",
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

it("アカウント本人には連携済み表示を出して連携ボタンを出さない", async () => {
  mocks.user.mockResolvedValue({ kind: "account", sub: "account" });
  render(
    await Page({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve({ view: "page" }),
    }),
  );
  expect(screen.getByText(/Google連携済み/)).toBeVisible();
  expect(
    screen.queryByRole("button", {
      name: "Googleと連携",
    }),
  ).not.toBeInTheDocument();
});
it("有効な連携結果を表示する", async () => {
  mocks.user.mockResolvedValue({ kind: "guest", sub: "guest" });
  const account_link = "google_account_in_use";
  render(
    await Page({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve({ account_link }),
    }),
  );
  expect(screen.getByRole("status")).toHaveTextContent(
    "このGoogleアカウントは別の記録で使われているため",
  );
});
it("不正な連携結果は表示しない", async () => {
  mocks.user.mockResolvedValue({ kind: "guest", sub: "guest" });
  const account_link = "invalid";
  render(
    await Page({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve({ account_link }),
    }),
  );
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it.each([
  ["ja", "過去の成果 | Idea Boost"],
  ["en", "Past outcomes | Idea Boost"],
])("タブ名を表示言語 %s で返す", async (locale, title) => {
  mocks.locale.mockResolvedValue(locale);
  await expect(generateMetadata()).resolves.toEqual({ title });
});
