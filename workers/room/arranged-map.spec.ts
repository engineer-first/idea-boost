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
import { getPhase, getPhaseRevision, savePhase } from "./phase";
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
    socket.ws.send(JSON.stringify({ type: "idea-map:resize", sizeLevel: 2 }));
    expect(await nextOfType(socket, "idea-map:state")).toMatchObject({
      sizeLevel: 2,
    });
  });
});
