import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  GuideArticleView,
  getGuide,
  getGuideMetadata,
} from "@/features/landing";
import { shareImageFor } from "@/lib/share-image";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ utm_content?: string | string[] }>;
};

// 貼るリンクの utm_content（og-d など）でリンクカードの画像を選ぶ（トップと同じ）。
export async function generateMetadata({
  params,
  searchParams,
}: Props): Promise<Metadata> {
  const guide = getGuide((await params).slug, "en");
  if (!guide) return {};
  const { utm_content } = await searchParams;
  return getGuideMetadata(guide, "en", shareImageFor(utm_content));
}

export default async function EnglishGuidePage({
  params,
}: Pick<Props, "params">) {
  const guide = getGuide((await params).slug, "en");
  if (!guide) notFound();
  return <GuideArticleView guide={guide} locale="en" />;
}
