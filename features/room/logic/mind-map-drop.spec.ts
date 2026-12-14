import { describe, expect, it } from "vitest";
import { mindMapDropIntent, mindMapLinkTarget } from "./mind-map-drop";
import { MIND_MAP_GAP_Y } from "./mind-map-layout";

const box = (id: string, x: number, y: number, width = 200, height = 100) => ({
  id,
  x,
  y,
  width,
  height,
});
const branch = (parentId: string, childId: string) => ({ parentId, childId });

// root の右に a・b・c が並び、a の右に a1 がある。
const slots = new Map([
  ["a", { x: 272, y: -116 }],
  ["b", { x: 272, y: 0 }],
  ["c", { x: 272, y: 116 }],
  ["a1", { x: 544, y: -116 }],
]);
const branches = [
  branch("root", "a"),
  branch("root", "b"),
  branch("root", "c"),
  branch("a", "a1"),
];
const shown = (held: { id: string; x: number; y: number }) =>
  [
    box("root", 0, 0),
    box("a", 272, -116),
    box("b", 272, 0),
    box("c", 272, 116),
    box("a1", 544, -116),
    box("other", 900, 600),
  ].map((note) => (note.id === held.id ? { ...note, ...held } : note));

describe("マインドマップで掴んだ付箋を離す先", () => {
  describe("根の左右", () => {
    // root の右に a・b、左に l がある。
    const sideSlots = new Map([
      ["a", { x: 272, y: -58 }],
      ["b", { x: 272, y: 58 }],
      ["l", { x: -272, y: 0 }],
    ]);
    const sideBranches = [
      branch("root", "a"),
      branch("root", "b"),
      branch("root", "l"),
    ];
    const sideBoxes = (held: { id: string; x: number; y: number }) =>
      [
        box("root", 0, 0),
        box("a", 272, -58),
        box("b", 272, 58),
        box("l", -272, 0),
      ].map((note) => (note.id === held.id ? { ...note, ...held } : note));

    it("根の右の枝を根の左へ運ぶと、左の並びへの並べ替えになり、向きを左にする", () => {
      expect(
        mindMapDropIntent({
          boxes: sideBoxes({ id: "a", x: -300, y: 60 }),
          slots: sideSlots,
          branches: sideBranches,
          left: new Set(["l"]),
          draggedId: "a",
        }),
      ).toEqual({
        kind: "reorder",
        parentId: "root",
        childId: "a",
        beforeChildId: null,
        side: "left",
        line: {
          x: -272,
          y: 100 + MIND_MAP_GAP_Y / 2,
          width: 200,
        },
      });
    });

    it("左の枝を根の右へ運ぶと、右の兄弟のあいだに入り、向きを右にする", () => {
      expect(
        mindMapDropIntent({
          boxes: sideBoxes({ id: "l", x: 280, y: 20 }),
          slots: sideSlots,
          branches: sideBranches,
          left: new Set(["l"]),
          draggedId: "l",
        }),
      ).toMatchObject({
        kind: "reorder",
        parentId: "root",
        childId: "l",
        beforeChildId: "b",
        side: "right",
      });
    });

    it("左の並びの中で動かす並べ替えは、右の兄弟を目印にしない", () => {
      expect(
        mindMapDropIntent({
          boxes: sideBoxes({ id: "l", x: -280, y: 40 }),
          slots: sideSlots,
          branches: sideBranches,
          left: new Set(["l"]),
          draggedId: "l",
        }),
      ).toBeNull();
    });
  });

  it("列の中で上下に動かすと、兄弟のあいだへの並べ替えになり、入る所に線を出す", () => {
    const intent = mindMapDropIntent({
      boxes: shown({ id: "c", x: 290, y: -160 }),
      slots,
      branches,
      draggedId: "c",
    });
    expect(intent).toEqual({
      kind: "reorder",
      parentId: "root",
      childId: "c",
      beforeChildId: "a",
      line: { x: 272, y: -116 - MIND_MAP_GAP_Y / 2, width: 200 },
    });
    expect(
      mindMapDropIntent({
        boxes: shown({ id: "a", x: 272, y: 200 }),
        slots,
        branches,
        draggedId: "a",
      }),
    ).toMatchObject({
      kind: "reorder",
      beforeChildId: null,
      line: { y: 116 + 100 + MIND_MAP_GAP_Y / 2 },
    });
  });

  it("同じ深さでも、兄弟の並びから上下に離れた所は並べ替えにしない（別の枝の付箋に寄せればつなぎ直し）", () => {
    expect(
      mindMapDropIntent({
        boxes: shown({ id: "c", x: 272, y: 500 }),
        slots,
        branches,
        draggedId: "c",
      }),
    ).toBeNull();
    expect(
      mindMapDropIntent({
        boxes: [...shown({ id: "c", x: 272, y: 590 }), box("far", 272, 600)],
        slots,
        branches,
        draggedId: "c",
      }),
    ).toMatchObject({ kind: "connect", parentId: "far" });
  });

  it("今と同じ所に戻るだけなら、何もしない", () => {
    expect(
      mindMapDropIntent({
        boxes: shown({ id: "b", x: 280, y: 20 }),
        slots,
        branches,
        draggedId: "b",
      }),
    ).toBeNull();
  });

  it("列から 50px より外へ出して別の付箋に寄せると、その付箋へのつなぎ直しになる", () => {
    expect(
      mindMapDropIntent({
        boxes: shown({ id: "c", x: 880, y: 620 }),
        slots,
        branches,
        draggedId: "c",
      }),
    ).toEqual({
      kind: "connect",
      parentId: "other",
      childId: "c",
      from: { x: 1100, y: 650 },
      to: { x: 880, y: 670 },
    });
  });

  it("何もない所や、自分の子孫・今の親の上では、つながず元に戻す", () => {
    for (const held of [
      { id: "c", x: 700, y: 400 },
      { id: "a", x: 560, y: -100 },
      { id: "c", x: 20, y: 10 },
    ])
      expect(
        mindMapDropIntent({
          boxes: shown(held),
          slots,
          branches,
          draggedId: held.id,
        }),
      ).toBeNull();
  });

  it("枝のない付箋（根）を別の付箋に寄せると、その付箋の子になる", () => {
    expect(
      mindMapDropIntent({
        boxes: shown({ id: "other", x: 560, y: -90 }),
        slots,
        branches,
        draggedId: "other",
      }),
    ).toMatchObject({ kind: "connect", parentId: "a1", childId: "other" });
  });

  it("子孫を持つ根を、自分の子孫に寄せてもつながない", () => {
    expect(
      mindMapDropIntent({
        boxes: shown({ id: "root", x: 290, y: 10 }),
        slots,
        branches,
        draggedId: "root",
      }),
    ).toBeNull();
  });
});

describe("＋から引いた線でつなぐ先", () => {
  const boxes = shown({ id: "none", x: 0, y: 0 });
  it("指した付箋をつなぐ先にする（近いほう）", () => {
    expect(
      mindMapLinkTarget({
        boxes,
        branches,
        sourceId: "b",
        point: { x: 1000, y: 650 },
      }),
    ).toBe("other");
  });

  it("自分・自分の先祖（輪になる）・もうつながっている子、何もない所は選ばない", () => {
    for (const [sourceId, point] of [
      ["a", { x: 372, y: -66 }],
      ["a1", { x: 100, y: 50 }],
      ["a1", { x: 372, y: -66 }],
      ["a", { x: 644, y: -66 }],
      ["b", { x: 700, y: 400 }],
    ] as const)
      expect(
        mindMapLinkTarget({ boxes, branches, sourceId, point }),
      ).toBeNull();
  });
});
