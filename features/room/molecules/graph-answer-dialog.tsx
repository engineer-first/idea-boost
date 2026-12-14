"use client";

import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { GraphCard } from "@/contracts/outcome-graph";

export type GraphReadable = { card: GraphCard; number: number };

/** 回答の入ったカードの指示と回答を、省かずに読む。 */
export function GraphAnswerDialog({
  readable,
  open,
  onOpenChange,
}: {
  readable: GraphReadable | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("app.outcomeGraph");
  return (
    <Dialog open={open && readable !== null} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        data-graph-keep=""
        className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>
            {readable ? t("number", { n: readable.number }) : ""}
          </DialogTitle>
        </DialogHeader>
        {readable ? (
          <div className="space-y-4">
            <p className="whitespace-pre-line text-base font-semibold leading-7">
              {readable.card.instruction}
            </p>
            {readable.card.answer ? (
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">
                  {readable.card.answer.model
                    ? t("model", { model: readable.card.answer.model })
                    : t("answer")}
                </p>
                <p className="whitespace-pre-line rounded-lg bg-secondary px-3 py-2 text-base leading-7">
                  {readable.card.answer.body}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
