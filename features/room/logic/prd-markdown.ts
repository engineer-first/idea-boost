/**
 * PRD の節の本文（Markdown）を、打ちながら見た目を変えるための純関数。
 * 保存の形は Markdown の文のまま変えない。各自の AI（MCP）が書いた節も同じ規則で見分ける。
 * 位置はすべて行の先頭からの文字数。
 */

import {
  isPrdTableRule,
  PRD_TABLE_TEMPLATE,
  type PrdTableCell,
  type PrdTableRole,
  parsePrdTableRow,
} from "./prd-table";

/** 1 行の見分け。markerFrom は字下げの後ろ（記号の始まり）、markerTo は本文の始まり。 */
export type PrdLine =
  | { kind: "paragraph" }
  | { kind: "heading"; level: 1 | 2 | 3; markerFrom: number; markerTo: number }
  | { kind: "bullet"; markerFrom: number; markerTo: number }
  | { kind: "ordered"; markerFrom: number; markerTo: number }
  | {
      kind: "todo";
      markerFrom: number;
      markerTo: number;
      checked: boolean;
      /** 「[」の位置。印を付け外すときに使う。 */
      box: number;
    }
  | { kind: "quote"; markerFrom: number; markerTo: number }
  | { kind: "rule" }
  /** 閉じたコードブロックの開き・閉じの行。 */
  | { kind: "fence" }
  | { kind: "code" }
  /** 表（GFM）の見出し・--- の行・本文の行。pipes は区切りの | の位置。 */
  | {
      kind: "table";
      role: PrdTableRole;
      pipes: number[];
      cells: PrdTableCell[];
    }
  /** 行頭の記号を \ で打ち消した行。slash は \ の位置。 */
  | { kind: "escaped"; slash: number };

/** 記号を持つ行（見出し・リスト・引用）。 */
export type PrdMarkedLine = Extract<PrdLine, { markerTo: number }>;

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const RULE = /^ {0,3}([-*_])[ \t]*(?:\1[ \t]*){2,}$/;
const HEADING = /^( *)(#{1,6})[ \t]/;
const TODO = /^( *)[-*+] \[([ xX])\][ \t]/;
const BULLET = /^( *)[-*+][ \t]/;
const ORDERED = /^( *)\d{1,9}[.)][ \t]/;
const QUOTE = /^( *)>[ \t]/;
const ESCAPED_MARK = /^( *)\\[-*+#>]/;
const ESCAPED_ORDERED = /^( *\d{1,9})\\[.)]/;

/** コードブロックの外の 1 行を見分ける。 */
export function parsePrdLine(line: string): PrdLine {
  if (RULE.test(line)) return { kind: "rule" };
  const heading = HEADING.exec(line);
  if (heading) {
    const level = Math.min(heading[2].length, 3) as 1 | 2 | 3;
    return {
      kind: "heading",
      level,
      markerFrom: heading[1].length,
      markerTo: heading[0].length,
    };
  }
  const todo = TODO.exec(line);
  if (todo)
    return {
      kind: "todo",
      markerFrom: todo[1].length,
      markerTo: todo[0].length,
      checked: todo[2] !== " ",
      box: todo[1].length + 2,
    };
  const bullet = BULLET.exec(line);
  if (bullet)
    return {
      kind: "bullet",
      markerFrom: bullet[1].length,
      markerTo: bullet[0].length,
    };
  const ordered = ORDERED.exec(line);
  if (ordered)
    return {
      kind: "ordered",
      markerFrom: ordered[1].length,
      markerTo: ordered[0].length,
    };
  const quote = QUOTE.exec(line);
  if (quote)
    return {
      kind: "quote",
      markerFrom: quote[1].length,
      markerTo: quote[0].length,
    };
  const escaped = ESCAPED_MARK.exec(line) ?? ESCAPED_ORDERED.exec(line);
  if (escaped) return { kind: "escaped", slash: escaped[1].length };
  return { kind: "paragraph" };
}

/** 閉じのある ``` の組だけをコードブロックにする。閉じていない ``` は文のまま。 */
export function parsePrdLines(lines: readonly string[]): PrdLine[] {
  const result: PrdLine[] = [];
  let index = 0;
  while (index < lines.length) {
    const open = FENCE.exec(lines[index]);
    if (open) {
      const mark = open[1];
      const close = lines.findIndex(
        (line, at) =>
          at > index &&
          new RegExp(
            `^ {0,3}${mark[0] === "`" ? "`" : "~"}{${mark.length},}[ \\t]*$`,
          ).test(line),
      );
      if (close !== -1) {
        result.push({ kind: "fence" });
        for (let at = index + 1; at < close; at += 1)
          result.push({ kind: "code" });
        result.push({ kind: "fence" });
        index = close + 1;
        continue;
      }
    }
    const head = parsePrdTableRow(lines[index]);
    if (
      head &&
      index + 1 < lines.length &&
      isPrdTableRule(lines[index + 1], head.cells.length)
    ) {
      result.push({ kind: "table", role: "head", ...head });
      const rule = parsePrdTableRow(lines[index + 1]) ?? head;
      result.push({ kind: "table", role: "rule", ...rule });
      index += 2;
      for (
        let row = parsePrdTableRow(lines[index] ?? "");
        row && index < lines.length;
        row = parsePrdTableRow(lines[index] ?? "")
      ) {
        result.push({ kind: "table", role: "row", ...row });
        index += 1;
      }
      continue;
    }
    result.push(parsePrdLine(lines[index]));
    index += 1;
  }
  return result;
}

/** 太字の ** の組。open は開きの ** の位置、close は閉じの ** の位置。 */
export type PrdBoldSpan = { open: number; close: number };

const BOLD = /(?<!\\)\*\*(?=[^\s*])(.+?)(?<=[^\s\\])\*\*/g;

/** 行の中の **太字** を見つける。\* で打ち消した所は数えない。 */
export function findPrdBoldSpans(line: string): PrdBoldSpan[] {
  const spans: PrdBoldSpan[] = [];
  for (const match of line.matchAll(BOLD))
    spans.push({ open: match.index, close: match.index + match[0].length - 2 });
  return spans;
}

/** 打った直後の行の、カーソルより前の文が閉じの ** で終わるなら、閉じの ** の位置を返す。 */
export function matchPrdBoldClose(before: string): number | null {
  if (!before.endsWith("**")) return null;
  const close = before.length - 2;
  return findPrdBoldSpans(before).some((span) => span.close === close)
    ? close
    : null;
}

/**
 * 記号を打ち終えたときの変え方。
 * mark は文はそのままで見た目だけ変わる（escape は、すぐ取り消すときに \ を入れる位置）。
 * rewrite は Markdown として読める形に文を直す（from〜to を insert に替え、カーソルは cursor へ）。
 */
export type PrdTypedMarkup =
  | { type: "mark"; kind: PrdMarkedLine["kind"]; escape: number }
  | {
      type: "rewrite";
      from: number;
      to: number;
      insert: string;
      cursor: number;
    };

/**
 * 行頭で記号を打ち終えたかを見る。before は行の先頭からカーソルまでの文。
 * lineEnd は行の長さ（カーソルの後ろに文が続くか）、previousLine は 1 つ上の行。
 */
export function matchPrdTypedMarkup(
  before: string,
  context: { lineEnd?: number; previousLine?: string } = {},
): PrdTypedMarkup | null {
  const lineEnd = context.lineEnd ?? before.length;
  // 「[] 」と、箇条書きの中の「[] 」は ToDo にする。Mac の日本語入力の「[]」キーは「「」」になる。
  const box = /^( *)(?:\[ ?\]|［[ 　]?］|「[ 　]?」)[ 　]$/.exec(before);
  if (box)
    return {
      type: "rewrite",
      from: box[1].length,
      to: before.length,
      insert: "- [ ] ",
      cursor: box[1].length + 6,
    };
  const listBox =
    /^( *[-*+] )(?:\[\][ 　]|\[ \]　|［[ 　]?］[ 　]|「[ 　]?」[ 　])$/.exec(
      before,
    );
  if (listBox)
    return {
      type: "rewrite",
      from: listBox[1].length,
      to: before.length,
      insert: "[ ] ",
      cursor: listBox[1].length + 4,
    };
  // 日本語入力のまま打った記号（全角の ＃・ー・＞・１． や全角の空白）は、Markdown の形に直す。
  const wide = matchWideMarker(before);
  if (wide) return wide;
  if (lineEnd === before.length) {
    if (before === "```")
      return { type: "rewrite", from: 3, to: 3, insert: "\n\n```", cursor: 4 };
    if (before === "---") {
      // 文のすぐ下の --- は Markdown では見出しの下線になるので、空行を挟む。
      return context.previousLine?.trim()
        ? { type: "rewrite", from: 0, to: 3, insert: "\n---\n", cursor: 5 }
        : { type: "rewrite", from: 3, to: 3, insert: "\n", cursor: 4 };
    }
  }
  const todo = /^( *)[-*+] \[[ xX]\] $/.exec(before);
  if (todo) return { type: "mark", kind: "todo", escape: todo[1].length };
  const heading = /^( *)#{1,6} $/.exec(before);
  if (heading)
    return { type: "mark", kind: "heading", escape: heading[1].length };
  const bullet = /^( *)[-*+] $/.exec(before);
  if (bullet) return { type: "mark", kind: "bullet", escape: bullet[1].length };
  const ordered = /^( *\d{1,9})[.)] $/.exec(before);
  if (ordered)
    return { type: "mark", kind: "ordered", escape: ordered[1].length };
  const quote = /^( *)> $/.exec(before);
  if (quote) return { type: "mark", kind: "quote", escape: quote[1].length };
  return null;
}

const WIDE_MARKER =
  /^( *)([#＃]{1,6}|[-*+ー−－‐・＊＋]|[0-9０-９]{1,9}[.．)）]|[>＞]|[-*+] \[[ xX]\])[ 　]$/;
const WIDE_DIGITS = /[０-９]/g;

/** 全角の記号・空白で打った行頭の記号を、Markdown の半角の記号に直す。半角だけなら直さない。 */
function matchWideMarker(before: string): PrdTypedMarkup | null {
  const match = WIDE_MARKER.exec(before);
  if (!match) return null;
  const [, indent, marker] = match;
  let ascii: string;
  if (/^[#＃]+$/.test(marker)) ascii = "#".repeat(marker.length);
  else if (/^[-*+ー−－‐・＊＋]$/.test(marker))
    ascii = /^[*+]$/.test(marker) ? marker : "-";
  else if (/^[>＞]$/.test(marker)) ascii = ">";
  else if (/^[-*+] \[/.test(marker)) ascii = marker;
  else
    ascii = marker
      .replace(WIDE_DIGITS, (digit) =>
        String.fromCharCode(digit.charCodeAt(0) - 0xfee0),
      )
      .replace("．", ".")
      .replace("）", ")");
  const insert = `${ascii} `;
  if (`${marker} ` === insert && !before.endsWith("　")) return null;
  // 記号が半角のままなら、空白だけを直す（ほかの人の打った文字に触れる所を小さくする）。
  if (marker === ascii)
    return {
      type: "rewrite",
      from: before.length - 1,
      to: before.length,
      insert: " ",
      cursor: before.length,
    };
  return {
    type: "rewrite",
    from: indent.length,
    to: before.length,
    insert,
    cursor: indent.length + insert.length,
  };
}

/**
 * 改行したときに、次の行も同じリストで始めるか。offset はカーソルの位置。
 * 記号だけの項目で改行したら、記号を消してリストから抜ける（clear の範囲を消す）。
 */
export function continuePrdMarkup(
  line: string,
  offset: number,
): { insert: string } | { clear: { from: number; to: number } } | null {
  const parsed = parsePrdLine(line);
  if (
    parsed.kind !== "bullet" &&
    parsed.kind !== "todo" &&
    parsed.kind !== "ordered" &&
    parsed.kind !== "quote"
  )
    return null;
  if (offset < parsed.markerTo) return null;
  if (line.slice(parsed.markerTo).trim() === "" && offset === line.length)
    return { clear: { from: parsed.markerFrom, to: parsed.markerTo } };
  const indent = line.slice(0, parsed.markerFrom);
  const bullet = line[parsed.markerFrom];
  switch (parsed.kind) {
    case "bullet":
      return { insert: `\n${indent}${bullet} ` };
    case "todo":
      return { insert: `\n${indent}${bullet} [ ] ` };
    case "quote":
      return { insert: `\n${indent}> ` };
    case "ordered": {
      const [, number, delimiter] =
        /^(\d+)([.)])/.exec(line.slice(parsed.markerFrom)) ?? [];
      return { insert: `\n${indent}${Number(number) + 1}${delimiter} ` };
    }
  }
}

/** 「/」で呼べる書式。 */
export const PRD_SLASH_FORMAT_IDS = [
  "heading-1",
  "heading-2",
  "heading-3",
  "bullet",
  "numbered",
  "todo",
  "quote",
  "code",
  "divider",
  "table",
] as const;
/** 「/」で呼べる、このルームで決めたことと自分の AI。 */
export const PRD_SLASH_ROOM_IDS = [
  "issue",
  "question",
  "idea",
  "ask-ai",
] as const;

export type PrdSlashFormatId = (typeof PRD_SLASH_FORMAT_IDS)[number];
export type PrdSlashRoomId = (typeof PRD_SLASH_ROOM_IDS)[number];
export type PrdSlashItemId = PrdSlashFormatId | PrdSlashRoomId;

export type PrdSlashItem = {
  id: PrdSlashItemId;
  label: string;
  /** 絞り込みに使う読み・英語の名前。 */
  keywords: readonly string[];
};

export function isPrdSlashFormatId(id: PrdSlashItemId): id is PrdSlashFormatId {
  return (PRD_SLASH_FORMAT_IDS as readonly string[]).includes(id);
}

/** 絞り込みのために、全角・大文字・カタカナをそろえる。 */
function normalize(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (char) =>
      String.fromCharCode(char.charCodeAt(0) - 0x60),
    );
}

/** 「/」の後に打った文で項目を絞る。名前か読みの一部に含まれれば残す。 */
export function filterPrdSlashItems<T extends PrdSlashItem>(
  items: readonly T[],
  query: string,
): T[] {
  const needle = normalize(query.trim());
  if (needle === "") return [...items];
  return items.filter(
    (item) =>
      normalize(item.label).includes(needle) ||
      item.keywords.some((keyword) => normalize(keyword).includes(needle)),
  );
}

const MARKERS: Record<
  Exclude<PrdSlashFormatId, "code" | "divider" | "table">,
  string
> = {
  "heading-1": "# ",
  "heading-2": "## ",
  "heading-3": "### ",
  bullet: "- ",
  numbered: "1. ",
  todo: "- [ ] ",
  quote: "> ",
};

/** 1 行の中の変更。位置は変える前の行で数える。 */
export type PrdLineChange = { from: number; to: number; insert: string };

/**
 * 「/」で選んだ書式を、その行に当てる。打った「/…」（slash）は消す。
 * cursor は変えた後の文での、行の先頭からの位置。ほかの人の打った文字を消さないよう、変える所は最小にする。
 */
export function applyPrdSlashFormat(
  line: string,
  slash: { from: number; to: number },
  id: PrdSlashFormatId,
  previousLine = "",
  /** 次の行。文書の終わりなら null。 */
  nextLine: string | null = null,
): { changes: PrdLineChange[]; cursor: number } {
  const removeSlash: PrdLineChange = {
    from: slash.from,
    to: slash.to,
    insert: "",
  };
  const base = line.slice(0, slash.from) + line.slice(slash.to);
  if (id === "code")
    return {
      changes: [
        { from: 0, to: 0, insert: "```\n" },
        removeSlash,
        { from: line.length, to: line.length, insert: "\n```" },
      ],
      cursor: 4 + slash.from,
    };
  if (id === "table") {
    // 文のある行では、その次の行から置く（GFM の表は文の段落を区切れる）。
    // 下には空の行を置く：文書の終わりでも表から出られ、GFM で直下の文が表の行に入らない。
    const before = base.trim() ? "\n" : "";
    const after = nextLine === "" ? "" : "\n";
    return {
      changes: [
        removeSlash,
        {
          from: line.length,
          to: line.length,
          insert: `${before}${PRD_TABLE_TEMPLATE}${after}`,
        },
      ],
      cursor: base.length + before.length + 2,
    };
  }
  if (id === "divider") {
    const prefix = base.trim() ? "\n\n" : previousLine.trim() ? "\n" : "";
    const insert = `${prefix}---\n`;
    return {
      changes: [removeSlash, { from: line.length, to: line.length, insert }],
      cursor: base.length + insert.length,
    };
  }
  const parsed = parsePrdLine(line);
  const from = "markerTo" in parsed ? parsed.markerFrom : 0;
  const to = "markerTo" in parsed ? parsed.markerTo : 0;
  const marker = MARKERS[id];
  return {
    changes: [{ from, to, insert: marker }, removeSlash],
    cursor: slash.from - (to - from) + marker.length,
  };
}

/** 項目ごとの絞り込みの読み（かな・ローマ字）・英語の名前。画面の名前（翻訳）に加えて使う。英字のまま「/kadai」と打てる。 */
export const PRD_SLASH_KEYWORDS: Record<PrdSlashItemId, readonly string[]> = {
  "heading-1": ["h1", "heading", "midashi", "みだし", "たいとる"],
  "heading-2": ["h2", "heading", "midashi", "みだし"],
  "heading-3": ["h3", "heading", "midashi", "みだし"],
  bullet: ["list", "bullet", "ul", "kajougaki", "かじょうがき", "りすと"],
  numbered: ["number", "ordered", "ol", "bangou", "ばんごう", "りすと"],
  todo: [
    "todo",
    "task",
    "check",
    "yarukoto",
    "とぅーどぅー",
    "やること",
    "たすく",
  ],
  quote: ["quote", "inyou", "いんよう"],
  code: ["code", "ko-do", "こーど"],
  divider: ["divider", "hr", "rule", "kugiri", "くぎりせん", "せん"],
  table: ["table", "teburu", "te-buru", "てーぶる", "hyou", "ひょう"],
  issue: ["issue", "problem", "kadai", "かだい"],
  question: ["question", "hmw", "toi", "とい"],
  idea: ["idea", "aidea", "あいであ", "あん"],
  "ask-ai": ["ai", "claude", "mcp", "えーあい", "たのむ"],
};
