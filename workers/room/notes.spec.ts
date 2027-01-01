import { describe, expect, it } from "vitest";
import { isVotingStep, VOTING_STEP_BY_PHASE } from "../../contracts/phase";
import { runInRoomDO } from "../test-helpers";
import { insertNote, listNotes, type NoteRow, toProtocolNote } from "./notes";
import { savePhase } from "./phase-store";

const A = "a0000000-0000-4000-8000-000000000001";
const B = "b0000000-0000-4000-8000-000000000002";

function noteId(index: number): string {
  return `cccccccc-cccc-4ccc-8ccc-${String(index).padStart(12, "0")}`;
}

function noteRow(index: number): NoteRow {
  return {
    id: noteId(index),
    author_id: index % 2 === 0 ? A : B,
    content: `架空の付箋 ${index}`,
    visibility: "shared",
    color: "yellow",
    font_size: 14,
    x: index * 10,
    y: 0,
    stack_order: index,
    phase: 1,
    excluded: false,
    created_at: "2026-12-08T00:00:00.000Z",
    updated_at: "2026-12-08T00:00:00.000Z",
  };
}

function countQueries<T>(sql: SqlStorage, run: () => T): number {
  const original = sql.exec;
  let queries = 0;
  Object.defineProperty(sql, "exec", {
    configurable: true,
    value: (query: string, ...bindings: unknown[]) => {
      queries += 1;
      return original.call(sql, query, ...bindings);
    },
  });
  try {
    run();
  } finally {
    Object.defineProperty(sql, "exec", { configurable: true, value: original });
  }
  return queries;
}

function seedVotes(sql: SqlStorage): void {
  const stickers: Array<[string, string, string, string, number]> = [
    ["d0000000-0000-4000-8000-000000000001", noteId(0), A, "subjective", 1],
    ["d0000000-0000-4000-8000-000000000002", noteId(0), B, "subjective", 2],
    ["d0000000-0000-4000-8000-000000000003", noteId(0), A, "objective", 3],
    ["d0000000-0000-4000-8000-000000000004", noteId(1), B, "objective", 4],
  ];
  for (const [id, note, user, kind, order] of stickers)
    sql.exec(
      `INSERT INTO note_vote_stickers (id, note_id, user_id, kind, x, y, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6)`,
      id,
      note,
      user,
      kind,
      order / 10,
      `2026-12-08T00:00:0${order}.000Z`,
    );
}

describe("付箋をプロトコルの形にする", () => {
  it("部屋の付箋をまとめて読むとき、SQL の回数は付箋の枚数で増えない", async () => {
    await runInRoomDO("notes-query-count", (_room, state) => {
      const sql = state.storage.sql;
      savePhase(sql, { kind: "step", phase: 1, step: 3 });
      for (let index = 0; index < 3; index += 1)
        insertNote(sql, noteRow(index));
      const few = countQueries(sql, () => listNotes(sql, A, 1));
      for (let index = 3; index < 30; index += 1)
        insertNote(sql, noteRow(index));
      const many = countQueries(sql, () => listNotes(sql, A, 1));
      expect(many).toBe(few);
    });
  });

  it("まとめて読んでも、票数・シール・除外・移動の版を付箋ごとに返し、投票中は本人のシールだけを返す", async () => {
    await runInRoomDO("notes-batch-projection", (_room, state) => {
      const sql = state.storage.sql;
      for (let index = 0; index < 3; index += 1)
        insertNote(sql, noteRow(index));
      seedVotes(sql);
      sql.exec(
        "INSERT INTO note_bulk_exclusions (note_id, operation_id) VALUES (?1, ?2)",
        noteId(1),
        "e0000000-0000-4000-8000-000000000001",
      );
      sql.exec(
        "UPDATE note_move_versions SET position_revision = 3, visibility_revision = 2 WHERE note_id = ?1",
        noteId(2),
      );
      sql.exec(
        "INSERT OR IGNORE INTO note_move_versions (note_id, position_revision, visibility_revision) VALUES (?1, 3, 2)",
        noteId(2),
      );
      const summary = (viewer: string) =>
        listNotes(sql, viewer).map((note) => ({
          dotVotes: note.dotVotes,
          stickers: note.dotVoteStickers.map((sticker) => sticker.id),
          exclusionOperationId: note.exclusionOperationId,
          positionRevision: note.positionRevision,
          visibilityRevision: note.visibilityRevision,
        }));
      const none = { count: 0, votedByMe: false, ownCount: 0 };
      const rest = {
        exclusionOperationId: null,
        positionRevision: 0,
        visibilityRevision: 0,
      };

      savePhase(sql, { kind: "step", phase: 1, step: VOTING_STEP_BY_PHASE[1] });
      expect(
        isVotingStep({ kind: "step", phase: 1, step: VOTING_STEP_BY_PHASE[1] }),
      ).toBe(true);
      expect(summary(A)).toEqual([
        {
          ...rest,
          dotVotes: {
            subjective: { count: 2, votedByMe: true, ownCount: 1 },
            objective: { count: 1, votedByMe: true, ownCount: 1 },
          },
          stickers: [
            "d0000000-0000-4000-8000-000000000001",
            "d0000000-0000-4000-8000-000000000003",
          ],
        },
        {
          ...rest,
          dotVotes: {
            subjective: none,
            objective: { count: 1, votedByMe: false, ownCount: 0 },
          },
          stickers: [],
          exclusionOperationId: "e0000000-0000-4000-8000-000000000001",
        },
        {
          ...rest,
          dotVotes: { subjective: none, objective: none },
          stickers: [],
          positionRevision: 3,
          visibilityRevision: 2,
        },
      ]);
      expect(
        toProtocolNote(sql, noteRow(1), B).dotVoteStickers.map(
          (sticker) => sticker.id,
        ),
      ).toEqual(["d0000000-0000-4000-8000-000000000004"]);

      savePhase(sql, { kind: "step", phase: 2, step: 1 });
      expect(summary(B)[0]?.stickers).toEqual([
        "d0000000-0000-4000-8000-000000000001",
        "d0000000-0000-4000-8000-000000000002",
        "d0000000-0000-4000-8000-000000000003",
      ]);
      expect(summary(B)[0]?.dotVotes.subjective).toEqual({
        count: 2,
        votedByMe: true,
        ownCount: 1,
      });
    });
  });
});
