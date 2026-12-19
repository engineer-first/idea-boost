"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { DEMO_PATH } from "@/lib/analytics/demo-session";
import { DemoSampleMark } from "./demo-sample-mark";

// 展示のデモの成果の後に、次の人へすぐ始め直すための帯。
// スマホ縦（QR から来た人）には出さず、成果を見る場所を広く使う。
export function DemoAgainBar() {
  const t = useTranslations("app.demoRoom");
  return (
    <section
      aria-label={t("barLabel")}
      className="flex shrink-0 items-center justify-end gap-3 border-b border-border bg-card px-3 py-1 max-[639px]:hidden"
    >
      <DemoSampleMark />
      <Button asChild variant="outline" className="h-11 px-5 text-base">
        <Link href={DEMO_PATH}>
          {t("again")}
          <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
    </section>
  );
}
