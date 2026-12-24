// AI の直しは、頼んだ部品の変わった文だけを変え、待つ間に人が書いた文と、書いている途中の文を残す。
import { describe, expect, it } from "vitest";
import { fromWirePart, type TouchPart } from "../../contracts/touch-screen";
import { touchPagesFixture } from "../../contracts/touch-screen.fixture";
import { applyTouchOps, readTouchText } from "../../contracts/touch-screen-ops";
import { applyAiEdit } from "./touch-ai-edit";

const choice = (options: string[]) =>
  fromWirePart({ id: "c1", component: "Choice", label: "", options });
function base(): TouchPart {
  const part = touchPagesFixture()[0]?.parts.find((item) => item.id === "c1");
  if (!part) throw new Error("c1 がありません");
  return part;
}
const options = (pages: ReturnType<typeof touchPagesFixture>) =>
  pages[0]?.parts.flatMap((part) =>
    part.kind === "choice" ? part.options.map((option) => option.text) : [],
  );

describe("applyAiEdit", () => {
  it("変わった文だけを変えて選択肢を足し、取り消すと元の形に戻る", () => {
    const { pages, undo } = applyAiEdit(
      touchPagesFixture(),
      base(),
      choice(["しっかり", "軽め", "あたたかい物", "辛い物"]),
      [],
      [],
    );
    expect(options(pages)).toEqual([
      "しっかり",
      "軽め",
      "あたたかい物",
      "辛い物",
    ]);
    expect(applyTouchOps(pages, undo)?.pages).toEqual(touchPagesFixture());
  });

  it("待つ間に人が直した文・書いている文は変えず、ほかの文は変える", () => {
    const edited = applyTouchOps(touchPagesFixture(), [
      { op: "set", key: "c1.o1", text: "人が直した" },
    ])?.pages;
    if (!edited) throw new Error("直せません");
    const { pages } = applyAiEdit(
      edited,
      base(),
      choice(["AI1", "AI2", "AI3"]),
      [],
      ["c1.o2"],
    );
    expect(options(pages)).toEqual(["人が直した", "軽め", "AI3"]);
  });

  it("減らした選択肢のうち、人が直した物は残す", () => {
    const edited = applyTouchOps(touchPagesFixture(), [
      { op: "set", key: "c1.o3", text: "人が直した" },
    ])?.pages;
    if (!edited) throw new Error("直せません");
    const next = choice(["がっつり", "軽め"]);
    expect(options(applyAiEdit(edited, base(), next, [], []).pages)).toEqual([
      "がっつり",
      "軽め",
      "人が直した",
    ]);
    expect(
      options(applyAiEdit(touchPagesFixture(), base(), next, [], []).pages),
    ).toEqual(["がっつり", "軽め"]);
  });

  it("途中を消す・先頭に足す答えでも、並び順でなく中身で見分け、関係ない選択肢と人の直しを残す", () => {
    const [first, second, third] = ["がっつり", "軽め", "あたたかい物"];
    const human = applyTouchOps(touchPagesFixture(), [
      { op: "set", key: "c1.o2", text: "人が直した" },
    ])?.pages;
    if (!human) throw new Error("直せません");
    const edited = (
      pages: ReturnType<typeof touchPagesFixture>,
      next: string[],
      writing: string[] = [],
    ) => options(applyAiEdit(pages, base(), choice(next), [], writing).pages);
    expect(edited(human, [second, third])).toEqual(["人が直した", third]);
    expect(edited(touchPagesFixture(), [second, third], ["c1.o2"])).toEqual([
      second,
      third,
    ]);
    expect(edited(human, ["新しい", first, second, third])).toEqual([
      "新しい",
      first,
      "人が直した",
      third,
    ]);
    const { pages, undo } = applyAiEdit(
      touchPagesFixture(),
      base(),
      choice(["新しい", second]),
      [],
      [],
    );
    expect(options(pages)).toEqual(["新しい", second]);
    expect(applyTouchOps(pages, undo)?.pages).toEqual(touchPagesFixture());
  });

  it("数も言葉も変わって対応が分からない所は、人が触っていれば手を付けない。並べ替えでも二重にせず、人が消した物を戻さない", () => {
    const [first, second, third] = ["がっつり", "軽め", "あたたかい物"];
    const change = (op: Parameters<typeof applyTouchOps>[1][number]) => {
      const pages = applyTouchOps(touchPagesFixture(), [op])?.pages;
      if (!pages) throw new Error("直せません");
      return pages;
    };
    const set = (key: string) =>
      change({ op: "set", key: `c1.${key}`, text: "人が直した" });
    const drop = (itemId: string) =>
      change({ op: "remove-item", partId: "c1", itemId });
    const edited = (
      pages: ReturnType<typeof touchPagesFixture>,
      next: string[],
    ) => options(applyAiEdit(pages, base(), choice(next), [], []).pages);
    expect(edited(set("o2"), ["b", "c"])).toEqual([first, "人が直した", third]);
    expect(edited(touchPagesFixture(), ["b", "c"])).toEqual(["b", "c"]);
    expect(edited(set("o1"), [second, first, third])).toEqual([
      "人が直した",
      second,
      third,
    ]);
    expect(edited(drop("o1"), [second, first, third])).toEqual([second, third]);
    expect(edited(touchPagesFixture(), [second, first, third])).toEqual([
      second,
      first,
      third,
    ]);
  });

  it("名前が同じ行は、説明まで揃う方を同じ行とみなす", () => {
    const list = (rows: [string, string][]) =>
      fromWirePart({
        id: "l9",
        component: "List",
        items: rows.map(([title, note]) => ({ title, note })),
      });
    const before = list([
      ["店", "近い"],
      ["店", "安い"],
      ["宿", "静か"],
    ]);
    const pages = applyTouchOps(touchPagesFixture(), [
      { op: "insert", pageId: "s1", index: 0, part: before },
    ])?.pages;
    if (!pages) throw new Error("足せません");
    const next = list([
      ["店", "安い"],
      ["宿", "静か"],
    ]);
    const { pages: after, undo } = applyAiEdit(pages, before, next, [], []);
    const part = after[0]?.parts[0];
    expect(part?.kind === "list" && part.rows.map((row) => row.note)).toEqual([
      "安い",
      "静か",
    ]);
    expect(undo).toHaveLength(1);
  });

  it("足した部品は頼んだ部品のすぐ下に新しい id で入り、行き先の無い goTo は次の画面にする", () => {
    const add = [
      fromWirePart({ id: "h1", component: "Body", text: "迷ったら軽めで" }),
      fromWirePart({
        id: "x",
        component: "Action",
        label: "進む",
        goTo: "nai",
      }),
    ];
    const { pages, undo } = applyAiEdit(
      touchPagesFixture(),
      base(),
      null,
      add,
      [],
    );
    const parts = pages[0]?.parts ?? [];
    const at = parts.findIndex((part) => part.id === "c1");
    expect(parts[at + 1]).toMatchObject({
      kind: "body",
      text: "迷ったら軽めで",
    });
    expect(parts[at + 1]?.id).not.toBe("h1");
    expect(parts[at + 2]).toMatchObject({ kind: "action", goTo: null });
    expect(readTouchText(pages, "h1")).toBe("今日の気分は？");
    expect(applyTouchOps(pages, undo)?.pages).toEqual(touchPagesFixture());
  });

  it("頼んだ部品が消えていたら何も足さず、種類を変えた答えは文を変えない", () => {
    const gone = applyTouchOps(touchPagesFixture(), [
      { op: "remove", partId: "c1" },
    ])?.pages;
    if (!gone) throw new Error("消せません");
    const body = fromWirePart({ id: "c1", component: "Body", text: "別物" });
    expect(
      applyAiEdit(gone, base(), choice(["a", "b"]), [body], []).undo,
    ).toEqual([]);
    expect(applyAiEdit(touchPagesFixture(), base(), body, [], []).undo).toEqual(
      [],
    );
  });
});
