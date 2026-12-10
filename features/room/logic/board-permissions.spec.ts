import { describe, expect, it } from "vitest";
import { defaultFlowSteps } from "@/contracts/flow-steps";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import {
  canDeleteBoardNote,
  canRewriteBoardNote,
  getBoardPermissions,
} from "./board-permissions";

describe("getBoardPermissions", () => {
  it.each([
    [1, 4, false],
    [2, 3, true],
    [3, 4, false],
  ] as const)(
    "%i-%iの投票中の付箋移動許可は%jになる",
    (phase, step, canMoveNote) => {
      expect(getBoardPermissions(buildPhaseStep(step, phase))).toMatchObject({
        canMoveNote,
        canEditNote: false,
        canDeleteNote: false,
        canGroupNote: false,
        canVote: true,
      });
    },
  );

  it.each([
    [1, 5],
    [2, 4],
    [3, 5],
  ] as const)(
    "フェーズ%i Step%i の決定ステップだけ候補外操作を許可する",
    (phase, step) => {
      expect(getBoardPermissions(buildPhaseStep(step, phase))).toMatchObject({
        canExcludeNote: true,
        canRestoreNote: true,
      });
    },
  );

  it.each([
    [1, 4],
    [2, 3],
    [3, 4],
  ] as const)(
    "フェーズ%i Step%i の投票ステップでは候補外操作を許可しない",
    (phase, step) => {
      expect(getBoardPermissions(buildPhaseStep(step, phase))).toMatchObject({
        canExcludeNote: false,
        canRestoreNote: false,
      });
    },
  );

  it("フェーズ3のStep2〜5は、グループ操作を除きフェーズ1のStep2〜5と同じ流れを使う", () => {
    expect(getBoardPermissions(buildPhaseStep(2, 3))).toEqual(
      getBoardPermissions(buildPhaseStep(2)),
    );
    expect(getBoardPermissions(buildPhaseStep(3, 3))).toEqual({
      ...getBoardPermissions(buildPhaseStep(3)),
      canGroupNote: false,
    });
    expect(getBoardPermissions(buildPhaseStep(4, 3))).toEqual(
      getBoardPermissions(buildPhaseStep(4)),
    );
    expect(getBoardPermissions(buildPhaseStep(5, 3))).toEqual(
      getBoardPermissions(buildPhaseStep(5)),
    );
  });
});

it.each([
  [1, 5],
  [2, 4],
  [3, 5],
] as const)(
  "%i-%iの候補は採用後も移動でき、候補と採用の変更は止める",
  (phase, step) => {
    expect(getBoardPermissions(buildPhaseStep(step, phase)).canMoveNote).toBe(
      true,
    );
    expect(
      getBoardPermissions(buildPhaseStep(step, phase), true),
    ).toMatchObject({
      canMoveNote: true,
      canExcludeNote: false,
      canRestoreNote: false,
      canDecide: false,
    });
  },
);

describe("フリーボード", () => {
  it("付箋を書く・直す・動かす・消すことと、まとめたグループの名前を直すこと、いつでも決めることができ、マイ付箋の欄と常設の投票は出さない", () => {
    expect(getBoardPermissions({ kind: "free" })).toEqual({
      showPrivateToolbar: false,
      canCreateNote: true,
      canEditNote: true,
      canDeleteNote: true,
      canMoveNote: true,
      canExcludeNote: false,
      canRestoreNote: false,
      canGroupNote: true,
      canShowVote: false,
      canVote: false,
      canDecide: true,
    });
  });

  it("決めた後は、取り消すまで別の付箋を決められない", () => {
    expect(getBoardPermissions({ kind: "free" }, true).canDecide).toBe(false);
  });
});

describe("canDeleteBoardNote", () => {
  const me = "11111111-1111-4111-8111-111111111111";
  const other = "22222222-2222-4222-8222-222222222222";
  const note = (authorId: string, excluded = false) => ({ authorId, excluded });

  it("フリーボードでは自分の付箋だけ消せる", () => {
    expect(canDeleteBoardNote({ kind: "free" }, note(me), me)).toBe(true);
    expect(canDeleteBoardNote({ kind: "free" }, note(other), me)).toBe(false);
  });

  it("流れに沿って進めるときは、書くステップ以外で外していない付箋を消せる", () => {
    expect(canDeleteBoardNote(buildPhaseStep(2, 1), note(other), me)).toBe(
      true,
    );
    expect(canDeleteBoardNote(buildPhaseStep(1, 1), note(me), me)).toBe(false);
    expect(canDeleteBoardNote(buildPhaseStep(2, 1), note(me, true), me)).toBe(
      false,
    );
    expect(canDeleteBoardNote({ kind: "lobby" }, note(me), me)).toBe(false);
  });
});

describe("並べ替えたルームの操作（位置でなく種類で引く）", () => {
  const arranged = (
    phase: 1 | 2 | 3,
    step: number,
    stepKind: "write" | "share" | "group" | "vote" | "map" | "decide",
    stepId: string,
  ) => ({ kind: "step" as const, phase, step, stepKind, stepId });

  it.each(defaultFlowSteps([], 1).map((item) => [item.id, item] as const))(
    "おすすめの並びの %s は、識別子と種類を持っても今の位置と同じ操作になる",
    (_, item) => {
      const step = Number(item.id.split("-")[1]);
      expect(
        getBoardPermissions(arranged(item.phase, step, item.kind, item.id)),
      ).toEqual(getBoardPermissions(buildPhaseStep(step, item.phase)));
    },
  );

  it("課題の2番目に置いた投票は、投票の操作になる（共有の操作にならない）", () => {
    expect(getBoardPermissions(arranged(1, 2, "vote", "1-4"))).toEqual(
      getBoardPermissions(buildPhaseStep(4, 1)),
    );
  });

  it("足したステップは、同じフェーズの同じ種類の操作になる", () => {
    expect(getBoardPermissions(arranged(2, 5, "vote", "xv"))).toEqual(
      getBoardPermissions(buildPhaseStep(3, 2)),
    );
  });

  it("並べ替えて2番目にした書くステップでは、板の付箋を消さない", () => {
    expect(
      canDeleteBoardNote(
        arranged(1, 2, "write", "1-1"),
        { authorId: "a", excluded: false },
        "a",
      ),
    ).toBe(false);
    expect(
      canDeleteBoardNote(
        arranged(1, 1, "share", "1-2"),
        { authorId: "a", excluded: false },
        "a",
      ),
    ).toBe(true);
  });
});

describe("canRewriteBoardNote", () => {
  const me = "11111111-1111-4111-8111-111111111111";
  const other = "22222222-2222-4222-8222-222222222222";
  const note = (
    authorId: string,
    extra: { excluded?: boolean; contentLocked?: true; id?: string } = {},
  ) => ({
    id: "n1",
    authorId,
    excluded: false,
    visibility: "shared" as const,
    ...extra,
  });
  const free = { kind: "free" } as const;

  it("フリーボードでは、板にいる人なら誰の付箋でも直せる", () => {
    expect(canRewriteBoardNote(free, note(other), me)).toBe(true);
    expect(canRewriteBoardNote(free, note(me), me)).toBe(true);
  });

  it("フリーボードでも、投票モードの間と、決めた付箋・票が入った付箋は直せない", () => {
    expect(canRewriteBoardNote(free, note(me), me, { voting: true })).toBe(
      false,
    );
    expect(
      canRewriteBoardNote(free, note(me), me, { decidedNoteId: "n1" }),
    ).toBe(false);
    expect(
      canRewriteBoardNote(free, note(me, { contentLocked: true }), me),
    ).toBe(false);
  });

  it("本流では、共有のステップで書いた本人だけが直せる", () => {
    const share = buildPhaseStep(2, 1);
    expect(canRewriteBoardNote(share, note(me), me)).toBe(true);
    expect(canRewriteBoardNote(share, note(other), me)).toBe(false);
    expect(
      canRewriteBoardNote(share, note(me, { contentLocked: true }), me),
    ).toBe(false);
    expect(canRewriteBoardNote(share, note(me, { excluded: true }), me)).toBe(
      false,
    );
  });

  it("本流でも、AI が書いた付箋は人が直せる", () => {
    expect(
      canRewriteBoardNote(
        buildPhaseStep(2, 1),
        { ...note(other), aiAuthored: true },
        me,
      ),
    ).toBe(true);
  });

  it("本流の書く・投票・決定のステップでは、板の付箋を直せない", () => {
    expect(canRewriteBoardNote(buildPhaseStep(1, 1), note(me), me)).toBe(false);
    expect(canRewriteBoardNote(buildPhaseStep(4, 1), note(me), me)).toBe(false);
    expect(canRewriteBoardNote(buildPhaseStep(5, 1), note(me), me)).toBe(false);
  });
});
