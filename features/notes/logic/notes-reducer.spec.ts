import { describe, expect, it } from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import type { ServerMessage } from "@/contracts/room-protocol";
import {
  addVoteStickerLocally,
  applyServerMessage,
  moveVoteStickerLocally,
  type Note,
  removeOneNoteVoteLocally,
  removeVoteStickerLocally,
  resetNoteVoteLocally,
  restoreVoteStickerLocally,
  voteNoteLocally,
} from "./notes-reducer";

const USER_ID = "11111111-1111-4111-8111-111111111111";

const note: Note = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  authorId: USER_ID,
  content: "hello",
  contentRevision: 0,
  visibility: "shared",
  excluded: false,
  color: "yellow",
  fontSize: 14,
  x: 10,
  y: 20,
  stackOrder: 0,
  createdAt: "2026-07-03T00:00:00.000Z",
  updatedAt: "2026-07-03T00:00:00.000Z",
  dotVotes: {
    subjective: { count: 0, votedByMe: false, ownCount: 0 },
    objective: { count: 0, votedByMe: false, ownCount: 0 },
  },
  dotVoteStickers: [],
};

function makeNote(overrides: Partial<Note> = {}): Note {
  return { ...note, ...overrides };
}

describe("applyServerMessage", () => {
  it("timer:updated は付箋配列を同じ参照のまま変更しない", () => {
    const notes = [note];
    const result = applyServerMessage(
      notes,
      {
        type: "timer:updated",
        timer: { status: "paused", remainingMs: 30_000, durationMs: 60_000 },
        serverNow: 1_000,
      },
      { draggingNoteId: null },
    );
    expect(result).toBe(notes);
  });

  it("idea-map:state は付箋配列を同じ参照のまま変更しない", () => {
    const notes = [note];
    const message: ServerMessage = {
      type: "idea-map:state",
      sizeLevel: 2,
      initialized: true,
      isDragging: true,
    };

    const result = applyServerMessage(notes, message, { draggingNoteId: null });

    expect(result).toBe(notes);
  });

  it("snapshotで付箋を丸ごと置き換える", () => {
    const message: ServerMessage = {
      type: "snapshot",
      phaseRevision: 0,
      notes: [note],
      members: [],
      phase: buildPhaseStep(1),

      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "idle" },
      serverNow: 1_000,
    };

    const result = applyServerMessage([], message, { draggingNoteId: null });

    expect(result).toEqual([note]);
  });

  it("snapshotはドラッグ中でも丸ごと上書きする", () => {
    const existing = makeNote({ x: 100, y: 100 });
    const snapshotNote = makeNote({ x: 0, y: 0 });
    const message: ServerMessage = {
      type: "snapshot",
      phaseRevision: 0,
      notes: [snapshotNote],
      members: [],
      phase: buildPhaseStep(1),

      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "idle" },
      serverNow: 1_000,
    };

    const result = applyServerMessage([existing], message, {
      draggingNoteId: note.id,
    });

    expect(result).toEqual([snapshotNote]);
  });

  it("note:insertedで新しい付箋を追加する", () => {
    const message: ServerMessage = { type: "note:inserted", note };

    const result = applyServerMessage([], message, { draggingNoteId: null });

    expect(result).toEqual([note]);
  });

  it("note:insertedで既に同じIDの付箋があれば置き換える（冪等）", () => {
    const existing = makeNote({ content: "old" });
    const incoming = makeNote({ content: "new" });
    const message: ServerMessage = { type: "note:inserted", note: incoming };

    const result = applyServerMessage([existing], message, {
      draggingNoteId: null,
    });

    expect(result).toEqual([incoming]);
  });

  it("note:inserted・note:updated・note:deletedは、IDの違う付箋に触らない", () => {
    const other = makeNote({ id: "other", content: "ほかの人の付箋" });
    const incoming = makeNote({ content: "new" });
    const apply = (message: ServerMessage) =>
      applyServerMessage([note, other], message, { draggingNoteId: null });

    expect(apply({ type: "note:inserted", note: incoming })).toEqual([
      incoming,
      other,
    ]);
    expect(apply({ type: "note:updated", note: incoming })).toEqual([
      incoming,
      other,
    ]);
    expect(apply({ type: "note:deleted", noteId: note.id })).toEqual([other]);
  });

  it("note:updatedで既存の付箋を更新する", () => {
    const existing = makeNote({ content: "old", x: 0, y: 0 });
    const updated = makeNote({ content: "new", x: 50, y: 60 });
    const message: ServerMessage = { type: "note:updated", note: updated };

    const result = applyServerMessage([existing], message, {
      draggingNoteId: null,
    });

    expect(result).toEqual([updated]);
  });

  it("note:updatedで候補外状態を座標を変えずに同期する", () => {
    const existing = makeNote({ excluded: false, x: 10, y: 20 });
    const excluded = makeNote({ excluded: true, x: 10, y: 20 });

    const result = applyServerMessage(
      [existing],
      { type: "note:updated", note: excluded },
      { draggingNoteId: null },
    );

    expect(result).toEqual([excluded]);
  });

  it("note:updatedが古い自分の投票状態を持つ場合はローカルの選択状態を保持する", () => {
    const existing = makeNote({
      dotVotes: {
        subjective: { count: 1, votedByMe: true, ownCount: 1 },
        objective: { count: 1, votedByMe: true, ownCount: 1 },
      },
    });
    const incoming = makeNote({
      dotVotes: {
        subjective: { count: 0, votedByMe: false, ownCount: 0 },
        objective: { count: 1, votedByMe: true, ownCount: 1 },
      },
    });

    const result = applyServerMessage(
      [existing],
      { type: "note:updated", note: incoming },
      { draggingNoteId: null, pendingVoteKinds: new Set(["subjective"]) },
    );

    expect(result[0].dotVotes.subjective).toEqual({
      count: 1,
      votedByMe: true,
      ownCount: 1,
    });
    expect(result[0].dotVotes.objective).toEqual({
      count: 1,
      votedByMe: true,
      ownCount: 1,
    });
  });

  it("自分の票が届く前の古いnote:updatedでも、ほかの人の票は足し、投票中に隠した票数は復元しない", () => {
    const mine = { count: 2, votedByMe: true, ownCount: 2 };
    const none = { votedByMe: false, ownCount: 0 };
    const existing = makeNote({
      dotVotes: { subjective: none, objective: mine },
    });
    const apply = (objective: Note["dotVotes"]["objective"]) =>
      applyServerMessage(
        [existing],
        {
          type: "note:updated",
          note: makeNote({ dotVotes: { subjective: none, objective } }),
        },
        { draggingNoteId: null, pendingVoteKinds: new Set(["objective"]) },
      )[0]?.dotVotes.objective;

    // サーバーは自分の 1 票とほかの人の 3 票まで数えた。手元の 2 票目を足して 5 票。
    expect(apply({ count: 4, votedByMe: true, ownCount: 1 })).toEqual({
      count: 5,
      votedByMe: true,
      ownCount: 2,
    });
    expect(apply(none)).toEqual({ votedByMe: true, ownCount: 2 });
  });

  it("自分がドラッグ中の付箋に対するnote:updatedは位置(x, y)を無視し、他フィールドのみ反映する", () => {
    const existing = makeNote({ content: "old", x: 100, y: 100 });
    // サーバーからの反射（エコー）が古い位置を運んでくる想定
    const echoed = makeNote({ content: "new-content", x: 0, y: 0 });
    const message: ServerMessage = { type: "note:updated", note: echoed };

    const result = applyServerMessage([existing], message, {
      draggingNoteId: note.id,
    });

    expect(result).toEqual([
      makeNote({ content: "new-content", x: 100, y: 100 }),
    ]);
  });

  it("note:deletedで付箋を取り除く", () => {
    const existing = makeNote();
    const message: ServerMessage = {
      type: "note:deleted",
      noteId: existing.id,
    };

    const result = applyServerMessage([existing], message, {
      draggingNoteId: null,
    });

    expect(result).toEqual([]);
  });

  it("存在しない付箋IDへのnote:updated/note:deletedは何もしない", () => {
    const existing = makeNote();

    const updateResult = applyServerMessage(
      [existing],
      { type: "note:updated", note: makeNote({ id: "unknown" }) },
      { draggingNoteId: null },
    );
    expect(updateResult).toEqual([existing]);

    const deleteResult = applyServerMessage(
      [existing],
      { type: "note:deleted", noteId: "unknown" },
      { draggingNoteId: null },
    );
    expect(deleteResult).toEqual([existing]);
  });

  it("errorメッセージはnotesをそのまま返す（副作用はコンテナの責務）", () => {
    const existing = makeNote();
    const message: ServerMessage = {
      type: "error",
      code: "forbidden",
      message: "この操作を行う権限がありません。",
    };

    const result = applyServerMessage([existing], message, {
      draggingNoteId: null,
    });

    expect(result).toEqual([existing]);
  });

  it("decision:updated は決定UIが未実装の間も付箋配列を変更しない", () => {
    const existing = makeNote();
    const notes = [existing];
    const result = applyServerMessage(
      notes,
      {
        type: "decision:updated",
        decision: {
          phase: 1,
          noteId: existing.id,
          decidedBy: USER_ID,
        },
      },
      { draggingNoteId: null },
    );

    expect(result).toBe(notes);
    expect(result).toEqual([existing]);
  });
});

describe("voteNoteLocally", () => {
  it("集計が未公開の付箋へ楽観投票しても count を復元しない", () => {
    const hidden = makeNote({
      dotVotes: {
        subjective: { votedByMe: false, ownCount: 0 },
        objective: { votedByMe: false, ownCount: 0 },
      },
    });

    const result = voteNoteLocally([hidden], hidden.id, "subjective");

    expect(result.accepted).toBe(true);
    expect(result.notes[0]?.dotVotes.subjective).toEqual({
      votedByMe: true,
      ownCount: 1,
    });
    expect(result.notes[0]?.dotVotes.subjective).not.toHaveProperty("count");
  });
});

describe("シールの位置を持たない票の付け外し", () => {
  const none = { count: 2, votedByMe: false, ownCount: 0 };
  const other = makeNote({ id: "other" });
  const withVotes = (dotVotes: Partial<Note["dotVotes"]>) =>
    makeNote({ dotVotes: { subjective: none, objective: none, ...dotVotes } });

  it("押した付箋の、押した種類の票だけを 1 票増やす", () => {
    const target = withVotes({});
    const result = voteNoteLocally([other, target], target.id, "objective");
    expect(result).toEqual({
      accepted: true,
      notes: [
        other,
        withVotes({ objective: { count: 3, votedByMe: true, ownCount: 1 } }),
      ],
    });
  });

  it("1 人の上限（客観 3 票）は付箋をまたいで数え、超える票を受け付けない", () => {
    const two = { count: 2, votedByMe: true, ownCount: 2 };
    const one = { count: 1, votedByMe: true, ownCount: 1 };
    const target = withVotes({ objective: one });
    const full = [
      makeNote({ id: "other", dotVotes: { subjective: none, objective: two } }),
      target,
    ];
    const rejected = voteNoteLocally(full, target.id, "objective");
    expect(rejected.accepted).toBe(false);
    expect(rejected.notes).toBe(full);
  });

  it("主観は同じ付箋をもう一度押すと取り消し、ほかの人の票は残す", () => {
    const target = withVotes({
      subjective: { count: 3, votedByMe: true, ownCount: 1 },
    });
    expect(voteNoteLocally([other, target], target.id, "subjective")).toEqual({
      accepted: true,
      notes: [other, withVotes({})],
    });
  });

  it("まとめて外すと自分の票だけが 0 に、1 票だけ外すと残りの票が残る", () => {
    const target = withVotes({
      objective: { count: 5, votedByMe: true, ownCount: 2 },
    });
    const notes = [other, target];
    expect(resetNoteVoteLocally(notes, target.id, "objective")).toEqual({
      accepted: true,
      notes: [
        other,
        withVotes({ objective: { count: 3, votedByMe: false, ownCount: 0 } }),
      ],
    });
    const once = removeOneNoteVoteLocally(notes, target.id, "objective");
    expect(once).toEqual({
      accepted: true,
      notes: [
        other,
        withVotes({ objective: { count: 4, votedByMe: true, ownCount: 1 } }),
      ],
    });
    const twice = removeOneNoteVoteLocally(once.notes, target.id, "objective");
    expect(twice.notes[1]?.dotVotes.objective).toEqual({
      count: 3,
      votedByMe: false,
      ownCount: 0,
    });
  });

  it("消えた付箋・自分の票が無い付箋への操作は受け付けず、付箋を変えない", () => {
    const notes = [withVotes({})];
    for (const result of [
      voteNoteLocally(notes, "unknown", "objective"),
      resetNoteVoteLocally(notes, "unknown", "objective"),
      removeOneNoteVoteLocally(notes, "unknown", "objective"),
      resetNoteVoteLocally(notes, note.id, "objective"),
      removeOneNoteVoteLocally(notes, note.id, "objective"),
    ]) {
      expect(result.accepted).toBe(false);
      expect(result.notes).toBe(notes);
    }
  });
});

describe("moveVoteStickerLocally", () => {
  it("同じシールを別の付箋へ移し、付箋ごとの投票集計も移す", () => {
    const sticker = {
      id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      kind: "objective" as const,
      x: 0.2,
      y: 0.3,
    };
    const source = makeNote({
      id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      dotVotes: {
        subjective: { count: 0, votedByMe: false, ownCount: 0 },
        objective: { count: 1, votedByMe: true, ownCount: 1 },
      },
      dotVoteStickers: [sticker],
    });
    const target = makeNote({
      id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
    });
    const result = moveVoteStickerLocally(
      [source, target],
      sticker.id,
      target.id,
      0.8,
      0.9,
    );

    expect(result.accepted).toBe(true);
    expect(result.notes[0]?.dotVoteStickers).toEqual([]);
    expect(result.notes[1]?.dotVoteStickers).toEqual([
      { ...sticker, x: 0.8, y: 0.9 },
    ]);
    expect(result.notes[0]?.dotVotes.objective).toEqual({
      count: 0,
      votedByMe: false,
      ownCount: 0,
    });
    expect(result.notes[1]?.dotVotes.objective).toEqual({
      count: 1,
      votedByMe: true,
      ownCount: 1,
    });
  });
});

describe("シールを貼る・はがす・動かす・戻す", () => {
  const none = { count: 2, votedByMe: false, ownCount: 0 };
  const buildSticker = (id: string) => ({
    id,
    kind: "objective" as const,
    x: 0.2,
    y: 0.3,
  });
  // ほかの人の客観票が 2 票ある付箋に、自分のシールを貼った状態。
  const withStickers = (id: string, ...stickerIds: string[]) =>
    makeNote({
      id,
      dotVotes: {
        subjective: none,
        objective: {
          count: 2 + stickerIds.length,
          votedByMe: stickerIds.length > 0,
          ownCount: stickerIds.length,
        },
      },
      dotVoteStickers: stickerIds.map(buildSticker),
    });

  it("貼ると、その付箋だけにシールと 1 票が増える", () => {
    expect(
      addVoteStickerLocally(
        [withStickers("a"), withStickers("b", "s1")],
        "b",
        buildSticker("s2"),
      ),
    ).toEqual({
      accepted: true,
      notes: [withStickers("a"), withStickers("b", "s1", "s2")],
    });
  });

  it("1 人の上限（客観 3 枚）は付箋をまたいで数え、4 枚目を貼らない", () => {
    const notes = [withStickers("a", "s1", "s2"), withStickers("b", "s3")];
    const result = addVoteStickerLocally(notes, "b", buildSticker("s4"));
    expect(result.accepted).toBe(false);
    expect(result.notes).toBe(notes);
  });

  it("はがすと、選んだ 1 枚だけが消え、残りのシールとほかの人の票は残る", () => {
    const notes = [withStickers("a", "s1"), withStickers("b", "s2", "s3")];
    const once = removeVoteStickerLocally(notes, "s3");
    expect(once).toEqual({
      accepted: true,
      notes: [withStickers("a", "s1"), withStickers("b", "s2")],
    });
    expect(removeVoteStickerLocally(once.notes, "s2").notes).toEqual([
      withStickers("a", "s1"),
      withStickers("b"),
    ]);
  });

  it("主観と客観の両方を貼った付箋からはがすと、はがした種類の票だけが減る", () => {
    const subjective = { ...buildSticker("s1"), kind: "subjective" as const };
    const both = withStickers("a", "s2");
    const target = {
      ...both,
      dotVotes: {
        ...both.dotVotes,
        subjective: { count: 3, votedByMe: true, ownCount: 1 },
      },
      dotVoteStickers: [subjective, buildSticker("s2")],
    };
    const [result] = removeVoteStickerLocally([target], "s2").notes;
    expect(result?.dotVotes).toEqual({
      subjective: target.dotVotes.subjective,
      objective: none,
    });
    expect(result?.dotVoteStickers).toEqual([subjective]);
  });

  it("別の付箋へ動かすと、選んだ 1 枚だけが移り、残りのシールとほかの付箋は変わらない", () => {
    const notes = [
      withStickers("a", "s1"),
      withStickers("b", "s2", "s3"),
      withStickers("c"),
    ];
    const { x, y } = buildSticker("s3");
    expect(moveVoteStickerLocally(notes, "s3", "c", x, y)).toEqual({
      accepted: true,
      notes: [
        withStickers("a", "s1"),
        withStickers("b", "s2"),
        withStickers("c", "s3"),
      ],
    });
  });

  it("同じ付箋の中で動かすと、選んだシールの位置だけが変わり、票数は変わらない", () => {
    const other = withStickers("a", "s1");
    const target = withStickers("b", "s2", "s3");
    expect(
      moveVoteStickerLocally([other, target], "s3", "b", 0.8, 0.9),
    ).toEqual({
      accepted: true,
      notes: [
        other,
        {
          ...target,
          dotVoteStickers: [
            buildSticker("s2"),
            { ...buildSticker("s3"), x: 0.8, y: 0.9 },
          ],
        },
      ],
    });
  });

  it("取り消しが拒否されたシールは元の付箋へ戻し、もうあるシールは重ねない", () => {
    const notes = [withStickers("a"), withStickers("b", "s1")];
    const restored = restoreVoteStickerLocally(notes, "b", buildSticker("s2"));
    expect(restored).toEqual({
      accepted: true,
      notes: [withStickers("a"), withStickers("b", "s1", "s2")],
    });
    const again = restoreVoteStickerLocally(
      restored.notes,
      "b",
      buildSticker("s2"),
    );
    expect(again.accepted).toBe(false);
    expect(again.notes).toBe(restored.notes);
  });

  it("消えた付箋・はがした後のシールへの操作は受け付けず、付箋を変えない", () => {
    const notes = [withStickers("a", "s1")];
    for (const result of [
      addVoteStickerLocally(notes, "unknown", buildSticker("s2")),
      removeVoteStickerLocally(notes, "unknown"),
      moveVoteStickerLocally(notes, "unknown", "a", 0, 0),
      moveVoteStickerLocally(notes, "s1", "unknown", 0, 0),
      restoreVoteStickerLocally(notes, "unknown", buildSticker("s2")),
    ]) {
      expect(result.accepted).toBe(false);
      expect(result.notes).toBe(notes);
    }
  });
});
