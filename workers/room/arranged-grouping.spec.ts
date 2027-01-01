// 自由に並べたルーム（ADR 0045）で、グループ化を問いのフェーズに置いたときも、
// そのフェーズの付箋をまとめられる。ほかのフェーズで作ったグループは消さない。
import { afterEach, describe, expect, it } from "vitest";
import { isGroupingStep } from "../../contracts/phase";
import {
  connectRoomAs,
  createRoomAs,
  nextOfType,
  type RoomSocket,
  runInRoomDO,
  type TestUser,
} from "../test-helpers";
import { finalizeGrouping, listBoardGroups, listGroups } from "./groups";
import { insertNote } from "./notes";
import { getPhase, savePhase } from "./phase-store";

const sockets: RoomSocket[] = [];
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.close();
});

const steps = [
  { id: "1-1", phase: 1, kind: "write" },
  { id: "1-3", phase: 1, kind: "group" },
  { id: "1-5", phase: 1, kind: "decide" },
  { id: "2-1", phase: 2, kind: "write" },
  { id: "2-2", phase: 2, kind: "share" },
  { id: "xg2", phase: 2, kind: "group" },
  { id: "2-4", phase: 2, kind: "decide" },
];

async function arrangedRoomAtQuestionGrouping() {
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
  await runInRoomDO(roomId, (_room, state) => {
    const sql = state.storage.sql;
    const note = (id: string, phase: number, x: number) =>
      insertNote(sql, {
        id,
        author_id: owner.sub,
        content: id,
        visibility: "shared",
        color: "yellow",
        font_size: 14,
        x,
        y: 100,
        stack_order: x,
        phase,
        excluded: false,
        created_at: "now",
        updated_at: "now",
      });
    note("p1a", 1, 100);
    note("p1b", 1, 140);
    note("p2a", 2, 100);
    note("p2b", 2, 140);
    note("p2c", 2, 2000);
    sql.exec(
      "INSERT INTO groups (id,name,note_ids,created_at,updated_at) VALUES ('g1','課題のまとまり',?1,'now','now')",
      JSON.stringify(["p1a", "p1b"]),
    );
    // 並びの 3 番目（問いのフェーズのグループ化）。
    savePhase(sql, { kind: "step", phase: 2, step: 3 });
  });
  return { roomId, owner };
}

describe("課題のフェーズの外に置いたグループ化（ADR 0045）", () => {
  it("問いのフェーズのグループ化も、整理のステップとして扱う", async () => {
    const { roomId } = await arrangedRoomAtQuestionGrouping();
    const grouping = await runInRoomDO(roomId, (_room, state) =>
      isGroupingStep(getPhase(state.storage.sql)),
    );
    expect(grouping).toBe(true);
  });

  it("確定すると、そのフェーズの近い付箋をまとめ、課題のグループは残す", async () => {
    const { roomId, owner } = await arrangedRoomAtQuestionGrouping();
    const result = await runInRoomDO(roomId, (_room, state) => {
      finalizeGrouping(state.storage, 2);
      return {
        all: listGroups(state.storage.sql),
        board: listBoardGroups(
          state.storage.sql,
          owner.sub,
          getPhase(state.storage.sql),
        ),
      };
    });
    expect(result.all).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "g1", noteIds: ["p1a", "p1b"] }),
        expect.objectContaining({ noteIds: ["p2a", "p2b"] }),
      ]),
    );
    expect(result.all).toHaveLength(2);
    expect(result.board.map((group) => group.noteIds)).toEqual([
      ["p2a", "p2b"],
    ]);
  });
});
