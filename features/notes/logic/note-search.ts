// 盤面の付箋を、手元の端末の中だけで言葉で探す。ひらがな・カタカナ、全角・半角、大文字・小文字の
// 違いと、間の空白・ハイフンは区別しない。

// 見た目の 1 文字ごとに読む。半角カナの濁点（ﾊﾞ → バ）や、結合した絵文字の途中で切らない。
const graphemes = new Intl.Segmenter("ja", { granularity: "grapheme" });
// 絵文字・漢字の字形だけを変える印。
const VARIATION_SELECTORS = /[\ufe00-\ufe0f\u{e0100}-\u{e01ef}]/gu;
const IGNORED = /[\s\-\u2010-\u2013\u30fb]/g;
const KATAKANA = /[\u30a1-\u30f6]/g;
const KATAKANA_TO_HIRAGANA = 0x60;

function fold(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\u03c2/g, "\u03c3")
    .replace(VARIATION_SELECTORS, "")
    .replace(KATAKANA, (character) =>
      String.fromCharCode(character.charCodeAt(0) - KATAKANA_TO_HIRAGANA),
    )
    .replace(IGNORED, "");
}

type FoldedText = { folded: string; origins: SearchRange[] };

// 1 文字ずつ読み替えるのは重く、盤面を描き直すたびに全部の付箋を探すので、本文ごとに控える。
const foldedTexts = new Map<string, FoldedText>();

function foldText(text: string): FoldedText {
  const known = foldedTexts.get(text);
  if (known) return known;
  let folded = "";
  const origins: SearchRange[] = [];
  for (const { segment, index } of graphemes.segment(text)) {
    const origin = { start: index, end: index + segment.length };
    const piece = fold(segment);
    folded += piece;
    for (let i = 0; i < piece.length; i += 1) origins.push(origin);
  }
  if (foldedTexts.size >= 2_000) foldedTexts.clear();
  foldedTexts.set(text, { folded, origins });
  return { folded, origins };
}

/** 打った言葉を、探す言葉へ分ける。空白で区切ると、すべての言葉が入った付箋に絞る。 */
export function searchTermsOf(query: string): string[] {
  return [...new Set(query.split(/\s+/).map(fold).filter(Boolean))];
}

export type SearchRange = { start: number; end: number };

/**
 * 言葉が当たった所を、元の文字での範囲（重なりはまとめて前から順）で返す。
 * どれか 1 つでも入っていなければ null。
 */
export function searchRanges(
  text: string,
  terms: readonly string[],
): SearchRange[] | null {
  if (terms.length === 0) return null;
  const { folded, origins } = foldText(text);
  const ranges: SearchRange[] = [];
  for (const term of terms) {
    let at = folded.indexOf(term);
    if (at < 0) return null;
    for (; at >= 0; at = folded.indexOf(term, at + term.length))
      ranges.push({
        start: origins[at].start,
        end: origins[at + term.length - 1].end,
      });
  }
  ranges.sort((left, right) => left.start - right.start);
  return ranges.reduce<SearchRange[]>((merged, range) => {
    const last = merged.at(-1);
    if (last && range.start <= last.end)
      last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
    return merged;
  }, []);
}
