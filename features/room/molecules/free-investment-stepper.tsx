"use client";

// フリーボードの発表ごとの投資（ADR 0049）で、今開いている案に入れる額を $1 ずつ増減する小さな欄。
// 盤面の下（フォローの帯の並び）に出し、案が開いたこと自体の知らせも兼ねる（トーストは足さない）。
// 見えるのは自分が入れた額と残りだけ。ほかの人の額や途中の合計は出さない。
import { Coins, Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { OpenInvestmentCase } from "../logic/free-investment";

export type FreeInvestmentStepperProps = {
  investCase: OpenInvestmentCase;
  /** 発表した人の今の名前。抜けた人は「抜けた人」。 */
  name: string;
  disabled?: boolean;
  onChange: (amount: number) => void;
};

export function FreeInvestmentStepper({
  investCase,
  name,
  disabled = false,
  onChange,
}: FreeInvestmentStepperProps) {
  const t = useTranslations("app.freeInvestment");
  const { amount, max, remaining } = investCase;
  return (
    <fieldset
      aria-label={t("stepperLabel", { name })}
      className="pointer-events-auto flex min-w-0 max-w-full items-center gap-1.5 rounded-lg border border-primary bg-background py-1 pr-1 pl-3 text-sm shadow-tool"
      data-testid="free-investment-stepper"
    >
      <Coins
        aria-hidden="true"
        className="size-4 shrink-0 text-primary-strong"
      />
      <span className="min-w-0 truncate font-semibold">
        {t("caseOf", { name })}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-lg"
        aria-label={t("minus")}
        disabled={disabled || amount <= 0}
        onClick={() => onChange(amount - 1)}
      >
        <Minus aria-hidden="true" />
      </Button>
      <output
        aria-live="polite"
        className="min-w-10 text-center text-base font-bold tabular-nums"
      >
        {t("amount", { amount: String(amount) })}
      </output>
      <Button
        type="button"
        variant="ghost"
        size="icon-lg"
        aria-label={t("plus")}
        disabled={disabled || amount >= max}
        onClick={() => onChange(amount + 1)}
      >
        <Plus aria-hidden="true" />
      </Button>
      <span className="shrink-0 pr-2 text-xs text-muted-foreground tabular-nums">
        {t("remaining", { amount: String(remaining) })}
      </span>
    </fieldset>
  );
}
