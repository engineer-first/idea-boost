import { describe, expect, it } from "vitest";
import {
  GRAPH_CONTEXT_ITEMS_MAX,
  GRAPH_CONTEXT_TEXT_MAX,
  GRAPH_PARENTS_MAX,
} from "@/contracts/outcome-graph";
import {
  askAnchors,
  askContext,
  askParents,
  boardPickKind,
  placeAskCard,
  visibleAskChips,
} from "./board-ask";
import { GRAPH_CARD_HEIGHT, GRAPH_CARD_WIDTH } from "./outcome-graph-layout";

describe("選んだ物から頼む", () => {
  it("選んだ物の鍵から種類を読み、知らない鍵は null にする", () => {
    expect(boardPickKind("note:a")).toEqual({ kind: "note", id: "a" });
    expect(boardPickKind("image:b")).toEqual({ kind: "image", id: "b" });
    expect(boardPickKind("graph:c")).toEqual({ kind: "graph", id: "c" });
    expect(boardPickKind("prd")).toEqual({ kind: "prd", id: "prd" });
    expect(boardPickKind("outcome:map")).toEqual({
      kind: "outcomeMap",
      id: "outcome:map",
    });
    expect(boardPickKind("outcome:nextSteps")).toEqual({
      kind: "nextSteps",
      id: "outcome:nextSteps",
    });
    expect(boardPickKind("other:x")).toBeNull();
  });

  it("札は決めた数まで並べ、残りは数でまとめる", () => {
    const chips = ["a", "b", "c", "d", "e", "f", "g"];
    expect(visibleAskChips(chips, 4)).toEqual({
      shown: ["a", "b", "c", "d"],
      rest: 3,
    });
    // 1 つだけ余るなら、まとめずに出す。
    expect(visibleAskChips(chips.slice(0, 5), 4)).toEqual({
      shown: ["a", "b", "c", "d", "e"],
      rest: 0,
    });
    expect(visibleAskChips([], 4)).toEqual({ shown: [], rest: 0 });
  });

  it("AI のカードは親の上限までを親にし、入りきらないカードと何も無いときは根から続ける", () => {
    const ids = ["1", "2", "3", "4", "5", "6"];
    expect(askParents(ids)).toEqual({
      parents: ids.slice(0, GRAPH_PARENTS_MAX),
      extra: ids.slice(GRAPH_PARENTS_MAX),
    });
    expect(askParents([])).toEqual({ parents: ["outcome"], extra: [] });
  });

  it("線を出す元には、選んだ物のうち盤面に残る物の鍵だけを、数の上限まで使う", () => {
    expect(
      askAnchors([
        "note:a",
        "graph:g1",
        "image:i-1",
        "prd",
        "outcome:map",
        "decision:2",
        "note:bad id",
      ]),
    ).toEqual(["note:a", "image:i-1", "prd", "outcome:map", "decision:2"]);
    const many = Array.from(
      { length: GRAPH_CONTEXT_ITEMS_MAX + 3 },
      (_, i) => `note:n${i}`,
    );
    expect(askAnchors(many)).toHaveLength(GRAPH_CONTEXT_ITEMS_MAX);
  });

  it("添える文は合計の上限に収まるよう後ろの物から切り、数の上限を超えた物は入れない", () => {
    const many = Array.from(
      { length: GRAPH_CONTEXT_ITEMS_MAX + 3 },
      (_, index) => ({ kind: "note" as const, text: `付箋${index}` }),
    );
    expect(askContext(many)).toHaveLength(GRAPH_CONTEXT_ITEMS_MAX);
    const long = askContext([
      { kind: "note", text: "あ".repeat(GRAPH_CONTEXT_TEXT_MAX - 10) },
      { kind: "nextSteps", text: "い".repeat(100) },
      { kind: "prd", text: "" },
    ]);
    expect(long.reduce((sum, item) => sum + item.text.length, 0)).toBe(
      GRAPH_CONTEXT_TEXT_MAX,
    );
    expect(long.map((item) => item.kind)).toEqual(["note", "nextSteps", "prd"]);
    expect(long[1]?.text.endsWith("…")).toBe(true);
    expect(askContext([])).toEqual([]);
  });

  it("頼んだカードは選んだ物の右に置き、ほかの物と重なれば下へずらす", () => {
    const sources = [
      { x: 0, y: 100, width: 200, height: 160 },
      { x: 300, y: 0, width: 280, height: 200 },
    ];
    expect(placeAskCard(sources, [])).toEqual({ x: 660, y: 0 });
    const blocked = placeAskCard(sources, [
      { x: 700, y: 50, width: GRAPH_CARD_WIDTH, height: GRAPH_CARD_HEIGHT },
    ]);
    expect(blocked.x).toBe(660);
    expect(blocked.y).toBeGreaterThanOrEqual(50 + GRAPH_CARD_HEIGHT);
  });
});
