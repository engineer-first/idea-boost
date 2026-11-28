import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  GuideArticleView,
  getGuide,
  getGuideMetadata,
} from "@/features/landing";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const guide = getGuide((await params).slug, "en");
  return guide ? getGuideMetadata(guide, "en") : {};
}

export default async function EnglishGuidePage({ params }: Props) {
  const guide = getGuide((await params).slug, "en");
  if (!guide) notFound();
  return <GuideArticleView guide={guide} locale="en" />;
}
