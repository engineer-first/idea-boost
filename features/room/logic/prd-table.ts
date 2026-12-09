/**
 * PRD の節に書く Markdown の表（| 区切り）の純関数。
 * 保存の形は GFM の表の文のまま変えない。各自の AI（MCP）が書いた表も同じ規則で見分ける。
 * 位置はすべて行の先頭からの文字数。
 */

/** セルの文の範囲。| の後ろと次の | の前の空白 1 つずつは含めない。 */
export type PrdTableCell = { from: number; to: number };
export type PrdTableRow = { pipes: number[]; cells: PrdTableCell[] };
export type PrdTableRole = "head" | "rule" | "row";

const ROW_START = /^ {0,3}\|/;
const RULE_CELL = /^\s*:?-+:?\s*$/;

/** | で始まり、区切りの | が 2 つ以上ある行。\| は区切りにしない。 */
export function parsePrdTableRow(line: string): PrdTableRow | null {
  if (!ROW_START.test(line)) return null;
  const pipes: number[] = [];
  for (let at = 0; at < line.length; at += 1) {
    if (line[at] === "\\") at += 1;
    else if (line[at] === "|") pipes.push(at);
  }
  if (pipes.length < 2) return null;
  const ends = [...pipes.slice(1)];
  const tail = line.slice(pipes[pipes.length - 1] + 1);
  if (tail.trim() !== "") ends.push(line.trimEnd().length);
  const cells = ends.map((end, index) => {
    const pipe = pipes[index];
    const from = Math.min(pipe + 1 + (line[pipe + 1] === " " ? 1 : 0), end);
    const to = end > from && line[end - 1] === " " ? end - 1 : end;
    return { from, to };
  });
  return { pipes, cells };
}

/** 見出しの次の「| --- | :-: |」の行。列の数は見出しと同じであること。 */
export function isPrdTableRule(line: string, columns: number): boolean {
  const row = parsePrdTableRow(line);
  return (
    row !== null &&
    row.cells.length === columns &&
    row.cells.every((_cell, index) => {
      const end = row.pipes[index + 1] ?? line.trimEnd().length;
      return RULE_CELL.test(line.slice(row.pipes[index] + 1, end));
    })
  );
}

/** 列の数だけ空のセルを並べた 1 行。 */
export function prdTableRow(columns: number): string {
  return `|${"  |".repeat(columns)}`;
}

/** 「/」の「テーブル」で置く表。3 列、見出しと 2 行。 */
export const PRD_TABLE_TEMPLATE = [
  prdTableRow(3),
  `|${" --- |".repeat(3)}`,
  prdTableRow(3),
  prdTableRow(3),
].join("\n");

/**
 * 列を足すときに、1 行へ入れる文。表のすべての行へ 1 つの変更で入れるので、
 * ほかの人が同時にセルを書いても、同時に列を足しても、行ごとの列の数がずれない。
 * 最後の | の前に入れる。行の終わりは、ほかの人が表の下へ行を足す位置と重なり、足したセルが次の行へ回ることがある。
 */
export function prdTableColumnInsert(
  line: string,
  role: PrdTableRole,
): { at: number; insert: string } {
  const end = line.trimEnd().length;
  const cell = role === "rule" ? " --- " : "  ";
  if (line.trimEnd().endsWith("|")) return { at: end - 1, insert: `|${cell}` };
  return { at: end, insert: ` |${cell}|` };
}

/** セルに打った・貼った文。| は \| に、改行は空白にして、列と行を崩さない。 */
export function escapePrdTableInput(text: string): string {
  return text.replace(/\r?\n/g, " ").replace(/(?<!\\)\|/g, "\\|");
}

/** 全角で書く文字（かな・漢字・ハングル・全角の記号）と、絵文字など BMP の外の文字。 */
const WIDE_CHAR =
  /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6\u{10000}-\u{10ffff}]/u;

/** 列の幅をそろえるための、文の幅のおおよそ（em）。全角は 1em、半角は 0.6em。 */
export function prdTextWidth(text: string): number {
  let width = 0;
  for (const char of text) width += WIDE_CHAR.test(char) ? 1 : 0.6;
  return Math.round(width * 10) / 10;
}
