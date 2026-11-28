import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = {
  // 共有指示は AGENTS.md で管理し、起動時の重複追記を防ぐ。
  agentRules: false,
  // IndexNow の鍵（秘密ではない）をビルド時にコードへ埋め込む。OpenNext の既定ではビルド時の
  // 環境変数も force-static の出力も実行時に残らないため、/indexnow-key.txt はこの値を返す。
  env: { INDEXNOW_KEY: process.env.INDEXNOW_KEY ?? "" },
};

export default createNextIntlPlugin("./i18n/request.ts")(nextConfig);
