"use client";

import { MessageCircleQuestion } from "lucide-react";
import { useTranslations } from "next-intl";

/**
 * 別の立場からの問い（ADR 0056）。1 人のルームの個人で書くステップで、AI が作った問いを盤面の横に並べる。
 * 問いだけを見せる。押す所・入力欄・説明文は置かない（考えるのは人）。
 */
export function PerspectiveQuestionCards({
  questions,
}: {
  questions: readonly string[];
}) {
  const t = useTranslations("app.perspectiveQuestions");
  return (
    <ul aria-label={t("label")} className="flex w-60 flex-col gap-2">
      {questions.map((question) => (
        <li
          key={question}
          className="flex items-start gap-2 rounded-lg border bg-background p-3 text-sm leading-6 shadow-sm"
        >
          <MessageCircleQuestion
            aria-hidden
            className="mt-1 size-4 shrink-0 text-muted-foreground"
          />
          <span>{question}</span>
        </li>
      ))}
    </ul>
  );
}
