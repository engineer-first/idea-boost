import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  getLandingEntry,
  getLandingMetadata,
  LandingView,
} from "@/features/landing";
import { getBrowserLocale } from "@/lib/i18n/request-locale";
import { isLandingViewRequested } from "@/lib/landing-path";
import { getCurrentUser } from "@/lib/session/current-user";

export const dynamic = "force-dynamic";
export const metadata: Metadata = getLandingMetadata("en");

type EnglishRootPageProps = {
  searchParams: Promise<{ view?: string | string[] }>;
};

// ログイン中はホームへ送る。ヘッダーのロゴ・メニューから来たとき（?view=lp）だけ LP を見せる。
// クエリ付きの要求は公開ページのキャッシュに載らないので、ここで searchParams を読んでも別の人に混ざらない。
export default async function EnglishRootPage({
  searchParams,
}: EnglishRootPageProps) {
  await headers(); // OpenNext で redirect() をエラーバウンダリに捕捉させないための workaround
  const isLoggedIn = Boolean(await getCurrentUser());
  if (isLoggedIn && !isLandingViewRequested((await searchParams).view)) {
    redirect("/home");
  }
  return (
    <LandingView
      locale="en"
      browserLocale={await getBrowserLocale()}
      isLoggedIn={isLoggedIn}
      entry={getLandingEntry(isLoggedIn, undefined, "en")}
    />
  );
}
