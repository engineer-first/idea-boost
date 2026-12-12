import type { AppLocale } from "@/contracts/app-locale";
import {
  FOLLOW_THROUGH_STEPS_MAX,
  type FollowThroughSource,
  type Hypothesis,
  type NextStep,
  type NextStepStatus,
} from "@/contracts/outcome-follow-through";

/** 決まった課題と案を入れ、誰・代わりの手段・違いは話し合って埋めてもらう。AI は使わない。 */
export function draftHypothesis(source: FollowThroughSource): Hypothesis {
  return {
    who: "",
    problem: source.issue.trim(),
    method: source.idea.trim(),
    alternative: "",
    difference: "",
  };
}

const HYPOTHESIS_BLANKS = {
  ja: {
    who: "［誰］",
    problem: "［課題］",
    method: "［方法］",
    alternative: "［代わりの手段］",
    difference: "［違い］",
  },
  en: {
    who: "[who]",
    problem: "[problem]",
    method: "[approach]",
    alternative: "[current alternative]",
    difference: "[difference]",
  },
} as const satisfies Record<AppLocale, Record<keyof Hypothesis, string>>;

/** 穴埋めの一文。空いた所は穴のまま見せ、何が決まっていないかを分かるようにする。 */
export function formatHypothesis(
  hypothesis: Hypothesis,
  locale: AppLocale,
): string {
  const blanks = HYPOTHESIS_BLANKS[locale];
  const part = (key: keyof Hypothesis) => hypothesis[key].trim() || blanks[key];
  if (locale === "en")
    return `If we help ${part("who")} with ${part("problem")} through ${part("method")}, they will choose it over ${part("alternative")}, because ${part("difference")}.`;
  return `もし${part("who")}の${part("problem")}を${part("method")}で助ければ、${part("alternative")}より選ばれる。なぜなら${part("difference")}。`;
}

/** 次の一歩の日付（YYYY-MM-DD）を、成果画面の書き方で出す（例：12月8日(火)、Tue, Dec 8）。 */
export function formatStepDue(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ja-JP", {
    month: locale === "en" ? "short" : "long",
    day: "numeric",
    weekday: "short",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

/** 次の一歩への 1 回の操作。保存が重なったら、最新の一覧へ当て直す。 */
export type NextStepChange =
  | { kind: "add"; step: NextStep }
  | { kind: "status"; id: string; status: NextStepStatus }
  | { kind: "remove"; id: string };

/** 当てられないとき（もう無い一歩・上限・重複）は null。 */
export function applyNextStepChange(
  steps: readonly NextStep[],
  change: NextStepChange,
): NextStep[] | null {
  if (change.kind === "add")
    return steps.length >= FOLLOW_THROUGH_STEPS_MAX ||
      steps.some((step) => step.id === change.step.id)
      ? null
      : [...steps, change.step];
  if (!steps.some((step) => step.id === change.id)) return null;
  if (change.kind === "remove")
    return steps.filter((step) => step.id !== change.id);
  return steps.map((step) =>
    step.id === change.id ? { ...step, status: change.status } : step,
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 日本時間の今日から 7 日後（YYYY-MM-DD）。 */
export function defaultCheckInDate(now: number = Date.now()): string {
  return new Date(now + JST_OFFSET_MS + 7 * DAY_MS).toISOString().slice(0, 10);
}

/**
 * カレンダーの予定から戻る先。成果の URL は開くと盤面へ入り、`checkin=1` で戻ってきたことだけを盤面へ渡す
 * （盤面で「次の一歩と検証の道具」を開く）。配った予定の URL を変えないよう、形は変えない。
 */
export function checkInReturnPath(roomId: string): string {
  return `/completed-rooms/${encodeURIComponent(roomId)}?checkin=1`;
}
export const CHECK_IN_RETURN_PARAM = "checkin";

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** RFC 5545 の 75 オクテットで折り返す。UTF-8 の文字の途中では切らない。 */
function foldIcsLine(line: string): string[] {
  const encoder = new TextEncoder();
  const lines: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    const limit = lines.length === 0 ? 75 : 74;
    if (size + bytes > limit) {
      lines.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += bytes;
  }
  lines.push(current);
  return lines.map((part, index) => (index === 0 ? part : ` ${part}`));
}

function compactDate(date: string): string {
  return date.replaceAll("-", "");
}

/**
 * カレンダーに入れる終日の予定。決まった内容や付箋の本文は入れず、戻るリンクだけを載せる
 * （カレンダーは外部のサービスに同期されることがあるため）。
 */
export function buildCheckInIcs({
  date,
  url,
  title,
  description,
  uid,
  now = Date.now(),
}: {
  date: string;
  url: string;
  title: string;
  description: string;
  uid: string;
  now?: number;
}): string {
  const next = new Date(Date.parse(`${date}T00:00:00Z`) + DAY_MS)
    .toISOString()
    .slice(0, 10);
  const stamp = `${new Date(now).toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Idea Boost//Check-in//JA",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${compactDate(date)}`,
    `DTEND;VALUE=DATE:${compactDate(next)}`,
    `SUMMARY:${escapeIcsText(title)}`,
    `DESCRIPTION:${escapeIcsText(`${description}\n\n${url}`)}`,
    `URL:${url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .flatMap(foldIcsLine)
    .join("\r\n")
    .concat("\r\n");
}
