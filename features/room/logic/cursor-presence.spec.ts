import { describe, expect, it } from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import type { ServerMessage } from "@/contracts/room-protocol";
import {
  applyCursorPresenceMessage,
  isCursorPresenceAllowed,
  isRemoteCursorIdle,
  type RemoteCursorPresence,
} from "./cursor-presence";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

function update(
  userId = OTHER,
): Extract<ServerMessage, { type: "cursor:updated" }> {
  return {
    type: "cursor:updated",
    cursor: {
      userId,
      name: "Taro Yamada",
      color: "green",
      x: 120,
      y: 240,
      draggingNoteId: null,
    },
  };
}

describe("cursor presence reducer", () => {
  it("他ユーザーの最新位置を受信時刻とともに追加・更新する", () => {
    const phase = buildPhaseStep(2);
    const first = applyCursorPresenceMessage([], update(), ME, phase, 1_000);
    const second = applyCursorPresenceMessage(
      first,
      update(),
      ME,
      phase,
      1_500,
    );

    expect(second).toEqual([
      expect.objectContaining({ userId: OTHER, x: 120, lastSeenAt: 1_500 }),
    ]);
  });

  it("自分自身のカーソルは状態へ追加しない", () => {
    expect(
      applyCursorPresenceMessage([], update(ME), ME, buildPhaseStep(2), 1_000),
    ).toEqual([]);
  });

  it("ステルス投票への遷移、退出、切断通知で対象を消す", () => {
    const cursor: RemoteCursorPresence = {
      ...update().cursor,
      lastSeenAt: 1_000,
    };
    expect(
      applyCursorPresenceMessage(
        [cursor],
        { type: "phase:updated", phaseRevision: 0, phase: buildPhaseStep(4) },
        ME,
        buildPhaseStep(2),
        2_000,
      ),
    ).toEqual([]);
    expect(
      applyCursorPresenceMessage(
        [cursor],
        { type: "member_left", userId: OTHER },
        ME,
        buildPhaseStep(2),
        2_000,
      ),
    ).toEqual([]);
    expect(
      applyCursorPresenceMessage(
        [cursor],
        { type: "cursor:left", userId: OTHER },
        ME,
        buildPhaseStep(2),
        2_000,
      ),
    ).toEqual([]);
  });

  it("共有へ入るときは、前のステップで見えていたカーソルを残さない", () => {
    const cursor = { ...update().cursor, lastSeenAt: 1_000 };
    const enter = (step: 2 | 3) =>
      applyCursorPresenceMessage(
        [cursor],
        {
          type: "phase:updated",
          phaseRevision: 0,
          phase: buildPhaseStep(step),
        },
        ME,
        buildPhaseStep(step),
        2_000,
      );
    expect(enter(2)).toEqual([]);
    expect(enter(3)).toEqual([cursor]);
  });

  it("共有では、付箋を置いた人のカーソルをすぐ消す", () => {
    const cursor = {
      ...update().cursor,
      draggingNoteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      lastSeenAt: 1_000,
    };
    const drop = (step: 2 | 3) =>
      applyCursorPresenceMessage(
        [cursor],
        { type: "cursor:drag-ended", userId: cursor.userId },
        ME,
        buildPhaseStep(step),
        2_000,
      );
    expect(drop(2)).toEqual([]);
    expect(drop(3)).toEqual([{ ...cursor, draggingNoteId: null }]);
  });

  it("再接続 snapshot は一時的なカーソル状態を復元しない", () => {
    const cursor: RemoteCursorPresence = {
      ...update().cursor,
      lastSeenAt: 1_000,
    };
    const snapshot = {
      type: "snapshot",
      phaseRevision: 0,
      notes: [],
      members: [],
      phase: buildPhaseStep(2),

      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "idle" },
      serverNow: 2_000,
    } satisfies ServerMessage;
    expect(
      applyCursorPresenceMessage(
        [cursor],
        snapshot,
        ME,
        buildPhaseStep(2),
        2_000,
      ),
    ).toEqual([]);
  });

  it("同じユーザーの別接続でドラッグが終わってもカーソルを残して操作対象だけ解除する", () => {
    const cursor: RemoteCursorPresence = {
      ...update().cursor,
      draggingNoteId: "33333333-3333-4333-8333-333333333333",
      lastSeenAt: 1_000,
    };

    expect(
      applyCursorPresenceMessage(
        [cursor],
        { type: "cursor:drag-ended", userId: OTHER },
        ME,
        buildPhaseStep(3),
        2_000,
      ),
    ).toEqual([{ ...cursor, draggingNoteId: null }]);
  });
});

describe("cursor presence policy", () => {
  it("共有作業ステップだけを許可し、個人執筆とステルス投票を拒否する", () => {
    expect(isCursorPresenceAllowed(buildPhaseStep(2))).toBe(true);
    expect(isCursorPresenceAllowed(buildPhaseStep(3))).toBe(true);
    expect(isCursorPresenceAllowed(buildPhaseStep(1))).toBe(false);
    expect(isCursorPresenceAllowed(buildPhaseStep(4))).toBe(false);
  });

  it("一定時間動かないカーソルを idle と判定する", () => {
    expect(isRemoteCursorIdle({ lastSeenAt: 1_000 }, 3_999)).toBe(false);
    expect(isRemoteCursorIdle({ lastSeenAt: 1_000 }, 4_000)).toBe(true);
  });
});

it("静止中のカーソルも同じuserIdの改名で表示だけ更新する", () => {
  const cursor = {
    userId: "other",
    name: "以前",
    color: "yellow" as const,
    x: 10,
    y: 20,
    draggingNoteId: null,
    lastSeenAt: 100,
  };
  expect(
    applyCursorPresenceMessage(
      [cursor],
      {
        type: "member:renamed",
        member: { userId: cursor.userId, name: "現在", color: cursor.color },
        operationId: "op",
      },
      "self",
      { kind: "step", phase: 1, step: 3 },
      200,
    ),
  ).toEqual([{ ...cursor, name: "現在" }]);
});

it("旧接続の操作単位cleanupを受信しても新接続のdrag表示を維持する", () => {
  const cursor: RemoteCursorPresence = {
    ...update().cursor,
    draggingNoteId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    lastSeenAt: 1000,
  };
  const cleanup: ServerMessage[] = [
    {
      type: "notes:move-ended",
      operationId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    },
  ];
  const after = cleanup.reduce(
    (cursors, message) =>
      applyCursorPresenceMessage(cursors, message, ME, buildPhaseStep(2), 2000),
    [cursor],
  );
  expect(after).toEqual([cursor]);
});
