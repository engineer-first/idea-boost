import { describe, expect, it } from "vitest";
import { getNoteHeight } from "@/contracts/board";
import { calculateClusters } from "@/contracts/grouping";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { findGroupMovePosition, getGroupMoveTargets } from "./group-move";

// 1-3 のグループは、付箋どうしが近いまとまり（calculateClusters）で決まる。
const groupA = [
  buildNote({ id: "a1", x: 0, y: 0, content: "通知が多すぎる" }),
  buildNote({ id: "a2", x: 220, y: 0, content: "どれが大事か分からない" }),
];
const groupB = [
  buildNote({ id: "b1", x: 1000, y: 0, content: "朝の準備が遅れる" }),
  buildNote({ id: "b2", x: 1220, y: 0, content: "忘れ物をする" }),
];
const lone = buildNote({ id: "lone", x: 500, y: 800, content: "ひとり" });

describe("グループへ移動の行き先", () => {
  it("2 枚以上のまとまりを、盤面の枠と同じ名前で示す（名前が無ければグループ A など）", () => {
    const targets = getGroupMoveTargets(
      "lone",
      [...groupA, ...groupB, lone],
      [{ id: "g-a", name: "通知の悩み", noteIds: ["a1", "a2"] }],
    );
    expect(targets).toEqual([
      {
        id: "a1",
        name: "通知の悩み",
        sample: "通知が多すぎる",
        memberIds: ["a1", "a2"],
      },
      {
        id: "b1",
        name: "グループ A",
        sample: "朝の準備が遅れる",
        memberIds: ["b1", "b2"],
      },
    ]);
  });

  it("今いるグループと、除外した付箋だけのまとまりは行き先にしない", () => {
    const inA = buildNote({
      id: "a3",
      x: 0,
      y: getNoteHeight(groupA[0].content, groupA[0].fontSize) + 20,
    });
    const excluded = [
      buildNote({ id: "x1", x: 3000, y: 0, excluded: true }),
      buildNote({ id: "x2", x: 3220, y: 0, excluded: true }),
    ];
    const targets = getGroupMoveTargets(
      "a3",
      [...groupA, inA, ...groupB, ...excluded],
      [],
    );
    expect(targets.map((target) => target.id)).toEqual(["b1"]);
  });
});

describe("グループへ移動の置き場所", () => {
  it("行き先のまとまりに入り、ほかの付箋に重ならず、ほかのまとまりにはつながらない", () => {
    const notes = [...groupA, ...groupB, lone];
    const position = findGroupMovePosition("lone", notes, ["b1", "b2"]);
    if (!position) throw new Error("置き場所が見つかりません");
    const moved = notes.map((note) =>
      note.id === "lone" ? { ...note, ...position } : note,
    );
    const clusters = calculateClusters(moved);
    expect(clusters).toContainEqual(
      expect.arrayContaining(["b1", "b2", "lone"]),
    );
    expect(clusters.find((cluster) => cluster.includes("a1"))).toEqual([
      "a1",
      "a2",
    ]);
    for (const other of notes.filter((note) => note.id !== "lone"))
      expect(
        position.x < other.x + 200 &&
          other.x < position.x + 200 &&
          Math.abs(position.y - other.y) < 100,
      ).toBe(false);
  });

  it("まとまりの右がほかのまとまりに近いときは、下など空いた側に置く", () => {
    // A の右に少し離れて C があり、A の右に置くと C ともつながってしまう。
    const nearB = [
      buildNote({ id: "c1", x: 700, y: 0 }),
      buildNote({ id: "c2", x: 920, y: 0 }),
    ];
    const notes = [...groupA, ...nearB, lone];
    const position = findGroupMovePosition("lone", notes, ["a1", "a2"]);
    if (!position) throw new Error("置き場所が見つかりません");
    const moved = notes.map((note) =>
      note.id === "lone" ? { ...note, ...position } : note,
    );
    const clusters = calculateClusters(moved);
    const withLone = clusters.find((cluster) => cluster.includes("lone"));
    expect(withLone).toEqual(expect.arrayContaining(["a1", "a2", "lone"]));
    expect(withLone).not.toContain("c1");
  });
});

describe("グループへ移動の名前と置き場所（レビューの指摘）", () => {
  const H = getNoteHeight("", 16);
  it("L 字のまとまりの枠が離れた別のまとまりを囲んでも、所属する付箋で名前を合わせる", () => {
    const x = [
      buildNote({ id: "x1", x: 0, y: 0 }),
      buildNote({ id: "x2", x: 0, y: H + 24 }),
      buildNote({ id: "x3", x: 0, y: 2 * H + 48 }),
      buildNote({ id: "x4", x: 224, y: 2 * H + 48 }),
      buildNote({ id: "x5", x: 448, y: 2 * H + 48 }),
    ];
    const y = [
      buildNote({ id: "y1", x: 300, y: 0 }),
      buildNote({ id: "y2", x: 524, y: 0 }),
    ];
    const targets = getGroupMoveTargets(
      "lone",
      [...x, ...y, lone],
      [{ id: "g-y", name: "Y の悩み", noteIds: ["y1", "y2"] }],
    );
    expect(targets.map((target) => [target.memberIds[0], target.name])).toEqual(
      expect.arrayContaining([
        ["x1", "グループ A"],
        ["y1", "Y の悩み"],
      ]),
    );
  });

  it("4 方向がふさがっていても、行き先の付箋の辺に沿ってずらした空きへ置く", () => {
    // a1 の右・下・左・上のちょうど隣は、ほかの付箋や別のまとまりの近くでふさがっている。
    const target = [
      buildNote({ id: "t1", x: 0, y: 0 }),
      buildNote({ id: "t2", x: 0, y: H + 24 }),
    ];
    const blockers = [
      buildNote({ id: "o1", x: 224 + 200 + 30, y: 0 }),
      buildNote({ id: "o2", x: 224 + 200 + 254, y: 0 }),
    ];
    const notes = [...target, ...blockers, lone];
    const position = findGroupMovePosition("lone", notes, ["t1", "t2"]);
    if (!position) throw new Error("置き場所が見つかりません");
    const moved = notes.map((note) =>
      note.id === "lone" ? { ...note, ...position } : note,
    );
    const withLone = calculateClusters(moved).find((cluster) =>
      cluster.includes("lone"),
    );
    expect(withLone).toEqual(expect.arrayContaining(["t1", "t2", "lone"]));
    expect(withLone).not.toContain("o1");
    const movedHeight = getNoteHeight(lone.content, lone.fontSize);
    for (const other of notes.filter((note) => note.id !== "lone")) {
      const otherHeight = getNoteHeight(other.content, other.fontSize);
      expect(
        position.x < other.x + 200 &&
          other.x < position.x + 200 &&
          position.y < other.y + otherHeight &&
          other.y < position.y + movedHeight,
      ).toBe(false);
    }
  });

  it("除外した付箋にも重ねない（盤面と同じく、まとまりの判定に数える）", () => {
    const target = [
      buildNote({ id: "t1", x: 0, y: 0 }),
      buildNote({ id: "t2", x: 224, y: 0 }),
    ];
    const excluded = buildNote({ id: "ex", x: 448, y: 0, excluded: true });
    const notes = [...target, excluded, lone];
    const position = findGroupMovePosition("lone", notes, ["t1", "t2", "ex"]);
    if (!position) throw new Error("置き場所が見つかりません");
    expect(
      position.x < 448 + 200 && 448 < position.x + 200 && position.y < H,
    ).toBe(false);
  });
});
