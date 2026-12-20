// 動画（YouTube の紹介）から来た人の入口。検索・AI・LP の A/B には入れず、約 30 分の流れで始められるようにする。
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn() }));
vi.mock("@/lib/session/current-user", () => ({ getCurrentUser: mocks.user }));

import {
  getRoomRecipe,
  roomRecipeTotalMinutes,
} from "@/contracts/room-recipes";
import { getLandingLlmsText } from "@/features/landing";
import { readHomeReturnState } from "@/lib/room-client/home-return-state";
import { peekSoloDemoRequest } from "@/lib/room-client/solo-demo";
import sitemap from "../sitemap";
import VideoWelcomePage from "./page";

beforeEach(() => sessionStorage.clear());
afterEach(cleanup);

it("「今すぐ試す」はログインからホームへ、デモはログインを挟まずに進む", async () => {
  mocks.user.mockResolvedValue(null);
  render(await VideoWelcomePage());
  expect(screen.getByRole("link", { name: "今すぐ試す" })).toHaveAttribute(
    "href",
    "/login?next=%2Fhome",
  );
  expect(screen.getByRole("link", { name: "1人でデモを見る" })).toHaveAttribute(
    "href",
    "/demo?solo",
  );
});

it("ログイン中なら、ログインを挟まずに進む", async () => {
  mocks.user.mockResolvedValue({ sub: "user" });
  render(await VideoWelcomePage());
  expect(screen.getByRole("link", { name: "今すぐ試す" })).toHaveAttribute(
    "href",
    "/home",
  );
  expect(screen.getByRole("link", { name: "1人でデモを見る" })).toHaveAttribute(
    "href",
    "/demo?solo",
  );
});

it("「1人でデモを見る」を押すと、デモをすぐ始める合図が残る", async () => {
  mocks.user.mockResolvedValue(null);
  render(await VideoWelcomePage());
  expect(peekSoloDemoRequest()).toBeNull();
  const link = screen.getByRole("link", { name: "1人でデモを見る" });
  link.addEventListener("click", (event) => event.preventDefault());
  fireEvent.click(link);
  expect(peekSoloDemoRequest()).toBe("lunch");
});

it("「今すぐ試す」を押すと、見出しどおり約30分の流れを選んだホームになる", async () => {
  mocks.user.mockResolvedValue(null);
  render(await VideoWelcomePage());
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    "約30分で、案が1つに決まる。",
  );
  const link = screen.getByRole("link", { name: "今すぐ試す" });
  link.addEventListener("click", (event) => event.preventDefault());
  fireEvent.click(link);
  const { choice } = readHomeReturnState();
  expect(choice).toBe("quick");
  expect(roomRecipeTotalMinutes(getRoomRecipe("quick"))).toBe(30);
});

it("押した所を数える印を付け、トップ（A/B テスト中）へのリンクは置かない", async () => {
  mocks.user.mockResolvedValue(null);
  const { container } = render(await VideoWelcomePage());
  const marks = [...container.querySelectorAll("[data-analytics-cta]")].map(
    (link) => link.getAttribute("data-analytics-cta"),
  );
  expect(marks).toEqual(["start", "demo", "x"]);
  expect(screen.getByRole("link", { name: /X/ })).toHaveAttribute(
    "href",
    "https://x.com/ideaboost_dev",
  );
  const paths = [...container.querySelectorAll("a")].map((link) =>
    link.getAttribute("href"),
  );
  expect(paths).not.toContain("/");
  expect(paths).not.toContain("/?view=lp");
});

it("sitemap と llms.txt に載せない", () => {
  expect(
    sitemap()
      .map((entry) => entry.url)
      .join(" "),
  ).not.toContain("/yt");
  expect(getLandingLlmsText()).not.toContain("/yt");
});
