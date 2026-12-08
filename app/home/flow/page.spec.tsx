import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));
vi.mock("next-intl/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next-intl/server")>()),
  getLocale: async () => "ja",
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
  // 投票だけで決めるは、1-3 と 3-3 を外した流れ。
  expect(
    screen.getByRole("button", { name: /1-3.*を戻す/ }),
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
  expect(screen.queryByRole("button", { name: /を戻す/ })).toBeNull();
  expect(
    screen.getByRole("radio", { name: "課題からアイデアまで" }),
  ).toBeChecked();
});
