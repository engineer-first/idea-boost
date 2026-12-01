import type { AppLocale } from "@/contracts/app-locale";
import type {
  NextStep,
  NextStepStatus,
} from "@/contracts/outcome-follow-through";
import { formatStepDue } from "./follow-through";

export type RoomOutcome = {
  issue: string;
  hmw: string;
  idea: string;
};

const STEP_STATUS = {
  ja: { planned: "まだ", doing: "途中", done: "やった", dropped: "やめた" },
  en: {
    planned: "Not yet",
    doing: "In progress",
    done: "Done",
    dropped: "Dropped",
  },
} as const satisfies Record<AppLocale, Record<NextStepStatus, string>>;

/** 成果画面の次の一歩と同じ書き方。日付が無いときの促しの一言は、持ち帰る文には入れない。 */
function formatNextStepLine(step: NextStep, locale: AppLocale): string {
  const status = STEP_STATUS[locale][step.status];
  if (locale === "en") {
    const intention = step.due
      ? `On ${formatStepDue(step.due, locale)}, ${step.owner} will ${step.action}`
      : `${step.owner} will ${step.action}`;
    return `- ${intention} (${status})`;
  }
  const intention = step.due
    ? `${formatStepDue(step.due, locale)}になったら、${step.owner}が${step.action}`
    : `${step.owner}が${step.action}`;
  return `・${intention}（${status}）`;
}

export function formatOutcomeText(
  outcome: RoomOutcome,
  exportedAt: Date,
  locale: AppLocale = "ja",
  nextSteps: readonly NextStep[] = [],
): string {
  const date = new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(exportedAt);
  return [
    locale === "en" ? "Team results" : "チームで決めた成果",
    locale === "en" ? `Exported: ${date}` : `出力日: ${date}`,
    "",
    `${locale === "en" ? "1. Selected challenge" : "1. 決定した課題"}\n${outcome.issue}`,
    "",
    `${locale === "en" ? "2. Selected question" : "2. 決定した問い"}\n${outcome.hmw}`,
    "",
    `${locale === "en" ? "3. Selected idea" : "3. 採用したアイデア"}\n${outcome.idea}`,
    "",
    locale === "en" ? "What to try next" : "次に試すこと",
    ...nextSteps.map((step) => formatNextStepLine(step, locale)),
    "",
    "",
  ].join("\n");
}
