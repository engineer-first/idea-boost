import type { AppLocale } from "@/contracts/app-locale";

// 課題・問いは、流れに沿って決めた部屋だけにある。フリーボードから決めた部屋は null。
export type RoomOutcome = {
  issue: string | null;
  hmw: string | null;
  idea: string;
  /** 1 人で決めた成果。見出しで「チーム」と言わない（ADR 0037 の 1 人の例外）。 */
  solo?: true;
};

/** 成果の見出しと3項目の見出し。テキストの保存・コピーと PNG で同じ言葉を使う。 */
export function outcomeLabels(
  locale: AppLocale,
  solo = false,
): {
  title: string;
  issue: string;
  hmw: string;
  idea: string;
} {
  return locale === "en"
    ? {
        title: solo ? "Results" : "Team results",
        issue: "1. Selected challenge",
        hmw: "2. Selected question",
        idea: "3. Selected idea",
      }
    : {
        title: solo ? "決めた成果" : "チームで決めた成果",
        issue: "1. 決定した課題",
        hmw: "2. 決定した問い",
        idea: "3. 採用したアイデア",
      };
}

/** nextStepLines は、決めた次の一歩を成果画面と同じ書き方にした行（messages の正本から作る）。 */
export function formatOutcomeText(
  outcome: RoomOutcome,
  exportedAt: Date,
  locale: AppLocale = "ja",
  nextStepLines: readonly string[] = [],
): string {
  const date = new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(exportedAt);
  const labels = outcomeLabels(locale, outcome.solo === true);
  return [
    labels.title,
    locale === "en" ? `Exported: ${date}` : `出力日: ${date}`,
    "",
    ...(outcome.issue === null
      ? []
      : [`${labels.issue}\n${outcome.issue}`, ""]),
    ...(outcome.hmw === null ? [] : [`${labels.hmw}\n${outcome.hmw}`, ""]),
    `${labels.idea}\n${outcome.idea}`,
    "",
    locale === "en" ? "What to try next" : "次に試すこと",
    ...nextStepLines,
    "",
    "",
  ].join("\n");
}
