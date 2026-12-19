import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LANDING_VARIANT_HEADER } from "@/contracts/landing-test";
import {
  getLandingEntry,
  getLandingMetadata,
  getLandingVariant,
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
// A/B テストの変種は、アプリの Worker が訪問者ごとに決めてヘッダーで渡す（workers/lib/landing-test.ts）。
// YouTube から来た人には、変種の代わりにその印が入る。
// 公開ページのキャッシュは変種ごとに分かれるので、ここで読んでも別の変種に混ざらない。
export default async function RootPage({ searchParams }: RootPageProps) {
  // OpenNext で redirect() をエラーバウンダリに捕捉させないためにも、先に headers() を読む。
  const requestHeaders = await headers();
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
      variant={getLandingVariant(requestHeaders.get(LANDING_VARIANT_HEADER))}
    />
  );
}
