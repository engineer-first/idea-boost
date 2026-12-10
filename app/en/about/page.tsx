import type { Metadata } from "next";
import {
  AboutView,
  getAboutMetadata,
  getLandingEntry,
  getSiteOperator,
} from "@/features/landing";
import { getCurrentUser } from "@/lib/session/current-user";

// ログイン状態で開始リンクが変わり、専用環境の運営者は実行時の vars から読むため、毎回描く。
export const dynamic = "force-dynamic";
export const metadata: Metadata = getAboutMetadata("en");

type EnglishAboutPageProps = {
  searchParams: Promise<{ next?: string | string[] }>;
};
export default async function EnglishAboutPage({
  searchParams,
}: EnglishAboutPageProps) {
  const { next } = await searchParams;
  const isLoggedIn = Boolean(await getCurrentUser());
  return (
    <AboutView
      locale="en"
      operator={getSiteOperator()}
      entry={getLandingEntry(
        isLoggedIn,
        typeof next === "string" ? next : undefined,
        "en",
      )}
    />
  );
}
