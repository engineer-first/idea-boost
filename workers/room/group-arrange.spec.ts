// 本流の整理のステップで、選んだ付箋を人の手でグループにする・解く。
// グループは近さで決まるので、RoomDO が付箋を寄せて並べる・離して並べる移動として行い、
// 「移動を元に戻す」で戻せる。同じフェーズで投票・2軸・決定を通った後の整理では、グループを変えない。
import { afterEach, describe, expect, it } from "vitest";
import type { FlowStepItem } from "../../contracts/flow-steps";
import { calculateClusters } from "../../contracts/grouping";
import {
  connectRoomAs,
  createRoomAs,
  nextOfType,
  type RoomSocket,
  runInRoomDO,
  type TestUser,
} from "../test-helpers";
import { listGroups, listPhaseGroups } from "./groups";
import { insertNote, listSharedNotes } from "./notes";
import { getPhaseRevision, savePhase } from "./phase-store";
import { saveTimerState } from "./timer";

const sockets: RoomSocket[] = [];
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.close();
});

const A = "a0000000-0000-4000-8000-000000000001";
const B = "a0000000-0000-4000-8000-000000000002";
const C = "a0000000-0000-4000-8000-000000000003";
const D = "a0000000-0000-4000-8000-000000000004";

type Place = {
  id: string;
  x: number;
  y: number;
  visibility?: "shared" | "private";
  excluded?: boolean;
};

async function roomAtGrouping(options: {
  notes: Place[];
  groups?: { id: string; name: string; noteIds: string[] }[];
  steps?: FlowStepItem[];
  step?: number;
  // フリーボードに置く（付箋はフリーボードの付箋 3）。
  free?: boolean;
  features?: string;
}) {
  const owner: TestUser = {
    sub: crypto.randomUUID(),
    kind: "guest",
    email: null,
    name: "はな",
  };
  const { roomId } = await createRoomAs(owner);
  const socket = await connectRoomAs(owner, roomId);
  sockets.push(socket);
  await socket.next();
  if (options.steps) {
    socket.ws.send(
      JSON.stringify({
        type: "room:flow-steps",
        steps: options.steps,
        operationId: crypto.randomUUID(),
      }),
    );
    await nextOfType(socket, "room:flow-steps-changed");
  }
  await runInRoomDO(roomId, (_room, state) => {
    const sql = state.storage.sql;
    for (const [index, note] of options.notes.entries())
      insertNote(sql, {
        id: note.id,
        author_id: owner.sub,
        content: `付箋${index + 1}`,
        visibility: note.visibility ?? "shared",
        color: "yellow",
        font_size: 14,
        x: note.x,
        y: note.y,
        stack_order: index,
        phase: options.free ? 3 : 1,
        excluded: note.excluded ?? false,
        created_at: "now",
        updated_at: "now",
      });
    for (const group of options.groups ?? [])
      sql.exec(
        "INSERT INTO groups (id,name,note_ids,created_at,updated_at) VALUES (?1,?2,?3,'now','now')",
        group.id,
        group.name,
        JSON.stringify(group.noteIds),
      );
    if (options.free) {
      savePhase(sql, { kind: "free" });
      if (options.features)
        sql.exec(
          `INSERT INTO board_features(id, pen, hold, branch, grouping, grouping_editable) VALUES(1, 1, 1, 1, ${options.features})`,
        );
      return;
    }
    savePhase(sql, { kind: "step", phase: 1, step: options.step ?? 3 });
    saveTimerState(sql, {
      status: "running",
      durationMs: 600_000,
      endsAt: Date.now() + 600_000,
    });
  });
  return { roomId, socket };
}

function arrange(
  socket: RoomSocket,
  mode: "group" | "ungroup",
  noteIds: string[],
  name?: string,
) {
  const operationId = crypto.randomUUID();
  socket.ws.send(
    JSON.stringify({ type: "group:arrange", operationId, mode, noteIds, name }),
  );
  return operationId;
}

// 本流のグループは近さのまとまり。名前の無いまとまりは画面が仮の名前（グループ A など）で出す。
function clustersOf(roomId: string) {
  return runInRoomDO(roomId, (_room, state) =>
    calculateClusters(listSharedNotes(state.storage.sql, 1))
      .filter((cluster) => cluster.length > 1)
      .map((cluster) => [...cluster].sort()),
  );
}

function groupsOf(roomId: string) {
  return runInRoomDO(roomId, (_room, state) =>
    listPhaseGroups(state.storage.sql, 1).map((group) => ({
      name: group.name,
      noteIds: [...group.noteIds].sort(),
    })),
  );
}

describe("本流の整理で、選んだ付箋をグループにする・解く", () => {
  it("離れた付箋を選んでグループにすると、ほかの付箋と混ざらない所へ寄せて 1 つのグループになる", async () => {
    const { roomId, socket } = await roomAtGrouping({
      notes: [
        { id: A, x: 100, y: 100 },
        { id: B, x: 1200, y: 900 },
        { id: C, x: 400, y: 100 },
      ],
    });
    const operationId = arrange(socket, "group", [A, B]);
    expect(await nextOfType(socket, "note:move:result")).toMatchObject({
      operationId,
      status: "accepted",
      receipt: { changed: true },
    });
    expect(await clustersOf(roomId)).toEqual([[A, B].sort()]);
  });

  it("グループの付箋を選んで解くと、そのグループの付箋を離して並べ、グループが無くなる", async () => {
    const { roomId, socket } = await roomAtGrouping({
      notes: [
        { id: A, x: 100, y: 100 },
        { id: B, x: 320, y: 100 },
        { id: C, x: 540, y: 100 },
        { id: D, x: 2000, y: 2000 },
      ],
      groups: [{ id: crypto.randomUUID(), name: "まとめ", noteIds: [A, B, C] }],
    });
    arrange(socket, "ungroup", [A]);
    expect(await nextOfType(socket, "note:move:result")).toMatchObject({
      status: "accepted",
    });
    expect(await clustersOf(roomId)).toEqual([]);
    expect(await groupsOf(roomId)).toEqual([]);
  });

  it("同じフェーズで投票を通った後の整理では、グループにする・名前を変える・付箋を動かすを受けない", async () => {
    const steps: FlowStepItem[] = [
      { id: "1-1", phase: 1, kind: "write" },
      { id: "1-2", phase: 1, kind: "share" },
      { id: "1-4", phase: 1, kind: "vote" },
      { id: "xg1", phase: 1, kind: "group" },
      { id: "1-5", phase: 1, kind: "decide" },
    ];
    const groupId = crypto.randomUUID();
    const { roomId, socket } = await roomAtGrouping({
      notes: [
        { id: A, x: 100, y: 100 },
        { id: B, x: 320, y: 100 },
        { id: C, x: 1500, y: 100 },
      ],
      groups: [{ id: groupId, name: "まとめ", noteIds: [A, B] }],
      steps,
      step: 4,
    });
    arrange(socket, "group", [A, C]);
    expect(await nextOfType(socket, "error")).toMatchObject({
      code: "forbidden",
    });
    socket.ws.send(
      JSON.stringify({ type: "group:update-name", groupId, name: "変える" }),
    );
    expect(await nextOfType(socket, "error")).toMatchObject({
      code: "forbidden",
    });
    socket.ws.send(
      JSON.stringify({ type: "note:move", noteId: C, x: 340, y: 100 }),
    );
    expect(await nextOfType(socket, "error")).toMatchObject({
      code: "forbidden",
    });
    expect(await groupsOf(roomId)).toEqual([
      { name: "まとめ", noteIds: [A, B].sort() },
    ]);
    expect(await clustersOf(roomId)).toEqual([[A, B].sort()]);
  });

  it("除外した付箋・マイ付箋・無い付箋を混ぜると、何も動かさず断る", async () => {
    for (const extra of [
      { id: C, x: 2000, y: 100, excluded: true },
      { id: C, x: 2000, y: 100, visibility: "private" as const },
    ]) {
      const { roomId, socket } = await roomAtGrouping({
        notes: [{ id: A, x: 100, y: 100 }, { id: B, x: 1200, y: 900 }, extra],
      });
      arrange(socket, "group", [A, B, C]);
      expect(await nextOfType(socket, "error")).toMatchObject({
        code: "forbidden",
      });
      expect(await clustersOf(roomId)).toEqual([]);
    }
    const { socket } = await roomAtGrouping({
      notes: [
        { id: A, x: 100, y: 100 },
        { id: B, x: 1200, y: 900 },
      ],
    });
    arrange(socket, "group", [A, D]);
    expect(await nextOfType(socket, "error")).toMatchObject({
      code: "forbidden",
    });
  });

  it("投票の後の整理を抜けても、近さで作り直さず、保存したグループの中身と名前を残す", async () => {
    const steps: FlowStepItem[] = [
      { id: "1-1", phase: 1, kind: "write" },
      { id: "1-2", phase: 1, kind: "share" },
      { id: "1-4", phase: 1, kind: "vote" },
      { id: "xg1", phase: 1, kind: "group" },
      { id: "1-5", phase: 1, kind: "decide" },
    ];
    // 投票の前の整理でまとめた後、決定などで A だけ遠くへ動いた。
    const { roomId, socket } = await roomAtGrouping({
      notes: [
        { id: A, x: 2000, y: 2000 },
        { id: B, x: 100, y: 100 },
        { id: C, x: 320, y: 100 },
      ],
      groups: [{ id: crypto.randomUUID(), name: "まとめ", noteIds: [A, B, C] }],
      steps,
      step: 4,
    });
    const expectedRevision = await runInRoomDO(roomId, (_room, state) =>
      getPhaseRevision(state.storage.sql),
    );
    socket.ws.send(
      JSON.stringify({
        type: "phase:next",
        expectedPhase: {
          kind: "step",
          phase: 1,
          step: 4,
          stepKind: "group",
          stepId: "xg1",
        },
        expectedRevision,
      }),
    );
    expect(await nextOfType(socket, "phase:updated", 20)).toMatchObject({
      phase: { kind: "step", phase: 1, step: 5 },
    });
    expect(await groupsOf(roomId)).toEqual([
      { name: "まとめ", noteIds: [A, B, C].sort() },
    ]);
  });

  it("整理のステップの外では受けない", async () => {
    const { socket } = await roomAtGrouping({
      notes: [
        { id: A, x: 100, y: 100 },
        { id: B, x: 1200, y: 900 },
      ],
      step: 4,
    });
    arrange(socket, "group", [A, B]);
    expect(await nextOfType(socket, "error")).toMatchObject({
      code: "forbidden",
    });
  });
});

// フリーボードで人が選んだ付箋をグループにすると、重心のあたりへ寄せて小さいまとまりにする。
// AI の当てはめと同じく移動として記録し、「移動を元に戻す」で元の位置に戻る。
describe("フリーボードで、選んだ付箋をグループにすると寄せる", () => {
  const freeNotes = (roomId: string) =>
    runInRoomDO(roomId, (_room, state) =>
      listSharedNotes(state.storage.sql, 3).map(({ id, x, y }) => ({
        id,
        x,
        y,
      })),
    );
  const freeGroups = (roomId: string) =>
    runInRoomDO(roomId, (_room, state) =>
      listGroups(state.storage.sql).map((group) => ({
        name: group.name,
        noteIds: [...group.noteIds].sort(),
      })),
    );

  it("離れた付箋を選ぶと、名前を付けたグループになり、重心のあたりの小さいまとまりに寄る。元に戻すで元の位置に戻る", async () => {
    const { roomId, socket } = await roomAtGrouping({
      free: true,
      notes: [
        { id: A, x: 0, y: 0 },
        { id: B, x: 1400, y: 100 },
        { id: C, x: 700, y: 1000 },
        { id: D, x: 3000, y: 3000 },
      ],
    });
    const before = await freeNotes(roomId);
    const operationId = arrange(socket, "group", [A, B, C], "グループ A");
    const result = await nextOfType(socket, "note:move:result");
    expect(result).toMatchObject({
      operationId,
      status: "accepted",
      receipt: { changed: true },
    });
    expect(await freeGroups(roomId)).toEqual([
      { name: "グループ A", noteIds: [A, B, C].sort() },
    ]);
    const after = await freeNotes(roomId);
    const picked = after.filter((note) => note.id !== D);
    const xs = picked.map((note) => note.x);
    const ys = picked.map((note) => note.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(700);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(700);
    // 選んでいない付箋は動かさない。
    expect(after.find((note) => note.id === D)).toEqual({
      id: D,
      x: 3000,
      y: 3000,
    });
    if (result.status !== "accepted" || !result.receipt)
      throw new Error("receipt がありません");
    socket.ws.send(
      JSON.stringify({
        type: "note:move:inverse",
        operationId: crypto.randomUUID(),
        sourceOperationId: operationId,
        expectedTargets: result.receipt.affected,
        expectedGroupRevision: result.receipt.groupRevisionAfter,
      }),
    );
    expect(await nextOfType(socket, "note:move:result")).toMatchObject({
      status: "accepted",
    });
    expect(await freeNotes(roomId)).toEqual(before);
  });

  it("ほかのグループの付箋は動かさず、選んだ付箋をそのグループから抜いて新しいグループに入れる（1 枚だけ残ったグループは無くなる）", async () => {
    const { roomId, socket } = await roomAtGrouping({
      free: true,
      notes: [
        { id: A, x: 0, y: 0 },
        { id: B, x: 220, y: 0 },
        { id: C, x: 1500, y: 0 },
        { id: D, x: 1720, y: 0 },
      ],
      groups: [{ id: crypto.randomUUID(), name: "前", noteIds: [A, B] }],
    });
    arrange(socket, "group", [B, C, D], "グループ B");
    expect(await nextOfType(socket, "note:move:result")).toMatchObject({
      status: "accepted",
    });
    expect(await freeGroups(roomId)).toEqual([
      { name: "グループ B", noteIds: [B, C, D].sort() },
    ]);
    expect((await freeNotes(roomId)).find((note) => note.id === A)).toEqual({
      id: A,
      x: 0,
      y: 0,
    });
  });

  it.each([
    ["グループ分けを切っているとき", "0, 1"],
    ["グループを確定しているとき", "1, 0"],
  ])("%sは受けない", async (_label, features) => {
    const { roomId, socket } = await roomAtGrouping({
      free: true,
      features,
      notes: [
        { id: A, x: 0, y: 0 },
        { id: B, x: 1400, y: 0 },
      ],
    });
    const before = await freeNotes(roomId);
    arrange(socket, "group", [A, B], "グループ A");
    expect(await nextOfType(socket, "error")).toMatchObject({
      code: "forbidden",
    });
    expect(await freeNotes(roomId)).toEqual(before);
    expect(await freeGroups(roomId)).toEqual([]);
  });

  it("名前の無いグループにする・寄せて解くは受けない（解くのは付箋を動かさない group:delete）", async () => {
    const { socket } = await roomAtGrouping({
      free: true,
      notes: [
        { id: A, x: 0, y: 0 },
        { id: B, x: 1400, y: 0 },
      ],
    });
    arrange(socket, "group", [A, B]);
    expect(await nextOfType(socket, "error")).toMatchObject({
      code: "forbidden",
    });
    arrange(socket, "ungroup", [A], "グループ A");
    expect(await nextOfType(socket, "error")).toMatchObject({
      code: "forbidden",
    });
  });
});
