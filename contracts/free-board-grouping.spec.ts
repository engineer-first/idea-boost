import { describe, expect, it } from "vitest";
import { NOTE_WIDTH } from "./board";
import { regroupFreeBoardDrop } from "./free-board-grouping";

type Spot = { id: string; x: number; y: number };

function note({ id, x, y }: Spot) {
  return { id, x, y, content: "本文", fontSize: 16 };
}

// 付箋 1 枚の幅（200）より広く離して並べる。枠は付箋の外側に 16 の余白を持つ。
const GAP = NOTE_WIDTH + 200;

describe("フリーボードで付箋を落としたときのグループ", () => {
  const groups = [
    { id: "g1", name: "自然", noteIds: ["a", "b"] },
    { id: "g2", name: "食べ物", noteIds: ["c", "d"] },
  ];
  const placed: Spot[] = [
    { id: "a", x: 0, y: 0 },
    { id: "b", x: 0, y: 200 },
    { id: "c", x: GAP, y: 0 },
    { id: "d", x: GAP, y: 200 },
    { id: "e", x: GAP * 3, y: 0 },
  ];

  // 枠は動かす前の位置で決める（掴んだときに見えていた枠へ落とす）。
  function drop(current: typeof groups, ...moved: Spot[]) {
    return regroupFreeBoardDrop(placed.map(note), current, moved.map(note));
  }

  it("グループの枠の中へ落とした無所属の付箋は、そのグループに入る", () => {
    expect(drop(groups, { id: "e", x: GAP + 10, y: 100 })).toEqual([
      groups[0],
      { ...groups[1], noteIds: ["c", "d", "e"] },
    ]);
  });

  it("グループの付箋を枠の外へ出すと抜け、1 枚だけ残ったグループは解ける", () => {
    const three = [
      { id: "g1", name: "自然", noteIds: ["a", "b", "e"] },
      groups[1],
    ];
    expect(drop(three, { id: "e", x: 0, y: 1000 })).toEqual([
      { ...three[0], noteIds: ["a", "b"] },
      groups[1],
    ]);
    expect(drop(groups, { id: "b", x: 0, y: 1000 })).toEqual([groups[1]]);
  });

  it("別のグループの枠へ落とすと、前のグループから抜けて移る", () => {
    const three = [
      { id: "g1", name: "自然", noteIds: ["a", "b", "e"] },
      groups[1],
    ];
    expect(drop(three, { id: "e", x: GAP + 10, y: 100 })).toEqual([
      { ...three[0], noteIds: ["a", "b"] },
      { ...groups[1], noteIds: ["c", "d", "e"] },
    ]);
  });

  it("同じグループの枠の中で動かしても、所属は変わらない", () => {
    expect(drop(groups, { id: "b", x: 0, y: 120 })).toEqual(groups);
  });

  it("グループの付箋を全部まとめて動かしたら、どこへ落としてもグループのまま", () => {
    expect(
      drop(
        groups,
        { id: "a", x: GAP + 10, y: 0 },
        { id: "b", x: GAP + 10, y: 200 },
      ),
    ).toEqual(groups);
  });

  it("グループに入っていない付箋を空いた所で動かしても、何も変わらない", () => {
    expect(drop(groups, { id: "e", x: GAP * 3, y: 500 })).toEqual(groups);
  });

  it("大きな枠の中にある小さなグループの付箋を少し動かしても、外の大きなグループへ移らない", () => {
    const outer = { id: "g1", name: "外", noteIds: ["a", "b"] };
    const inner = { id: "g2", name: "内", noteIds: ["c", "d"] };
    const spread: Spot[] = [
      { id: "a", x: 0, y: 0 },
      { id: "b", x: 1500, y: 1500 },
      { id: "c", x: 500, y: 500 },
      { id: "d", x: 800, y: 500 },
    ];
    expect(
      regroupFreeBoardDrop(
        spread.map(note),
        [outer, inner],
        [note({ id: "c", x: 505, y: 500 })],
      ),
    ).toEqual([outer, inner]);
  });
});
