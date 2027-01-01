import { expect, it } from "vitest";
import type { DotVoteKind } from "@/contracts/room-protocol";
import { buildNote } from "@/contracts/room-protocol.fixture";
import type { Note } from "./notes-reducer";
import { applyPendingVotes, type PendingVoteOperation } from "./pending-votes";

const none = { count: 0, votedByMe: false, ownCount: 0 };
const add = (kind: DotVoteKind, n: number): PendingVoteOperation => ({
  id: `operation-${n}`,
  noteId: "note",
  action: "add",
  kind,
  stickerId: `sticker-${n}`,
  sticker: { id: `sticker-${n}`, kind, x: 0.5, y: 0.5 },
});

function shown(dotVotes: Note["dotVotes"], pending: PendingVoteOperation[]) {
  const note = buildNote({ id: "note", dotVotes });
  return applyPendingVotes([note], new Map([["note", note]]), pending, [
    "note",
  ])[0]?.dotVotes;
}

it("サーバーの票が自分の投票の前の物でも、返事を待つ種類だけ自分の票を足す", () => {
  const objective = { count: 1, votedByMe: true, ownCount: 1 };
  expect(
    shown({ subjective: none, objective }, [add("subjective", 1)]),
  ).toEqual({
    subjective: { count: 1, votedByMe: true, ownCount: 1 },
    objective,
  });
});

it("ほかの人の票に足し、投票中に隠した票数は復元しない", () => {
  // サーバーは自分の 1 票とほかの人の 3 票まで数えた。手元の 2 票目を足して 5 票。
  const counted = { count: 4, votedByMe: true, ownCount: 1 };
  expect(
    shown({ subjective: none, objective: counted }, [add("objective", 2)])
      ?.objective,
  ).toEqual({ count: 5, votedByMe: true, ownCount: 2 });
  const hidden = { votedByMe: false, ownCount: 0 };
  expect(
    shown({ subjective: none, objective: hidden }, [
      add("objective", 1),
      add("objective", 2),
    ])?.objective,
  ).toEqual({ votedByMe: true, ownCount: 2 });
});

it("シールの位置を持たない票を外す操作も、断られるまで 1 票だけ減らして見せる", () => {
  const objective = { count: 3, votedByMe: true, ownCount: 2 };
  const remove: PendingVoteOperation = {
    id: "operation",
    noteId: "note",
    action: "remove",
    kind: "objective",
  };
  expect(shown({ subjective: none, objective }, [remove])?.objective).toEqual({
    count: 2,
    votedByMe: true,
    ownCount: 1,
  });
  expect(shown({ subjective: none, objective }, [])?.objective).toEqual(
    objective,
  );
});
