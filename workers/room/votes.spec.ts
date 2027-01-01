// 票の消し方・数え方が、ほかの人・ほかの付箋・ほかの種類・ほかのフェーズの票を巻き込まないこと。
import { describe, expect, it } from "vitest";
import {
  DOT_VOTE_LIMITS,
  type DotVoteKind,
} from "../../contracts/room-protocol";
import { runInRoomDO } from "../test-helpers";
import { insertNote } from "./notes";
import {
  addUserNoteVote,
  addVoteSticker,
  countNoteVotes,
  countUserNoteVotes,
  countUserVotes,
  deleteNoteVotes,
  findVoteSticker,
  hasCastAnyVote,
  hasCompletedVoting,
  hasReachedVoteLimit,
  listCompletedVoterIds,
  listVoteStickerRows,
  moveVoteSticker,
  removeOneUserNoteVote,
  removeUserNoteVotes,
  removeVoteSticker,
} from "./votes";

const A = "a0000000-0000-4000-8000-000000000001";
const B = "b0000000-0000-4000-8000-000000000002";
const NOTE_1 = "cccccccc-cccc-4ccc-8ccc-000000000001";
const NOTE_2 = "cccccccc-cccc-4ccc-8ccc-000000000002";
// フェーズ 2 の付箋。フェーズごとの上限と完了が混ざらないことに使う。
const NOTE_P2 = "cccccccc-cccc-4ccc-8ccc-000000000003";

type Seed = [
  id: string,
  noteId: string,
  userId: string,
  kind: DotVoteKind,
  second: number,
];
const SEEDS: Seed[] = [
  ["a1-sub", NOTE_1, A, "subjective", 1],
  ["a1-obj-old", NOTE_1, A, "objective", 2],
  ["a1-obj-new", NOTE_1, A, "objective", 3],
  ["b1-obj", NOTE_1, B, "objective", 4],
  ["a2-obj", NOTE_2, A, "objective", 5],
  ["a-p2-sub", NOTE_P2, A, "subjective", 6],
];

let rooms = 0;
function withVotes(run: (sql: SqlStorage) => void): Promise<void> {
  rooms += 1;
  return runInRoomDO(`votes-${rooms}`, (_room, state) => {
    const sql = state.storage.sql;
    for (const [id, phase] of [
      [NOTE_1, 1],
      [NOTE_2, 1],
      [NOTE_P2, 2],
    ] as const)
      insertNote(sql, {
        id,
        author_id: A,
        content: `架空の付箋 ${id.slice(-1)}`,
        visibility: "shared",
        color: "yellow",
        font_size: 14,
        x: 0,
        y: 0,
        stack_order: 0,
        phase,
        excluded: false,
        created_at: "2026-12-08T00:00:00.000Z",
        updated_at: "2026-12-08T00:00:00.000Z",
      });
    for (const [id, noteId, userId, kind, second] of SEEDS)
      sql.exec(
        `INSERT INTO note_vote_stickers (id, note_id, user_id, kind, x, y, created_at)
         VALUES (?1, ?2, ?3, ?4, 0.1, 0.2, ?5)`,
        id,
        noteId,
        userId,
        kind,
        `2026-12-08T00:00:0${second}.000Z`,
      );
    run(sql);
  });
}

const idsOf = (sql: SqlStorage) => listVoteStickerRows(sql).map(({ id }) => id);
const without = (...gone: string[]) =>
  SEEDS.map(([id]) => id).filter((id) => !gone.includes(id));

describe("票を外す・消す操作は、対象の票だけを消す", () => {
  it("シールを 1 枚外しても、ほかのシールは残る", () =>
    withVotes((sql) => {
      removeVoteSticker(sql, "a1-obj-old");
      expect(idsOf(sql)).toEqual(without("a1-obj-old"));
    }));

  it("本人の票をまとめて外しても、ほかの人・ほかの付箋・ほかの種類の票は残る", () =>
    withVotes((sql) => {
      removeUserNoteVotes(sql, NOTE_1, A, "objective");
      expect(idsOf(sql)).toEqual(without("a1-obj-old", "a1-obj-new"));
    }));

  it("本人の票を 1 票だけ外すときは、最後に貼った 1 枚だけが消える", () =>
    withVotes((sql) => {
      expect(removeOneUserNoteVote(sql, NOTE_1, A, "objective")).toBe(true);
      expect(idsOf(sql)).toEqual(without("a1-obj-new"));
    }));

  it("外せる票が無いときは false を返し、ほかの人の票にも触らない", () =>
    withVotes((sql) => {
      expect(removeOneUserNoteVote(sql, NOTE_1, B, "subjective")).toBe(false);
      expect(removeOneUserNoteVote(sql, NOTE_2, B, "objective")).toBe(false);
      expect(idsOf(sql)).toEqual(without());
    }));

  it("付箋を消すと、その付箋の票だけが消える（前の版の保存形式 note_votes も同じ）", () =>
    withVotes((sql) => {
      for (const noteId of [NOTE_1, NOTE_2])
        sql.exec(
          "INSERT INTO note_votes (note_id, user_id, kind, created_at) VALUES (?1, ?2, 'objective', '2026-12-08T00:00:00.000Z')",
          noteId,
          A,
        );
      deleteNoteVotes(sql, NOTE_1);
      expect(idsOf(sql)).toEqual(["a2-obj", "a-p2-sub"]);
      expect(
        sql
          .exec("SELECT note_id FROM note_votes")
          .toArray()
          .map(({ note_id }) => note_id),
      ).toEqual([NOTE_2]);
    }));
});

describe("票を貼る・動かす操作は、ほかの票を書き換えない", () => {
  it("同じ ID のシールは、ほかの人が貼っても上書きしない", () =>
    withVotes((sql) => {
      const before = findVoteSticker(sql, "a1-sub");
      expect(
        addVoteSticker(
          sql,
          { id: "a1-sub", kind: "objective", x: 0.9, y: 0.9 },
          NOTE_2,
          B,
        ),
      ).toBe(false);
      expect(findVoteSticker(sql, "a1-sub")).toEqual(before);
      expect(idsOf(sql)).toEqual(without());
    }));

  it("シールを別の付箋へ動かすと、そのシールの付箋と位置だけが変わり、貼った人と種類は変わらない", () =>
    withVotes((sql) => {
      const others = () =>
        listVoteStickerRows(sql).filter(({ id }) => id !== "a1-obj-old");
      const before = others();
      moveVoteSticker(sql, "a1-obj-old", NOTE_2, 0.5, 0.6);
      expect(findVoteSticker(sql, "a1-obj-old")).toMatchObject({
        note_id: NOTE_2,
        user_id: A,
        kind: "objective",
        x: 0.5,
        y: 0.6,
      });
      expect(others()).toEqual(before);
    }));

  it("位置を持たない票は、本人の同じ種類の枚数だけ右へずらし、0.93 で止める", () =>
    withVotes((sql) => {
      const placed = (kind: DotVoteKind) => {
        const before = new Set(idsOf(sql));
        addUserNoteVote(sql, NOTE_2, B, kind);
        return listVoteStickerRows(sql, NOTE_2).find(
          ({ id }) => !before.has(id),
        );
      };
      const objective = [1, 2, 3, 4].map(() => placed("objective"));
      expect(objective.map((row) => row?.x)).toEqual([
        expect.closeTo(0.72),
        expect.closeTo(0.8),
        expect.closeTo(0.88),
        0.93,
      ]);
      expect(objective.every((row) => row?.user_id === B)).toBe(true);
      expect(placed("subjective")?.x).toBe(0.62);
    }));
});

describe("票の数は、人・付箋・種類・フェーズを分けて数える", () => {
  it("付箋ごと・本人ごと・フェーズごとの数が混ざらない", () =>
    withVotes((sql) => {
      expect(countNoteVotes(sql, NOTE_1, "objective")).toBe(3);
      expect(countNoteVotes(sql, NOTE_1, "subjective")).toBe(1);
      expect(countUserNoteVotes(sql, NOTE_1, A, "objective")).toBe(2);
      expect(countUserNoteVotes(sql, NOTE_1, B, "objective")).toBe(1);
      expect(countUserVotes(sql, A, "objective", 1)).toBe(3);
      expect(countUserVotes(sql, A, "objective", 2)).toBe(0);
      expect(countUserVotes(sql, B, "objective", 1)).toBe(1);
      expect(listVoteStickerRows(sql, NOTE_2).map(({ id }) => id)).toEqual([
        "a2-obj",
      ]);
    }));

  it("上限は本人のそのフェーズの票だけで決まり、ちょうど上限で届いたことになる", () =>
    withVotes((sql) => {
      expect(DOT_VOTE_LIMITS).toEqual({ subjective: 1, objective: 3 });
      expect(hasReachedVoteLimit(sql, A, "objective", 1)).toBe(true);
      expect(hasReachedVoteLimit(sql, A, "objective", 2)).toBe(false);
      expect(hasReachedVoteLimit(sql, A, "subjective", 2)).toBe(true);
      expect(hasReachedVoteLimit(sql, B, "objective", 1)).toBe(false);
      removeVoteSticker(sql, "a1-obj-new");
      expect(hasReachedVoteLimit(sql, A, "objective", 1)).toBe(false);
    }));

  it("2 種類とも使い切った人だけが完了で、上限を超えた壊れた票は完了にしない", () =>
    withVotes((sql) => {
      expect(hasCompletedVoting(sql, A, 1)).toBe(true);
      expect(hasCompletedVoting(sql, A, 2)).toBe(false);
      expect(hasCompletedVoting(sql, B, 1)).toBe(false);
      addUserNoteVote(sql, NOTE_2, A, "objective");
      expect(hasCompletedVoting(sql, A, 1)).toBe(false);
    }));

  it("1 票でも入れたかは、どちらの種類の票でも本人のそのフェーズだけで決まる", () =>
    withVotes((sql) => {
      expect(hasCastAnyVote(sql, B, 1)).toBe(true);
      expect(hasCastAnyVote(sql, B, 2)).toBe(false);
      expect(hasCastAnyVote(sql, A, 2)).toBe(true);
    }));

  it("完了した人の一覧には、在籍している人だけを参加順に入れる（抜けた人の票が残っていても出さない）", () =>
    withVotes((sql) => {
      expect(listCompletedVoterIds(sql, 1)).toEqual([]);
      for (const [userId, joinedAt] of [
        [A, "2026-12-08T00:00:02.000Z"],
        [B, "2026-12-08T00:00:01.000Z"],
      ])
        sql.exec(
          "INSERT INTO members (user_id, name, joined_at) VALUES (?1, '架空の人', ?2)",
          userId,
          joinedAt,
        );
      expect(listCompletedVoterIds(sql, 1)).toEqual([A]);
      addUserNoteVote(sql, NOTE_2, B, "subjective");
      addUserNoteVote(sql, NOTE_2, B, "objective");
      addUserNoteVote(sql, NOTE_2, B, "objective");
      expect(listCompletedVoterIds(sql, 1)).toEqual([B, A]);
    }));
});
