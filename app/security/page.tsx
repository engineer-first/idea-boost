import type { Metadata } from "next";
import { readAccessControls } from "@/contracts/access-controls";
import {
  getSiteOperator,
  SITE_ORIGIN,
  serializeStructuredData,
} from "@/features/landing";
import { getDeploymentSettings } from "@/lib/deployment-settings";
import { SECURITY_FAQ } from "./security-content";
import { SecurityView } from "./security-view";

// 運営者名と窓口は専用環境の実行時の vars で決まるため、毎回描く。
export const dynamic = "force-dynamic";

const url = `${SITE_ORIGIN}/security`;

// 導入を検討する企業が「データの保存先」などを探して読むため、検索に出す（ほかのアプリ画面は noindex）。
export const metadata: Metadata = {
  title: "セキュリティとデータの扱い | Idea Boost",
  description:
    "Idea Boost のデータの保存先（Cloudflare）、暗号化、保存期間と削除、AI の使い方、委託先、運営者が見られる範囲、企業向けの選択肢と、IPA クラウドサービス安全利用チェックシートへの回答。",
  robots: { index: true, follow: true },
  alternates: { canonical: url },
};

// 要点の問いと答えを、画面と同じ文で FAQPage として示す（LP の構造化データと同じ形）。
const structuredData = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "@id": `${url}#faq`,
  url,
  inLanguage: "ja",
  isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
  mainEntity: SECURITY_FAQ.map((item) => ({
    "@type": "Question",
    name: item.question,
    acceptedAnswer: { "@type": "Answer", text: item.answer },
  })),
};

export default function SecurityPage() {
  const access = readAccessControls({
    INVITE_CODE_MAX_AGE_HOURS: process.env.INVITE_CODE_MAX_AGE_HOURS,
    OUTCOME_RETENTION_DAYS: process.env.OUTCOME_RETENTION_DAYS,
    IP_ALLOWLIST: process.env.IP_ALLOWLIST,
  });
  return (
    <>
      <script
        type="application/ld+json"
        // 自前の固定文言だけを、< を逃がした JSON で埋め込む（Next.js の JSON-LD ガイドの形）。
        // biome-ignore lint/security/noDangerouslySetInnerHtml: 構造化データは実行しない JSON
        dangerouslySetInnerHTML={{
          __html: serializeStructuredData(structuredData),
        }}
      />
      <SecurityView
        operator={getSiteOperator()}
        environment={{
          ...getDeploymentSettings(),
          inviteCodeMaxAgeHours:
            access.inviteCodeMaxAgeMs === null
              ? null
              : access.inviteCodeMaxAgeMs / (60 * 60 * 1000),
          outcomeRetentionDays: access.outcomeRetentionDays,
          ipRestricted: access.ipAllowlist !== null,
        }}
      />
    </>
  );
}
