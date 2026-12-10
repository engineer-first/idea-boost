import type { Metadata } from "next";
import { readAccessControls } from "@/contracts/access-controls";
import {
  AboutView,
  getAboutMetadata,
  getLandingEntry,
  getSiteOperator,
} from "@/features/landing";
import { getDeploymentSettings } from "@/lib/deployment-settings";
import { getCurrentUser } from "@/lib/session/current-user";

// ログイン状態で開始リンクが変わり、専用環境の運営者・保存日数・ゲストの可否は実行時の vars から読むため、毎回描く。
export const dynamic = "force-dynamic";
export const metadata: Metadata = getAboutMetadata("ja");

type AboutPageProps = {
  searchParams: Promise<{ next?: string | string[] }>;
};
export default async function AboutPage({ searchParams }: AboutPageProps) {
  const { next } = await searchParams;
  const isLoggedIn = Boolean(await getCurrentUser());
  return (
    <AboutView
      locale="ja"
      operator={getSiteOperator()}
      environment={{
        outcomeRetentionDays: readAccessControls({
          OUTCOME_RETENTION_DAYS: process.env.OUTCOME_RETENTION_DAYS,
        }).outcomeRetentionDays,
        allowGuest: getDeploymentSettings().allowedEmailDomains === null,
      }}
      entry={getLandingEntry(
        isLoggedIn,
        typeof next === "string" ? next : undefined,
        "ja",
      )}
    />
  );
}
