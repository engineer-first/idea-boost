import { readSiteOperator, type SiteOperator } from "@/features/landing";

// 専用環境の運営者名と窓口（OPERATOR_NAME・OPERATOR_CONTACT_URL・OPERATOR_CONTACT_LABEL）。
// Cloudflare 上では wrangler の vars が実行時に process.env へ入るため、読むページは毎回描く。
export function getSiteOperator(): SiteOperator {
  return readSiteOperator({
    OPERATOR_NAME: process.env.OPERATOR_NAME,
    OPERATOR_CONTACT_URL: process.env.OPERATOR_CONTACT_URL,
    OPERATOR_CONTACT_LABEL: process.env.OPERATOR_CONTACT_LABEL,
  });
}
