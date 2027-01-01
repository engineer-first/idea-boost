import { afterEach, describe, expect, it, vi } from "vitest";
import { CANVAS_COORDINATE_LIMIT } from "../../contracts/board";
import { parseClientMessage } from "../../contracts/client-messages";
import { RESULT_STEP_BY_PHASE } from "../../contracts/phase";
import type {
  ClientMessage,
  ServerMessage,
} from "../../contracts/room-protocol";
import { parseServerMessage } from "../../contracts/server-messages";
import { runInRoomDO } from "../test-helpers";
import { RoomBroadcaster, type SocketAttachment } from "./broadcast";
import { groupHandlers, listGroups, saveGroups } from "./groups";
import type { HandlerCtx } from "./handler-context";
import { moveHandlers } from "./move-operations";
import { MOVE_OPERATIONS_PER_MINUTE } from "./move-rules";
import {
  expireMoveOperations,
  releaseConnectionMoves,
  syncMovePresence,
} from "./move-store";
import { noteHandlers } from "./note-handlers";
import { findNote, insertNote, toProtocolNote } from "./notes";
import { getPhase, savePhase } from "./phase-store";
import { presenceHandlers } from "./presence";
import { recordProgressTransition } from "./progress-history";
import type { RoomDO } from "./room-do";
import { saveTimerState } from "./timer";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const N1 = "33333333-3333-4333-8333-333333333333";
const N2 = "44444444-4444-4444-8444-444444444444";
const OP = "55555555-5555-4555-8555-555555555555";
const OP2 = "66666666-6666-4666-8666-666666666666";
async function setup(
  name: string,
  test: (
    ctx: HandlerCtx,
    responses: ServerMessage[],
    instance: RoomDO,
  ) => void | Promise<void>,
) {
  await runInRoomDO(name, async (instance, state) => {
    state.storage.sql.exec(
      "INSERT INTO members(user_id) VALUES (?1), (?2)",
      A,
      B,
    );
    savePhase(state.storage.sql, { kind: "step", phase: 1, step: 3 });
    saveTimerState(state.storage.sql, {
      status: "running",
      endsAt: Date.now() + 60_000,
      durationMs: 60_000,
    });
    for (const [id, x] of [
      [N1, 100],
      [N2, 140],
    ] as const)
      insertNote(state.storage.sql, {
        id,
        author_id: A,
        content: "test",
        visibility: "shared",
        color: "yellow",
        font_size: 14,
        x,
        y: 100,
        stack_order: x,
        phase: 1,
        excluded: false,
        created_at: "2026-10-04T00:00:00.000Z",
        updated_at: "2026-10-04T00:00:00.000Z",
      });
    let attachment: SocketAttachment = {
      userId: A,
      sessionExpiresAt: Math.floor(Date.now() / 1000) + 600,
    };
    const ws = {
      deserializeAttachment: () => attachment,
      serializeAttachment: (next: SocketAttachment) => {
        attachment = next;
      },
      readyState: 1,
      send: () => {},
    } as unknown as WebSocket;
    const responses: ServerMessage[] = [];
    const ctx: HandlerCtx = {
      sql: state.storage.sql,
      storage: state.storage,
      userId: A,
      ws,
      reply: (response) => responses.push(response),
      broadcaster: new RoomBroadcaster({ getWebSockets: () => [ws] }),
      refreshSnapshots: () => {},
    };
    await test(ctx, responses, instance);
  });
}
function start(ctx: HandlerCtx, operationId = OP, ids = [N1, N2]) {
  const phase = getPhase(ctx.sql);
  const row = ctx.sql
    .exec(
      "SELECT phase_revision, group_revision, map_revision FROM room_state WHERE id=1",
    )
    .one();
  moveHandlers["note:move:start"](ctx, {
    type: "note:move:start",
    operationId,
    expectedPhaseRevision: Number(row.phase_revision),
    expectedGroupRevision: Number(row.group_revision),
    expectedMapRevision: Number(row.map_revision),
    coordinateSpace:
      phase.kind === "step" && phase.phase === 3 ? "map" : "canvas",
    targets: ids.map((noteId) => ({
      noteId,
      positionRevision: findNote(ctx.sql, noteId)?.position_revision ?? 0,
      visibilityRevision: findNote(ctx.sql, noteId)?.visibility_revision ?? 0,
    })),
  } as ClientMessage & { type: "note:move:start" });
}
function commit(ctx: HandlerCtx, operationId = OP) {
  moveHandlers["note:move:commit"](ctx, {
    type: "note:move:commit",
    operationId,
    delta: { x: 300, y: 0 },
  } as ClientMessage & { type: "note:move:commit" });
}
function peer(ctx: HandlerCtx, userId = B) {
  const messages: Record<string, unknown>[] = [];
  const socket = {
    deserializeAttachment: () => ({
      userId,
      sessionExpiresAt: Math.floor(Date.now() / 1000) + 600,
    }),
    readyState: 1,
    send: (payload: string) => messages.push(JSON.parse(payload)),
  } as unknown as WebSocket;
  ctx.broadcaster = new RoomBroadcaster({
    getWebSockets: () => [ctx.ws, socket],
  });
  return messages;
}
describe("move transaction", () => {
  it("1-5でグループの一部を離しても所属・名前・版を保ち、移動をUndoできる", () =>
    setup("move-result-preserves-group", (ctx, responses) => {
      saveGroups(ctx.storage, [{ id: OP2, name: "課題A", noteIds: [N1, N2] }]);
      savePhase(ctx.sql, { kind: "step", phase: 1, step: 5 });
      const before = listGroups(ctx.sql);
      const messages = peer(ctx);
      start(ctx, OP, [N1]);
      commit(ctx);
      expect(findNote(ctx.sql, N1)?.x).toBe(400);
      expect(listGroups(ctx.sql)).toEqual(before);
      expect(responses.at(-1)).toMatchObject({
        status: "accepted",
        receipt: { groupsBefore: [], groupsAfter: [] },
      });
      expect(
        messages.find((message) => message.type === "notes:moved"),
      ).toMatchObject({
        groups: before,
      });
      moveHandlers["note:move:inverse"](ctx, {
        type: "note:move:inverse",
        operationId: "77777777-7777-4777-8777-777777777777",
        sourceOperationId: OP,
        expectedTargets: [N1].map((noteId) => ({
          noteId,
          positionRevision: findNote(ctx.sql, noteId)?.position_revision ?? 0,
          visibilityRevision:
            findNote(ctx.sql, noteId)?.visibility_revision ?? 0,
        })),
        expectedGroupRevision: Number(
          ctx.sql.exec("SELECT group_revision FROM room_state WHERE id=1").one()
            .group_revision,
        ),
      });
      expect(responses.at(-1)).toMatchObject({ status: "accepted" });
      expect(findNote(ctx.sql, N1)?.x).toBe(100);
      expect(listGroups(ctx.sql)).toEqual(before);
    }));

  it("別の付箋の分類変更で進行中の移動を取り消さず、最新の分類から確定する", () =>
    setup("move-concurrent-groups", (ctx, responses) => {
      ctx.sql.exec(
        "INSERT INTO groups(id,name,note_ids,created_at,updated_at) VALUES (?1,'分類',?2,'now','now')",
        OP2,
        JSON.stringify([N1, N2]),
      );
      let attachment: SocketAttachment = {
        userId: B,
        sessionExpiresAt: Math.floor(Date.now() / 1000) + 600,
      };
      const otherSocket = {
        readyState: 1,
        send: () => {},
        deserializeAttachment: () => attachment,
        serializeAttachment: (next: SocketAttachment) => {
          attachment = next;
        },
      } as unknown as WebSocket;
      ctx.broadcaster = new RoomBroadcaster({
        getWebSockets: () => [ctx.ws, otherSocket],
      });
      const other = { ...ctx, userId: B, ws: otherSocket };
      start(ctx, OP, [N1]);
      start(other, OP2, [N2]);
      expect(responses.at(-1)).toMatchObject({ status: "active" });
      moveHandlers["note:move:commit"](ctx, {
        type: "note:move:commit",
        operationId: OP,
        delta: { x: 600, y: 0 },
      });
      expect(responses.at(-1)).toMatchObject({ status: "accepted" });
      const groupRevision = Number(
        ctx.sql.exec("SELECT group_revision FROM room_state WHERE id=1").one()
          .group_revision,
      );
      moveHandlers["note:move:preview"](other, {
        type: "note:move:preview",
        operationId: OP2,
        delta: { x: 0, y: 300 },
      });
      moveHandlers["note:move:commit"](other, {
        type: "note:move:commit",
        operationId: OP2,
        delta: { x: 0, y: 300 },
      });
      expect(responses.at(-1)).toMatchObject({
        status: "accepted",
        receipt: { groupRevisionBefore: groupRevision },
      });
      expect(findNote(ctx.sql, N1)).toMatchObject({ x: 700, y: 100 });
      expect(findNote(ctx.sql, N2)).toMatchObject({ x: 140, y: 400 });
      expect(listGroups(ctx.sql)).toEqual([]);
    }));

  it.each([1, 2, 3] as const)(
    "フェーズ%iの採用後も非作者が採用済み・候補外を移動してUndoできる",
    (phase) =>
      setup(`move-after-decision-${phase}`, (ctx, responses) => {
        savePhase(ctx.sql, {
          kind: "step",
          phase,
          step: RESULT_STEP_BY_PHASE[phase],
        });
        ctx.sql.exec("UPDATE notes SET phase=?1", phase);
        if (phase === 3) {
          ctx.sql.exec("UPDATE notes SET x=x/10,y=y/10");
        }
        ctx.sql.exec("UPDATE notes SET excluded=1 WHERE id=?1", N2);
        ctx.sql.exec(
          "INSERT INTO decisions(phase,note_id,note_content,decided_by,decided_at) VALUES(?1,?2,'test',?3,'now')",
          phase,
          N1,
          A,
        );
        start({ ...ctx, userId: OP2 }, "77777777-7777-4777-8777-777777777777");
        expect(responses.at(-1)).toMatchObject({ status: "rejected" });
        const member = { ...ctx, userId: B };
        const messages = peer(member);
        start(member);
        expect(responses.at(-1)).toMatchObject({ status: "active" });
        moveHandlers["note:move:preview"](member, {
          type: "note:move:preview",
          operationId: OP,
          delta: { x: phase === 3 ? 30 : 300, y: 0 },
        });
        expect(
          messages.find((message) => message.type === "notes:move-preview"),
        ).toMatchObject({ operationId: OP });
        moveHandlers["note:move:commit"](member, {
          type: "note:move:commit",
          operationId: OP,
          delta: { x: phase === 3 ? 30 : 300, y: 0 },
        });
        expect(responses.at(-1)).toMatchObject({ status: "accepted" });
        expect(findNote(ctx.sql, N1)?.x).toBe(phase === 3 ? 40 : 400);
        expect(findNote(ctx.sql, N2)).toMatchObject({
          x: phase === 3 ? 44 : 440,
          excluded: true,
        });
        moveHandlers["note:move:inverse"](member, {
          type: "note:move:inverse",
          operationId: OP2,
          sourceOperationId: OP,
          expectedTargets: [N1, N2].map((noteId) => ({
            noteId,
            positionRevision: findNote(ctx.sql, noteId)?.position_revision ?? 0,
            visibilityRevision:
              findNote(ctx.sql, noteId)?.visibility_revision ?? 0,
          })),
          expectedGroupRevision: 0,
        });
        expect(responses.at(-1)).toMatchObject({ status: "accepted" });
        expect(findNote(ctx.sql, N1)?.x).toBe(phase === 3 ? 10 : 100);
        expect(findNote(ctx.sql, N2)?.x).toBe(phase === 3 ? 14 : 140);
        expect(
          ctx.sql
            .exec(
              "SELECT note_id,note_content FROM decisions WHERE phase=?1",
              phase,
            )
            .one(),
        ).toMatchObject({ note_id: N1, note_content: "test" });
      }),
  );
  it("非memberの旧接続へ不可視分類の版通知を配信しない", () =>
    setup("move-group-revision-nonmember", (ctx) => {
      const messages = peer(ctx, OP2);
      savePhase(ctx.sql, { kind: "step", phase: 1, step: 2 });
      ctx.sql.exec("UPDATE notes SET visibility='private' WHERE id=?1", N2);
      ctx.sql.exec(
        "INSERT INTO groups(id,name,note_ids,created_at,updated_at) VALUES (?1,'secret',?2,'now','now')",
        OP,
        JSON.stringify([N1, N2]),
      );
      noteHandlers["note:unpublish"](ctx, {
        type: "note:unpublish",
        noteId: N1,
      });
      expect(messages.some((m) => m.type === "group:revision")).toBe(false);
      expect(JSON.stringify(messages)).not.toContain("secret");
      expect(JSON.stringify(messages)).not.toContain(N2);
    }));
  it("途中位置を全件peerへ配信し取消終了、確定位置は変更しない", () =>
    setup("move-peer-preview", (ctx) => {
      const messages = peer(ctx);
      start(ctx);
      moveHandlers["note:move:preview"](ctx, {
        type: "note:move:preview",
        operationId: OP,
        delta: { x: 20, y: 30 },
      });
      expect(
        messages.find((m) => m.type === "notes:move-preview"),
      ).toMatchObject({
        operationId: OP,
        positions: [
          { noteId: N1, x: 120, y: 130 },
          { noteId: N2, x: 160, y: 130 },
        ],
      });
      expect(findNote(ctx.sql, N1)?.x).toBe(100);
      moveHandlers["note:move:cancel"](ctx, {
        type: "note:move:cancel",
        operationId: OP,
      });
      expect(messages.find((m) => m.type === "notes:move-ended")).toMatchObject(
        { operationId: OP },
      );
    }));
  it("開始後privateになった一件を含むpreviewを一切配信しない", () =>
    setup("move-peer-private", (ctx) => {
      const messages = peer(ctx);
      start(ctx);
      ctx.sql.exec("UPDATE notes SET visibility='private' WHERE id=?1", N2);
      moveHandlers["note:move:preview"](ctx, {
        type: "note:move:preview",
        operationId: OP,
        delta: { x: 20, y: 0 },
      });
      expect(messages.filter((m) => m.type === "notes:move-preview")).toEqual(
        [],
      );
      expect(JSON.stringify(messages)).not.toContain(N2);
    }));
  it.each([
    "lease",
    "connection",
    "phase",
    "member",
    "lock",
    "position",
    "visibility",
    "map",
    "closed",
  ])("peer previewを%s失効で全件解除する", (reason) =>
    setup(`move-peer-retire-${reason}`, (ctx) => {
      const messages = peer(ctx);
      start(ctx);
      moveHandlers["note:move:preview"](ctx, {
        type: "note:move:preview",
        operationId: OP,
        delta: { x: 20, y: 0 },
      });
      expect(
        messages.filter((m) => m.type === "notes:move-preview"),
      ).toHaveLength(1);
      if (reason === "lease") expireMoveOperations(ctx.sql, Date.now() + 20000);
      if (reason === "connection")
        releaseConnectionMoves(
          ctx.sql,
          (ctx.ws.deserializeAttachment() as SocketAttachment)
            .moveConnectionId ?? "",
        );
      if (reason === "phase")
        savePhase(ctx.sql, { kind: "step", phase: 1, step: 4 });
      if (reason === "member")
        ctx.sql.exec("DELETE FROM members WHERE user_id=?1", A);
      if (reason === "lock")
        ctx.sql.exec("DELETE FROM note_move_locks WHERE note_id=?1", N2);
      if (reason === "position")
        ctx.sql.exec("UPDATE notes SET x=x+1 WHERE id=?1", N2);
      if (reason === "visibility")
        ctx.sql.exec("UPDATE notes SET visibility='private' WHERE id=?1", N2);
      if (reason === "map")
        ctx.sql.exec(
          "UPDATE room_state SET map_revision=map_revision+1 WHERE id=1",
        );
      if (reason === "closed")
        ctx.sql.exec("UPDATE room_state SET outcome_published=1 WHERE id=1");
      syncMovePresence(ctx.sql, ctx.broadcaster);
      expect(messages.filter((m) => m.type === "notes:move-ended")).toEqual([
        { type: "notes:move-ended", operationId: OP },
      ]);
      moveHandlers["note:move:preview"](ctx, {
        type: "note:move:preview",
        operationId: OP,
        delta: { x: 40, y: 0 },
      });
      expect(
        messages.filter((m) => m.type === "notes:move-preview"),
      ).toHaveLength(1);
    }),
  );
  it("確定batchが終了通知より先に届き途中本文・票・分類を送らない", () =>
    setup("move-peer-commit-order", (ctx) => {
      const messages = peer(ctx);
      start(ctx);
      moveHandlers["note:move:preview"](ctx, {
        type: "note:move:preview",
        operationId: OP,
        delta: { x: 20, y: 0 },
      });
      const preview = messages.find((m) => m.type === "notes:move-preview");
      expect(parseServerMessage(JSON.stringify(preview))).toEqual(preview);
      expect(JSON.stringify(preview)).not.toMatch(
        /content|dotVote|group|author|candidate/,
      );
      commit(ctx);
      expect(messages.findIndex((m) => m.type === "notes:moved")).toBeLessThan(
        messages.findIndex((m) => m.type === "notes:move-ended"),
      );
    }));
  it("非member受信者へpreviewを配信しない", () =>
    setup("move-peer-nonmember", (ctx) => {
      const messages = peer(ctx, OP2);
      start(ctx);
      moveHandlers["note:move:preview"](ctx, {
        type: "note:move:preview",
        operationId: OP,
        delta: { x: 20, y: 0 },
      });
      expect(messages.filter((m) => m.type === "notes:move-preview")).toEqual(
        [],
      );
      moveHandlers["note:move:cancel"](ctx, {
        type: "note:move:cancel",
        operationId: OP,
      });
      expect(messages.filter((m) => m.type === "notes:move-ended")).toEqual([]);
    }));
  it("別接続のpreviewを拒否し所有者の移動を取り消さない", () =>
    setup("move-peer-foreign-connection", (ctx, responses) => {
      const messages = peer(ctx);
      start(ctx);
      const ws = {
        deserializeAttachment: () => ({ userId: A, moveConnectionId: OP2 }),
      } as unknown as WebSocket;
      moveHandlers["note:move:preview"](
        { ...ctx, ws },
        { type: "note:move:preview", operationId: OP, delta: { x: 20, y: 0 } },
      );
      expect(responses.at(-1)).toMatchObject({ status: "rejected" });
      expect(messages.filter((m) => m.type === "notes:move-preview")).toEqual(
        [],
      );
      expect(
        ctx.sql
          .exec(
            "SELECT state FROM note_move_operations WHERE operation_id=?1",
            OP,
          )
          .one().state,
      ).toBe("active");
    }));
  it.each(["single", "map", "same-user"])(
    "%sでもdrag中全件を同期し版を保存しない",
    (mode) =>
      setup(`move-peer-${mode}`, (ctx) => {
        const messages = peer(ctx, mode === "same-user" ? A : B);
        if (mode === "map") {
          savePhase(ctx.sql, { kind: "step", phase: 3, step: 3 });
          ctx.sql.exec(
            "UPDATE notes SET phase=3,x=CASE WHEN id=?1 THEN 20 ELSE 60 END,y=30",
            N1,
          );
        }
        const revision = ctx.sql
          .exec(
            "SELECT phase_revision,group_revision,map_revision FROM room_state WHERE id=1",
          )
          .one();
        const ids = mode === "single" ? [N1] : [N1, N2];
        const before = ids.map((id) => findNote(ctx.sql, id));
        moveHandlers["note:move:start"](ctx, {
          type: "note:move:start",
          operationId: OP,
          expectedPhaseRevision: Number(revision.phase_revision),
          expectedGroupRevision: Number(revision.group_revision),
          expectedMapRevision: Number(revision.map_revision),
          coordinateSpace: mode === "map" ? "map" : "canvas",
          targets: before.map((note) => ({
            noteId: note?.id ?? N1,
            positionRevision: note?.position_revision ?? 0,
            visibilityRevision: note?.visibility_revision ?? 0,
          })),
        });
        moveHandlers["note:move:preview"](ctx, {
          type: "note:move:preview",
          operationId: OP,
          delta: { x: 50, y: 10 },
        });
        const preview = messages.find((m) => m.type === "notes:move-preview");
        expect(preview).toMatchObject({
          positions: before.map((note) => ({
            noteId: note?.id,
            x: (note?.x ?? 0) + (mode === "map" ? 40 : 50),
            y: (note?.y ?? 0) + 10,
          })),
        });
        expect(ids.map((id) => findNote(ctx.sql, id))).toEqual(before);
      }),
  );
  it("start/preview/cancelで確定位置・group・版を変更しない", () =>
    setup("move-preview", (ctx, responses) => {
      start(ctx);
      moveHandlers["note:move:preview"](ctx, {
        type: "note:move:preview",
        operationId: OP,
        delta: { x: 300, y: 0 },
      } as ClientMessage & { type: "note:move:preview" });
      expect(findNote(ctx.sql, N1)?.x).toBe(100);
      expect(findNote(ctx.sql, N2)?.x).toBe(140);
      moveHandlers["note:move:cancel"](ctx, {
        type: "note:move:cancel",
        operationId: OP,
      } as ClientMessage & { type: "note:move:cancel" });
      commit(ctx);
      expect(findNote(ctx.sql, N1)?.x).toBe(100);
      expect(responses.at(-1)).toMatchObject({
        type: "note:move:result",
        status: "cancelled",
      });
    }));
  it("private/非authorの混合集合を全拒否し秘密の対象を返信しない", () =>
    setup("move-private", (ctx, responses) => {
      ctx.sql.exec(
        "UPDATE notes SET visibility='private',author_id=?1 WHERE id=?2",
        B,
        N2,
      );
      start(ctx);
      expect(responses.at(-1)).toMatchObject({
        type: "note:move:result",
        status: "rejected",
      });
      expect(JSON.stringify(responses)).not.toContain(N2);
      expect(
        ctx.sql.exec("SELECT * FROM note_move_locks").toArray(),
      ).toHaveLength(0);
    }));
  it("1件のlock競合で全件開始拒否", () =>
    setup("move-lock", (ctx, responses) => {
      start(ctx, OP, [N2]);
      start({ ...ctx, userId: B }, OP2);
      expect(responses.at(-1)).toMatchObject({ status: "rejected" });
      expect(
        ctx.sql.exec("SELECT note_id FROM note_move_locks").toArray(),
      ).toEqual([{ note_id: N2 }]);
    }));
  it("1分以内に120回続けて短く動かしても、すべての移動を受理する", () =>
    setup("move-rapid-sequence", (ctx, responses) => {
      for (let index = 0; index < 120; index += 1) {
        const operationId = crypto.randomUUID();
        start(ctx, operationId, [N1]);
        moveHandlers["note:move:commit"](ctx, {
          type: "note:move:commit",
          operationId,
          delta: { x: index % 2 === 0 ? 40 : -40, y: 0 },
        } as ClientMessage & { type: "note:move:commit" });
        expect(responses.at(-1)).toMatchObject({
          operationId,
          status: "accepted",
        });
      }
      expect(findNote(ctx.sql, N1)?.x).toBe(100);
    }));
  it("1分以内に開始した移動が上限に達すると、次の開始を拒否してlockを残さない", () =>
    setup("move-rate-limit", (ctx, responses) => {
      for (let index = 0; index < MOVE_OPERATIONS_PER_MINUTE; index += 1)
        ctx.sql.exec(
          "INSERT INTO note_move_operations(operation_id,user_id,connection_id,request_json,state,lease_until,created_at) VALUES (?1,?2,'old','{}','accepted',0,?3)",
          crypto.randomUUID(),
          A,
          Date.now(),
        );
      start(ctx, OP, [N1]);
      expect(responses.at(-1)).toMatchObject({
        operationId: OP,
        status: "rejected",
      });
      expect(
        ctx.sql.exec("SELECT note_id FROM note_move_locks").toArray(),
      ).toEqual([]);
    }));
  it("全位置を一度に確定し再送・結果照会で同一receiptを返す", () =>
    setup("move-commit", (ctx, responses) => {
      start(ctx);
      commit(ctx);
      expect(findNote(ctx.sql, N1)?.x).toBe(400);
      expect(findNote(ctx.sql, N2)?.x).toBe(440);
      const receipt = responses.at(-1);
      expect(parseServerMessage(JSON.stringify(receipt))).toEqual(receipt);
      commit(ctx);
      expect(responses.at(-1)).toEqual(receipt);
      moveHandlers["note:move:status"](ctx, {
        type: "note:move:status",
        operationId: OP,
      } as ClientMessage & { type: "note:move:status" });
      expect(responses.at(-1)).toEqual(receipt);
      expect(findNote(ctx.sql, N1)?.x).toBe(400);
    }));
  it("ABA位置競合で全拒否", () =>
    setup("move-aba", (ctx, responses) => {
      start(ctx);
      ctx.sql.exec("UPDATE notes SET x=200 WHERE id=?1", N2);
      ctx.sql.exec("UPDATE notes SET x=140 WHERE id=?1", N2);
      commit(ctx);
      expect(findNote(ctx.sql, N1)?.x).toBe(100);
      // 画面は送り直しても動かせなかったときだけ出すので、何が起きたかを短く伝える。
      expect(responses.at(-1)).toMatchObject({
        status: "rejected",
        reason: "ほかの人の操作と重なり、付箋を動かせませんでした",
      });
    }));
  it("group保存失敗でも位置とreceiptを残さない", () =>
    setup("move-rollback", (ctx, responses) => {
      ctx.sql.exec(
        "INSERT INTO groups(id,name,note_ids,created_at,updated_at) VALUES (?1,'分類',?2,'now','now')",
        OP2,
        JSON.stringify([N1, N2]),
      );
      start(ctx, OP, [N1]);
      ctx.sql.exec(
        "CREATE TRIGGER reject_move_group BEFORE DELETE ON groups BEGIN SELECT RAISE(ABORT, 'injected'); END",
      );
      moveHandlers["note:move:commit"](ctx, {
        type: "note:move:commit",
        operationId: OP,
        delta: { x: 600, y: 0 },
      });
      expect(findNote(ctx.sql, N1)?.x).toBe(100);
      expect(findNote(ctx.sql, N2)?.x).toBe(140);
      expect(responses.at(-1)).toMatchObject({ status: "rejected" });
    }));
  it("half-open期限後にlockを解放し旧commitを確定しない", () =>
    setup("move-lease", (ctx, responses) => {
      start(ctx);
      ctx.sql.exec(
        "UPDATE note_move_operations SET lease_until=0 WHERE operation_id=?1",
        OP,
      );
      expireMoveOperations(ctx.sql);
      expect(
        ctx.sql.exec("SELECT * FROM note_move_locks").toArray(),
      ).toHaveLength(0);
      commit(ctx);
      expect(responses.at(-1)).toMatchObject({ status: "expired" });
      expect(findNote(ctx.sql, N1)?.x).toBe(100);
    }));
  it("他userの結果照会はreceiptを漏らさない", () =>
    setup("move-status-user", (ctx, responses) => {
      start(ctx);
      commit(ctx);
      moveHandlers["note:move:status"]({ ...ctx, userId: B }, {
        type: "note:move:status",
        operationId: OP,
      } as ClientMessage & { type: "note:move:status" });
      expect(responses.at(-1)).toEqual({
        type: "note:move:result",
        operationId: OP,
        status: "unknown",
      });
    }));
});
describe("atomic move projection", () => {
  it("受信者ごとの票を使いprivate混合batchを他userへ送らない", () =>
    setup("move-batch-visibility", (ctx) => {
      ctx.sql.exec(
        "INSERT INTO note_vote_stickers(id,note_id,user_id,kind,x,y,created_at) VALUES (?1,?2,?3,'subjective',0.5,0.5,'now')",
        OP2,
        N1,
        A,
      );
      const payloads: string[] = [];
      const peer = {
        deserializeAttachment: () => ({
          userId: B,
          sessionExpiresAt: Math.floor(Date.now() / 1000) + 600,
        }),
        readyState: 1,
        send: (payload: string) => payloads.push(payload),
      } as unknown as WebSocket;
      const broadcaster = new RoomBroadcaster({ getWebSockets: () => [peer] });
      broadcaster.broadcastMoveBatch((viewerId) => ({
        type: "notes:moved",
        notes: [
          toProtocolNote(
            ctx.sql,
            findNote(ctx.sql, N1) as NonNullable<ReturnType<typeof findNote>>,
            viewerId,
          ),
        ],
        groups: [],
        groupRevision: 0,
      }));
      expect(
        JSON.parse(payloads[0]).notes[0].dotVotes.subjective.ownCount,
      ).toBe(0);
      ctx.sql.exec("UPDATE notes SET visibility='private' WHERE id=?1", N1);
      broadcaster.broadcastMoveBatch((viewerId) => ({
        type: "notes:moved",
        notes: [
          toProtocolNote(
            ctx.sql,
            findNote(ctx.sql, N1) as NonNullable<ReturnType<typeof findNote>>,
            viewerId,
          ),
        ],
        groups: [],
        groupRevision: 0,
      }));
      expect(payloads).toHaveLength(1);
    }));
});

describe("問いの投票中の移動の認可", () => {
  it.each(["nonmember", "own-private", "other-private", "past-phase"] as const)(
    "2-3でも%sを含む移動は全件拒否する",
    (restriction) =>
      setup(`move-question-voting-${restriction}`, (ctx, responses) => {
        savePhase(ctx.sql, { kind: "step", phase: 2, step: 3 });
        ctx.sql.exec("UPDATE notes SET phase=2");
        if (restriction === "own-private")
          ctx.sql.exec("UPDATE notes SET visibility='private' WHERE id=?1", N2);
        if (restriction === "other-private")
          ctx.sql.exec(
            "UPDATE notes SET visibility='private',author_id=?1 WHERE id=?2",
            B,
            N2,
          );
        if (restriction === "past-phase")
          ctx.sql.exec("UPDATE notes SET phase=1 WHERE id=?1", N2);

        start(restriction === "nonmember" ? { ...ctx, userId: OP2 } : ctx);

        expect(responses.at(-1)).toMatchObject({ status: "rejected" });
        expect(ctx.sql.exec("SELECT * FROM note_move_locks").toArray()).toEqual(
          [],
        );
        expect(findNote(ctx.sql, N1)?.x).toBe(100);
        expect(findNote(ctx.sql, N2)?.x).toBe(140);
        expect(responses.at(-1)).not.toHaveProperty("receipt");
      }),
  );

  it.each([1, 3] as const)("フェーズ%iの投票中は移動開始を拒否する", (phase) =>
    setup(`move-other-voting-phase-${phase}`, (ctx, responses) => {
      savePhase(ctx.sql, { kind: "step", phase, step: 4 });
      ctx.sql.exec("UPDATE notes SET phase=?1", phase);

      start(ctx);

      expect(responses.at(-1)).toMatchObject({ status: "rejected" });
      expect(ctx.sql.exec("SELECT * FROM note_move_locks").toArray()).toEqual(
        [],
      );
    }),
  );
});

describe("移動の失効と互換lock", () => {
  it("非memberと別phaseを混ぜた集合は拒否する", () =>
    setup("move-nonmember", (ctx, responses) => {
      start({ ...ctx, userId: OP2 });
      expect(responses.at(-1)).toMatchObject({ status: "rejected" });
      ctx.sql.exec("UPDATE notes SET phase=2 WHERE id=?1", N2);
      start(ctx, OP2);
      expect(responses.at(-1)).toMatchObject({ status: "rejected" });
      expect(
        ctx.sql.exec("SELECT * FROM note_move_locks").toArray(),
      ).toHaveLength(0);
    }));
  it.each(["delete", "visibility", "map"] as const)(
    "%s変更でcommitを全拒否する",
    (change) =>
      setup(`move-invalid-${change}`, (ctx, responses) => {
        start(ctx);
        if (change === "delete")
          ctx.sql.exec("DELETE FROM notes WHERE id=?1", N2);
        if (change === "visibility") {
          ctx.sql.exec("UPDATE notes SET visibility='private' WHERE id=?1", N2);
          ctx.sql.exec("UPDATE notes SET visibility='shared' WHERE id=?1", N2);
        }
        if (change === "map")
          ctx.sql.exec(
            "UPDATE room_state SET idea_map_size_level=idea_map_size_level+1 WHERE id=1",
          );
        commit(ctx);
        expect(findNote(ctx.sql, N1)?.x).toBe(100);
        expect(responses.at(-1)).toMatchObject({ status: "rejected" });
      }),
  );
  it("工程の受理はlockを即時破棄し旧pointerupを保存しない", () =>
    setup("move-phase-boundary", (ctx, responses) => {
      start(ctx);
      savePhase(ctx.sql, { kind: "step", phase: 1, step: 4 });
      expect(
        ctx.sql.exec("SELECT * FROM note_move_locks").toArray(),
      ).toHaveLength(0);
      commit(ctx);
      expect(findNote(ctx.sql, N1)?.x).toBe(100);
      expect(responses.at(-1)).toMatchObject({ status: "cancelled" });
    }));
  it("採用の受理はlockを即時破棄し旧pointerupを保存しない", () =>
    setup("move-adoption-boundary", (ctx, responses) => {
      start(ctx);
      ctx.sql.exec(
        "INSERT INTO decisions(phase,note_id,note_content,decided_by,decided_at) VALUES(1,?1,'test',?2,'now')",
        N2,
        A,
      );
      expect(
        ctx.sql.exec("SELECT * FROM note_move_locks").toArray(),
      ).toHaveLength(0);
      commit(ctx);
      expect(findNote(ctx.sql, N1)?.x).toBe(100);
      expect(responses.at(-1)).toMatchObject({ status: "cancelled" });
    }));
  it("note:moveとnote:drag:startは集合移動のロック中に拒否され、付箋の座標を変えない", () =>
    setup("move-legacy-lock", (ctx, responses) => {
      start(ctx);
      noteHandlers["note:move"](ctx, {
        type: "note:move",
        noteId: N1,
        x: 600,
        y: 100,
      });
      expect(responses.at(-1)).toMatchObject({
        type: "error",
        code: "forbidden",
      });
      noteHandlers["note:drag:start"](ctx, {
        type: "note:drag:start",
        noteId: N1,
        dragId: OP2,
      });
      expect(responses.at(-1)).toMatchObject({
        type: "note:drag:result",
        accepted: false,
      });
      expect(findNote(ctx.sql, N1)?.x).toBe(100);
    }));
  it("接続に残る期限切れのactiveDragがあっても集合移動を開始できる", () =>
    setup("move-legacy-expire", (ctx, responses) => {
      ctx.ws.serializeAttachment({
        userId: A,
        sessionExpiresAt: Math.floor(Date.now() / 1000) + 600,
        activeDrag: { noteId: N1, dragId: OP2, leaseUntil: Date.now() - 1 },
      } satisfies SocketAttachment);
      start(ctx);
      expect(responses.at(-1)).toMatchObject({ status: "active" });
    }));
  it("group消滅receiptは非対象メンバーの版と名前も記録する", () =>
    setup("move-group-receipt", (ctx, responses) => {
      ctx.sql.exec(
        "INSERT INTO groups(id,name,note_ids,created_at,updated_at) VALUES (?1,'元の名前',?2,'now','now')",
        OP2,
        JSON.stringify([N1, N2]),
      );
      start(ctx, OP, [N1]);
      moveHandlers["note:move:commit"](ctx, {
        type: "note:move:commit",
        operationId: OP,
        delta: { x: 600, y: 0 },
      });
      expect(responses.at(-1)).toMatchObject({
        status: "accepted",
        receipt: {
          groupsBefore: [{ id: OP2, name: "元の名前", noteIds: [N1, N2] }],
          groupsAfter: [],
          affected: expect.arrayContaining([
            {
              noteId: N2,
              positionRevision: 0,
              visibilityRevision: 0,
            },
          ]),
        },
      });
    }));
});

describe("move recovery entry", () => {
  it("commit ACK喪失後の閉鎖でも本人だけが実RoomDO入口でreceiptを照会できる", () =>
    setup("move-closed-status", async (ctx, responses, instance) => {
      start(ctx);
      commit(ctx);
      const accepted = responses.at(-1);
      ctx.sql.exec("UPDATE room_state SET outcome_published=1 WHERE id=1");
      const sent: ServerMessage[] = [];
      ctx.ws.send = (data) =>
        sent.push(JSON.parse(String(data)) as ServerMessage);
      const query = JSON.stringify({
        type: "note:move:status",
        operationId: OP,
      });
      await instance.webSocketMessage(ctx.ws, query);
      expect(sent.at(-1)).toEqual(accepted);
      ctx.ws.serializeAttachment({
        userId: B,
        sessionExpiresAt: Math.floor(Date.now() / 1000) + 600,
      });
      await instance.webSocketMessage(ctx.ws, query);
      expect(sent.at(-1)).toMatchObject({ status: "unknown" });
      ctx.ws.serializeAttachment({
        userId: A,
        sessionExpiresAt: Math.floor(Date.now() / 1000) + 600,
      });
      ctx.sql.exec("UPDATE note_move_operations SET created_at=0");
      await instance.webSocketMessage(ctx.ws, query);
      expect(sent.at(-1)).toEqual({
        type: "note:move:result",
        operationId: OP,
        status: "expired",
      });
      ctx.sql.exec("DELETE FROM note_move_operations");
      await instance.webSocketMessage(ctx.ws, query);
      expect(sent.at(-1)).toMatchObject({ status: "unknown" });
      ctx.sql.exec("DELETE FROM members WHERE user_id=?1", A);
      await instance.webSocketMessage(ctx.ws, query);
      expect(sent.at(-1)).toMatchObject({
        type: "note:move:result",
        status: "unknown",
      });
    }));
  it("新lock所有接続のdragging presenceを配信し別接続・秘密・全件版変更を拒否する", () =>
    setup("move-presence-owner", (ctx) => {
      const sent: ServerMessage[] = [];
      const peer = {
        readyState: 1,
        deserializeAttachment: () => ({
          userId: B,
          sessionExpiresAt: Math.floor(Date.now() / 1000) + 600,
        }),
        send: (data: string) => sent.push(JSON.parse(data) as ServerMessage),
      } as unknown as WebSocket;
      ctx.broadcaster = new RoomBroadcaster({
        getWebSockets: () => [ctx.ws, peer],
      });
      start(ctx);
      const cursor = {
        type: "cursor:update",
        x: 10,
        y: 20,
        draggingNoteId: N1,
      } as const;
      presenceHandlers["cursor:update"](ctx, cursor);
      expect(sent.at(-1)).toMatchObject({
        type: "cursor:updated",
        cursor: { draggingNoteId: N1 },
      });
      sent.length = 0;
      presenceHandlers["cursor:update"]({ ...ctx, ws: peer }, cursor);
      expect(sent).toHaveLength(0);
      ctx.sql.exec("UPDATE notes SET visibility='private' WHERE id=?1", N2);
      presenceHandlers["cursor:update"](ctx, cursor);
      expect(sent).toHaveLength(0);
    }));
  it.each([2, 3])(
    "3-%iのmap start/cancelで全lock表示とpeer drag解除を配信する",
    (step) =>
      setup(`move-map-presence-step-${step}`, (ctx) => {
        savePhase(ctx.sql, { kind: "step", phase: 3, step });
        ctx.sql.exec("UPDATE notes SET phase=3,x=10,y=20");
        const sent: ServerMessage[] = [];
        ctx.ws.send = (data) =>
          sent.push(JSON.parse(String(data)) as ServerMessage);
        const row = ctx.sql
          .exec(
            "SELECT phase_revision,group_revision,map_revision FROM room_state WHERE id=1",
          )
          .one();
        moveHandlers["note:move:start"](ctx, {
          type: "note:move:start",
          operationId: OP,
          expectedPhaseRevision: Number(row.phase_revision),
          expectedGroupRevision: Number(row.group_revision),
          expectedMapRevision: Number(row.map_revision),
          coordinateSpace: "map",
          targets: [N1, N2].map((noteId) => {
            const note = findNote(ctx.sql, noteId);
            return {
              noteId,
              positionRevision: note?.position_revision ?? 0,
              visibilityRevision: note?.visibility_revision ?? 0,
            };
          }),
        });
        expect(sent).toContainEqual(
          expect.objectContaining({ type: "idea-map:state", isDragging: true }),
        );
        moveHandlers["note:move:cancel"](ctx, {
          type: "note:move:cancel",
          operationId: OP,
        });
        expect(sent).toContainEqual(
          expect.objectContaining({
            type: "idea-map:state",
            isDragging: false,
          }),
        );
        expect(sent).toContainEqual({ type: "cursor:drag-ended", userId: A });
      }),
  );
});

it("canvas両端の集合移動deltaを受理し全対象を端まで同じdeltaでclampする", () =>
  setup("move-delta-boundary", (ctx, responses) => {
    ctx.sql.exec(
      "UPDATE notes SET x=?1 WHERE id=?2",
      -CANVAS_COORDINATE_LIMIT,
      N1,
    );
    ctx.sql.exec(
      "UPDATE notes SET x=?1 WHERE id=?2",
      -CANVAS_COORDINATE_LIMIT + 40,
      N2,
    );
    const revision = ctx.sql
      .exec(
        "SELECT phase_revision,group_revision,map_revision FROM room_state WHERE id=1",
      )
      .one();
    moveHandlers["note:move:start"](ctx, {
      type: "note:move:start",
      operationId: OP,
      expectedPhaseRevision: Number(revision.phase_revision),
      expectedGroupRevision: Number(revision.group_revision),
      expectedMapRevision: Number(revision.map_revision),
      coordinateSpace: "canvas",
      targets: [N1, N2].map((noteId) => ({
        noteId,
        positionRevision: 1,
        visibilityRevision: 0,
      })),
    });
    const message = parseClientMessage(
      JSON.stringify({
        type: "note:move:commit",
        operationId: OP,
        delta: { x: 2 * CANVAS_COORDINATE_LIMIT, y: 0 },
      }),
    );
    if (message?.type !== "note:move:commit")
      throw new Error("valid delta rejected");
    moveHandlers["note:move:commit"](ctx, message);
    expect(responses.at(-1)).toMatchObject({ status: "accepted" });
    expect(findNote(ctx.sql, N1)?.x).toBe(CANVAS_COORDINATE_LIMIT - 40);
    expect(findNote(ctx.sql, N2)?.x).toBe(CANVAS_COORDINATE_LIMIT);
  }));

it("0deltaは不可視の無関係groupをreceiptに含めず安全な成功を記録する", () =>
  setup("move-noop-hidden-group", (ctx, responses) => {
    ctx.sql.exec(
      "UPDATE notes SET visibility='private',author_id=?1 WHERE id=?2",
      B,
      N2,
    );
    ctx.sql.exec(
      "INSERT INTO groups(id,name,note_ids,created_at,updated_at) VALUES (?1,'secret classification',?2,'now','now')",
      OP2,
      JSON.stringify([N1, N2]),
    );
    start(ctx, OP, [N1]);
    moveHandlers["note:move:commit"](ctx, {
      type: "note:move:commit",
      operationId: OP,
      delta: { x: 0, y: 0 },
    });
    const result = responses.at(-1);
    expect(result).toMatchObject({
      status: "accepted",
      receipt: {
        changed: false,
        groupsBefore: [],
        groupsAfter: [],
        affected: [{ noteId: N1 }],
      },
    });
    expect(parseServerMessage(JSON.stringify(result))).toEqual(result);
    expect(JSON.stringify(result)).not.toContain(N2);
    expect(JSON.stringify(result)).not.toContain("secret classification");
  }));
it("不可視group副作用を除外した不完全receiptを作らず位置も分類も全拒否する", () =>
  setup("move-hidden-group-effect-rejected", (ctx, responses) => {
    ctx.sql.exec(
      "UPDATE notes SET visibility='private',author_id=?1 WHERE id=?2",
      B,
      N2,
    );
    ctx.sql.exec(
      "INSERT INTO groups(id,name,note_ids,created_at,updated_at) VALUES (?1,'secret classification',?2,'now','now')",
      OP2,
      JSON.stringify([N1, N2]),
    );
    start(ctx, OP, [N1]);
    moveHandlers["note:move:commit"](ctx, {
      type: "note:move:commit",
      operationId: OP,
      delta: { x: 600, y: 0 },
    });
    expect(responses.at(-1)).toMatchObject({ status: "rejected" });
    expect(findNote(ctx.sql, N1)?.x).toBe(100);
    expect(ctx.sql.exec("SELECT id FROM groups").toArray()).toEqual([
      { id: OP2 },
    ]);
    expect(JSON.stringify(responses)).not.toContain(N2);
    expect(JSON.stringify(responses)).not.toContain("secret classification");
  }));

function inverse(
  ctx: HandlerCtx,
  responses: ServerMessage[],
  sourceOperationId = OP,
  operationId = OP2,
) {
  const result = responses.findLast(
    (r) => r.type === "note:move:result" && r.operationId === sourceOperationId,
  );
  if (result?.type !== "note:move:result" || !result.receipt)
    throw new Error("missing receipt");
  const raw = {
    type: "note:move:inverse",
    operationId,
    sourceOperationId,
    expectedTargets: result.receipt.affected,
    expectedGroupRevision: result.receipt.groupRevisionAfter,
  };
  const message = parseClientMessage(JSON.stringify(raw));
  expect(message, "inverse boundary").not.toBeNull();
  if (message?.type === "note:move:inverse")
    moveHandlers["note:move:inverse"](ctx, message);
}
describe("atomic inverse", () => {
  it("未配置に戻す移動要求をWS境界で拒否する", () => {
    expect(
      parseClientMessage(
        JSON.stringify({
          type: "note:move:commit",
          operationId: OP,
          delta: { x: 0, y: 0 },
          ideaMapPlaced: false,
        }),
      ),
    ).toBeNull();
  });

  it.each(["idle", "paused", "ended"] as const)(
    "タイマー%sでは有効な移動も戻さず、拒否を再送と照会で維持する",
    (status) =>
      setup(`inverse-timer-${status}`, (ctx, responses) => {
        start(ctx);
        commit(ctx);
        saveTimerState(
          ctx.sql,
          status === "idle"
            ? { status: "idle" }
            : status === "paused"
              ? { status: "paused", remainingMs: 30_000, durationMs: 60_000 }
              : { status: "ended", durationMs: 60_000 },
        );
        inverse(ctx, responses);
        const rejected = responses.at(-1);
        expect(rejected).toMatchObject({
          type: "note:move:result",
          operationId: OP2,
          status: "rejected",
          reason: "タイマーが動作していないため、ボードを操作できません。",
        });
        expect(findNote(ctx.sql, N1)?.x).toBe(400);
        expect(findNote(ctx.sql, N2)?.x).toBe(440);
        moveHandlers["note:move:status"](ctx, {
          type: "note:move:status",
          operationId: OP2,
        });
        expect(responses.at(-1)).toEqual(rejected);
        moveHandlers["note:move:status"](
          { ...ctx, userId: B },
          { type: "note:move:status", operationId: OP2 },
        );
        expect(responses.at(-1)).toMatchObject({ status: "unknown" });
        saveTimerState(ctx.sql, {
          status: "running",
          endsAt: Date.now() + 60_000,
          durationMs: 60_000,
        });
        inverse(ctx, responses);
        expect(responses.at(-1)).toEqual(rejected);
        expect(findNote(ctx.sql, N1)?.x).toBe(400);
      }),
  );

  it("他者の分類作成後に無関係な移動をしても元の移動のinverseを全拒否する", () =>
    setup("inverse-peer-group-unrelated-move", (ctx, responses) => {
      const n3 = "77777777-7777-4777-8777-777777777777";
      const note = findNote(ctx.sql, N1);
      if (!note) throw new Error("missing note");
      insertNote(ctx.sql, { ...note, id: n3, x: 2000 });
      start(ctx);
      commit(ctx);
      groupHandlers["group:create"](
        { ...ctx, userId: B },
        {
          type: "group:create",
          group: {
            id: "88888888-8888-4888-8888-888888888888",
            name: "他者の分類",
            noteIds: [N1, N2],
            createdAt: "2026-10-06T00:00:00.000Z",
            updatedAt: "2026-10-06T00:00:00.000Z",
          },
        },
      );
      const groups = listGroups(ctx.sql);
      start(ctx, OP2, [n3]);
      commit(ctx, OP2);
      expect(responses.at(-1)).toMatchObject({
        status: "accepted",
        receipt: { changed: true, groupsBefore: [], groupsAfter: [] },
      });
      const before = [findNote(ctx.sql, N1), findNote(ctx.sql, N2)];
      inverse(ctx, responses, OP, "99999999-9999-4999-8999-999999999999");
      expect(responses.at(-1)).toMatchObject({ status: "rejected" });
      expect([findNote(ctx.sql, N1), findNote(ctx.sql, N2)]).toEqual(before);
      expect(listGroups(ctx.sql)).toEqual(groups);
    }));
  it.each([
    "peer",
    "aba",
    "private",
    "delete",
    "lock",
    "member",
    "phase",
    "group",
    "map",
    "closed",
    "owner",
  ])("%s changes reject every target", (reason) =>
    setup(`inverse-reject-${reason}`, (ctx, responses) => {
      start(ctx);
      commit(ctx);
      if (reason === "peer")
        ctx.sql.exec("UPDATE notes SET x=x+1 WHERE id=?1", N2);
      if (reason === "aba") {
        ctx.sql.exec("UPDATE notes SET x=x+1 WHERE id=?1", N2);
        ctx.sql.exec("UPDATE notes SET x=x-1 WHERE id=?1", N2);
      }
      if (reason === "private")
        ctx.sql.exec(
          "UPDATE notes SET visibility='private',author_id=?1 WHERE id=?2",
          B,
          N2,
        );
      if (reason === "delete")
        ctx.sql.exec("DELETE FROM notes WHERE id=?1", N2);
      if (reason === "lock")
        ctx.sql.exec(
          "INSERT INTO note_move_locks(note_id,operation_id) VALUES (?1,?2)",
          N2,
          OP,
        );
      if (reason === "member")
        ctx.sql.exec("DELETE FROM members WHERE user_id=?1", A);
      if (reason === "phase")
        savePhase(ctx.sql, { kind: "step", phase: 1, step: 4 });
      if (reason === "group")
        ctx.sql.exec(
          "INSERT INTO groups(id,name,note_ids,created_at,updated_at) VALUES (?1,'peer group',?2,'now','now')",
          OP2,
          JSON.stringify([N1, N2]),
        );
      if (reason === "map")
        ctx.sql.exec(
          "UPDATE room_state SET map_revision=map_revision+1 WHERE id=1",
        );
      if (reason === "closed")
        ctx.sql.exec("UPDATE room_state SET outcome_published=1 WHERE id=1");
      const before = [findNote(ctx.sql, N1), findNote(ctx.sql, N2)];
      inverse(
        reason === "owner" ? { ...ctx, userId: B } : ctx,
        responses,
        OP,
        "77777777-7777-4777-8777-777777777777",
      );
      expect(responses.at(-1)).toMatchObject({ status: "rejected" });
      expect([findNote(ctx.sql, N1), findNote(ctx.sql, N2)]).toEqual(before);
      expect(JSON.stringify(responses.at(-1))).not.toContain(N2);
    }),
  );
  it("restores positions atomically and preserves latest stack/content; retry and status are idempotent", () =>
    setup("inverse-success", (ctx, responses) => {
      start(ctx);
      commit(ctx);
      ctx.sql.exec(
        "UPDATE notes SET content='peer content',stack_order=900 WHERE id=?1",
        N1,
      );
      ctx.sql.exec(
        "UPDATE note_appearances SET font_size=20 WHERE note_id=?1",
        N1,
      );
      inverse(ctx, responses);
      expect(responses.at(-1)).toMatchObject({
        status: "accepted",
        receipt: { changed: true },
      });
      expect(findNote(ctx.sql, N1)).toMatchObject({
        x: 100,
        content: "peer content",
        font_size: 20,
        stack_order: 900,
        position_revision: 2,
      });
      expect(findNote(ctx.sql, N2)?.x).toBe(140);
      inverse(ctx, responses);
      expect(findNote(ctx.sql, N1)?.position_revision).toBe(2);
      moveHandlers["note:move:status"](ctx, {
        type: "note:move:status",
        operationId: OP2,
      });
      expect(responses.at(-1)).toMatchObject({ status: "accepted" });
      inverse(ctx, responses, OP2, "77777777-7777-4777-8777-777777777777");
      expect(findNote(ctx.sql, N1)?.x).toBe(400);
    }));
});
it("unrelated group edits do not invalidate inverse; group ABA on affected IDs does", () =>
  setup("inverse-related-groups", (ctx, responses) => {
    start(ctx);
    commit(ctx);
    ctx.sql.exec(
      "INSERT INTO groups(id,name,note_ids,created_at,updated_at) VALUES (?1,'unrelated',?2,'now','now')",
      "88888888-8888-4888-8888-888888888888",
      JSON.stringify([A, B]),
    );
    inverse(ctx, responses);
    expect(responses.at(-1)).toMatchObject({ status: "accepted" });
  }));
it("ドラッグ中に更新された分類名を確定時に記録し、Undoでも最新の名前と所属を復元する", () =>
  setup("inverse-group-restore", (ctx, responses) => {
    ctx.sql.exec(
      "INSERT INTO groups(id,name,note_ids,created_at,updated_at) VALUES (?1,'original group',?2,'now','now')",
      OP2,
      JSON.stringify([N1, N2]),
    );
    start(ctx, OP, [N1]);
    ctx.sql.exec("UPDATE groups SET name='更新後の分類名' WHERE id=?1", OP2);
    moveHandlers["note:move:commit"](ctx, {
      type: "note:move:commit",
      operationId: OP,
      delta: { x: 600, y: 0 },
    });
    expect(
      ctx.sql.exec("SELECT id FROM groups WHERE id=?1", OP2).toArray(),
    ).toEqual([]);
    inverse(ctx, responses, OP, "77777777-7777-4777-8777-777777777777");
    expect(responses.at(-1)).toMatchObject({ status: "accepted" });
    expect(
      ctx.sql.exec("SELECT name,note_ids FROM groups WHERE id=?1", OP2).one(),
    ).toMatchObject({
      name: "更新後の分類名",
      note_ids: JSON.stringify([N1, N2]),
    });
  }));
it("two consecutive moves undo and redo twice with server-proven rebased revisions", () =>
  setup("inverse-sequence", (ctx, responses) => {
    start(ctx);
    commit(ctx);
    const row = ctx.sql
      .exec(
        "SELECT phase_revision,group_revision,map_revision FROM room_state WHERE id=1",
      )
      .one();
    moveHandlers["note:move:start"](ctx, {
      type: "note:move:start",
      operationId: OP2,
      coordinateSpace: "canvas",
      expectedPhaseRevision: Number(row.phase_revision),
      expectedGroupRevision: Number(row.group_revision),
      expectedMapRevision: Number(row.map_revision),
      targets: [N1, N2].map((noteId) => {
        const n = findNote(ctx.sql, noteId);
        return {
          noteId,
          positionRevision: n?.position_revision ?? 0,
          visibilityRevision: n?.visibility_revision ?? 0,
        };
      }),
    });
    commit(ctx, OP2);
    const invert = (sourceOperationId: string, operationId: string) => {
      const source = responses.findLast(
        (r) =>
          r.type === "note:move:result" && r.operationId === sourceOperationId,
      );
      if (source?.type !== "note:move:result" || !source.receipt)
        throw new Error("missing");
      moveHandlers["note:move:inverse"](ctx, {
        type: "note:move:inverse",
        operationId,
        sourceOperationId,
        expectedGroupRevision: Number(
          ctx.sql.exec("SELECT group_revision FROM room_state WHERE id=1").one()
            .group_revision,
        ),
        expectedTargets: source.receipt.affected.map((target) => {
          const n = findNote(ctx.sql, target.noteId);
          return {
            noteId: target.noteId,
            positionRevision: n?.position_revision ?? 0,
            visibilityRevision: n?.visibility_revision ?? 0,
          };
        }),
      });
      expect(responses.at(-1)).toMatchObject({ status: "accepted" });
    };
    const undo2 = "77777777-7777-4777-8777-777777777777",
      undo1 = "88888888-8888-4888-8888-888888888888";
    invert(OP2, undo2);
    expect(findNote(ctx.sql, N1)?.x).toBe(400);
    invert(OP, undo1);
    expect(findNote(ctx.sql, N1)?.x).toBe(100);
    invert(undo1, "99999999-9999-4999-8999-999999999999");
    expect(findNote(ctx.sql, N1)?.x).toBe(400);
    invert(undo2, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    expect(findNote(ctx.sql, N1)?.x).toBe(700);
  }));
it.each(["aba", "outsider-lock", "forged-position"])(
  "related %s rejects atomic inverse",
  (reason) =>
    setup(`inverse-extra-${reason}`, (ctx, responses) => {
      ctx.sql.exec(
        "INSERT INTO groups(id,name,note_ids,created_at,updated_at) VALUES (?1,'original',?2,'now','now')",
        OP2,
        JSON.stringify([N1, N2]),
      );
      start(ctx, OP, [N1]);
      moveHandlers["note:move:commit"](ctx, {
        type: "note:move:commit",
        operationId: OP,
        delta: { x: 600, y: 0 },
      });
      if (reason === "aba") {
        ctx.sql.exec(
          "INSERT INTO groups(id,name,note_ids,created_at,updated_at) VALUES (?1,'peer',?2,'now','now')",
          OP2,
          JSON.stringify([N1, N2]),
        );
        ctx.sql.exec("DELETE FROM groups WHERE id=?1", OP2);
      }
      if (reason === "outsider-lock")
        ctx.sql.exec(
          "INSERT INTO note_move_locks(note_id,operation_id) VALUES (?1,?2)",
          N2,
          OP,
        );
      const before = [findNote(ctx.sql, N1), findNote(ctx.sql, N2)];
      if (reason === "forged-position") {
        ctx.sql.exec("UPDATE notes SET x=x+1 WHERE id=?1", N1);
        ctx.sql.exec("UPDATE notes SET x=x-1 WHERE id=?1", N1);
        const result = responses.at(-1);
        if (result?.type !== "note:move:result" || !result.receipt)
          throw new Error("missing");
        moveHandlers["note:move:inverse"](ctx, {
          type: "note:move:inverse",
          operationId: "77777777-7777-4777-8777-777777777777",
          sourceOperationId: OP,
          expectedGroupRevision: result.receipt.groupRevisionAfter,
          expectedTargets: result.receipt.affected.map((t) => ({
            ...t,
            positionRevision:
              findNote(ctx.sql, t.noteId)?.position_revision ?? 0,
          })),
        });
      } else
        inverse(ctx, responses, OP, "77777777-7777-4777-8777-777777777777");
      expect(responses.at(-1)).toMatchObject({ status: "rejected" });
      expect(findNote(ctx.sql, N1)?.x).toBe(before[0]?.x);
      expect(findNote(ctx.sql, N2)).toEqual(before[1]);
    }),
);

it("unrelated regrouping preserves the related group revision", () =>
  setup("inverse-group-diff", (ctx, responses) => {
    ctx.sql.exec(
      "INSERT INTO groups(id,name,note_ids,created_at,updated_at) VALUES (?1,'original',?2,'now','now')",
      OP2,
      JSON.stringify([N1, N2]),
    );
    start(ctx);
    commit(ctx);
    saveGroups(ctx.storage, [
      ...listGroups(ctx.sql),
      {
        id: "88888888-8888-4888-8888-888888888888",
        name: "unrelated",
        noteIds: [A, B],
      },
    ]);
    inverse(ctx, responses);
    expect(responses.at(-1)).toMatchObject({ status: "accepted" });
  }));

// 本番で移動の失敗を理由の種類ごとに数える（#1401）。付箋の本文・ルーム・利用者・操作の ID は残さない。
describe("移動の失敗の記録", () => {
  afterEach(() => vi.restoreAllMocks());
  function recordFailures() {
    const spy = vi.spyOn(console, "info").mockImplementation(() => {});
    return () =>
      spy.mock.calls.filter(
        ([entry]) =>
          typeof entry === "object" &&
          entry !== null &&
          (entry as { event?: unknown }).event === "note_move_failed",
      );
  }
  it("相手が先に動かした付箋の開始を断ったとき、理由の種類だけを1行残す", () =>
    setup("move-failure-log-revision", (ctx) => {
      const failures = recordFailures();
      moveHandlers["note:move:start"](ctx, {
        type: "note:move:start",
        operationId: OP,
        expectedPhaseRevision: Number(
          ctx.sql.exec("SELECT phase_revision FROM room_state").one()
            .phase_revision,
        ),
        expectedGroupRevision: 0,
        expectedMapRevision: 0,
        coordinateSpace: "canvas",
        targets: [{ noteId: N2, positionRevision: 99, visibilityRevision: 0 }],
      });
      expect(failures().at(-1)).toEqual([
        {
          event: "note_move_failed",
          operation: "start",
          status: "rejected",
          kind: "note-revision",
        },
      ]);
      const logged = JSON.stringify(failures());
      for (const secret of [A, B, N1, N2, OP, OP2, "test"])
        expect(logged).not.toContain(secret);
    }));
  it("相手の移動が保存待ちの付箋の開始を断ったとき note-locked を残す", () =>
    setup("move-failure-log-lock", (ctx) => {
      const failures = recordFailures();
      start(ctx, OP, [N2]);
      let attachment: SocketAttachment = {
        userId: B,
        sessionExpiresAt: Math.floor(Date.now() / 1000) + 600,
      };
      const ws = {
        deserializeAttachment: () => attachment,
        serializeAttachment: (next: SocketAttachment) => {
          attachment = next;
        },
        readyState: 1,
        send: () => {},
      } as unknown as WebSocket;
      start({ ...ctx, userId: B, ws }, OP2);
      expect(failures()).toEqual([
        [
          {
            event: "note_move_failed",
            operation: "start",
            status: "rejected",
            kind: "note-locked",
          },
        ],
      ]);
    }));
  it("開始の上限を超えたとき rate-limited を残す", () =>
    setup("move-failure-log-rate", (ctx) => {
      for (let index = 0; index < MOVE_OPERATIONS_PER_MINUTE; index += 1)
        ctx.sql.exec(
          "INSERT INTO note_move_operations(operation_id,user_id,connection_id,request_json,state,lease_until,created_at) VALUES (?1,?2,'old','{}','accepted',0,?3)",
          crypto.randomUUID(),
          A,
          Date.now(),
        );
      const failures = recordFailures();
      start(ctx, OP, [N1]);
      expect(failures().map(([entry]) => entry)).toEqual([
        expect.objectContaining({ operation: "start", kind: "rate-limited" }),
      ]);
    }));
  it("期限切れは期限が来たときに1回だけ残し、後の commit では重ねない", () =>
    setup("move-failure-log-lease", (ctx) => {
      const failures = recordFailures();
      start(ctx);
      ctx.sql.exec(
        "UPDATE note_move_operations SET lease_until=0 WHERE operation_id=?1",
        OP,
      );
      expireMoveOperations(ctx.sql);
      commit(ctx);
      expect(failures()).toEqual([
        [
          {
            event: "note_move_failed",
            operation: "lease",
            status: "expired",
            kind: "lease-expired",
          },
        ],
      ]);
    }));
  it("保存に失敗した commit は save-failed を残す", () =>
    setup("move-failure-log-save", (ctx) => {
      ctx.sql.exec(
        "INSERT INTO groups(id,name,note_ids,created_at,updated_at) VALUES (?1,'分類',?2,'now','now')",
        OP2,
        JSON.stringify([N1, N2]),
      );
      start(ctx, OP, [N1]);
      ctx.sql.exec(
        "CREATE TRIGGER reject_move_group BEFORE DELETE ON groups BEGIN SELECT RAISE(ABORT, 'injected'); END",
      );
      const failures = recordFailures();
      moveHandlers["note:move:commit"](ctx, {
        type: "note:move:commit",
        operationId: OP,
        delta: { x: 600, y: 0 },
      });
      expect(failures().map(([entry]) => entry)).toEqual([
        expect.objectContaining({ operation: "commit", kind: "save-failed" }),
      ]);
    }));
  it("タイマーが止まった後の取り消しは inverse の timer-stopped を残す", () =>
    setup("move-failure-log-inverse", (ctx, responses) => {
      start(ctx);
      commit(ctx);
      saveTimerState(ctx.sql, { status: "idle" });
      const failures = recordFailures();
      inverse(ctx, responses);
      expect(failures().map(([entry]) => entry)).toEqual([
        expect.objectContaining({
          operation: "inverse",
          kind: "timer-stopped",
        }),
      ]);
    }));
  it("見えない分類を巻き込む確定は save-failed ではなく invisible-group を残す", () =>
    setup("move-failure-log-invisible-group", (ctx) => {
      ctx.sql.exec(
        "UPDATE notes SET visibility='private',author_id=?1 WHERE id=?2",
        B,
        N2,
      );
      ctx.sql.exec(
        "INSERT INTO groups(id,name,note_ids,created_at,updated_at) VALUES (?1,'secret classification',?2,'now','now')",
        OP2,
        JSON.stringify([N1, N2]),
      );
      start(ctx, OP, [N1]);
      const failures = recordFailures();
      moveHandlers["note:move:commit"](ctx, {
        type: "note:move:commit",
        operationId: OP,
        delta: { x: 600, y: 0 },
      });
      expect(failures()).toEqual([
        [
          {
            event: "note_move_failed",
            operation: "commit",
            status: "rejected",
            kind: "invisible-group",
          },
        ],
      ]);
      expect(JSON.stringify(failures())).not.toContain("secret");
    }));
  it("再接続した後の送り直しと取り消しは other-connection を残す", () =>
    setup("move-failure-log-reconnect", (ctx, responses) => {
      start(ctx);
      const attachment = ctx.ws.deserializeAttachment() as SocketAttachment;
      ctx.ws.serializeAttachment({
        ...attachment,
        moveConnectionId: crypto.randomUUID(),
        activeMoveOperationId: undefined,
      });
      const failures = recordFailures();
      start(ctx);
      ctx.ws.serializeAttachment(attachment);
      commit(ctx);
      ctx.ws.serializeAttachment({
        ...attachment,
        moveConnectionId: crypto.randomUUID(),
        activeMoveOperationId: undefined,
      });
      inverse(ctx, responses);
      expect(failures().map(([entry]) => entry)).toEqual([
        expect.objectContaining({
          operation: "start",
          kind: "other-connection",
        }),
        expect.objectContaining({
          operation: "inverse",
          kind: "other-connection",
        }),
      ]);
    }));
  it("退室した人の取り消しは history-conflict ではなく not-permitted を残す", () =>
    setup("move-failure-log-inverse-member", (ctx, responses) => {
      start(ctx);
      commit(ctx);
      ctx.sql.exec("DELETE FROM members WHERE user_id=?1", A);
      const failures = recordFailures();
      inverse(ctx, responses);
      expect(failures().map(([entry]) => entry)).toEqual([
        expect.objectContaining({
          operation: "inverse",
          kind: "not-permitted",
        }),
      ]);
    }));
  it("受理と本人の取消は記録しない", () =>
    setup("move-failure-log-none", (ctx) => {
      const failures = recordFailures();
      start(ctx);
      commit(ctx);
      start(ctx, OP2, [N1]);
      moveHandlers["note:move:cancel"](ctx, {
        type: "note:move:cancel",
        operationId: OP2,
      });
      expect(failures()).toEqual([]);
    }));
  it("通知を受けて本人側が取り消したとき、理由の種類だけを1行残す", () =>
    setup("move-failure-log-client-cancel", (ctx) => {
      const failures = recordFailures();
      start(ctx);
      moveHandlers["note:move:cancel"](ctx, {
        type: "note:move:cancel",
        operationId: OP,
        reason: "note-changed",
      });
      expect(failures().map(([entry]) => entry)).toEqual([
        {
          event: "note_move_failed",
          operation: "cancel",
          status: "cancelled",
          kind: "note-changed",
        },
      ]);
      const logged = JSON.stringify(failures());
      for (const secret of [A, B, N1, N2, OP, OP2, "test"])
        expect(logged).not.toContain(secret);
    }));
  it("取り消す移動が無い・終わっているときは、理由が付いていても残さない", () =>
    setup("move-failure-log-client-cancel-none", (ctx) => {
      const failures = recordFailures();
      moveHandlers["note:move:cancel"](ctx, {
        type: "note:move:cancel",
        operationId: OP,
        reason: "phase-changed",
      });
      start(ctx);
      commit(ctx);
      moveHandlers["note:move:cancel"](ctx, {
        type: "note:move:cancel",
        operationId: OP,
        reason: "phase-changed",
      });
      expect(failures()).toEqual([]);
    }));
});

describe("ステップが進む直前に離した移動", () => {
  // 1-2 で離した移動を、1-3 へ進んでタイマーが止まった直後に送る（#1442）。
  async function advanceFromSharing(
    ctx: HandlerCtx,
    enteredAt = Date.now(),
  ): Promise<number> {
    savePhase(ctx.sql, { kind: "step", phase: 1, step: 2 });
    const released = Number(
      ctx.sql.exec("SELECT phase_revision FROM room_state WHERE id=1").one()
        .phase_revision,
    );
    recordProgressTransition(
      ctx.sql,
      { kind: "step", phase: 1, step: 2 },
      { kind: "step", phase: 1, step: 3 },
      "next",
      enteredAt,
      () => ({}) as never,
    );
    savePhase(ctx.sql, { kind: "step", phase: 1, step: 3 });
    saveTimerState(ctx.sql, { status: "idle" });
    return released;
  }
  function startMessage(
    ctx: HandlerCtx,
    operationId: string,
    releasedPhaseRevision?: number,
  ) {
    const row = ctx.sql
      .exec(
        "SELECT phase_revision, group_revision, map_revision FROM room_state WHERE id=1",
      )
      .one();
    return JSON.stringify({
      type: "note:move:start",
      operationId,
      expectedPhaseRevision: Number(row.phase_revision),
      expectedGroupRevision: Number(row.group_revision),
      expectedMapRevision: Number(row.map_revision),
      coordinateSpace: "canvas",
      targets: [
        {
          noteId: N1,
          positionRevision: findNote(ctx.sql, N1)?.position_revision ?? 0,
          visibilityRevision: findNote(ctx.sql, N1)?.visibility_revision ?? 0,
        },
      ],
      ...(releasedPhaseRevision === undefined ? {} : { releasedPhaseRevision }),
    });
  }
  function collect(ctx: HandlerCtx): ServerMessage[] {
    const sent: ServerMessage[] = [];
    ctx.ws.send = (data) =>
      sent.push(JSON.parse(String(data)) as ServerMessage);
    return sent;
  }
  const commitMessage = (operationId: string) =>
    JSON.stringify({
      type: "note:move:commit",
      operationId,
      delta: { x: 300, y: 0 },
    });

  it("前のステップの版を添えた移動は、タイマーが止まった新しいステップでも保存する", () =>
    setup("released-before-step-advance", async (ctx, _responses, instance) => {
      const released = await advanceFromSharing(ctx);
      const sent = collect(ctx);
      await instance.webSocketMessage(ctx.ws, startMessage(ctx, OP, released));
      await instance.webSocketMessage(ctx.ws, commitMessage(OP));
      expect(sent).toContainEqual(
        expect.objectContaining({
          type: "note:move:result",
          operationId: OP,
          status: "accepted",
        }),
      );
      expect(findNote(ctx.sql, N1)?.x).toBe(400);
    }));

  it("新しいステップで始めた移動は、今までどおりタイマーを待つ", () =>
    setup("new-move-after-step-advance", async (ctx, _responses, instance) => {
      await advanceFromSharing(ctx);
      const sent = collect(ctx);
      await instance.webSocketMessage(ctx.ws, startMessage(ctx, OP));
      expect(sent.at(-1)).toMatchObject({
        type: "error",
        message: "タイマーが動作していないため、ボードを操作できません。",
      });
      expect(findNote(ctx.sql, N1)?.x).toBe(100);
    }));

  it.each([
    ["2つ前のステップの版", -1, 0],
    ["進んでから時間がたった", 0, 60_000],
  ] as const)("%sを添えた移動は受け付けない", (_label, offset, elapsed) =>
    setup(
      `released-too-old-${elapsed}-${offset}`,
      async (ctx, _responses, instance) => {
        const released = await advanceFromSharing(ctx, Date.now() - elapsed);
        const sent = collect(ctx);
        await instance.webSocketMessage(
          ctx.ws,
          startMessage(ctx, OP, released + offset),
        );
        await instance.webSocketMessage(ctx.ws, commitMessage(OP));
        expect(sent).not.toContainEqual(
          expect.objectContaining({ status: "accepted" }),
        );
        expect(findNote(ctx.sql, N1)?.x).toBe(100);
      },
    ),
  );
});
