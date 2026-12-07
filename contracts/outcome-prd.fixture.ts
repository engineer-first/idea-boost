import { PRD_SECTION_KEYS, type PrdResponse } from "./outcome-prd";

/** まだ一度も書いていない PRD の下書き。 */
export function emptyPrdResponseFixture(): PrdResponse {
  return {
    expiresAt: Date.UTC(2027, 5, 1),
    source: {
      issue: "空きコマに一緒に勉強する仲間が見つからない",
      question: "どうすれば、空きコマに気軽に学び合う仲間と出会えるだろう？",
      idea: "空きコマ勉強マッチ：科目・空き時間の募集にワンタップで参加",
    },
    sections: PRD_SECTION_KEYS.map((key) => ({
      key,
      body: "",
      revision: 0,
      updatedAt: null,
      author: null,
    })),
  };
}
/** 課題を人が、解決策を AI が書いた下書き。 */
export function prdResponseFixture(): PrdResponse {
  const empty = emptyPrdResponseFixture();
  return {
    ...empty,
    sections: empty.sections.map((section) =>
      section.key === "problem"
        ? {
            ...section,
            body: "空きコマに一人で過ごす 1 年生が多く、学び合う相手が見つからない。",
            revision: 1,
            updatedAt: Date.UTC(2026, 11, 7),
            author: "person",
          }
        : section.key === "solution"
          ? {
              ...section,
              body: "科目と空き時間で募集を出し、ワンタップで参加できる。",
              revision: 1,
              updatedAt: Date.UTC(2026, 11, 7),
              author: "ai",
            }
          : section,
    ),
  };
}
