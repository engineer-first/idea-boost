import type { AppLocale } from "@/contracts/app-locale";
import type { CompletedBoard } from "@/contracts/completed-rooms";
import type { RoomOutcome } from "./outcome-text";

/** まとめマップの段。課題 → 問い → アイデアの順に木を下る。 */
export type OutcomeMapLevel = "issue" | "hmw" | "idea";

/**
 * 決めた物の横に、ほかに出た案。決める場面の盤面の記録から作る。
 * null はその場面の記録が無い（記録の前に完了した部屋など）。案が無い [] とは分ける。
 */
export type OutcomeMapAlternatives = Readonly<
  Record<OutcomeMapLevel, readonly string[] | null>
>;

export type OutcomeMapAlternativesState = {
  status: "idle" | "loading" | "loaded" | "failed";
  data: OutcomeMapAlternatives | null;
  /** ほかに出た案を読む。初めて枝を広げたとき・失敗後にもう一度読むときに呼ぶ。 */
  onLoad: () => void;
};

function labels(locale: AppLocale) {
  return locale === "en"
    ? {
        title: "Summary map",
        decided: {
          issue: "Selected challenge",
          hmw: "Selected question",
          idea: "Selected idea",
        },
        others: {
          issue: "Other challenges",
          hmw: "Other questions",
          idea: "Other ideas",
        },
        separator: ": ",
      }
    : {
        title: "まとめマップ",
        decided: {
          issue: "決定した課題",
          hmw: "決定した問い",
          idea: "採用したアイデア",
        },
        others: {
          issue: "ほかに出た課題",
          hmw: "ほかに出た問い",
          idea: "ほかに出たアイデア",
        },
        separator: "：",
      };
}

/** 箇条書きの 1 行に収める。改行と連続する空白は 1 つの空白にする。 */
function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** 本文が箇条書きや見出しの記号で始まっても、入れ子の形を崩さないよう記号を文字として書く。 */
function markdownText(text: string): string {
  return oneLine(text)
    .replace(/^[-*+#>`~_=]/, "\\$&")
    .replace(/^(\d+)([.)])(?=\s|$)/, "$1\\$2");
}

/**
 * まとめマップを Markdown の入れ子の箇条書きにする。利用者が自分の AI やメモへ持ち出す。
 * ほかに出た案は、それが出た親（課題の下の問い、問いの下のアイデア）の下に置く。
 */
export function formatOutcomeMapMarkdown(
  outcome: RoomOutcome,
  alternatives: OutcomeMapAlternatives | null,
  locale: AppLocale = "ja",
): string {
  const text = labels(locale);
  const levels = (["issue", "hmw", "idea"] as const).filter(
    (level) => level === "idea" || outcome[level] !== null,
  );
  const lines: string[] = [];
  // 深い段から順に、決めた物とほかの案を組み、外側の段で包む。
  levels.forEach((level, depth) => {
    const indent = "  ".repeat(depth);
    lines.push(
      `${indent}- ${text.decided[level]}${text.separator}${oneLine(outcome[level] ?? "")}`,
    );
  });
  // ほかの案は、深い段のものから閉じる順に足す（アイデア → 問い → 課題）。
  for (let depth = levels.length - 1; depth >= 0; depth--) {
    const level = levels[depth];
    const others = alternatives?.[level] ?? [];
    if (others.length === 0) continue;
    const indent = "  ".repeat(depth);
    lines.push(`${indent}- ${text.others[level]}`);
    for (const other of others)
      lines.push(`${indent}  - ${markdownText(other)}`);
  }
  return [`# ${text.title}`, "", ...lines, ""].join("\n");
}

/**
 * 決める場面の盤面から、決めなかった案の本文を上から順に取り出す。
 * 除外した付箋・空の付箋・決めた付箋と同じ本文は入れない。
 */
export function alternativesFromBoard(board: CompletedBoard): string[] {
  const decidedIds = new Set(board.decisions.map((d) => d.noteId));
  const seen = new Set(board.decisions.map((d) => oneLine(d.content)));
  const result: string[] = [];
  const notes = [...board.notes].sort((a, b) => a.y - b.y || a.x - b.x);
  for (const note of notes) {
    if (note.excluded || decidedIds.has(note.id)) continue;
    const content = oneLine(note.content);
    if (content === "" || seen.has(content)) continue;
    seen.add(content);
    result.push(content);
  }
  return result;
}
