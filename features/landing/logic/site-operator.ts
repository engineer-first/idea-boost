import { LANDING_CONTACT_URL } from "./landing-copy";

export type SiteOperator = {
  name: string;
  contactUrl: string;
  contactLabel: string;
};

// 保存とプライバシー・利用規約・セキュリティに載せる運営者と問い合わせ窓口（2026-11-30 オーナー決定）。
// 窓口は LP のフッターと同じ Google フォームにそろえる。
export const SITE_OPERATOR: SiteOperator = {
  name: "Idea Boost 運営事務局（engineer-first）",
  contactUrl: LANDING_CONTACT_URL,
  contactLabel: "お問い合わせ（Googleフォーム）",
};

export type SiteOperatorInput = {
  OPERATOR_NAME?: string;
  OPERATOR_CONTACT_URL?: string;
  OPERATOR_CONTACT_LABEL?: string;
};

const CUSTOM_CONTACT_LABEL = "お問い合わせ窓口";

// リンクに置くため、https と mailto だけを受け付ける。
function readContactUrl(value: string | undefined): string | null {
  const raw = value?.trim() ?? "";
  if (raw === "") return null;
  try {
    const { protocol } = new URL(raw);
    return protocol === "https:" || protocol === "mailto:" ? raw : null;
  } catch {
    return null;
  }
}

/**
 * 専用環境では導入企業が運営者になるため、運営者名と窓口を環境の設定（wrangler の vars）で差し替える。
 * 設定が無い・読めない項目は ideaboost.dev の運営者と窓口のまま。
 * 手順は docs/operations/dedicated-environment.md。
 */
export function readSiteOperator(input: SiteOperatorInput): SiteOperator {
  const name = input.OPERATOR_NAME?.trim() || SITE_OPERATOR.name;
  const contactUrl = readContactUrl(input.OPERATOR_CONTACT_URL);
  if (contactUrl === null)
    return {
      name,
      contactUrl: SITE_OPERATOR.contactUrl,
      contactLabel: SITE_OPERATOR.contactLabel,
    };
  return {
    name,
    contactUrl,
    contactLabel: input.OPERATOR_CONTACT_LABEL?.trim() || CUSTOM_CONTACT_LABEL,
  };
}

// Cloudflare 上では wrangler の vars が実行時に process.env へ入るため、読むページは毎回描く（force-dynamic）。
export function getSiteOperator(): SiteOperator {
  return readSiteOperator({
    OPERATOR_NAME: process.env.OPERATOR_NAME,
    OPERATOR_CONTACT_URL: process.env.OPERATOR_CONTACT_URL,
    OPERATOR_CONTACT_LABEL: process.env.OPERATOR_CONTACT_LABEL,
  });
}
