import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import { landingCopy as copy } from "../logic/landing-copy";
import { getLandingEntry } from "../logic/landing-entry";
import { LandingView } from "./landing-view";

afterEach(cleanup);

it("通常開始はヘッダー・使い始め方・締め、招待はヒーロー・使い始め方・締めの CTA に entry の遷移先・ラベルを渡す", () => {
  const entry = getLandingEntry(false);
  const { rerender } = render(
    <LandingView locale="ja" isLoggedIn={false} entry={entry} />,
  );
  const links = screen.getAllByRole("link", { name: entry.label });
  expect(links).toHaveLength(3);
  for (const link of links) expect(link).toHaveAttribute("href", entry.href);

  const invited = getLandingEntry(false, "/invite/ABC123");
  rerender(<LandingView locale="ja" isLoggedIn={false} entry={invited} />);
  const invitedLinks = screen.getAllByRole("link", { name: invited.label });
  expect(invitedLinks).toHaveLength(3);
  for (const link of invitedLinks)
    expect(link).toHaveAttribute("href", invited.href);
  expect(screen.queryByText(copy.gettingStarted.codeHelp)).toBeNull();
});

it("未ログインの通常開始では、スクロールしても残るヘッダーにログインと始めるボタンを並べる", () => {
  const entry = getLandingEntry(false);
  const { container } = render(
    <LandingView locale="ja" isLoggedIn={false} entry={entry} />,
  );
  const header = container.querySelector("main > header");
  if (!(header instanceof HTMLElement)) throw new Error("header がない");
  expect(
    within(header).getByRole("link", { name: entry.label }),
  ).toHaveAttribute("href", entry.href);
  expect(
    within(header).getByRole("link", { name: copy.login }),
  ).toHaveAttribute("href", entry.loginHref);
});

it("ログイン中と招待の文脈では、ヘッダーに始めるボタンを足さない", () => {
  const { container, rerender } = render(
    <LandingView locale="ja" isLoggedIn entry={getLandingEntry(true)} />,
  );
  const header = () => {
    const element = container.querySelector("main > header");
    if (!(element instanceof HTMLElement)) throw new Error("header がない");
    return element;
  };
  expect(within(header()).getAllByRole("link")).toHaveLength(1);

  rerender(
    <LandingView
      locale="ja"
      isLoggedIn={false}
      entry={getLandingEntry(false, "/invite/ABC123")}
    />,
  );
  expect(within(header()).getAllByRole("link")).toHaveLength(1);
});

it("通常開始の未ログインでは使い始め方に招待コードの入力場所を示す", () => {
  render(
    <LandingView
      locale="ja"
      isLoggedIn={false}
      entry={getLandingEntry(false)}
    />,
  );
  expect(screen.getByText(copy.gettingStarted.codeHelp)).toBeInTheDocument();
});

it("通常開始では、ヘッダーの「コードで参加」を押すと招待コードの入力が出て、閉じられる", async () => {
  const { rerender } = render(
    <LandingView
      locale="ja"
      isLoggedIn={false}
      entry={getLandingEntry(false)}
    />,
  );
  const banner = screen.getByRole("banner");
  expect(
    screen.queryByRole("textbox", { name: "招待コードをお持ちの方" }),
  ).toBeNull();
  const toggle = within(banner).getByRole("button", { name: "コードで参加" });
  await userEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(
    screen.getByRole("textbox", { name: "招待コードをお持ちの方" }),
  ).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  expect(
    screen.queryByRole("textbox", { name: "招待コードをお持ちの方" }),
  ).toBeNull();
  expect(toggle).toHaveFocus();

  rerender(
    <LandingView
      locale="ja"
      isLoggedIn={false}
      entry={getLandingEntry(false, "/invite/ABC123")}
    />,
  );
  expect(
    within(screen.getByRole("banner")).queryByRole("button", {
      name: "コードで参加",
    }),
  ).toBeNull();
});

it("通常開始の 1 画面目では、付箋に困りごとを書いて始められる", () => {
  render(
    <LandingView
      locale="ja"
      isLoggedIn={false}
      entry={getLandingEntry(false)}
    />,
  );
  expect(
    screen.getByRole("textbox", { name: "最近、何に困ってる？" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "無料で始める" }),
  ).toBeInTheDocument();
});

it("検索エンジンと AI 向けに LP の構造化データを埋め込む", () => {
  const { container } = render(
    <LandingView
      locale="ja"
      isLoggedIn={false}
      entry={getLandingEntry(false)}
    />,
  );
  const script = container.querySelector('script[type="application/ld+json"]');
  expect(script).not.toBeNull();
  const data = JSON.parse(script?.textContent ?? "{}");
  expect(data["@context"]).toBe("https://schema.org");
  expect(
    data["@graph"].map((node: { "@type": string }) => node["@type"]),
  ).toEqual(expect.arrayContaining(["WebSite", "WebApplication", "FAQPage"]));
});

it("フッターから解説の一覧へ進める", () => {
  render(
    <LandingView
      locale="ja"
      isLoggedIn={false}
      entry={getLandingEntry(false)}
    />,
  );
  expect(
    screen.getByRole("link", { name: "アイデア出しのガイド" }),
  ).toHaveAttribute("href", "/guides");
});

it("英語の LP のフッターからは英語の解説の一覧へ進める", () => {
  render(
    <LandingView
      locale="en"
      isLoggedIn={false}
      entry={getLandingEntry(false, undefined, "en")}
    />,
  );
  expect(screen.getByRole("link", { name: "Ideation guides" })).toHaveAttribute(
    "href",
    "/en/guides",
  );
});

it("旧「進め方」の 3 ステップの本文は、流れの節の畳んだ説明に残す", () => {
  render(
    <LandingView
      locale="ja"
      isLoggedIn={false}
      entry={getLandingEntry(false)}
    />,
  );
  for (const step of copy.steps) {
    const description = screen.getByText(step.description);
    expect(description.closest("li")).toHaveTextContent(step.title);
  }
});

it("A/B テストの変種がヒーローのコピーを持つときは、見出しと下の一行をその文言にする", () => {
  render(
    <LandingView
      locale="ja"
      isLoggedIn={false}
      entry={getLandingEntry(false)}
      variant={{
        hero: {
          heading: ["アイデアが出ない", "会議に。"],
          headingAccent: "アイデアが出ない",
          subheading: ["付箋を出して、", "ひとつに決める。"],
        },
      }}
    />,
  );
  expect(
    screen.getByRole("heading", { level: 1, name: "アイデアが出ない会議に。" }),
  ).toBeInTheDocument();
  expect(screen.getByText("付箋を出して、")).toBeInTheDocument();
  expect(screen.queryByText(copy.heading[0])).toBeNull();
});

it("どの場面まで見られたかを数えるため、場面ごとに種類の印を付ける", () => {
  const { container } = render(
    <LandingView
      locale="ja"
      isLoggedIn={false}
      entry={getLandingEntry(false)}
    />,
  );
  expect(
    Array.from(
      container.querySelectorAll<HTMLElement>("[data-analytics-section]"),
      (element) => element.dataset.analyticsSection,
    ),
  ).toEqual([
    "hero",
    "flow",
    "motto",
    "grouping",
    "why",
    "outcomes",
    "background",
    "faq",
    "closing",
  ]);
});
