import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  locale: vi.fn(async () => "ja"),
  user: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));
vi.mock("next-intl/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next-intl/server")>()),
  getLocale: mocks.locale,
}));
vi.mock("@/lib/session/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/session/env", () => ({
  isAuthConfigured: () => true,
  isDevAuthEnabled: () => false,
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/features/room-lifecycle/logic/room-creation-storage", () => ({
  readRoomCreationIntent: vi.fn().mockResolvedValue(null),
  listRoomCreationIntents: vi.fn().mockResolvedValue([]),
  subscribeRoomCreations: () => () => {},
}));

import HomePage, { generateMetadata } from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user.mockResolvedValue(null);
  // 前のルーム一覧の取得を実通信させない。失敗がテスト環境の破棄後に届くと
  // setState が window の無い状態で走り、CI が未処理エラーで落ちる。
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json({ rooms: [] })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("認証設定があり本人がいない場合は始め方の選択画面へリダイレクトする", async () => {
  await expect(HomePage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
    "redirect:/login?next=%2Fhome",
  );
});

it("ゲスト本人に連携の入口を表示する", async () => {
  const userId = "11111111-1111-4111-8111-111111111111";
  mocks.user.mockResolvedValue({ kind: "guest", sub: userId });
  render(await HomePage({ searchParams: Promise.resolve({}) }));
  expect(mocks.redirect).not.toHaveBeenCalled();
  expect(screen.getByTestId("home-view")).toBeInTheDocument();
  expect(
    screen.getByRole("button", {
      name: "Googleと連携する",
    }),
  ).toBeVisible();
});

it("認証済みホームの主要領域を一つのmainから辿れる", async () => {
  mocks.user.mockResolvedValue({
    kind: "guest",
    sub: "11111111-1111-4111-8111-111111111111",
  });
  render(await HomePage({ searchParams: Promise.resolve({}) }));
  expect(screen.getAllByRole("main")).toHaveLength(1);
  const main = screen.getByRole("main");
  expect(within(main).getByRole("heading", { level: 1 })).toBeInTheDocument();
  expect(
    within(main).getByRole("textbox", { name: "招待コード" }),
  ).toBeInTheDocument();
});

it("アカウント本人には連携済みの案内も連携ボタンも表示しない", async () => {
  mocks.user.mockResolvedValue({ kind: "account", sub: "account" });
  render(await HomePage({ searchParams: Promise.resolve({}) }));
  // 連携済みは困りごとが無いので、ホームでは知らせない（2026-12-03 オーナーの指摘）。
  expect(screen.queryByText(/Google連携済み/)).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", {
      name: "Googleと連携する",
    }),
  ).not.toBeInTheDocument();
});
it("ほかの参加者にルームから外されて戻ったときは、画面の中で伝える", async () => {
  mocks.user.mockResolvedValue({ kind: "account", sub: "account" });
  render(
    await HomePage({ searchParams: Promise.resolve({ notice: "removed" }) }),
  );
  expect(screen.getByRole("status")).toHaveTextContent(
    "ほかの参加者にルームから外されました",
  );
});
it("知らない案内の種類は表示しない", async () => {
  mocks.user.mockResolvedValue({ kind: "account", sub: "account" });
  render(
    await HomePage({ searchParams: Promise.resolve({ notice: "anything" }) }),
  );
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
it("有効な連携結果を表示する", async () => {
  mocks.user.mockResolvedValue({ kind: "guest", sub: "guest" });
  const account_link = "google_account_in_use";
  render(await HomePage({ searchParams: Promise.resolve({ account_link }) }));
  expect(screen.getByRole("status")).toHaveTextContent(
    "このGoogleアカウントは別の記録で使われているため",
  );
});
it.each(["invalid", ["google_account_in_use", "failed"]])(
  "不正な連携結果 %s は表示しない",
  async (account_link) => {
    mocks.user.mockResolvedValue({ kind: "guest", sub: "guest" });
    render(await HomePage({ searchParams: Promise.resolve({ account_link }) }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  },
);

it.each([
  ["ja", "ホーム | Idea Boost"],
  ["en", "Home | Idea Boost"],
])("ホームのタブ名を表示言語 %s で返す", async (locale, title) => {
  mocks.locale.mockResolvedValue(locale);
  await expect(generateMetadata()).resolves.toEqual({ title });
});
