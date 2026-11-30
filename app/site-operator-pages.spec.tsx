// 専用環境の運営者名と窓口（OPERATOR_NAME・OPERATOR_CONTACT_URL）が、
// 保存とプライバシー・利用規約・セキュリティの各ページに出る。
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrivacyPage from "./privacy/page";
import SecurityPage from "./security/page";
import TermsPage from "./terms/page";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const pages = [
  ["保存とプライバシー", PrivacyPage],
  ["利用規約", TermsPage],
  ["セキュリティとデータの扱い", SecurityPage],
] as const;

describe.each(pages)("%s", (_, Page) => {
  describe("専用環境で運営者と窓口を設定したとき", () => {
    beforeEach(() => {
      vi.stubEnv("OPERATOR_NAME", "株式会社アクメ 情報システム部");
      vi.stubEnv("OPERATOR_CONTACT_URL", "https://intra.acme.co.jp/help");
    });

    it("設定した運営者名と窓口を出し、既定の運営者名を出さない", () => {
      render(<Page />);
      expect(
        screen.getAllByText(/株式会社アクメ 情報システム部/).length,
      ).toBeGreaterThan(0);
      expect(screen.queryByText(/Idea Boost 運営事務局/)).toBeNull();
      const links = screen.getAllByRole("link", { name: "お問い合わせ窓口" });
      for (const link of links)
        expect(link).toHaveAttribute("href", "https://intra.acme.co.jp/help");
    });
  });

  it("設定が無いときは、既定の運営者と Google フォームを出す", () => {
    render(<Page />);
    expect(screen.getAllByText(/engineer-first/).length).toBeGreaterThan(0);
    expect(
      screen.getAllByRole("link", { name: "お問い合わせ（Googleフォーム）" })
        .length,
    ).toBeGreaterThan(0);
  });
});

describe("セキュリティとデータの扱いの、この環境の設定", () => {
  it("共用の環境では、専用環境の案内を出さない", () => {
    render(<SecurityPage />);
    expect(
      screen.queryByRole("complementary", { name: "この環境の設定" }),
    ).toBeNull();
  });

  it("運営者の閲覧・AI・ログインを絞った専用環境では、本文と違う点を冒頭で示す", () => {
    vi.stubEnv("OPERATOR_NAME", "株式会社アクメ 情報システム部");
    vi.stubEnv("OPERATOR_OUTCOME_ACCESS", "disabled");
    vi.stubEnv("AI_FEATURES", "disabled");
    vi.stubEnv("ALLOWED_EMAIL_DOMAINS", "acme.co.jp");
    render(<SecurityPage />);
    const notice = screen.getByRole("complementary", {
      name: "この環境の設定",
    });
    expect(notice).toHaveTextContent("株式会社アクメ 情報システム部の専用環境");
    expect(notice).toHaveTextContent("運営者の閲覧機能はありません");
    expect(notice).toHaveTextContent("AI を使いません");
    expect(notice).toHaveTextContent("acme.co.jp");
  });
});
