import { describe, expect, it } from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { canDeleteBoardNote, getBoardPermissions } from "./board-permissions";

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
