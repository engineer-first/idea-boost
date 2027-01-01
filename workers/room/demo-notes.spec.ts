import { describe, expect, it } from "vitest";
import { DEMO_NOTE_SET_IDS, DEMO_NOTE_SETS } from "../../contracts/demo-notes";
import { calculateClusters } from "../../contracts/grouping";
import type { ServerMessage } from "../../contracts/room-protocol";
import { runInRoomDO } from "../test-helpers";
import { RoomBroadcaster, type SocketAttachment } from "./broadcast";
import { demoNoteHandlers } from "./demo-notes";
import type { HandlerCtx } from "./handler-context";
import { getBoardMutationForbiddenMessage } from "./message-rules";
import { insertNote, listNotes, listSharedNotes } from "./notes";
import { savePhase } from "./phase-store";

const A = "11111111-1111-4111-8111-111111111111";
const OUTSIDER = "99999999-9999-4999-8999-999999999999";

async function setup(
  name: string,
  test: (h: {
    ctx: HandlerCtx;
    responses: ServerMessage[];
    sql: SqlStorage;
  }) => Promise<void> | void,
  options: { userId?: string; step?: number } = {},
) {
  await runInRoomDO(name, async (_instance, state) => {
    const sql = state.storage.sql;
    sql.exec("INSERT INTO members(user_id) VALUES (?1)", A);
    savePhase(sql, { kind: "step", phase: 1, step: options.step ?? 3 });
    const attachment: SocketAttachment = {
      userId: options.userId ?? A,
      sessionExpiresAt: Math.floor(Date.now() / 1000) + 600,
    };
    const responses: ServerMessage[] = [];
    const ws = {
      deserializeAttachment: () => attachment,
      readyState: 1,
      send: () => {},
    } as unknown as WebSocket;
    const ctx: HandlerCtx = {
      sql,
      storage: state.storage,
      userId: options.userId ?? A,
      ws,
      reply: (response) => responses.push(response),
      broadcaster: new RoomBroadcaster({ getWebSockets: () => [ws] }),
      refreshSnapshots: () => {},
    };
    await test({ ctx, responses, sql });
  });
}

describe("デモ用の付箋のセット", () => {
  it("どのセットも 30〜50 枚で、名前や空の付箋を含まない", () => {
    for (const id of DEMO_NOTE_SET_IDS) {
      const notes = DEMO_NOTE_SETS[id];
      expect(notes.length).toBeGreaterThanOrEqual(30);
      expect(notes.length).toBeLessThanOrEqual(50);
      for (const text of notes) {
        expect(text.trim()).not.toBe("");
        // 人の名前の呼び方（さん・くん・ちゃん）を入れない。
        expect(text).not.toMatch(/さん|くん|ちゃん/);
      }
    }
  });
});

describe("demo:notes:add", () => {
  it("整理のステップ（1-3）で、セットの付箋を共有付箋として盤面に入れる", async () => {
    await setup("demo-notes-add", ({ ctx, sql }) => {
      demoNoteHandlers["demo:notes:add"](ctx, {
        type: "demo:notes:add",
        set: "hackathon",
      });
      const shared = listSharedNotes(sql, 1);
      expect(shared.map((note) => note.content).sort()).toEqual(
        [...DEMO_NOTE_SETS.hackathon].sort(),
      );
      expect(new Set(shared.map((note) => note.authorId))).toEqual(
        new Set([A]),
      );
      // 同じ所に重ねず、散らして置く。
      // 近すぎて自動で 1 つの枠にまとまらないよう、どの 2 枚も離して置く。
      expect(
        calculateClusters(shared).every((cluster) => cluster.length === 1),
      ).toBe(true);
    });
  });

  it("ほかのメンバーがいるルーム（実際の会）には入れない", async () => {
    await setup("demo-notes-shared-room", ({ ctx, responses, sql }) => {
      sql.exec("INSERT INTO members(user_id) VALUES (?1)", OUTSIDER);
      demoNoteHandlers["demo:notes:add"](ctx, {
        type: "demo:notes:add",
        set: "hackathon",
      });
      expect(listSharedNotes(sql, 1)).toEqual([]);
      expect(responses).toContainEqual(
        expect.objectContaining({
          type: "error",
          code: "forbidden",
          kind: "failure",
        }),
      );
    });
  });

  it("同じセットは二度入れない（別のセットは入れられる）", async () => {
    await setup("demo-notes-twice", ({ ctx, responses, sql }) => {
      const add = (set: "hackathon" | "class-retro") =>
        demoNoteHandlers["demo:notes:add"](ctx, {
          type: "demo:notes:add",
          set,
        });
      add("hackathon");
      add("hackathon");
      expect(listSharedNotes(sql, 1)).toHaveLength(
        DEMO_NOTE_SETS.hackathon.length,
      );
      expect(responses).toContainEqual(
        expect.objectContaining({ type: "error", code: "forbidden" }),
      );
      add("class-retro");
      expect(listSharedNotes(sql, 1)).toHaveLength(
        DEMO_NOTE_SETS.hackathon.length + DEMO_NOTE_SETS["class-retro"].length,
      );
    });
  });

  it("終わったルームには入れない", async () => {
    await setup("demo-notes-closed", ({ ctx, responses, sql }) => {
      sql.exec(
        "INSERT INTO room_creation_marker(id, host_id, closed) VALUES (1, ?1, 1)",
        A,
      );
      demoNoteHandlers["demo:notes:add"](ctx, {
        type: "demo:notes:add",
        set: "hackathon",
      });
      expect(listSharedNotes(sql, 1)).toEqual([]);
      expect(responses).toContainEqual(
        expect.objectContaining({ type: "error", code: "forbidden" }),
      );
    });
  });

  it("メンバーでない人は入れられない", async () => {
    await setup(
      "demo-notes-outsider",
      ({ ctx, responses, sql }) => {
        demoNoteHandlers["demo:notes:add"](ctx, {
          type: "demo:notes:add",
          set: "class-retro",
        });
        expect(listNotes(sql, OUTSIDER, 1)).toEqual([]);
        expect(responses).toContainEqual(
          expect.objectContaining({ type: "error", code: "forbidden" }),
        );
      },
      { userId: OUTSIDER },
    );
  });

  it("入れると上限（150 枚）を超えるときは入れない", async () => {
    await setup("demo-notes-limit", ({ ctx, responses, sql }) => {
      for (let i = 0; i < 120; i++)
        insertNote(sql, {
          id: crypto.randomUUID(),
          author_id: A,
          content: `付箋${i}`,
          visibility: "shared",
          color: "yellow",
          font_size: 16,
          x: 0,
          y: 0,
          stack_order: i,
          phase: 1,
          excluded: false,
          created_at: "2026-12-09T00:00:00.000Z",
          updated_at: "2026-12-09T00:00:00.000Z",
        });
      demoNoteHandlers["demo:notes:add"](ctx, {
        type: "demo:notes:add",
        set: "hackathon",
      });
      expect(listSharedNotes(sql, 1)).toHaveLength(120);
      expect(responses).toContainEqual(
        expect.objectContaining({
          type: "error",
          code: "forbidden",
          kind: "failure",
        }),
      );
    });
  });

  it("整理のステップ以外では前段で断る", () => {
    const message = { type: "demo:notes:add", set: "hackathon" } as const;
    expect(
      getBoardMutationForbiddenMessage(
        { kind: "step", phase: 1, step: 3 },
        message,
      ),
    ).toBeNull();
    for (const phase of [
      { kind: "step", phase: 1, step: 1 },
      { kind: "step", phase: 1, step: 2 },
      { kind: "step", phase: 1, step: 4 },
      { kind: "step", phase: 2, step: 2 },
      { kind: "free" },
    ] as const)
      expect(getBoardMutationForbiddenMessage(phase, message)).not.toBeNull();
  });
});
