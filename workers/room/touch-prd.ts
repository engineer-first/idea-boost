// 触れる画面案を、企画書の「画面と流れ」の節に入れる（ADR 0075）。
// 同じ札からは増やさず、前に入れた文がそのまま残っているときだけ今の形に差し替える。人が直した文は変えない。
import type { TouchPrdResult } from "../../contracts/card-requests";
import { PRD_SECTION_BODY_MAX } from "../../contracts/outcome-prd";

const linesOf = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");

/** before は、この札から前に入れた文（まだなら null）。 */
export function mergeTouchPrd(
  section: string,
  before: string | null,
  text: string,
): { result: TouchPrdResult; body: string } {
  const fits = (result: TouchPrdResult, body: string) =>
    body.length > PRD_SECTION_BODY_MAX
      ? { result: "full" as const, body: section }
      : { result, body };
  // 前に、入れてから覚える前に止まった。前の文に足した形なので、差し替えると二重になる。
  if (
    before !== null &&
    text !== before &&
    text.includes(before) &&
    section.includes(text)
  )
    return { result: "kept", body: section };
  if (before !== null && section.includes(before))
    return before === text
      ? { result: "kept", body: section }
      : fits(
          "updated",
          section.replace(before, () => text),
        );
  const lines = new Set(linesOf(section));
  // 前に入れた文が少しでも残っている（人が直した）か、ほかの人がちょうど同じ札を入れた。
  const heading = linesOf(text)[0];
  if (
    (heading !== undefined && lines.has(heading)) ||
    (before !== null && linesOf(before).some((line) => lines.has(line)))
  )
    return { result: "kept", body: section };
  const kept = section.trimEnd();
  return fits("added", kept === "" ? text : `${kept}\n\n${text}`);
}
