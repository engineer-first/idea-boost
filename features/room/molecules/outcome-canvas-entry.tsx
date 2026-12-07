"use client";

import { Workflow } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { Button } from "@/components/ui/button";

export type OutcomeCanvasEntryProps = {
  /** カードを組み立てるキャンバスの場所。 */
  href: string;
};

/** 成果画面の ③ の段。カードをつないで AI と PRD の中身を詰めるキャンバスへの入口。 */
export function OutcomeCanvasEntry({ href }: OutcomeCanvasEntryProps) {
  const t = useTranslations("app.outcomeCanvas");
  const tGraph = useTranslations("app.outcomeGraph");
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="mt-8">
      <h2 id={headingId} className="text-lg font-bold">
        {t("title")}
      </h2>
      <p className="mt-1 text-base leading-7">{t("lead")}</p>
      <Button asChild variant="secondary" className="mt-3 min-h-11">
        <a href={href}>
          <Workflow aria-hidden="true" />
          {tGraph("open")}
        </a>
      </Button>
    </section>
  );
}
