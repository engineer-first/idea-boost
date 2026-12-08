import { describe, expect, it } from "vitest";
import { completedBoardFixture } from "@/contracts/completed-rooms.fixture";
import { alternativesFromBoard, formatOutcomeMapMarkdown } from "./outcome-map";

describe("formatOutcomeMapMarkdown", () => {
  it("決めた課題 → 問い → アイデアを入れ子の箇条書きにし、ほかに出た案をそれぞれの親の下に置く", () => {
    expect(
      formatOutcomeMapMarkdown(
        { issue: "課題A", hmw: "問いB", idea: "案C" },
        { issue: ["課題2"], hmw: ["問い2", "問い3"], idea: ["案2"] },
        "ja",
      ),
    ).toBe(
      [
        "# まとめマップ",
        "",
        "- 決定した課題：課題A",
        "  - 決定した問い：問いB",
        "    - 採用したアイデア：案C",
        "    - ほかに出たアイデア",
        "      - 案2",
        "  - ほかに出た問い",
        "    - 問い2",
        "    - 問い3",
        "- ほかに出た課題",
        "  - 課題2",
        "",
      ].join("\n"),
    );
  });

  it("ほかの案を読んでいないときは、決めた 3 つだけを書き、本文の改行は空白にする", () => {
    expect(
      formatOutcomeMapMarkdown(
        { issue: "課題\nA", hmw: "問いB", idea: "案C" },
        null,
        "ja",
      ),
    ).toBe(
      [
        "# まとめマップ",
        "",
        "- 決定した課題：課題 A",
        "  - 決定した問い：問いB",
        "    - 採用したアイデア：案C",
        "",
      ].join("\n"),
    );
  });

  it("本文が箇条書きや見出しの記号で始まっても、記号を文字として書き、入れ子を崩さない", () => {
    expect(
      formatOutcomeMapMarkdown(
        { issue: null, hmw: null, idea: "# 案" },
        {
          issue: [],
          hmw: [],
          idea: [
            "- 価格が高い",
            "1. 価格",
            "## 見出し",
            "---",
            "```js",
            "12 個",
          ],
        },
        "ja",
      ),
    ).toBe(
      [
        "# まとめマップ",
        "",
        "- 採用したアイデア：# 案",
        "- ほかに出たアイデア",
        "  - \\- 価格が高い",
        "  - 1\\. 価格",
        "  - \\## 見出し",
        "  - \\---",
        "  - \\```js",
        "  - 12 個",
        "",
      ].join("\n"),
    );
  });

  it("課題・問いを決めていない部屋（フリーボード）は、採用したアイデアから始める", () => {
    expect(
      formatOutcomeMapMarkdown(
        { issue: null, hmw: null, idea: "案C" },
        { issue: [], hmw: [], idea: ["案2"] },
        "en",
      ),
    ).toBe(
      [
        "# Summary map",
        "",
        "- Selected idea: 案C",
        "- Other ideas",
        "  - 案2",
        "",
      ].join("\n"),
    );
  });
});

describe("alternativesFromBoard", () => {
  it("決めた付箋と除外した付箋を除き、上から順に本文を返し、同じ本文は 1 つにする", () => {
    const board = completedBoardFixture({
      notes: [
        { ...note("decided", "決めた"), y: 0 },
        { ...note("low", "下の付箋"), y: 300 },
        { ...note("high", "上の付箋"), y: 100 },
        { ...note("same", " 上の付箋 "), y: 200 },
        { ...note("excluded", "除外"), y: 50, excluded: true },
        { ...note("empty", "  "), y: 60 },
      ],
      decisions: [{ phase: 1, noteId: "decided", content: "決めた" }],
    });
    expect(alternativesFromBoard(board)).toEqual(["上の付箋", "下の付箋"]);
  });
});

function note(id: string, content: string) {
  return {
    id,
    content,
    x: 0,
    y: 0,
    color: "yellow" as const,
    fontSize: 16,
    stackOrder: 0,
    excluded: false,
  };
}
