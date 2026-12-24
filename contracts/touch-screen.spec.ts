import { describe, expect, it } from "vitest";
import {
  parseTouchScreen,
  TOUCH_SCREEN_GUIDE,
  TOUCH_SCREEN_JSON_MAX,
  type TouchPage,
  toTouchWire,
} from "./touch-screen";
import {
  applyTouchOp,
  applyTouchOps,
  readTouchText,
  type TouchOp,
  TouchOpSchema,
  TouchScreenStatesSchema,
  touchOpBlocked,
  touchTextKeys,
} from "./touch-screen-ops";

const set = (key: string, text: string): TouchOp => ({
  op: "set",
  key,
  text,
});
const wire = () => ({
  components: [
    { id: "root", component: "Flow", children: ["s1", "s2"] },
    {
      id: "s1",
      component: "Screen",
      title: "気分",
      children: ["h1", "c1", "f1", "a1"],
    },
    { id: "h1", component: "Heading", text: "今日の気分は？" },
    { id: "c1", component: "Choice", options: ["がっつり", "軽め"] },
    { id: "f1", component: "Field", label: "人数", placeholder: "3 人" },
    { id: "a1", component: "Action", label: "店を見る", goTo: "s2" },
    { id: "s2", component: "Screen", title: "店", children: ["l1", "p1"] },
    {
      id: "l1",
      component: "List",
      items: [{ title: "店 A", note: "近い" }, { title: "店 B" }],
    },
    { id: "p1", component: "Picked", label: "気分", of: "c1" },
  ] as Record<string, unknown>[],
});
function pagesOf(value: unknown = wire()): TouchPage[] {
  const result = parseTouchScreen(value);
  if (!result.ok) throw new Error(result.issues.join("\n"));
  return result.pages;
}

describe("AI が書いた画面の検査", () => {
  it("平たい部品の一覧を画面ごとに並べ、JSON の文字列でも同じように読む", () => {
    const pages = pagesOf();
    expect(pages.map((page) => page.title)).toEqual(["気分", "店"]);
    expect(pages[0]?.parts.map((part) => part.kind)).toEqual([
      "heading",
      "choice",
      "field",
      "action",
    ]);
    expect(pagesOf(JSON.stringify(wire()))).toEqual(pages);
  });

  it("今の画面を AI に渡す形へ戻すと、もう一度同じ画面に読める", () => {
    const pages = pagesOf();
    const again = pagesOf(toTouchWire(pages));
    expect(again.map((page) => page.parts.length)).toEqual([4, 2]);
    expect(again[1]?.parts[1]).toEqual(pages[1]?.parts[1]);
  });

  it("AI に渡す書き方の例は、そのまま検査に通る", () => {
    const example = TOUCH_SCREEN_GUIDE.slice(
      TOUCH_SCREEN_GUIDE.indexOf("例：") + 2,
    );
    expect(parseTouchScreen(example).ok).toBe(true);
  });

  const edit = (change: (list: Record<string, unknown>[]) => void) => () => {
    const value = wire();
    change(value.components);
    return value;
  };
  it.each<[string, () => unknown]>([
    ["途中で切れた JSON", () => JSON.stringify(wire()).slice(0, 200)],
    ["空", () => null],
    ["大きすぎる JSON の文字列", () => "x".repeat(TOUCH_SCREEN_JSON_MAX + 1)],
    [
      "大きすぎるオブジェクト",
      () => ({ ...wire(), extra: "x".repeat(TOUCH_SCREEN_JSON_MAX) }),
    ],
    [
      "知らない部品",
      edit((list) => {
        list[2] = { id: "h1", component: "Html", html: "<script></script>" };
      }),
    ],
    [
      "重なった id",
      edit((list) => {
        list[4] = { ...list[4], id: "h1" };
      }),
    ],
    [
      "root が無い",
      edit((list) => {
        list.shift();
      }),
    ],
    [
      "無い部品を指す",
      edit((list) => {
        list[1] = { ...list[1], children: ["h1", "zzz", "a1"] };
      }),
    ],
    [
      "同じ部品を 2 か所で使う",
      edit((list) => {
        list[6] = { ...list[6], children: ["l1", "h1"] };
      }),
    ],
    [
      "次へ進めない画面",
      edit((list) => {
        list[1] = { ...list[1], children: ["h1", "c1"] };
      }),
    ],
    [
      "長すぎる文",
      edit((list) => {
        list[2] = { ...list[2], text: "あ".repeat(201) };
      }),
    ],
  ])("受けない: %s", (_name, value) => {
    const result = parseTouchScreen(value());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues.length).toBeGreaterThan(0);
  });

  it("決めた項目のほかに付いた項目は読まずに捨てる", () => {
    const value = wire();
    value.components[2] = {
      ...value.components[2],
      url: "https://example.test",
      onClick: "alert(1)",
    };
    expect(JSON.stringify(pagesOf(value))).not.toMatch(/example|alert/);
  });
});

describe("触れる画面案を直す操作", () => {
  it.each<[string, TouchOp]>([
    ["見出し", set("h1", "いまの気分")],
    ["タブの名前", set("s1.title", "選ぶ")],
    ["選択肢", set("c1.o2", "さっぱり")],
    ["入力欄の薄い字", set("f1.placeholder", "4 人")],
    ["ボタン", set("a1.label", "次へ")],
    ["行の名前", set("l1.r1.title", "店 C")],
    ["行の説明", set("l1.r2.note", "安い")],
    ["消す", { op: "remove", partId: "c1" }],
    ["並べ替え", { op: "move", partId: "a1", index: 0 }],
    [
      "選択肢を足す",
      { op: "add-item", partId: "c1", index: 1, item: { id: "n1", text: "" } },
    ],
    ["行を消す", { op: "remove-item", partId: "l1", itemId: "r1" }],
    [
      "部品を足す",
      {
        op: "insert",
        pageId: "s2",
        index: 0,
        part: { id: "h9", kind: "heading", text: "店を選ぶ" },
      },
    ],
  ])("%s は当たり、取り消すと元の形に戻る", (_name, op) => {
    const before = pagesOf();
    const result = applyTouchOps(before, [op]);
    expect(result).not.toBeNull();
    expect(result?.pages).not.toEqual(before);
    if (op.op === "set")
      expect(readTouchText(result?.pages ?? [], op.key)).toBe(op.text);
    expect(
      applyTouchOps(result?.pages ?? [], result?.undo ?? [])?.pages,
    ).toEqual(before);
  });

  it.each<[string, TouchOp]>([
    ["無い部品の文", set("zzz", "a")],
    ["部品に無い文", set("h1.label", "a")],
    [
      "短い言葉の上限を超える",
      { op: "set", key: "a1.label", text: "あ".repeat(61) },
    ],
    ["無い部品を消す", { op: "remove", partId: "zzz" }],
    ["無い部品を動かす", { op: "move", partId: "zzz", index: 0 }],
    [
      "id の重なる部品を足す",
      {
        op: "insert",
        pageId: "s1",
        index: 0,
        part: { id: "s2", kind: "body", text: "" },
      },
    ],
    [
      "選択肢の id が文の鍵と重なる",
      {
        op: "add-item",
        partId: "c1",
        index: 0,
        item: { id: "label", text: "" },
      },
    ],
    [
      "選択に行を足す",
      {
        op: "add-item",
        partId: "c1",
        index: 0,
        item: { id: "n1", title: "", note: "" },
      },
    ],
  ])("当てない: %s", (_name, op) => {
    expect(applyTouchOp(pagesOf(), op)).toBeNull();
  });

  it("元に戻す操作は、その後にほかの人が直した文を消さない", () => {
    const mine = applyTouchOp(pagesOf(), set("h1", "A"));
    const theirs = applyTouchOp(mine?.pages ?? [], {
      op: "set",
      key: "h1",
      text: "B",
    });
    expect(applyTouchOp(theirs?.pages ?? [], mine?.undo as TouchOp)).toBeNull();
  });

  it("選択肢の最後の 1 つは消せず、上限より多くは足せない", () => {
    let pages = pagesOf();
    pages =
      applyTouchOp(pages, { op: "remove-item", partId: "c1", itemId: "o1" })
        ?.pages ?? [];
    expect(
      applyTouchOp(pages, { op: "remove-item", partId: "c1", itemId: "o2" }),
    ).toBeNull();
    const add = (index: number): TouchOp => ({
      op: "add-item",
      partId: "c1",
      index: 0,
      item: { id: `n${index}`, text: "x" },
    });
    expect(applyTouchOps(pages, [1, 2, 3, 4, 5].map(add))).not.toBeNull();
    expect(applyTouchOps(pages, [1, 2, 3, 4, 5, 6].map(add))).toBeNull();
  });

  it("まとめて送った操作は、1 つでも当てられなければどれも当てない", () => {
    expect(
      applyTouchOps(pagesOf(), [
        set("h1", "A"),
        { op: "remove", partId: "zzz" },
      ]),
    ).toBeNull();
  });

  it("ほかの人が書いている文の書き換えと、その文を含む部品の削除だけを止める", () => {
    const blocked = (op: TouchOp) => touchOpBlocked(op, ["c1.o1"]);
    expect(blocked({ op: "remove", partId: "c1" })).toBe(true);
    expect(blocked({ op: "remove-item", partId: "c1", itemId: "o1" })).toBe(
      true,
    );
    expect(blocked(set("c1.o1", ""))).toBe(true);
    expect(blocked(set("c1.o2", ""))).toBe(false);
    expect(blocked({ op: "remove-item", partId: "c1", itemId: "o2" })).toBe(
      false,
    );
    expect(blocked({ op: "move", partId: "c1", index: 0 })).toBe(false);
  });

  it("部品の文の鍵は、どれもその部品の文を指す", () => {
    const pages = pagesOf();
    for (const key of pages.flatMap((page) =>
      page.parts.flatMap(touchTextKeys),
    ))
      expect(readTouchText(pages, key)).not.toBeNull();
  });

  it("読めない画面案は、ほかの画面案を巻き込まずに落とす", () => {
    const good = {
      cardId: "61111111-1111-4111-8111-111111111111",
      revision: 0,
      pages: pagesOf(),
    };
    const unknown = {
      ...good,
      pages: [{ id: "s1", title: "", parts: [{ id: "x", kind: "video" }] }],
    };
    expect(TouchScreenStatesSchema.parse([unknown, good])).toEqual([good]);
  });

  it("操作の形に無い項目は受けない", () => {
    expect(
      TouchOpSchema.safeParse({ op: "remove", partId: "c1", userId: "x" })
        .success,
    ).toBe(false);
  });
});
