import { describe, expect, it } from "vitest";
import { GRAPH_ROOT_ID } from "@/contracts/outcome-graph";
import {
  emptyGraphResponseFixture,
  graphResponseFixture,
  GRAPH_FIXTURE_IDS as ids,
  MOCKUP_FIXTURE_IDS,
  mockupGraphResponseFixture,
} from "@/contracts/outcome-graph.fixture";
import {
  canContinueFrom,
  GRAPH_CARD_HEIGHT,
  GRAPH_CARD_WIDTH,
  pathOf,
  placeChild,
} from "./outcome-graph-layout";

describe("AI に渡す経路", () => {
  it("選んだカードと、根までの祖先をすべて含み、ほかの枝は含まない", () => {
    const { cards } = graphResponseFixture();
    expect(pathOf(cards, [ids.mvpOne])).toEqual(
      new Set([GRAPH_ROOT_ID, ids.pain, ids.mvpOne]),
    );
    expect(pathOf(cards, [ids.merge])).toEqual(
      new Set([
        GRAPH_ROOT_ID,
        ids.pain,
        ids.mvpOne,
        ids.mvpThree,
        ids.mockup,
        ids.merge,
      ]),
    );
    expect(pathOf(cards, [])).toEqual(new Set());
  });
});

describe("続きを書けるカード", () => {
  it("根・文脈・回答の入った指示からは書け、回答待ちの指示からは書けない", () => {
    const { cards } = graphResponseFixture();
    const byId = new Map(cards.map((card) => [card.id, card]));
    expect(canContinueFrom(GRAPH_ROOT_ID, byId)).toBe(true);
    expect(canContinueFrom(ids.mockup, byId)).toBe(true);
    expect(canContinueFrom(ids.pain, byId)).toBe(true);
    expect(canContinueFrom(ids.merge, byId)).toBe(false);
    expect(canContinueFrom("unknown", byId)).toBe(false);
  });
  it("取り込んだモックアップの画面（回答を持たない文脈）の先にも書ける", () => {
    const { cards } = mockupGraphResponseFixture();
    const byId = new Map(cards.map((card) => [card.id, card]));
    expect(canContinueFrom(MOCKUP_FIXTURE_IDS.home, byId)).toBe(true);
  });
});

describe("新しいカードを置く位置", () => {
  it("根の右に置き、すでに子がいれば重ならないよう下へずらす", () => {
    const empty = emptyGraphResponseFixture();
    const first = placeChild(empty.cards, [GRAPH_ROOT_ID]);
    expect(first.x).toBeGreaterThanOrEqual(GRAPH_CARD_WIDTH);
    const second = placeChild(
      [
        {
          ...graphResponseFixture().cards[0],
          id: ids.pain,
          parents: [GRAPH_ROOT_ID],
          x: first.x,
          y: first.y,
        },
      ],
      [GRAPH_ROOT_ID],
    );
    expect(second.x).toBe(first.x);
    expect(Math.abs(second.y - first.y)).toBeGreaterThanOrEqual(
      GRAPH_CARD_HEIGHT,
    );
  });

  it("合流は、いちばん右の親よりさらに右に置き、どのカードとも重ねない", () => {
    const { cards } = graphResponseFixture();
    const place = placeChild(cards, [ids.mvpOne, ids.mockup]);
    expect(place.x).toBeGreaterThan(720);
    for (const card of cards)
      expect(
        Math.abs(card.x - place.x) >= GRAPH_CARD_WIDTH ||
          Math.abs(card.y - place.y) >= GRAPH_CARD_HEIGHT,
      ).toBe(true);
  });
});
