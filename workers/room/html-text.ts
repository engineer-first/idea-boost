// 画面の HTML から、PRD の材料に渡す文言だけを取り出す（ADR 0066）。
// Worker には DOMParser が無いので、先頭から 1 度だけ読んでタグを外す。正規表現の後戻りを使わないので、
// 悪意ある HTML（閉じないタグの繰り返し）でも入力の長さに比例した時間で終わる。
import { BOARD_CODE_SUMMARY_MAX } from "../../contracts/board-image";

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

// 中身ごと捨てる要素。
const SKIPPED = new Set([
  "head",
  "script",
  "style",
  "noscript",
  "template",
  "svg",
]);
// アイコンの文字（Material Symbols の "arrow_back" など）。
const ICON_CLASS = /material-(symbols|icons)/;

function decodeEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{1,8});/gi,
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
  // 英字だけを小文字にする。toLowerCase は İ などで長さが変わり、html と位置がずれるため。
  const lower = html.replace(/[A-Z]/g, (c) => c.toLowerCase());
  const pieces: string[] = [];
  let at = 0;
  while (at < html.length) {
    const open = html.indexOf("<", at);
    if (open < 0) {
      pieces.push(html.slice(at));
      break;
    }
    pieces.push(html.slice(at, open));
    if (lower.startsWith("<!--", open)) {
      const close = html.indexOf("-->", open + 4);
      if (close < 0) break;
      at = close + 3;
      continue;
    }
    const end = html.indexOf(">", open + 1);
    if (end < 0) break;
    const tag = lower.slice(open + 1, end);
    const name = /^[a-z][a-z0-9-]*/.exec(tag)?.[0] ?? "";
    at = end + 1;
    if (SKIPPED.has(name)) {
      // 閉じタグまで飛ばす。無ければ残りを捨てる。
      const close = lower.indexOf(`</${name}`, at);
      if (close < 0) break;
      const closeEnd = html.indexOf(">", close);
      if (closeEnd < 0) break;
      at = closeEnd + 1;
    } else if ((name === "span" || name === "i") && ICON_CLASS.test(tag)) {
      // アイコンの名前の文字（次のタグまで）を捨てる。
      const next = html.indexOf("<", at);
      at = next < 0 ? html.length : next;
    }
    pieces.push(" ");
  }
  const flat = decodeEntities(pieces.join("")).replace(/\s+/g, " ").trim();
  return flat.length > BOARD_CODE_SUMMARY_MAX
    ? `${flat.slice(0, BOARD_CODE_SUMMARY_MAX - 1)}…`
    : flat;
}
