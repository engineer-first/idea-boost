"use client";

import { GitMerge, Hourglass, MessageSquareText, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import type { GraphCard } from "@/contracts/outcome-graph";
import type { PrdSource } from "@/contracts/outcome-prd";
import { cn } from "@/lib/utils";

/** キャンバスと一覧で同じに見せるカードの面。枠線は付けず、選んだときだけ選択の輪を出す。 */
export const graphCardSurfaceClass =
  "w-[280px] rounded-xl bg-card p-3 text-left text-card-foreground shadow-tool";
export const graphCardSelectedClass =
  "ring-2 ring-state-select ring-offset-2 ring-offset-canvas";

/** 根（決めた課題・問い・アイデア）。どのカードの経路にも入る。 */
export function GraphRootBody({ source }: { source: PrdSource }) {
  const t = useTranslations("app.outcomeGraph");
  return (
    <span className="block space-y-1.5">
      <span className="block text-sm font-bold">{t("root")}</span>
      {(["issue", "question", "idea"] as const).map((key) => (
        <span key={key} className="block text-sm leading-6">
          <span className="text-xs text-muted-foreground">{t(key)}</span>
          <span className="line-clamp-2 block">{source[key] || "—"}</span>
        </span>
      ))}
    </span>
  );
}

/** 指示と回答、または人が足した文脈。回答待ちは砂時計で示す。 */
export function GraphCardBody({
  card,
  number,
}: {
  card: GraphCard;
  number: number;
}) {
  const t = useTranslations("app.outcomeGraph");
  const KindIcon = card.kind === "prompt" ? Sparkles : MessageSquareText;
  return (
    <span className="block space-y-2">
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        <KindIcon aria-hidden="true" className="size-3.5" />
        <span>{t(`chip.${card.kind}`)}</span>
        <span>{t("number", { n: number })}</span>
        {card.parents.length > 1 ? (
          <span className="inline-flex items-center gap-1">
            <GitMerge aria-hidden="true" className="size-3.5" />
            {t("merged", { count: card.parents.length })}
          </span>
        ) : null}
        {card.mine ? <span className="ml-auto">{t("mine")}</span> : null}
      </span>
      <span className="line-clamp-3 block text-sm font-semibold leading-6">
        {card.instruction}
      </span>
      {card.kind === "prompt" ? (
        card.answer ? (
          <span className="block rounded-lg bg-secondary px-2.5 py-2">
            <span className="sr-only">{t("answer")}</span>
            <span className="line-clamp-4 block whitespace-pre-line text-sm leading-6">
              {card.answer.body}
            </span>
          </span>
        ) : (
          <span
            className={cn(
              "flex items-center gap-1.5 rounded-lg border border-dashed border-line-strong px-2.5 py-2 text-xs text-muted-foreground",
            )}
          >
            <Hourglass aria-hidden="true" className="size-3.5" />
            {t("waiting")}
          </span>
        )
      ) : null}
    </span>
  );
}
