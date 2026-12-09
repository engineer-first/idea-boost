"use client";

import { Loader2, SquareDashedMousePointer } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { Button } from "@/components/ui/button";

export type ContinueOnCanvasViewProps = {
  pending: boolean;
  /** 入れなかった理由。押したボタンのすぐ下に出す（トーストは出さない）。 */
  message?: string;
  onContinue: () => void;
};

/** 成果の画面の「キャンバスで続ける」の段。決めた 3 件を置いたフリーボードへの入口（ADR 0044）。 */
export function ContinueOnCanvasView({
  pending,
  message,
  onContinue,
}: ContinueOnCanvasViewProps) {
  const t = useTranslations("app.canvasContinuation");
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="mt-8">
      <h2 id={headingId} className="text-lg font-bold">
        {t("entryTitle")}
      </h2>
      <p className="mt-1 text-base leading-7">{t("entryLead")}</p>
      <Button
        type="button"
        variant="secondary"
        className="mt-3 min-h-11"
        aria-busy={pending || undefined}
        disabled={pending}
        onClick={onContinue}
      >
        {pending ? (
          <Loader2 aria-hidden="true" className="animate-spin" />
        ) : (
          <SquareDashedMousePointer aria-hidden="true" />
        )}
        {t("entryAction")}
      </Button>
      {pending ? (
        // ボタンのスピナーで見せ、読み上げにだけ文で伝える。
        <p role="status" className="sr-only">
          {t("entryPending")}
        </p>
      ) : message ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {message}
        </p>
      ) : null}
    </section>
  );
}
