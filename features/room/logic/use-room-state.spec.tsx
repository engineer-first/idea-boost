// useRoomState（メンバー・進行状態・タイマーのサーバーメッセージ適用）の単体テスト。
// 純関数 reducer 自体の仕様は room-reducer.spec が担うため、ここでは
// 「state への配線」と「入退出 toast の出し分け」だけを検証する。
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const notifyMocks = vi.hoisted(() => ({
  memberJoined: vi.fn(),
  memberLeft: vi.fn(),
  memberRemoved: vi.fn(),
}));
vi.mock("./room-notify", () => ({
  roomNotify: {
    memberJoined: notifyMocks.memberJoined,
    memberLeft: notifyMocks.memberLeft,
    memberRemoved: notifyMocks.memberRemoved,
    roomLeft: vi.fn(),
    roomDisbanded: vi.fn(),
    roomDisbandedBySelf: vi.fn(),
  },
}));

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

import { buildLobbyPhase, buildPhaseStep } from "@/contracts/phase.fixture";
import {
  buildCarryover,
  buildDecision,
  buildMembers,
} from "@/contracts/room-protocol.fixture";
import { useRoomState } from "./use-room-state";

describe("useRoomState", () => {
  beforeEach(() => {
    notifyMocks.memberJoined.mockReset();
    notifyMocks.memberLeft.mockReset();
    notifyMocks.memberRemoved.mockReset();
  });

  function setup() {
    return renderHook(() =>
      useRoomState({ initialMembers: [], initialPhase: buildLobbyPhase() }),
    );
  }

  it("snapshot で members / phase / timer を復元する", () => {
    const { result } = setup();
    const decision = buildDecision();
    act(() =>
      result.current.applyMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: buildMembers(2),
        completedVoterIds: [buildMembers(2)[1]?.userId ?? ""],
        phase: buildPhaseStep(2),

        decision,
        carryovers: [],
        timer: { status: "running", endsAt: 1_000, durationMs: 60_000 },
        serverNow: 500,
      }),
    );

    expect(result.current.members).toHaveLength(2);
    expect(result.current.phase).toEqual(buildPhaseStep(2));
    expect(result.current.timer.status).toBe("running");
    expect(result.current.decision).toEqual(decision);
    expect(result.current.completedVoterIds).toEqual([
      buildMembers(2)[1]?.userId,
    ]);
  });

  it("採用案の決定だけでは成果を公開せず、公開通知と再接続 snapshot を反映する", () => {
    const { result } = setup();
    act(() =>
      result.current.applyMessage({
        type: "decision:updated",
        decision: buildDecision({ phase: 3 }),
      }),
    );
    expect(result.current.outcomePublished).toBe(false);
    act(() =>
      result.current.applyMessage({
        type: "outcome:published",
        published: true,
      }),
    );
    expect(result.current.outcomePublished).toBe(true);
    act(() =>
      result.current.applyMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildPhaseStep(5, 3),

        decision: buildDecision({ phase: 3 }),
        outcomePublished: true,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: 1_000,
      }),
    );
    expect(result.current.outcomePublished).toBe(true);
  });

  it("snapshotと匿名stateから2軸マップのサイズとドラッグ状態を復元する", () => {
    const { result } = setup();
    act(() =>
      result.current.applyMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        phase: buildPhaseStep(3, 2),

        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: 500,
        ideaMapSizeLevel: 4,
        ideaMapSizeInitialized: true,
        ideaMapDragging: true,
      }),
    );
    expect(result.current.ideaMap).toEqual({
      sizeLevel: 4,
      initialized: true,
      isDragging: true,
    });

    act(() =>
      result.current.applyMessage({
        type: "idea-map:state",
        sizeLevel: 5,
        initialized: true,
        isDragging: false,
      }),
    );
    expect(result.current.ideaMap).toEqual({
      sizeLevel: 5,
      initialized: true,
      isDragging: false,
    });
  });

  it("member_vote_status を反映し、フェーズ変更でクリアする", () => {
    const { result } = setup();
    const memberId = buildMembers(1)[0]?.userId ?? "";

    act(() =>
      result.current.applyMessage({
        type: "member_vote_status",
        userId: memberId,
        isComplete: true,
      }),
    );
    expect(result.current.completedVoterIds).toEqual([memberId]);

    act(() =>
      result.current.applyMessage({
        type: "phase:updated",
        phaseRevision: 0,
        phase: buildPhaseStep(5),
      }),
    );
    expect(result.current.completedVoterIds).toEqual([]);
  });

  it("snapshot で carryovers を復元し、phase:updated では維持する", () => {
    const { result } = setup();
    const carryover = buildCarryover();

    act(() =>
      result.current.applyMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: buildMembers(1),
        phase: buildPhaseStep(1, 2),

        decision: null,
        carryovers: [carryover],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: 500,
      }),
    );
    expect(result.current.carryovers).toEqual([carryover]);

    act(() =>
      result.current.applyMessage({
        type: "phase:updated",
        phaseRevision: 0,
        phase: buildPhaseStep(1, 2),
      }),
    );
    expect(result.current.carryovers).toEqual([carryover]);
  });

  it("decision:updated を反映し、phase:updated で決定をクリアする", () => {
    const { result } = setup();
    const decision = buildDecision();

    act(() =>
      result.current.applyMessage({ type: "decision:updated", decision }),
    );
    expect(result.current.decision).toEqual(decision);

    act(() =>
      result.current.applyMessage({
        type: "phase:updated",
        phaseRevision: 0,
        phase: buildPhaseStep(2),
      }),
    );
    expect(result.current.decision).toBeNull();
  });

  it("共有中の採用フォーカスを反映し、確定で解除する", () => {
    const { result } = setup();
    const noteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

    act(() =>
      result.current.applyMessage({
        type: "adoption-focus:updated",
        noteId,
      }),
    );
    expect(result.current.adoptionFocusNoteId).toBe(noteId);

    act(() =>
      result.current.applyMessage({
        type: "decision:updated",
        decision: buildDecision({ noteId }),
      }),
    );
    expect(result.current.adoptionFocusNoteId).toBeNull();
  });

  it("member_joined で追加し、memberJoined を toast する", () => {
    const { result } = setup();
    act(() =>
      result.current.applyMessage({
        type: "member_joined",
        member: { userId: "u1", name: "Taro", color: "yellow" },
      }),
    );

    expect(result.current.members).toHaveLength(1);
    expect(notifyMocks.memberJoined).toHaveBeenCalledWith(
      "Taro",
      expect.any(Function),
    );
  });

  it("member_left は除去前の一覧から名前を引いて memberLeft を toast する", () => {
    const { result } = setup();
    act(() =>
      result.current.applyMessage({
        type: "member_joined",
        member: { userId: "u1", name: "Taro", color: "yellow" },
      }),
    );
    act(() =>
      result.current.applyMessage({ type: "member_left", userId: "u1" }),
    );

    expect(result.current.members).toHaveLength(0);
    expect(notifyMocks.memberLeft).toHaveBeenCalledWith(
      "Taro",
      expect.any(Function),
    );
  });

  it("外された member_left は、外した本人とそれ以外で言い分け、退出とは区別する", () => {
    const { result } = renderHook(() =>
      useRoomState({
        initialMembers: [
          { userId: "me", name: "Ken", color: "yellow" },
          { userId: "u1", name: "Taro", color: "blue" },
          { userId: "u2", name: "Hana", color: "pink" },
        ],
        initialPhase: buildLobbyPhase(),
        currentUserId: "me",
      }),
    );
    act(() =>
      result.current.applyMessage({
        type: "member_left",
        userId: "u1",
        removedByUserId: "me",
      }),
    );
    act(() =>
      result.current.applyMessage({
        type: "member_left",
        userId: "u2",
        removedByUserId: "someone",
      }),
    );

    expect(result.current.members.map((m) => m.userId)).toEqual(["me"]);
    expect(notifyMocks.memberRemoved).toHaveBeenNthCalledWith(
      1,
      "Taro",
      true,
      expect.any(Function),
    );
    expect(notifyMocks.memberRemoved).toHaveBeenNthCalledWith(
      2,
      "Hana",
      false,
      expect.any(Function),
    );
    expect(notifyMocks.memberLeft).not.toHaveBeenCalled();
  });

  it("連続メッセージでも ref 同期により最新の members から名前を引ける", () => {
    const { result } = setup();
    // 同一 act 内（= 再レンダー前）に joined → left が連続で届くケース。
    act(() => {
      result.current.applyMessage({
        type: "member_joined",
        member: { userId: "u1", name: "Taro", color: "yellow" },
      });
      result.current.applyMessage({ type: "member_left", userId: "u1" });
    });

    expect(notifyMocks.memberLeft).toHaveBeenCalledWith(
      "Taro",
      expect.any(Function),
    );
    expect(result.current.members).toHaveLength(0);
  });
});

it("サーバーの進行revisionを保持してループの競合判定に使う", () => {
  const { result } = renderHook(() =>
    useRoomState({ initialMembers: [], initialPhase: buildPhaseStep(2) }),
  );
  act(() =>
    result.current.applyMessage({
      type: "phase:updated",
      phase: buildPhaseStep(1),
      phaseRevision: 9,
    }),
  );
  expect(result.current.phaseRevision).toBe(9);
});

it("初期・参加・改名の作者名を退出後も保持し、再参加で最新名に更新する", () => {
  const [member] = buildMembers(1);
  const { result } = renderHook(() =>
    useRoomState({
      initialMembers: [member],
      initialPhase: buildPhaseStep(2),
    }),
  );
  expect(result.current.authorNames.get(member.userId)).toBe(member.name);
  act(() => {
    result.current.applyMessage({
      type: "member:renamed",
      member: { ...member, name: "新しい表示名" },
      operationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    });
    result.current.applyMessage({ type: "member_left", userId: member.userId });
  });
  expect(result.current.members).toEqual([]);
  expect(result.current.authorNames.get(member.userId)).toBe("新しい表示名");
  act(() =>
    result.current.applyMessage({
      type: "member_joined",
      member: { ...member, name: "再参加の表示名" },
    }),
  );
  expect(result.current.authorNames.get(member.userId)).toBe("再参加の表示名");
});

it("再接続snapshotに退出者がいなくても受信済み作者名を保持する", () => {
  const { result } = renderHook(() =>
    useRoomState({ initialMembers: [], initialPhase: buildPhaseStep(2) }),
  );
  const [member] = buildMembers(1);
  const snapshot = {
    type: "snapshot" as const,
    phaseRevision: 0,
    notes: [],
    members: [member],
    completedVoterIds: [],
    phase: buildPhaseStep(2),

    decision: null,
    carryovers: [],
    timer: { status: "idle" as const },
    serverNow: 500,
  };
  act(() => result.current.applyMessage(snapshot));
  act(() => result.current.applyMessage({ ...snapshot, members: [] }));
  expect(result.current.members).toEqual([]);
  expect(result.current.authorNames.get(member.userId)).toBe(member.name);
});

it("追加執筆はsnapshotから復元し、次フェーズの初回執筆では解除する", () => {
  const { result } = renderHook(() =>
    useRoomState({ initialMembers: [], initialPhase: buildPhaseStep(1) }),
  );
  act(() =>
    result.current.applyMessage({
      type: "snapshot",
      phase: buildPhaseStep(1),
      phaseRevision: 3,
      isAdditionalWriting: true,
      notes: [],
      members: [],
      completedVoterIds: [],
      decision: null,
      carryovers: [],
      timer: { status: "idle" },
      serverNow: 0,
    }),
  );
  expect(result.current.isAdditionalWriting).toBe(true);
  act(() =>
    result.current.applyMessage({
      type: "phase:updated",
      phase: buildPhaseStep(1, 2),
      phaseRevision: 6,
      isAdditionalWriting: false,
    }),
  );
  expect(result.current.isAdditionalWriting).toBe(false);
});

describe("useRoomState の計測", () => {
  beforeEach(() => {
    captureAnalyticsEvent.mockReset();
  });

  it("ステップが切り替わったら、ステップの種類・番号と人数の帯を数える。同じステップの知らせは数え直さない", () => {
    const { result } = renderHook(() =>
      useRoomState({
        initialMembers: buildMembers(3),
        initialPhase: buildLobbyPhase(),
      }),
    );
    const next = { kind: "step", phase: 1, step: 1 } as const;
    act(() =>
      result.current.applyMessage({
        type: "phase:updated",
        phase: next,
        phaseRevision: 1,
      }),
    );
    act(() =>
      result.current.applyMessage({
        type: "phase:updated",
        phase: next,
        phaseRevision: 2,
        isAdditionalWriting: true,
      }),
    );
    expect(captureAnalyticsEvent).toHaveBeenCalledTimes(1);
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("room_step_entered", {
      phase: "1",
      step: "1",
      kind: "write",
      members: "3-4",
    });
  });

  it("入り直し（snapshot）ではステップを数えない", () => {
    const { result } = renderHook(() =>
      useRoomState({ initialMembers: [], initialPhase: buildLobbyPhase() }),
    );
    act(() =>
      result.current.applyMessage({
        type: "snapshot",
        phaseRevision: 3,
        notes: [],
        members: buildMembers(2),
        completedVoterIds: [],
        phase: buildPhaseStep(2),
        decision: null,
        carryovers: [],
        timer: { status: "idle" },
        serverNow: 0,
      }),
    );
    expect(captureAnalyticsEvent).not.toHaveBeenCalled();
  });

  it("成果が公開されたら、完了として人数の帯を数える", () => {
    const { result } = renderHook(() =>
      useRoomState({
        initialMembers: buildMembers(5),
        initialPhase: buildPhaseStep(3),
      }),
    );
    act(() =>
      result.current.applyMessage({
        type: "outcome:published",
        published: true,
      }),
    );
    // 同時に押して公開の知らせが2通届いても、1度だけ数える。
    act(() =>
      result.current.applyMessage({
        type: "outcome:published",
        published: true,
      }),
    );
    expect(captureAnalyticsEvent).toHaveBeenCalledExactlyOnceWith(
      "room_completed",
      { members: "5-8" },
    );
  });
});
