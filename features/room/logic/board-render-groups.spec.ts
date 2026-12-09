import { describe, expect, it } from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { getBoardRenderGroups } from "./board-render-groups";

describe("追加執筆でのグループ参照", () => {
  const notes = [
    buildNote({ id: "shared-a", x: 100, y: 100 }),
    buildNote({ id: "shared-b", x: 320, y: 100 }),
  ];
  const groups = [
    {
      id: "shared-group",
      name: "残しておくまとまり",
      noteIds: ["shared-a", "shared-b"],
    },
  ];
  it("個人作業でも既存グループの所属と外枠をそのまま参照する", () => {
    expect(
      getBoardRenderGroups(notes, groups, buildPhaseStep(1), true),
    ).toEqual(getBoardRenderGroups(notes, groups, buildPhaseStep(4)));
    expect(getBoardRenderGroups(notes, groups, buildPhaseStep(1))).toEqual([]);
  });
  it("問い・アイデアの個人作業には課題のグループを持ち込まない", () => {
    for (const phase of [2, 3] as const)
      expect(
        getBoardRenderGroups(notes, groups, buildPhaseStep(1, phase), true),
      ).toEqual([]);
  });
});

describe("分類後のグループ枠", () => {
  const groups = [
    { id: "g1", name: "通学", noteIds: ["a", "b", "c"] },
    { id: "g2", name: "部活", noteIds: ["d"] },
  ];
  it("除外した付箋は枠に入れない", () => {
    const notes = [
      buildNote({ id: "a", x: 100, y: 100 }),
      buildNote({ id: "b", x: 320, y: 100 }),
      buildNote({ id: "c", x: 2000, y: 2000, excluded: true }),
      buildNote({ id: "d", x: 1000, y: 100, excluded: true }),
    ];
    const rendered = getBoardRenderGroups(notes, groups, buildPhaseStep(5));
    expect(rendered).toHaveLength(1);
    expect(rendered[0]).toMatchObject({
      persistentGroupId: "g1",
      name: "通学",
      x: 84,
      y: 84,
    });
    expect(rendered[0].x + rendered[0].width).toBeLessThan(1000);
    expect(rendered[0].y + rendered[0].height).toBeLessThan(1000);
  });
  it("離れて置いた所属付箋には、同じ色・名前の枠を別々に描く", () => {
    const notes = [
      buildNote({ id: "a", x: 100, y: 100 }),
      buildNote({ id: "b", x: 320, y: 100 }),
      buildNote({ id: "c", x: 900, y: 900 }),
      buildNote({ id: "d", x: 1400, y: 100 }),
    ];
    const rendered = getBoardRenderGroups(notes, groups, buildPhaseStep(4));
    const g1Frames = rendered.filter(
      (group) => group.persistentGroupId === "g1",
    );
    expect(g1Frames).toHaveLength(2);
    expect(new Set(g1Frames.map((group) => group.name))).toEqual(
      new Set(["通学"]),
    );
    expect(new Set(g1Frames.map((group) => group.hue)).size).toBe(1);
    expect(new Set(rendered.map((group) => group.id)).size).toBe(
      rendered.length,
    );
    const lone = g1Frames.find((group) => group.x === 884);
    expect(lone).toMatchObject({ y: 884 });
    expect(lone && lone.x + lone.width).toBeLessThan(900 + 300);
    const main = g1Frames.find((group) => group.x === 84);
    expect(main && main.x + main.width).toBeLessThan(900);
  });
});

describe("1-3 から 1-4 へ進んだときのグループの色", () => {
  const notes = [
    buildNote({ id: "n1", x: 100, y: 100 }),
    buildNote({ id: "n2", x: 320, y: 100 }),
    buildNote({ id: "n3", x: 100, y: 1000 }),
    buildNote({ id: "n4", x: 320, y: 1000 }),
    buildNote({ id: "n5", x: 100, y: 2000 }),
    buildNote({ id: "n6", x: 320, y: 2000 }),
  ];
  const named = [
    { id: "g-learn", name: "学び合う相手探し", noteIds: ["n1", "n2"] },
    { id: "g-lunch", name: "昼休みの混雑", noteIds: ["n5", "n6"] },
  ];
  const hueOf = (groups: ReturnType<typeof getBoardRenderGroups>) =>
    new Map(
      groups.map((group) => [
        notes
          .filter(
            (note) =>
              note.x >= group.x &&
              note.x < group.x + group.width &&
              note.y >= group.y &&
              note.y < group.y + group.height,
          )
          .map((note) => note.id)
          .join(","),
        group.hue,
      ]),
    );

  it("仮グループを新しい ID で保存しても、各グループの色を変えない", () => {
    const before = getBoardRenderGroups(notes, named, buildPhaseStep(3));
    // RoomDO は 1-3 を終えるとき、仮グループを並び順の読めない新しい ID で保存する。
    const saved = [
      ...named,
      { id: "0-saved-temp", name: "グループ A", noteIds: ["n3", "n4"] },
    ];
    const after = getBoardRenderGroups(notes, saved, buildPhaseStep(4));
    expect(before).toHaveLength(3);
    expect(hueOf(after)).toEqual(hueOf(before));
  });
});

describe("フリーボードのグループの枠", () => {
  const now = "2026-12-09T00:00:00.000Z";
  const notes = [
    buildNote({ id: "11111111-1111-4111-8111-111111111111", x: 0, y: 0 }),
    buildNote({ id: "22222222-2222-4222-8222-222222222222", x: 900, y: 600 }),
    buildNote({ id: "33333333-3333-4333-8333-333333333333", x: 300, y: 0 }),
  ];
  const group = {
    id: "44444444-4444-4444-8444-444444444444",
    name: "グループ A",
    noteIds: [notes[0]?.id ?? "", notes[1]?.id ?? ""],
    createdAt: now,
    updatedAt: now,
  };

  it("まとめた付箋が離れていても 1 つの枠で囲み、まとめていない付箋は近くても枠にしない", () => {
    const frames = getBoardRenderGroups(notes, [group], { kind: "free" });
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({ id: group.id, name: "グループ A" });
  });

  it("盤面に描いている大きさ（ふきだし）で囲む", () => {
    const [frame] = getBoardRenderGroups(
      notes,
      [group],
      { kind: "free" },
      false,
      () => ({ width: 80, height: 40 }),
    );
    expect(frame).toMatchObject({ x: -16, y: -16, width: 900 + 80 + 32 });
    expect(frame?.height).toBe(600 + 40 + 32);
  });
});

describe("並べ替えたルームのグループ化（ADR 0045）", () => {
  const notes = [
    buildNote({ id: "a", x: 100, y: 100 }),
    buildNote({ id: "b", x: 140, y: 110 }),
  ];
  it("アイデアのフェーズに置いたグループ化でも、近い付箋をまとまりとして描く", () => {
    const phase = {
      kind: "step",
      phase: 3,
      step: 3,
      stepKind: "group",
      stepId: "xg3",
    } as const;
    expect(getBoardRenderGroups(notes, [], phase)).toEqual(
      getBoardRenderGroups(notes, [], buildPhaseStep(3, 1)),
    );
    expect(getBoardRenderGroups(notes, [], phase)).not.toEqual([]);
  });

  it("そのあとの投票・決定でも、そのフェーズのグループの枠を描く", () => {
    const groups = [
      { id: "g", name: "アイデアのまとまり", noteIds: ["a", "b"] },
    ];
    const vote = {
      kind: "step",
      phase: 3,
      step: 4,
      stepKind: "vote",
      stepId: "3-4",
    } as const;
    expect(getBoardRenderGroups(notes, groups, vote)).toHaveLength(1);
  });
});
