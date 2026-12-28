import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  readHomeThemeDraft,
  takeHomeThemeDraftOrigin,
} from "@/lib/room-client/home-theme-draft";
import { getLandingEntry } from "../logic/landing-entry";
import { LandingIssueStart } from "./landing-issue-start";

const capture = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: capture,
}));

beforeEach(() => {
  sessionStorage.clear();
  capture.mockReset();
});
afterEach(cleanup);

const entry = getLandingEntry(false);

it("困りごとを書いて押すと、ホームのテーマ欄へ引き継ぎ、LP から始めたと数えて始め方へ進む", async () => {
  const navigate = vi.fn();
  render(<LandingIssueStart entry={entry} navigate={navigate} />);
  await userEvent.type(
    screen.getByRole("textbox", { name: "最近、何に困ってる？" }),
    "朝、起きられない",
  );
  await userEvent.click(screen.getByRole("button", { name: "無料で始める" }));
  expect(navigate).toHaveBeenCalledWith(entry.href);
  expect(readHomeThemeDraft()).toBe("朝、起きられない");
  expect(takeHomeThemeDraftOrigin("朝、起きられない")).toBe("landing");
  expect(capture).toHaveBeenCalledWith("cta_clicked", {
    cta: "hero-issue",
    page: "top",
  });
});

it("空のまま押すと、テーマを引き継がずに普通に始める", async () => {
  const navigate = vi.fn();
  render(<LandingIssueStart entry={entry} navigate={navigate} />);
  await userEvent.click(screen.getByRole("button", { name: "無料で始める" }));
  expect(navigate).toHaveBeenCalledWith(entry.href);
  expect(readHomeThemeDraft()).toBe("");
  expect(takeHomeThemeDraftOrigin("")).toBeNull();
  expect(capture).toHaveBeenCalledWith("cta_clicked", {
    cta: "hero",
    page: "top",
  });
});

it("Enter で始め、変換中の Enter では始めない", async () => {
  const navigate = vi.fn();
  render(<LandingIssueStart entry={entry} navigate={navigate} />);
  const box = screen.getByRole("textbox", { name: "最近、何に困ってる？" });
  await userEvent.type(box, "予定が合わない");
  box.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      isComposing: true,
      bubbles: true,
    }),
  );
  expect(navigate).not.toHaveBeenCalled();
  await userEvent.type(box, "{Enter}");
  expect(navigate).toHaveBeenCalledWith(entry.href);
  expect(readHomeThemeDraft()).toBe("予定が合わない");
});

it("ルームのテーマに入る長さまでしか書けない", async () => {
  render(<LandingIssueStart entry={entry} navigate={vi.fn()} />);
  expect(
    screen.getByRole("textbox", { name: "最近、何に困ってる？" }),
  ).toHaveAttribute("maxLength", "30");
});

it.each([
  ["ログインしていない人", false],
  ["ログイン中の人", true],
])(
  "JavaScript が届く前に%sが押しても、書いた文を URL に載せずに始め方へ進む",
  (_, isLoggedIn) => {
    const target = getLandingEntry(isLoggedIn);
    // サーバーが返す HTML だけの画面。ブラウザが標準の動きで送る先を組み立てる。
    const page = document.createElement("div");
    page.innerHTML = renderToStaticMarkup(<LandingIssueStart entry={target} />);
    const form = page.querySelector("form") as HTMLFormElement;
    const box = page.querySelector("textarea") as HTMLTextAreaElement;
    box.value = "朝、起きられない";
    expect(form.method).toBe("get");
    const sent = new URL(form.action);
    // GET の送信では、action のクエリは欄の中身で置き換わる。
    sent.search = new URLSearchParams(
      [...new FormData(form)].map(([key, value]) => [key, String(value)]),
    ).toString();
    expect(sent.pathname + sent.search).toBe(target.href);
  },
);
