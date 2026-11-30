import type { Metadata } from "next";
import { SITE_ORIGIN } from "@/features/landing";
import { TermsView } from "./terms-view";

// 導入を検討する企業が探して読むため、利用規約は検索に出す（ほかのアプリ画面は noindex）。
export const metadata: Metadata = {
  title: "利用規約 | Idea Boost",
  description:
    "Idea Boost（ideaboost.dev）の利用規約。料金、ログイン、入力した内容と保存期間、禁止事項、免責、運営者と問い合わせ窓口を定めます。",
  robots: { index: true, follow: true },
  alternates: { canonical: `${SITE_ORIGIN}/terms` },
};

export default function TermsPage() {
  return <TermsView />;
}
