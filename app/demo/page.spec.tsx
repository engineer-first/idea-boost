// デモの入口で、ログインを挟まずに通すのは「1 人で見るデモ」かつゲストを使える環境だけ。
import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getDeploymentSettings: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));
vi.mock("@/lib/session/current-user", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock("@/lib/session/env", () => ({ isAuthConfigured: () => true }));
vi.mock("@/lib/deployment-settings", () => ({
  getDeploymentSettings: mocks.getDeploymentSettings,
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("./demo-view", () => ({
  DemoView: () => <p>展示のデモ</p>,
  SoloDemoView: ({ currentUserId }: { currentUserId?: string }) => (
    <p>1人で見るデモ:{currentUserId ?? "本人なし"}</p>
  ),
}));

import DemoPage from "./page";

const open = (searchParams: { solo?: string }) =>
  DemoPage({ searchParams: Promise.resolve(searchParams) });

beforeEach(() => {
  mocks.getCurrentUser.mockResolvedValue(null);
  mocks.getDeploymentSettings.mockReturnValue({ allowedEmailDomains: null });
});

it("ログインしていない人の /demo は、ログインへ送る", async () => {
  await expect(open({})).rejects.toThrow("redirect:/login?next=%2Fdemo");
});

it("メールのドメインを限った環境では、/demo?solo もログインへ送る", async () => {
  mocks.getDeploymentSettings.mockReturnValue({
    allowedEmailDomains: ["example.test"],
  });
  await expect(open({ solo: "" })).rejects.toThrow(
    "redirect:/login?next=%2Fdemo%3Fsolo",
  );
});

it("ゲストを使える環境の /demo?solo は、ログインを挟まない", async () => {
  render(await open({ solo: "" }));
  expect(screen.getByText("1人で見るデモ:本人なし")).toBeInTheDocument();
});

it("ログイン済みなら、/demo は展示のデモ、/demo?solo は1人で見るデモになる", async () => {
  mocks.getCurrentUser.mockResolvedValue({ sub: "user" });
  render(await open({}));
  expect(screen.getByText("展示のデモ")).toBeInTheDocument();
  render(await open({ solo: "" }));
  expect(screen.getByText("1人で見るデモ:user")).toBeInTheDocument();
});
