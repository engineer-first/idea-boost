// 企画書に入れる文は、画面ごとに 1 行で、人が直した言葉をそのまま使う。
import { describe, expect, it } from "vitest";
import { touchPagesFixture } from "@/contracts/touch-screen.fixture";
import { touchPrdText } from "./touch-prd-text";

describe("touchPrdText", () => {
  it("画面の順に、部品の言葉を並べ、空の部品は書かない", () => {
    const pages = touchPagesFixture();
    const heading = pages[0]?.parts[0];
    if (heading?.kind === "heading") heading.text = "今日の\n気分は？";
    const text = touchPrdText(pages, {
      heading: "触れる画面案 #3",
      choice: (items) => `選ぶ（${items}）`,
      field: (label) => `入力（${label}）`,
      list: (items) => `一覧（${items}）`,
      action: (label) => `［${label}］`,
      picked: "選んだもの",
      separator: "・",
    });
    const lines = text.split("\n");
    expect(lines).toHaveLength(1 + pages.length);
    expect(lines[0]).toBe("### 触れる画面案 #3");
    expect(lines[1]).toBe(
      "1. **気分** / 今日の 気分は？ / 選ぶ（がっつり・軽め・あたたかい物） / 入力（一緒に行く人数） / ［近くの 3 軒を見る］",
    );
  });
});
