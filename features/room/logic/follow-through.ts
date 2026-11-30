import type { AppLocale } from "@/contracts/app-locale";
import type {
  FollowThroughPlan,
  FollowThroughSource,
  Hypothesis,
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

export function hasFollowThroughStarted(plan: FollowThroughPlan): boolean {
  return (
    plan.steps.length > 0 ||
    [
      ...Object.values(plan.hypothesis),
      plan.testCard.assumption,
      plan.testCard.measure,
      plan.testCard.threshold,
      plan.learning.observation,
      plan.learning.insight,
      plan.checkIn.spreadTo,
    ].some((value) => value.trim() !== "") ||
    plan.testCard.method !== null ||
    plan.learning.decision !== null ||
    plan.checkIn.date !== null
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 日本時間の今日から 7 日後（YYYY-MM-DD）。 */
export function defaultCheckInDate(now: number = Date.now()): string {
  return new Date(now + JST_OFFSET_MS + 7 * DAY_MS).toISOString().slice(0, 10);
}

/** チェックインで戻る、同じ成果の画面。`checkin=1` で戻ってきたことだけを知る。 */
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
