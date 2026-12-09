import { describe, expect, it } from "vitest";
import {
  applyPrdSlashFormat,
  continuePrdMarkup,
  filterPrdSlashItems,
  findPrdBoldSpans,
  matchPrdBoldClose,
  matchPrdTypedMarkup,
  PRD_SLASH_KEYWORDS,
  PRD_SLASH_ROOM_IDS,
  type PrdSlashItem,
  parsePrdLines,
} from "./prd-markdown";

describe("parsePrdLines", () => {
  it("見出し・箇条書き・番号・ToDo・引用・区切り線を、記号の終わり（本文の始まり）と一緒に見分ける", () => {
    expect(
      parsePrdLines([
        "# 目的",
        "### 細目",
        "- 学生",
        "* 先生",
        "2. 二つ目",
        "- [ ] 聞く",
        "- [x] 作る",
        "> 引用",
        "---",
        "ただの文",
      ]),
    ).toEqual([
      { kind: "heading", level: 1, markerFrom: 0, markerTo: 2 },
      { kind: "heading", level: 3, markerFrom: 0, markerTo: 4 },
      { kind: "bullet", markerFrom: 0, markerTo: 2 },
      { kind: "bullet", markerFrom: 0, markerTo: 2 },
      { kind: "ordered", markerFrom: 0, markerTo: 3 },
      { kind: "todo", markerFrom: 0, markerTo: 6, checked: false, box: 2 },
      { kind: "todo", markerFrom: 0, markerTo: 6, checked: true, box: 2 },
      { kind: "quote", markerFrom: 0, markerTo: 2 },
      { kind: "rule" },
      { kind: "paragraph" },
    ]);
  });

  it("4 段以上の見出しは 3 段目の見た目にし、字下げした箇条書きは字下げの後ろから記号を数える", () => {
    expect(parsePrdLines(["#### 小見出し", "  - 入れ子"])).toEqual([
      { kind: "heading", level: 3, markerFrom: 0, markerTo: 5 },
      { kind: "bullet", markerFrom: 2, markerTo: 4 },
    ]);
  });

  it("閉じたコードブロックの中は、記号があってもコードとして扱う。閉じていない ``` は文のまま", () => {
    expect(
      parsePrdLines(["```", "# not heading", "```", "```", "- a"]),
    ).toEqual([
      { kind: "fence" },
      { kind: "code" },
      { kind: "fence" },
      { kind: "paragraph" },
      { kind: "bullet", markerFrom: 0, markerTo: 2 },
    ]);
  });

  it("行頭の \\ で打ち消した記号は、文として扱い \\ の位置を返す", () => {
    expect(
      parsePrdLines(["\\- そのまま", "\\# そのまま", "1\\. そのまま"]),
    ).toEqual([
      { kind: "escaped", slash: 0 },
      { kind: "escaped", slash: 0 },
      { kind: "escaped", slash: 1 },
    ]);
  });

  it("「#」だけ・「-」だけで空白の無い行は文のまま", () => {
    expect(parsePrdLines(["#", "-", "#タグ"])).toEqual([
      { kind: "paragraph" },
      { kind: "paragraph" },
      { kind: "paragraph" },
    ]);
  });
});

describe("findPrdBoldSpans", () => {
  it("** で囲んだ所を開きと閉じの位置で返し、\\* で打ち消した所と中身の無い所は返さない", () => {
    expect(findPrdBoldSpans("これは**太字**と**もう一つ**")).toEqual([
      { open: 3, close: 7 },
      { open: 10, close: 16 },
    ]);
    expect(findPrdBoldSpans("**** と **太字\\**")).toEqual([]);
  });
});

describe("matchPrdTypedMarkup", () => {
  it.each([
    ["# ", { kind: "heading", escape: 0 }],
    ["## ", { kind: "heading", escape: 0 }],
    ["- ", { kind: "bullet", escape: 0 }],
    ["1. ", { kind: "ordered", escape: 1 }],
    ["> ", { kind: "quote", escape: 0 }],
    ["- [ ] ", { kind: "todo", escape: 0 }],
  ])(
    "「%s」を打ち終えたら、見た目だけ変え、打ち消す位置を返す",
    (before, expected) => {
      expect(matchPrdTypedMarkup(before)).toEqual({
        type: "mark",
        ...expected,
      });
    },
  );

  it("全角の空白で打った記号は、Markdown として読める半角の空白に直す", () => {
    expect(matchPrdTypedMarkup("-　")).toEqual({
      type: "rewrite",
      from: 1,
      to: 2,
      insert: " ",
      cursor: 2,
    });
  });

  it.each([
    ["＃　", "# "],
    ["＃＃ ", "## "],
    ["＃＃＃　", "### "],
    ["ー　", "- "],
    ["− ", "- "],
    ["－　", "- "],
    ["・　", "- "],
    ["＞　", "> "],
    ["１．　", "1. "],
    ["1．　", "1. "],
    ["［］　", "- [ ] "],
    ["［ ］ ", "- [ ] "],
    ["「」　", "- [ ] "],
  ])(
    "日本語入力のまま打った「%s」は、Markdown の「%s」に直す",
    (before, insert) => {
      expect(matchPrdTypedMarkup(before)).toEqual({
        type: "rewrite",
        from: 0,
        to: before.length,
        insert,
        cursor: insert.length,
      });
    },
  );

  it("箇条書きの中で日本語入力のまま打った「［］　」も ToDo に直す", () => {
    expect(matchPrdTypedMarkup("- ［］　")).toEqual({
      type: "rewrite",
      from: 2,
      to: 5,
      insert: "[ ] ",
      cursor: 6,
    });
  });

  it("文の途中の全角の記号と、行頭の「ー」だけ（空白なし）は変えない", () => {
    expect(matchPrdTypedMarkup("ーー")).toBeNull();
    expect(matchPrdTypedMarkup("学生ー　")).toBeNull();
    expect(matchPrdTypedMarkup("＃")).toBeNull();
  });

  it("「[] 」は ToDo の「- [ ] 」に、箇条書きの中の「[] 」も ToDo に直す", () => {
    expect(matchPrdTypedMarkup("[] ")).toEqual({
      type: "rewrite",
      from: 0,
      to: 3,
      insert: "- [ ] ",
      cursor: 6,
    });
    expect(matchPrdTypedMarkup("- [] ")).toEqual({
      type: "rewrite",
      from: 2,
      to: 5,
      insert: "[ ] ",
      cursor: 6,
    });
  });

  it("行が「```」だけになったら閉じの ``` を足して中へ、「---」だけになったら次の行へ移す", () => {
    expect(matchPrdTypedMarkup("```", { lineEnd: 3 })).toEqual({
      type: "rewrite",
      from: 3,
      to: 3,
      insert: "\n\n```",
      cursor: 4,
    });
    expect(matchPrdTypedMarkup("---", { lineEnd: 3 })).toEqual({
      type: "rewrite",
      from: 3,
      to: 3,
      insert: "\n",
      cursor: 4,
    });
  });

  it("前の行に文があるときの「---」は、見出しと読まれないよう空行を挟む", () => {
    expect(
      matchPrdTypedMarkup("---", { lineEnd: 3, previousLine: "前の文" }),
    ).toEqual({
      type: "rewrite",
      from: 0,
      to: 3,
      insert: "\n---\n",
      cursor: 5,
    });
  });

  it("後ろに文が続く「```」「---」と、文の途中の記号は変えない", () => {
    expect(matchPrdTypedMarkup("```", { lineEnd: 5 })).toBeNull();
    expect(matchPrdTypedMarkup("ここは - ")).toBeNull();
    expect(matchPrdTypedMarkup("#タグ ")).toBeNull();
  });
});

describe("matchPrdBoldClose", () => {
  it("閉じの ** を打ち終えたら、打ち消すときに \\ を入れる位置（閉じの前）を返す", () => {
    expect(matchPrdBoldClose("前に**太字**")).toBe(6);
    expect(matchPrdBoldClose("前に**太字*")).toBeNull();
    expect(matchPrdBoldClose("**")).toBeNull();
  });
});

describe("continuePrdMarkup", () => {
  it("箇条書き・ToDo・番号・引用で改行すると、次の行も同じ形で始める", () => {
    expect(continuePrdMarkup("- 学生", 4)).toEqual({ insert: "\n- " });
    expect(continuePrdMarkup("- [x] 作る", 8)).toEqual({ insert: "\n- [ ] " });
    expect(continuePrdMarkup("9. 九つ目", 6)).toEqual({ insert: "\n10. " });
    expect(continuePrdMarkup("> 引用", 4)).toEqual({ insert: "\n> " });
  });

  it("記号だけの項目で改行すると、記号を消してリストから抜ける", () => {
    expect(continuePrdMarkup("- ", 2)).toEqual({ clear: { from: 0, to: 2 } });
    expect(continuePrdMarkup("- [ ] ", 6)).toEqual({
      clear: { from: 0, to: 6 },
    });
  });

  it("見出し・文・記号の中で改行するときは何もしない", () => {
    expect(continuePrdMarkup("# 目的", 4)).toBeNull();
    expect(continuePrdMarkup("ただの文", 2)).toBeNull();
    expect(continuePrdMarkup("- 学生", 1)).toBeNull();
  });
});

describe("applyPrdSlashFormat", () => {
  it("行の記号を入れ替え、打った「/…」を消し、カーソルは変えた後の行での位置を返す", () => {
    // 「- 学生/みだし」で見出し 2 を選ぶ。
    expect(
      applyPrdSlashFormat("- 学生/みだし", { from: 4, to: 8 }, "heading-2"),
    ).toEqual({
      changes: [
        { from: 0, to: 2, insert: "## " },
        { from: 4, to: 8, insert: "" },
      ],
      cursor: 5,
    });
  });

  it("空の行でコードブロックを選ぶと、開きと閉じの ``` の間へ移る", () => {
    expect(applyPrdSlashFormat("/code", { from: 0, to: 5 }, "code")).toEqual({
      changes: [
        { from: 0, to: 0, insert: "```\n" },
        { from: 0, to: 5, insert: "" },
        { from: 5, to: 5, insert: "\n```" },
      ],
      cursor: 4,
    });
  });

  it("区切り線は、前の行に文があれば空行を挟んで、その行の下に足す", () => {
    expect(
      applyPrdSlashFormat("/区切り", { from: 0, to: 4 }, "divider", "前の文"),
    ).toEqual({
      changes: [
        { from: 0, to: 4, insert: "" },
        { from: 4, to: 4, insert: "\n---\n" },
      ],
      cursor: 5,
    });
    expect(
      applyPrdSlashFormat("/区切り", { from: 0, to: 4 }, "divider", ""),
    ).toEqual({
      changes: [
        { from: 0, to: 4, insert: "" },
        { from: 4, to: 4, insert: "---\n" },
      ],
      cursor: 4,
    });
  });
});

describe("filterPrdSlashItems", () => {
  const items: PrdSlashItem[] = [
    { id: "heading-1", label: "見出し1", keywords: ["h1", "みだし"] },
    { id: "bullet", label: "箇条書き", keywords: ["list", "かじょうがき"] },
    { id: "issue", label: "決めた課題を入れる", keywords: ["かだい"] },
  ];

  it("空なら全部、名前か読みの一部で絞り、カタカナと大文字は区別しない", () => {
    expect(filterPrdSlashItems(items, "")).toHaveLength(3);
    expect(filterPrdSlashItems(items, "ミダシ").map((item) => item.id)).toEqual(
      ["heading-1"],
    );
    expect(filterPrdSlashItems(items, "H1").map((item) => item.id)).toEqual([
      "heading-1",
    ]);
    expect(filterPrdSlashItems(items, "課題").map((item) => item.id)).toEqual([
      "issue",
    ]);
    expect(filterPrdSlashItems(items, "zzz")).toEqual([]);
  });

  it("英字のままローマ字で打っても、決めた課題を絞れる", () => {
    const all = PRD_SLASH_ROOM_IDS.map((id) => ({
      id,
      label: id,
      keywords: PRD_SLASH_KEYWORDS[id],
    }));
    expect(filterPrdSlashItems(all, "kadai").map((item) => item.id)).toEqual([
      "issue",
    ]);
  });
});
