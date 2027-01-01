// 部屋のデータの持ち方の重さを測る（npm run perf:room）。CI の必須チェックには入れない。
// workerd の中では処理中に時計が進まないため、時間ではなく、1 回の操作で RoomDO が流す
// SQL の回数・読んだ行数と、送るデータの大きさを数える。架空の付箋 N 枚の部屋で、
// 部屋を開くとき（snapshot）・付箋を動かしている間（notes:move-preview）・
// 動かし終わり（notes:moved）・カーソルの移動（cursor:updated）を測る。
// 使い方と読み方は docs/development/performance.md。
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { ClientMessage } from "../../contracts/room-protocol";
import {
  createRoomAs,
  runInRoomDO,
  sessionCookieFor,
  type TestUser,
} from "../test-helpers";
import { RoomBroadcaster, type SocketAttachment } from "./broadcast";
import type { HandlerCtx } from "./handler-context";
import { moveHandlers } from "./move-operations";
import { findNote, insertNote } from "./notes";
import { savePhase } from "./phase-store";
import { presenceHandlers } from "./presence";
import { saveTimerState } from "./timer";

const COUNTS = [20, 100, 300];
const OWNER: TestUser = {
  sub: "f0000000-0000-4000-8000-000000000001",
  email: "perf-owner@example.test",
  name: "計測の人",
};
const PEER = "f0000000-0000-4000-8000-000000000002";

function perfNoteId(index: number): string {
  return `eeeeeeee-eeee-4eee-8eee-${String(index).padStart(12, "0")}`;
}

type SqlCount = { queries: number; rowsRead: number; rowsWritten: number };

// SqlStorage.exec を包み、呼ばれた回数と読み書きした行数を数える。
function countSql(sql: SqlStorage): { stop(): SqlCount } {
  const original = sql.exec;
  const cursors: SqlStorageCursor<Record<string, SqlStorageValue>>[] = [];
  Object.defineProperty(sql, "exec", {
    configurable: true,
    value: (query: string, ...bindings: unknown[]) => {
      const cursor = original.call(sql, query, ...bindings);
      cursors.push(cursor);
      return cursor;
    },
  });
  return {
    stop() {
      Object.defineProperty(sql, "exec", {
        configurable: true,
        value: original,
      });
      return {
        queries: cursors.length,
        rowsRead: cursors.reduce((sum, cursor) => sum + cursor.rowsRead, 0),
        rowsWritten: cursors.reduce(
          (sum, cursor) => sum + cursor.rowsWritten,
          0,
        ),
      };
    },
  };
}

function seedNotes(sql: SqlStorage, count: number): void {
  sql.exec(
    "INSERT OR IGNORE INTO members(user_id) VALUES (?1), (?2)",
    OWNER.sub,
    PEER,
  );
  savePhase(sql, { kind: "step", phase: 1, step: 3 });
  saveTimerState(sql, {
    status: "running",
    endsAt: Date.now() + 600_000,
    durationMs: 600_000,
  });
  const columns = Math.ceil(Math.sqrt(count * 1.6));
  for (let index = 0; index < count; index += 1)
    insertNote(sql, {
      id: perfNoteId(index),
      author_id: index % 2 === 0 ? OWNER.sub : PEER,
      content: `架空の付箋 ${index + 1}：計測のための文`,
      visibility: "shared",
      color: "yellow",
      font_size: 14,
      x: 120 + (index % columns) * 220,
      y: 160 + Math.floor(index / columns) * 200,
      stack_order: index,
      phase: 1,
      excluded: false,
      created_at: "2026-12-08T00:00:00.000Z",
      updated_at: "2026-12-08T00:00:00.000Z",
    });
}

// 本人と、同じ部屋にいるほかの参加者 viewers 人の接続を持つ HandlerCtx。
function handlerCtx(sql: SqlStorage, storage: DurableObjectStorage) {
  let attachment: SocketAttachment = {
    userId: OWNER.sub,
    sessionExpiresAt: Math.floor(Date.now() / 1000) + 600,
  };
  const sentBytes: number[] = [];
  const self = {
    deserializeAttachment: () => attachment,
    serializeAttachment: (next: SocketAttachment) => {
      attachment = next;
    },
    readyState: 1,
    send: () => {},
  } as unknown as WebSocket;
  const peer = {
    deserializeAttachment: () => ({
      userId: PEER,
      sessionExpiresAt: Math.floor(Date.now() / 1000) + 600,
    }),
    readyState: 1,
    send: (payload: string) => sentBytes.push(payload.length),
  } as unknown as WebSocket;
  const ctx: HandlerCtx = {
    sql,
    storage,
    userId: OWNER.sub,
    ws: self,
    reply: () => {},
    broadcaster: new RoomBroadcaster({ getWebSockets: () => [self, peer] }),
    refreshSnapshots: () => {},
  };
  return { ctx, sentBytes };
}

function startMove(ctx: HandlerCtx, operationId: string, ids: string[]) {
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
    coordinateSpace: "canvas",
    targets: ids.map((noteId) => ({
      noteId,
      positionRevision: findNote(ctx.sql, noteId)?.position_revision ?? 0,
      visibilityRevision: findNote(ctx.sql, noteId)?.visibility_revision ?? 0,
    })),
  } as ClientMessage & { type: "note:move:start" });
}

type Row = { scenario: string; notes: number; bytes: number } & SqlCount;
const rows: Row[] = [];

describe.each(COUNTS)("付箋 %i 枚の部屋", (count) => {
  it("部屋を開く・付箋を動かす・カーソルを動かすときの SQL とデータ量", async () => {
    const { roomId } = await createRoomAs(OWNER);
    await runInRoomDO(roomId, (_room, state) =>
      seedNotes(state.storage.sql, count),
    );

    // 部屋を開く：WebSocket をつないで最初に届く snapshot。
    const counter = await runInRoomDO(roomId, (_room, state) =>
      countSql(state.storage.sql),
    );
    const res = await exports.default.fetch(
      `https://api.test/api/rooms/${roomId}/ws`,
      {
        headers: {
          Upgrade: "websocket",
          Cookie: await sessionCookieFor(OWNER),
        },
      },
    );
    expect(res.status).toBe(101);
    const ws = res.webSocket;
    if (!ws) throw new Error("webSocket がありません。");
    const snapshotBytes = await new Promise<number>((resolve) => {
      ws.addEventListener("message", (event) => {
        const data = String(event.data);
        if (data.startsWith('{"type":"snapshot"')) resolve(data.length);
      });
      ws.accept();
    });
    const snapshot = await runInRoomDO(roomId, () => counter.stop());
    rows.push({
      scenario: "snapshot（部屋を開く）",
      notes: count,
      bytes: snapshotBytes,
      ...snapshot,
    });
    ws.close();

    await runInRoomDO(roomId, (_room, state) => {
      const sql = state.storage.sql;
      for (const moved of [1, 20]) {
        const { ctx, sentBytes } = handlerCtx(sql, state.storage);
        const ids = Array.from({ length: moved }, (_, i) => perfNoteId(i * 2));
        const operationId = `aaaaaaaa-aaaa-4aaa-8aaa-${String(moved).padStart(12, "0")}`;
        startMove(ctx, operationId, ids);
        sentBytes.length = 0;
        const preview = countSql(sql);
        moveHandlers["note:move:preview"](ctx, {
          type: "note:move:preview",
          operationId,
          delta: { x: 10, y: 5 },
        } as ClientMessage & { type: "note:move:preview" });
        rows.push({
          scenario: `move-preview（${moved} 枚を動かす間の 1 回）`,
          notes: count,
          bytes: sentBytes.reduce((sum, bytes) => sum + bytes, 0),
          ...preview.stop(),
        });
        sentBytes.length = 0;
        const commit = countSql(sql);
        moveHandlers["note:move:commit"](ctx, {
          type: "note:move:commit",
          operationId,
          delta: { x: 20, y: 10 },
        } as ClientMessage & { type: "note:move:commit" });
        rows.push({
          scenario: `move-commit（${moved} 枚を置く）`,
          notes: count,
          bytes: sentBytes.reduce((sum, bytes) => sum + bytes, 0),
          ...commit.stop(),
        });
      }
      const { ctx, sentBytes } = handlerCtx(sql, state.storage);
      const cursor = countSql(sql);
      presenceHandlers["cursor:update"](ctx, {
        type: "cursor:update",
        x: 100,
        y: 100,
      } as ClientMessage & { type: "cursor:update" });
      rows.push({
        scenario: "cursor-update（カーソル 1 回）",
        notes: count,
        bytes: sentBytes.reduce((sum, bytes) => sum + bytes, 0),
        ...cursor.stop(),
      });
    });
  });
});

describe("結果", () => {
  it("表に出す", () => {
    console.log(
      ["scenario\tnotes\tqueries\trowsRead\trowsWritten\tbytes"]
        .concat(
          rows.map(
            (row) =>
              `${row.scenario}\t${row.notes}\t${row.queries}\t${row.rowsRead}\t${row.rowsWritten}\t${row.bytes}`,
          ),
        )
        .join("\n"),
    );
    expect(rows.length).toBeGreaterThan(0);
  });
});
