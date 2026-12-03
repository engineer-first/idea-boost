import { describe, expect, it } from "vitest";
import {
  AUTO_GROUPING_MIN_NOTES,
  canOfferAutoGrouping,
  layoutAutoGroups,
} from "./auto-grouping";
import { calculateClusters, calculateRenderGroups } from "./grouping";
import { buildNote } from "./room-protocol.fixture";

const note = (id: string, x: number, y: number, content = id) =>
  buildNote({ id, x, y, content, visibility: "shared" });

function sortedClusters(ids: string[][]): string[][] {
  return ids.map((c) => [...c].sort()).sort((a, b) => a[0].localeCompare(b[0]));
}

describe("layoutAutoGroups - AI の分け方を盤面の位置へ移す", () => {
  const notes = [
    note("a", 0, 0),
    note("b", 900, 40),
    note("c", 300, 700),
    note("d", 2000, 10),
    note("e", 50, 1500),
    note("f", 1200, 1200),
  ];
  const groups = [
    { name: "移動の不便", noteIds: ["a", "c", "e"] },
    { name: "お金", noteIds: ["b", "d"] },
  ];

  it("同じグループの付箋だけが1つのまとまりになり、どのグループにも入らない付箋は離して置く", () => {
    const placed = layoutAutoGroups(notes, groups);
    const moved = notes.map((n) => ({ ...n, ...placed.get(n.id) }));
    expect(sortedClusters(calculateClusters(moved))).toEqual(
      sortedClusters([["a", "c", "e"], ["b", "d"], ["f"]]),
    );
  });

  it("並べた後の枠には、AI が付けたグループ名がそのまま出る", () => {
    const placed = layoutAutoGroups(notes, groups);
    const moved = notes.map((n) => ({ ...n, ...placed.get(n.id) }));
    const persistent = groups.map((g, i) => ({ id: `g${i}`, ...g }));
    const names = calculateRenderGroups(moved, persistent)
      .map((g) => g.name)
      .sort();
    expect(names).toEqual(["お金", "移動の不便"]);
  });

  it("元の付箋が並んでいた場所の左上から並べる", () => {
    const placed = layoutAutoGroups(notes, groups);
    const xs = [...placed.values()].map((p) => p.x);
    const ys = [...placed.values()].map((p) => p.y);
    expect(Math.min(...xs)).toBe(0);
    expect(Math.min(...ys)).toBe(0);
  });

  it("同じ入力なら同じ位置になる（全員の画面で同じ結果）", () => {
    expect([...layoutAutoGroups(notes, groups)]).toEqual([
      ...layoutAutoGroups(notes, groups),
    ]);
  });

  it("長い付箋が混ざっても、同じグループの付箋は1つのまとまりのまま（7枚・6枚目だけ長文）", () => {
    const ids = ["g1", "g2", "g3", "g4", "g5", "g6", "g7"];
    const seven = ids.map((id, index) =>
      note(id, index * 500, 0, index === 5 ? "長い文".repeat(40) : id),
    );
    const placed = layoutAutoGroups(seven, [{ name: "長文", noteIds: ids }]);
    const moved = seven.map((n) => ({ ...n, ...placed.get(n.id) }));
    expect(calculateClusters(moved)).toHaveLength(1);
  });

  it("盤面の端を越える位置には置かない", () => {
    const far = [note("x", 999_900, 999_900), note("y", 999_950, 999_950)];
    const placed = layoutAutoGroups(far, [{ name: "端", noteIds: ["x", "y"] }]);
    for (const p of placed.values()) {
      expect(p.x).toBeLessThanOrEqual(1_000_000);
      expect(p.y).toBeLessThanOrEqual(1_000_000);
    }
  });
});

describe("canOfferAutoGrouping - ボタンを出すか", () => {
  it(`文のある共有付箋が${AUTO_GROUPING_MIN_NOTES}枚未満なら出さない`, () => {
    expect(
      canOfferAutoGrouping([
        note("a", 0, 0),
        note("b", 0, 0),
        note("c", 0, 0, " "),
      ]),
    ).toBe(false);
    expect(
      canOfferAutoGrouping([note("a", 0, 0), note("b", 0, 0), note("c", 0, 0)]),
    ).toBe(true);
  });

  it("自分だけの付箋は数えない", () => {
    expect(
      canOfferAutoGrouping([
        note("a", 0, 0),
        note("b", 0, 0),
        buildNote({ id: "c", content: "メモ", visibility: "private" }),
      ]),
    ).toBe(false);
  });
});
