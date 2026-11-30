// 解説ページからもサイト共通の行き先へ通常のリンクでたどれるようにする（検索エンジンが
// 一覧と各記事を見つけやすくする）。
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { LANDING_CONTACT_URL } from "../logic/landing-copy";
import { GuidePage } from "./guide-page";

afterEach(cleanup);

it("フッターから解説の一覧・保存とプライバシー・利用規約・セキュリティ・お問い合わせへ進める", () => {
  render(
    <GuidePage locale="ja">
      <p>本文</p>
    </GuidePage>,
  );
  const nav = screen.getByRole("navigation", { name: "サイト情報" });
  expect(
    within(nav).getByRole("link", { name: "アイデア出しのガイド" }),
  ).toHaveAttribute("href", "/guides");
  expect(
    within(nav).getByRole("link", { name: "保存とプライバシー" }),
  ).toHaveAttribute("href", "/privacy");
  expect(within(nav).getByRole("link", { name: "利用規約" })).toHaveAttribute(
    "href",
    "/terms",
  );
  expect(
    within(nav).getByRole("link", { name: "セキュリティとデータの扱い" }),
  ).toHaveAttribute("href", "/security");
  expect(
    within(nav).getByRole("link", { name: "お問い合わせ（Googleフォーム）" }),
  ).toHaveAttribute("href", LANDING_CONTACT_URL);
});
