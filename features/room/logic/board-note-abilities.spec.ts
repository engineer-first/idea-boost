import { expect, it } from "vitest";
import type { RoomPhase } from "@/contracts/phase";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { type BoardNoteMode, boardNoteAbilities } from "./board-note-abilities";
import { getBoardPermissions } from "./board-permissions";

const ME = "11111111-1111-4111-8111-111111111111";
const FREE: RoomPhase = { kind: "free" };
const RESULT = buildPhaseStep(5);
const note = (overrides = {}) =>
  buildNote({ id: "note", authorId: ME, visibility: "shared", ...overrides });
const abilities = (
  phase: RoomPhase,
  mode: Partial<BoardNoteMode> = {},
  noteOverrides = {},
) =>
  boardNoteAbilities(note(noteOverrides), {
    phase,
    permissions: getBoardPermissions(phase, mode.decidedNoteId != null),
    currentUserId: ME,
    decidedNoteId: null,
    disconnected: false,
    blocked: false,
    tool: "select",
    commentToolActive: false,
    multiSelected: false,
    inlineEditing: true,
    freeVoting: false,
    adopting: false,
    excluding: false,
    pickingRunoff: false,
    ...mode,
  });

it("決める付箋は、決定のステップとフリーボードで、決まる前の共有の候補だけ押せる", () => {
  const adopting = { adopting: true };
  expect(abilities(RESULT, adopting).isAdoptTarget).toBe(true);
  expect(abilities(FREE, adopting).isAdoptTarget).toBe(true);
  expect(abilities(buildPhaseStep(4), adopting).isAdoptTarget).toBe(false);
  for (const mode of [
    { decidedNoteId: "other" },
    { disconnected: true },
    { blocked: true },
    { tool: "hand" },
    { commentToolActive: true },
  ] as const)
    expect(
      abilities(RESULT, { ...adopting, ...mode }).isAdoptTarget,
      JSON.stringify(mode),
    ).toBe(false);
  expect(abilities(RESULT, adopting, { excluded: true }).isAdoptTarget).toBe(
    false,
  );
});

it("除外と戻すは、付箋の横のボタンか、手に取ったはんこのどちらか一方で受ける", () => {
  expect(abilities(RESULT)).toMatchObject({
    canExclude: true,
    canRestore: false,
    isExcludeTarget: false,
  });
  expect(abilities(RESULT, {}, { excluded: true })).toMatchObject({
    canExclude: false,
    canRestore: true,
  });
  expect(abilities(RESULT, { excluding: true })).toMatchObject({
    canExclude: false,
    isExcludeTarget: true,
  });
  for (const mode of [{ multiSelected: true }, { pickingRunoff: true }])
    expect(abilities(RESULT, mode).canExclude).toBe(false);
  expect(abilities(RESULT, { decidedNoteId: "other" }).canExclude).toBe(false);
  expect(
    abilities(RESULT, { decidedNoteId: "other", excluding: true })
      .isExcludeTarget,
  ).toBe(false);
});

it("フリーボードで決めた付箋は、取り消すまで書き直さず消さない", () => {
  expect(abilities(FREE)).toMatchObject({
    canEdit: true,
    canDelete: true,
    editingDisabled: false,
  });
  expect(abilities(FREE, { decidedNoteId: "note" })).toMatchObject({
    canEdit: false,
    canDelete: false,
    editingDisabled: true,
  });
  expect(abilities(FREE, { decidedNoteId: "other" })).toMatchObject({
    canEdit: true,
    canDelete: true,
  });
});

it("操作を止めている間は、決選投票の付箋選びのほかは何もできない", () => {
  for (const phase of [FREE, RESULT, buildPhaseStep(3), buildPhaseStep(4)])
    expect(
      abilities(phase, { blocked: true, adopting: true, excluding: true }),
    ).toMatchObject({
      isAdoptTarget: false,
      isExcludeTarget: false,
      canEdit: false,
      canDelete: false,
      canMove: false,
      canExclude: false,
      canRestore: false,
      canVote: false,
    });
  for (const excluded of [false, true])
    expect(abilities(RESULT, { blocked: true }, { excluded })).toMatchObject({
      canExclude: false,
      canRestore: false,
    });
});
