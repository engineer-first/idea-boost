import { LANDING_CONTACT_URL } from "./landing-copy";

// 保存とプライバシー・利用規約に載せる運営者と問い合わせ窓口（2026-11-30 オーナー決定）。
// 窓口は LP のフッターと同じ Google フォームにそろえる。
export const SITE_OPERATOR = {
  name: "Idea Boost 運営事務局（engineer-first）",
  contactUrl: LANDING_CONTACT_URL,
  contactLabel: "お問い合わせ（Googleフォーム）",
} as const;
