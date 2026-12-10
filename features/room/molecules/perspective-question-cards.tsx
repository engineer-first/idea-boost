"use client";

import { MessageCircleQuestion } from "lucide-react";
import { useTranslations } from "next-intl";

/**
 * 別の立場からの問い（ADR 0056）。1 人のルームの個人で書くステップで、AI が作った問いをマイ付箋の書く欄に並べる。
 * 書いた付箋の並びの上に置き、付箋とも盤面の HUD とも重ねない。
 * 問いだけを見せる。押す所・入力欄・説明文は置かない（考えるのは人）。
 */
export function PerspectiveQuestionCards({
  questions,
}: {
  questions: readonly string[];
}) {
  const t = useTranslations("app.perspectiveQuestions");
  return (
    <ul aria-label={t("label")} className="grid gap-2 sm:grid-cols-3">
      {questions.map((question, index) => (
        <li
          // 同じ問いが 2 つ返っても key が重ならないよう、並びが変わらない位置で区別する。
          // biome-ignore lint/suspicious/noArrayIndexKey: 問いは一度出たら並びも中身も変わらない。
          key={index}
          className="flex items-start gap-2 rounded-lg border bg-background p-3 text-sm leading-6"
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
