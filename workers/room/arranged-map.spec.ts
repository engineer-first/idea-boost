// 自由に並べたルーム（ADR 0045）で、2軸評価をアイデアのフェーズの外に置いたときも、
// そのフェーズの付箋を2軸の上で並べられる。
import { afterEach, describe, expect, it } from "vitest";
import { getInitialIdeaMapSizeLevel } from "../../contracts/board";
import { isIdeaMappingStep } from "../../contracts/phase";
import {
  arrangeSharingComplete,
  connectRoomAs,
  createRoomAs,
  nextOfType,
  type RoomSocket,
  runInRoomDO,
  type TestUser,
} from "../test-helpers";
import { getIdeaMapSizeState, isIdeaMapVisiblePhase } from "./idea-map";
import { insertNote } from "./notes";
import { getPhase, getPhaseRevision, savePhase } from "./phase-store";
import { resetSharingForPhase } from "./sharing-state";

const sockets: RoomSocket[] = [];
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.close();
});

const steps = [
  { id: "1-1", phase: 1, kind: "write" },
  { id: "1-2", phase: 1, kind: "share" },
  { id: "xm1", phase: 1, kind: "map" },
  { id: "1-5", phase: 1, kind: "decide" },
];

async function arrangedRoomAtProblemMap() {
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
  socket.ws.send(
    JSON.stringify({
      type: "room:flow-steps",
      steps,
      operationId: crypto.randomUUID(),
    }),
  );
  await nextOfType(socket, "room:flow-steps-changed");
  await runInRoomDO(roomId, (_room, state) =>
    savePhase(state.storage.sql, { kind: "step", phase: 1, step: 3 }),
  );
  return { roomId, owner, socket };
}

describe("アイデアのフェーズの外に置いた2軸評価（ADR 0045）", () => {
  it("課題のフェーズの2軸評価も、2軸の盤面を出すステップとして扱う", async () => {
    const { roomId } = await arrangedRoomAtProblemMap();
    const result = await runInRoomDO(roomId, (_room, state) => {
      const phase = getPhase(state.storage.sql);
      return [isIdeaMappingStep(phase), isIdeaMapVisiblePhase(phase)];
    });
    expect(result).toEqual([true, true]);
  });

  it("共有から進むと、そのフェーズの付箋の数で2軸の大きさを決め、大きさを変えられる", async () => {
    const { owner, roomId, socket } = await arrangedRoomAtProblemMap();
    const expectedRevision = await runInRoomDO(roomId, (_room, state) => {
      const sql = state.storage.sql;
      savePhase(sql, { kind: "step", phase: 1, step: 2 });
      for (const [index, id] of [
        crypto.randomUUID(),
        crypto.randomUUID(),
        crypto.randomUUID(),
      ].entries())
        insertNote(sql, {
          id,
          author_id: owner.sub,
          content: `課題 ${index}`,
          visibility: "shared",
          color: "yellow",
          font_size: 14,
          x: 100 + index * 240,
          y: 100,
          stack_order: index,
          phase: 1,
          excluded: false,
          created_at: "now",
          updated_at: "now",
        });
      resetSharingForPhase(sql, { kind: "step", phase: 1, step: 2 });
      return getPhaseRevision(sql);
    });
    await arrangeSharingComplete(roomId);
    socket.ws.send(
      JSON.stringify({
        type: "phase:next",
        expectedPhase: {
          kind: "step",
          phase: 1,
          step: 2,
          stepKind: "share",
          stepId: "1-2",
        },
        expectedRevision,
      }),
    );
    expect(await nextOfType(socket, "phase:updated")).toMatchObject({
      phase: { kind: "step", phase: 1, step: 3, stepKind: "map" },
    });
    const initialized = await runInRoomDO(roomId, (_room, state) =>
      getIdeaMapSizeState(state.storage.sql),
    );
    expect(initialized).toEqual({
      sizeLevel: getInitialIdeaMapSizeLevel(3),
      initialized: true,
    });
    // 盤面の並び（左から右へ）のまま、2軸の座標（0〜100）へ移す。
    const onMap = await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql
        .exec("SELECT x, y FROM notes WHERE phase = 1 ORDER BY stack_order")
        .toArray()
        .map((row) => [Number(row.x), Number(row.y)]),
    );
    for (const [x, y] of onMap) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(100);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(100);
    }
    expect(onMap[0][0]).toBeLessThan(onMap[1][0]);
    expect(onMap[1][0]).toBeLessThan(onMap[2][0]);
    socket.ws.send(JSON.stringify({ type: "idea-map:resize", sizeLevel: 2 }));
    expect(await nextOfType(socket, "idea-map:state")).toMatchObject({
      sizeLevel: 2,
    });
  });

  it("2軸評価から同じフェーズの決定へ進むと、2軸の並びのまま盤面の座標へ戻す", async () => {
    const { owner, roomId, socket } = await arrangedRoomAtProblemMap();
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    const expectedRevision = await runInRoomDO(roomId, (_room, state) => {
      const sql = state.storage.sql;
      sql.exec(
        "UPDATE room_state SET idea_map_size_initialized = 1 WHERE id = 1",
      );
      // 左下（しにくい・価値が低い）と右上（しやすい・価値が高い）。
      for (const [index, [x, y]] of [
        [10, 10],
        [90, 90],
      ].entries())
        insertNote(sql, {
          id: ids[index],
          author_id: owner.sub,
          content: `課題 ${index}`,
          visibility: "shared",
          color: "yellow",
          font_size: 14,
          x,
          y,
          stack_order: index,
          phase: 1,
          excluded: false,
          created_at: "now",
          updated_at: "now",
        });
      return getPhaseRevision(sql);
    });
    socket.ws.send(
      JSON.stringify({
        type: "phase:next",
        expectedPhase: {
          kind: "step",
          phase: 1,
          step: 3,
          stepKind: "map",
          stepId: "xm1",
        },
        expectedRevision,
      }),
    );
    expect(await nextOfType(socket, "phase:updated")).toMatchObject({
      phase: { kind: "step", phase: 1, step: 4, stepKind: "decide" },
    });
    const onBoard = await runInRoomDO(roomId, (_room, state) =>
      state.storage.sql
        .exec("SELECT x, y FROM notes WHERE phase = 1 ORDER BY stack_order")
        .toArray()
        .map((row) => [Number(row.x), Number(row.y)]),
    );
    // 価値の高い付箋が上（y が小さい）、しやすい付箋が右に来る。付箋 1 枚より離れる。
    expect(onBoard[1][0] - onBoard[0][0]).toBeGreaterThan(400);
    expect(onBoard[0][1] - onBoard[1][1]).toBeGreaterThan(400);
  });
});
