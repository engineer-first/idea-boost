import { describe, expect, it } from "vitest";
import type { RoomPhase } from "../../contracts/phase";
import { ROOM_FLOW, type StepKind } from "../../contracts/room-flow";
import type { ClientMessage } from "../../contracts/room-protocol";
import {
  getBoardMutationForbiddenMessage,
  listAllowedBoardMutations,
} from "./message-rules";

// 並べ替えた流れ（ADR 0045）では、許す操作を位置でなくステップの種類で決める。
const at = (phase: 1 | 2 | 3, step: number, stepKind?: StepKind): RoomPhase =>
  ({ kind: "step", phase, step, stepKind }) as RoomPhase;

const create: ClientMessage = {
  type: "note:create",
  noteId: "11111111-1111-4111-8111-111111111111",
  content: "",
  x: 0,
  y: 0,
} as unknown as ClientMessage;
const decide = {
  type: "note:decide",
  noteId: "11111111-1111-4111-8111-111111111111",
} as unknown as ClientMessage;
const move = {
  type: "note:move",
  noteId: "11111111-1111-4111-8111-111111111111",
  x: 150,
  y: 150,
} as unknown as ClientMessage;

describe("許す操作は、今のステップの種類で決める", () => {
  it("既定の並びのどのステップにも、許す操作の行がある", () => {
    for (const phase of [1, 2, 3] as const)
      for (const [index] of ROOM_FLOW[phase].entries())
        expect(
          listAllowedBoardMutations(at(phase, index + 1)).length,
          `${phase}-${index + 1}`,
        ).toBeGreaterThan(0);
  });

  it("書くを2番目に置いても、書くステップとして付箋を作れる", () => {
    expect(getBoardMutationForbiddenMessage(at(1, 2, "write"), create)).toBe(
      null,
    );
    expect(
      getBoardMutationForbiddenMessage(at(1, 1, "share"), create),
    ).not.toBeNull();
  });

  it("決定を先頭に置いても、決定ステップとして決められる", () => {
    expect(getBoardMutationForbiddenMessage(at(2, 1, "decide"), decide)).toBe(
      null,
    );
    expect(
      getBoardMutationForbiddenMessage(at(2, 4, "vote"), decide),
    ).not.toBeNull();
  });

  it("アイデアの2軸を別の位置に置いても、2軸の外の位置は拒む", () => {
    expect(getBoardMutationForbiddenMessage(at(3, 4, "map"), move)).toMatch(
      /0〜100/,
    );
    expect(
      getBoardMutationForbiddenMessage(at(3, 3, "vote"), move),
    ).not.toMatch(/0〜100/);
  });

  it("種類を添えないときは、今の固定の並びで決める（今と同じ）", () => {
    expect(getBoardMutationForbiddenMessage(at(1, 1), create)).toBe(null);
    expect(getBoardMutationForbiddenMessage(at(1, 5), decide)).toBe(null);
    expect(getBoardMutationForbiddenMessage(at(3, 3), move)).toMatch(/0〜100/);
  });
});
