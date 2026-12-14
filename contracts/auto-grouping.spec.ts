import { describe, expect, it } from "vitest";
import {
  AUTO_GROUPING_MIN_NOTES,
  canOfferAutoGrouping,
  gatherFreeBoardGroup,
  layoutAutoGroups,
} from "./auto-grouping";
import { getNoteHeight, NOTE_WIDTH } from "./board";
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

// 枠（付箋の外に 16px）とその名札（上に約 32px）が入る範囲。
function frameOf(placed: { x: number; y: number }[]) {
  const left = Math.min(...placed.map((p) => p.x)) - 16;
  const top = Math.min(...placed.map((p) => p.y)) - 16 - 32;
  const right = Math.max(...placed.map((p) => p.x + NOTE_WIDTH)) + 16;
  const bottom =
    Math.max(...placed.map((p) => p.y + getNoteHeight("x", 14))) + 16;
  return { left, top, right, bottom };
}
const intersects = (
  a: ReturnType<typeof frameOf>,
  b: ReturnType<typeof frameOf>,
) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe("layoutAutoGroups - フリーボードの並べ方", () => {
  const notes = [
    note("a", 0, 0),
    note("b", 900, 40),
    note("c", 300, 700),
    note("d", 2000, 10),
    note("e", 50, 1500),
    note("f", 1200, 1200),
  ];
  const groups = [{ name: "まとめ", noteIds: ["a", "b", "c", "d", "e"] }];

  it("格子にきっちりそろえず少しずらすが、グループは 1 つのまとまりのまま", () => {
    const placed = layoutAutoGroups(notes, groups, [], { scatter: true });
    const moved = notes.map((n) => ({ ...n, ...placed.get(n.id) }));
    expect(calculateClusters(moved.filter((n) => n.id !== "f"))).toHaveLength(
      1,
    );
    // 1 行目の 3 枚（a・b・c）の上端がそろわない。
    const firstRow = ["a", "b", "c"].map((id) => placed.get(id)?.y);
    expect(new Set(firstRow).size).toBeGreaterThan(1);
  });

  it("押し直しても同じ位置になる（ずれは付箋ごとに決まる）", () => {
    expect([...layoutAutoGroups(notes, groups, [], { scatter: true })]).toEqual(
      [...layoutAutoGroups(notes, groups, [], { scatter: true })],
    );
  });
});

describe("gatherFreeBoardGroup - フリーボードで選んだ付箋を寄せる", () => {
  const selected = [
    note("a", 0, 0),
    note("b", 1400, 100),
    note("c", 700, 1000),
  ];

  it("離れた付箋を、元の付箋の重心のあたりの 1 つの小さいまとまりに寄せる", () => {
    const placed = gatherFreeBoardGroup(selected, []);
    const moved = selected.map((n) => ({ ...n, ...placed.get(n.id) }));
    expect(calculateClusters(moved)).toHaveLength(1);
    const frame = frameOf(moved);
    expect(frame.right - frame.left).toBeLessThan(NOTE_WIDTH * 3 + 200);
    const center = (items: { x: number; y: number }[]) => ({
      x: items.reduce((sum, p) => sum + p.x, 0) / items.length,
      y: items.reduce((sum, p) => sum + p.y, 0) / items.length,
    });
    const before = center(selected);
    const after = center(moved);
    expect(Math.abs(after.x - before.x)).toBeLessThan(200);
    expect(Math.abs(after.y - before.y)).toBeLessThan(200);
  });

  it("格子にきっちりそろえず、少しずらして並べる", () => {
    const placed = gatherFreeBoardGroup(selected, []);
    const ys = [...placed.values()].map((p) => p.y);
    expect(new Set(ys).size).toBeGreaterThan(1);
  });

  it("重心のあたりにほかの付箋（ほかのグループ）があれば、枠が重ならない近くへ寄せる", () => {
    const others = [
      note("x", 650, 300),
      note("y", 900, 300),
      note("z", 650, 500),
      note("w", 900, 500),
    ];
    const placed = gatherFreeBoardGroup(selected, others);
    const moved = selected.map((n) => ({ ...n, ...placed.get(n.id) }));
    expect(calculateClusters(moved)).toHaveLength(1);
    const frame = frameOf(moved);
    expect(intersects(frame, frameOf(others))).toBe(false);
  });

  it("同じ入力なら同じ位置になる", () => {
    expect([...gatherFreeBoardGroup(selected, [])]).toEqual([
      ...gatherFreeBoardGroup(selected, []),
    ]);
  });

  it("盤面の端を越える位置には置かない", () => {
    const far = [note("x", 999_900, 999_900), note("y", 999_950, 999_950)];
    for (const p of gatherFreeBoardGroup(far, []).values()) {
      expect(p.x + NOTE_WIDTH).toBeLessThanOrEqual(1_000_000);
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
