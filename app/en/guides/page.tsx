import type { Metadata } from "next";
import { GuideIndexView, getGuideIndexMetadata } from "@/features/landing";

export const metadata: Metadata = getGuideIndexMetadata("en");

export default function EnglishGuidesPage() {
  return <GuideIndexView locale="en" />;
}
