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
import { shareImageFor } from "@/lib/share-image";

export const dynamic = "force-dynamic";

type RootPageProps = {
  searchParams: Promise<{
    view?: string | string[];
    utm_content?: string | string[];
  }>;
};

// 貼るリンクの utm_content（og-b など）でリンクカードの画像を選び、カードの A/B を比べる。
// 正規 URL はパラメータなしのまま。クエリ付きの要求は公開ページのキャッシュに載らない。
export async function generateMetadata({
  searchParams,
}: RootPageProps): Promise<Metadata> {
  const { utm_content } = await searchParams;
  return getLandingMetadata("ja", shareImageFor(utm_content));
}

// ログイン中はホームへ送る。ヘッダーのロゴ・メニューから来たとき（?view=lp）だけ LP を見せる。
// クエリ付きの要求は公開ページのキャッシュに載らないので、ここで searchParams を読んでも別の人に混ざらない。
export default async function RootPage({ searchParams }: RootPageProps) {
  await headers(); // OpenNext で redirect() をエラーバウンダリに捕捉させないための workaround
  const isLoggedIn = Boolean(await getCurrentUser());
  if (isLoggedIn && !isLandingViewRequested((await searchParams).view)) {
    redirect("/home");
  }
  return (
    <LandingView
      locale="ja"
      browserLocale={await getBrowserLocale()}
      isLoggedIn={isLoggedIn}
      entry={getLandingEntry(isLoggedIn, undefined, "ja")}
    />
  );
}
