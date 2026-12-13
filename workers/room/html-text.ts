// 画面の HTML から、PRD の材料に渡す文言だけを取り出す（ADR 0066）。
// Worker には DOMParser が無いので、タグを外して文字を残す。スクリプト・スタイル・アイコンの文字は捨てる。
import { BOARD_CODE_SUMMARY_MAX } from "../../contracts/board-image";

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (whole, name: string) => {
      if (name[0] === "#") {
        const code =
          name[1]?.toLowerCase() === "x"
            ? Number.parseInt(name.slice(2), 16)
            : Number.parseInt(name.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : whole;
      }
      return ENTITIES[name.toLowerCase()] ?? whole;
    },
  );
}

/** HTML の文言を 1 つの文にする。空なら空文字。 */
export function htmlToText(html: string): string {
  const text = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(
      /<(head|script|style|noscript|template|svg)\b[\s\S]*?<\/\1\s*>/gi,
      " ",
    )
    // Material Symbols などのアイコンは、名前の文字（"arrow_back"）で描くので捨てる。
    .replace(
      /<(span|i)\b[^>]*class="[^"]*material-(symbols|icons)[^"]*"[^>]*>[^<]*<\/\1\s*>/gi,
      " ",
    )
    .replace(/<[^>]*>/g, " ");
  const flat = decodeEntities(text).replace(/\s+/g, " ").trim();
  return flat.length > BOARD_CODE_SUMMARY_MAX
    ? `${flat.slice(0, BOARD_CODE_SUMMARY_MAX - 1)}…`
    : flat;
}
