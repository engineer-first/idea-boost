import { expect, it } from "vitest";
import {
  CompletedRoomDeletedSchema,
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
