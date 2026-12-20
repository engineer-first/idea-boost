"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { saveHomeReturnState } from "@/lib/room-client/home-return-state";
import { DemoSampleMark } from "./demo-sample-mark";

// 1 人で見るデモの成果の後に、自分のテーマで始めるための帯。動画から来る人はスマホが多いので、どの幅でも出す。
export function SoloDemoTryBar() {
  const t = useTranslations("app.demoRoom");
  return (
    <section
      aria-label={t("barLabel")}
      className="flex shrink-0 items-center justify-end gap-3 border-b border-border bg-card px-3 py-1"
    >
      <DemoSampleMark />
      <Button asChild className="h-11 px-5 text-base">
        <Link
          href="/home"
          // 動画の入口の「今すぐ試す」と同じ、約 30 分の流れを選んでおく。
          onClick={() => saveHomeReturnState({ choice: "quick" })}
        >
          {t("tryOwn")}
          <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
    </section>
  );
}
