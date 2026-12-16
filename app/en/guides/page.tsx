import type { Metadata } from "next";
import { GuideIndexView, getGuideIndexMetadata } from "@/features/landing";
import { shareImageFor } from "@/lib/share-image";

type Props = { searchParams: Promise<{ utm_content?: string | string[] }> };

// 貼るリンクの utm_content（og-d など）でリンクカードの画像を選ぶ（トップと同じ）。
// 正規 URL はパラメータなしのまま。クエリ付きの要求は公開ページのキャッシュに載らない。
export async function generateMetadata({
  searchParams,
}: Props): Promise<Metadata> {
  const { utm_content } = await searchParams;
  return getGuideIndexMetadata("en", shareImageFor(utm_content));
}

export default function EnglishGuidesPage() {
  return <GuideIndexView locale="en" />;
}
