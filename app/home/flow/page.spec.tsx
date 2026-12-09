import { cleanup, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  apiFetch: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));
vi.mock("next-intl/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next-intl/server")>()),
  getLocale: async () => "ja",
}));
vi.mock("@/lib/session/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/api-client", () => ({ apiFetch: mocks.apiFetch }));
vi.mock("@/lib/session/env", () => ({
  isAuthConfigured: () => true,
  isDevAuthEnabled: () => false,
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/features/room-lifecycle/logic/room-creation-storage", () => ({
  readRoomCreationIntent: vi.fn().mockResolvedValue(null),
  listRoomCreationIntents: vi.fn().mockResolvedValue([]),
  subscribeRoomCreations: () => () => {},
}));

import { DEFAULT_ROOM_SETUP } from "@/contracts/room-setup";
import HomeFlowPage from "./page";

const USER = { kind: "guest", sub: "11111111-1111-4111-8111-111111111111" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user.mockResolvedValue(null);
});

it("本人がいなければ、選んでいたプリセットを持ってログインへ送る", async () => {
  await expect(
    HomeFlowPage({ searchParams: Promise.resolve({ base: "quick" }) }),
  ).rejects.toThrow(
    `redirect:/login?next=${encodeURIComponent("/home/flow?base=quick")}`,
  );
});

it("選んでいたプリセットをもとに組み立てを始める", async () => {
  mocks.user.mockResolvedValue(USER);
  render(
    await HomeFlowPage({ searchParams: Promise.resolve({ base: "quick" }) }),
  );
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    "流れを組み立てる",
  );
  // 投票だけで決めるは、1-3 と 3-3 を外した流れ。外したグループ化は 1-2 の後ろから足し戻せる。
  expect(
    screen.getByRole("button", { name: /1-2.*の後ろに足す/ }),
  ).toBeInTheDocument();
  expect(
    await screen.findByRole("button", { name: "この流れでルームを作る" }),
  ).toBeInTheDocument();
});

it("知らないプリセットや複数の値は、課題からアイデアまでをもとにする", async () => {
  mocks.user.mockResolvedValue(USER);
  render(
    await HomeFlowPage({
      searchParams: Promise.resolve({ base: ["quick", "x"] }),
    }),
  );
  expect(screen.queryByRole("button", { name: /の後ろに足す/ })).toBeNull();
  expect(
    screen.getByRole("radio", { name: "課題からアイデアまで" }),
  ).toBeChecked();
});

const SAVED = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "定例の30分",
  setup: { ...DEFAULT_ROOM_SETUP, skippedSteps: ["1-4"] },
  createdAt: 1,
};

it("残した流れから来たら、その流れから組み立てを始め、消す操作も出す", async () => {
  mocks.user.mockResolvedValue(USER);
  mocks.apiFetch.mockResolvedValue(Response.json({ flows: [SAVED] }));
  render(
    await HomeFlowPage({
      searchParams: Promise.resolve({ flow: SAVED.id }),
    }),
  );
  expect(mocks.apiFetch).toHaveBeenCalledWith(
    "/api/me/room-flows",
    expect.anything(),
  );
  expect(
    screen.getByText("「定例の30分」をもとに組み立てています"),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: /1-3.*の後ろに足す/ }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "この流れを消す" }),
  ).toBeInTheDocument();
});

it("本人の一覧に無い流れ・形の違う ID は読まずに、プリセットから始める", async () => {
  mocks.user.mockResolvedValue(USER);
  mocks.apiFetch.mockResolvedValue(Response.json({ flows: [SAVED] }));
  render(
    await HomeFlowPage({
      searchParams: Promise.resolve({
        flow: "33333333-3333-4333-8333-333333333333",
      }),
    }),
  );
  expect(screen.queryByText(/をもとに組み立てています/)).toBeNull();
  expect(screen.queryByRole("button", { name: /の後ろに足す/ })).toBeNull();
  // 消した後や読めなかったときに、自分の流れのつもりで作らないよう知らせる。
  expect(
    screen.getByText(
      "残した流れを開けませんでした。もとのプリセットから組み立てています。",
    ),
  ).toBeInTheDocument();
  cleanup();
  mocks.apiFetch.mockClear();
  render(
    await HomeFlowPage({
      searchParams: Promise.resolve({ flow: "../admin" }),
    }),
  );
  expect(mocks.apiFetch).not.toHaveBeenCalled();
});

it("組み立てた流れに名前をつけて残す欄を、作るボタンの前に置く", async () => {
  mocks.user.mockResolvedValue(USER);
  render(await HomeFlowPage({ searchParams: Promise.resolve({}) }));
  const field = screen.getByRole("textbox", {
    name: "この流れに名前をつけて残す",
  });
  const create = await screen.findByRole("button", {
    name: "この流れでルームを作る",
  });
  expect(
    field.compareDocumentPosition(create) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});
