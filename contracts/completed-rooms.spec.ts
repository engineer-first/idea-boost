import { describe, expect, it } from "vitest";
import {
  CompletedRoomDeletedSchema,
  CompletedRoomSchema,
  LeaveRoomRequestSchema,
} from "./completed-rooms";

it.each([undefined, "retain", "discard"])(
  "本人退出の%sで閲覧権を消す指定を受け付けない",
  (outcomeAccess) => {
    expect(LeaveRoomRequestSchema.parse({ outcomeAccess }).outcomeAccess).toBe(
      "retain",
    );
  },
);
it("不正な閲覧権は拒否する", () => {
  expect(
    LeaveRoomRequestSchema.safeParse({ outcomeAccess: "unknown" }).success,
  ).toBe(false);
});
it("管理者が消した成果の応答は、理由と消した日時だけを受け付ける", () => {
  const deleted = {
    error: "この成果は、管理者が削除しました。",
    reason: "deleted_by_admin",
    deletedAt: 1_764_547_200_000,
  };
  expect(CompletedRoomDeletedSchema.parse(deleted)).toEqual(deleted);
  expect(
    CompletedRoomDeletedSchema.safeParse({ ...deleted, reason: "expired" })
      .success,
  ).toBe(false);
  expect(
    CompletedRoomDeletedSchema.safeParse({ ...deleted, deletedAt: undefined })
      .success,
  ).toBe(false);
  // 消した人や本文を応答に足さない。
  expect(
    CompletedRoomDeletedSchema.safeParse({ ...deleted, requestedBy: "x" })
      .success,
  ).toBe(false);
});

describe("完了した部屋の決定", () => {
  const room = (phases: number[], sceneCount = 5) => ({
    roomId: "11111111-1111-4111-8111-111111111111",
    idea: "朝市",
    completedAt: 1,
    expiresAt: 2,
    decisions: phases.map((phase) => ({
      phase,
      noteId: `n${phase}`,
      content: `決定${phase}`,
    })),
    scenes: Array.from({ length: sceneCount }, () => ({
      kind: "idea-decision",
      recordedAt: null,
      status: "before-recording",
    })),
  });
  it("フリーボードのように、決めたアイデアだけの完了も受け付ける", () => {
    expect(CompletedRoomSchema.safeParse(room([3], 1)).success).toBe(true);
    expect(CompletedRoomSchema.safeParse(room([1, 2, 3])).success).toBe(true);
  });
  it("決定が無い・アイデアが無い・同じフェーズが重なる完了は受け付けない", () => {
    expect(CompletedRoomSchema.safeParse(room([])).success).toBe(false);
    expect(CompletedRoomSchema.safeParse(room([1, 2])).success).toBe(false);
    expect(CompletedRoomSchema.safeParse(room([3, 3])).success).toBe(false);
    expect(CompletedRoomSchema.safeParse(room([3], 0)).success).toBe(false);
  });
});
