import { describe, expect, it } from "vitest";
import { applyPrdSlashFormat, parsePrdLines } from "./prd-markdown";
import {
  escapePrdTableInput,
  PRD_TABLE_TEMPLATE,
  parsePrdTableRow,
  prdTableColumnInsert,
  prdTableRow,
  prdTextWidth,
} from "./prd-table";

describe("parsePrdTableRow", () => {
  it("| の位置と、各セルの文の範囲（前後の空白 1 つを除く）を返す", () => {
    expect(parsePrdTableRow("| a | bc |")).toEqual({
      pipes: [0, 4, 9],
      cells: [
        { from: 2, to: 3 },
        { from: 6, to: 8 },
      ],
    });
  });

  it("空のセルは、2 つの空白の間にカーソルを置く", () => {
    expect(parsePrdTableRow("|  |  |")).toEqual({
      pipes: [0, 3, 6],
      cells: [
        { from: 2, to: 2 },
        { from: 5, to: 5 },
      ],
    });
  });

  it("\\| はセルの区切りにしない", () => {
    expect(parsePrdTableRow("| a \\| b |")).toEqual({
      pipes: [0, 9],
      cells: [{ from: 2, to: 8 }],
    });
  });

  it("最後の | が無い行は、行の終わりまでを最後のセルにする", () => {
    expect(parsePrdTableRow("| a | b")).toEqual({
      pipes: [0, 4],
      cells: [
        { from: 2, to: 3 },
        { from: 6, to: 7 },
      ],
    });
  });

  it.each(["a | b", "| a", "ただの文", "    | a |"])(
    "「%s」は表の行にしない",
    (line) => {
      expect(parsePrdTableRow(line)).toBeNull();
    },
  );
});

describe("parsePrdLines の表", () => {
  it("見出しの行と、同じ列の数の --- の行が続けば表にし、続く | の行を表の行にする", () => {
    const lines = parsePrdLines([
      "| 機能 | 誰 |",
      "| --- | :-: |",
      "| 聞く | 学生 |",
      "| 作る | 先生 |",
      "",
      "| 文 |",
    ]);
    expect(
      lines.map((line) => ("role" in line ? line.role : line.kind)),
    ).toEqual(["head", "rule", "row", "row", "paragraph", "paragraph"]);
    expect(lines[0]).toMatchObject({
      kind: "table",
      cells: [
        { from: 2, to: 4 },
        { from: 7, to: 8 },
      ],
    });
  });

  it("--- の行の列の数が見出しと違えば、表にしない", () => {
    expect(
      parsePrdLines(["| a | b |", "| --- |"]).map((line) => line.kind),
    ).toEqual(["paragraph", "paragraph"]);
  });

  it("コードブロックの中の表は、表にしない", () => {
    expect(
      parsePrdLines(["```", "| a |", "| --- |", "```"]).map(
        (line) => line.kind,
      ),
    ).toEqual(["fence", "code", "code", "fence"]);
  });
});

describe("prdTableColumnInsert", () => {
  it("最後の | の前に空のセルを 1 つ足す（行の終わりは、ほかの人が次の行を足す位置と重なるので使わない）", () => {
    expect(prdTableColumnInsert("| a | b |", "row")).toEqual({
      at: 8,
      insert: "|  ",
    });
    expect(prdTableColumnInsert("| --- | --- |  ", "rule")).toEqual({
      at: 12,
      insert: "| --- ",
    });
  });

  it("最後の | が無い行は、閉じてから足す", () => {
    expect(prdTableColumnInsert("| a | b", "head")).toEqual({
      at: 7,
      insert: " |  |",
    });
  });
});

describe("prdTableRow", () => {
  it("列の数だけ空のセルを並べる", () => {
    expect(prdTableRow(3)).toBe("|  |  |  |");
  });
});

describe("escapePrdTableInput", () => {
  it("セルに打った・貼った | は \\| に、改行は空白にして、列と行を崩さない", () => {
    expect(escapePrdTableInput("a|b")).toBe("a\\|b");
    expect(escapePrdTableInput("a\\|b")).toBe("a\\|b");
    expect(escapePrdTableInput("一行目\n二行目\r\n三")).toBe(
      "一行目 二行目 三",
    );
  });
});

describe("prdTextWidth", () => {
  it("全角は 1 文字 1em、半角はそれより狭く数える", () => {
    expect(prdTextWidth("課題")).toBe(2);
    expect(prdTextWidth("ab")).toBeLessThan(2);
    expect(prdTextWidth("ab")).toBeGreaterThan(0);
  });
});

describe("applyPrdSlashFormat の表", () => {
  it("文書の終わりの空の行では、打った「/…」を消して 3 列の表と、表から出られる空の行を置き、見出しの 1 つ目のセルにカーソルを置く", () => {
    expect(PRD_TABLE_TEMPLATE).toBe(
      "|  |  |  |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |",
    );
    expect(applyPrdSlashFormat("/表", { from: 0, to: 2 }, "table")).toEqual({
      changes: [
        { from: 0, to: 2, insert: "" },
        { from: 2, to: 2, insert: `${PRD_TABLE_TEMPLATE}\n` },
      ],
      cursor: 2,
    });
  });

  it("下が空の行なら、空の行は足さない", () => {
    expect(
      applyPrdSlashFormat("/表", { from: 0, to: 2 }, "table", "", ""),
    ).toEqual({
      changes: [
        { from: 0, to: 2, insert: "" },
        { from: 2, to: 2, insert: PRD_TABLE_TEMPLATE },
      ],
      cursor: 2,
    });
  });

  it("文のある行では次の行から置き、下に文があれば空の行を挟む（GFM では表の直下の文が表の行になるため）", () => {
    expect(
      applyPrdSlashFormat("機能/表", { from: 2, to: 4 }, "table", "", "次の文"),
    ).toEqual({
      changes: [
        { from: 2, to: 4, insert: "" },
        { from: 4, to: 4, insert: `\n${PRD_TABLE_TEMPLATE}\n` },
      ],
      cursor: 5,
    });
  });
});
