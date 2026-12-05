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
      expect(
        screen.queryByText(/Idea Boost 運営チーム（ギリ学生）/),
      ).toBeNull();
      const links = screen.getAllByRole("link", { name: "お問い合わせ窓口" });
      for (const link of links)
        expect(link).toHaveAttribute("href", "https://intra.acme.co.jp/help");
    });
  });

  it("設定が無いときは、既定の運営者と Google フォームを出す", () => {
    render(<Page />);
    expect(
      screen.getAllByText(/Idea Boost 運営チーム（ギリ学生）/).length,
    ).toBeGreaterThan(0);
    // 運営者の名義は LICENSE と同じ1つにそろえ、旧名義を出さない。
    expect(screen.queryByText(/運営事務局/)).toBeNull();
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

  it("招待コードの期限・保存期間・IP アドレスの制限だけを絞った専用環境でも、その違いを冒頭で示す", () => {
    vi.stubEnv("INVITE_CODE_MAX_AGE_HOURS", "24");
    vi.stubEnv("OUTCOME_RETENTION_DAYS", "30");
    vi.stubEnv("IP_ALLOWLIST", "203.0.113.0/24");
    render(<SecurityPage />);
    const notice = screen.getByRole("complementary", {
      name: "この環境の設定",
    });
    expect(notice).toHaveTextContent("24時間を過ぎた招待コード");
    expect(notice).toHaveTextContent("30日で自動で削除");
    expect(notice).toHaveTextContent("指定した IP アドレスの範囲");
  });

  it("保存期間を0日にした専用環境では、24時間で消すと示す", () => {
    vi.stubEnv("OUTCOME_RETENTION_DAYS", "0");
    render(<SecurityPage />);
    const notice = screen.getByRole("complementary", {
      name: "この環境の設定",
    });
    expect(notice).toHaveTextContent("24時間で自動で削除");
  });
});
