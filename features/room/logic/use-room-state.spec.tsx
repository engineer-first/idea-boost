// useRoomState（メンバー・進行状態・タイマーのサーバーメッセージ適用）の単体テスト。
// 純関数 reducer 自体の仕様は room-reducer.spec が担うため、ここでは
// 「state への配線」と「入退出で通知を出さないこと」だけを検証する（参加者の顔ぶれは画面のアバターで分かる）。
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() =>
  Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
);
vi.mock("sonner", () => ({ toast }));

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

import { buildLobbyPhase, buildPhaseStep } from "@/contracts/phase.fixture";
import {
  buildCarryover,
  buildDecision,
  buildMembers,
} from "@/contracts/room-protocol.fixture";
import { useRoomState } from "./use-room-state";
import { mockPhoneWidth } from "./use-wide-board.fixture";

describe("useRoomState", () => {
  beforeEach(() => {
    toast.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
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

  it("この画面で完了した時だけ completedHere が付き、完了の後に入った snapshot では付かない", () => {
    const { result } = setup();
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
    expect(result.current.completedHere).toBe(false);
    act(() =>
      result.current.applyMessage({
        type: "outcome:published",
        published: true,
      }),
    );
    expect(result.current.completedHere).toBe(true);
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

  it("member_joined で追加し、通知は出さない", () => {
    const { result } = setup();
    act(() =>
      result.current.applyMessage({
        type: "member_joined",
        member: { userId: "u1", name: "Taro", color: "yellow" },
      }),
    );

    expect(result.current.members).toHaveLength(1);
    expect(toast).not.toHaveBeenCalled();
  });

  it("member_left で除き、通知は出さない", () => {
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
    expect(toast).not.toHaveBeenCalled();
  });

  it("外された member_left も、外した本人とそれ以外のどちらにも通知は出さない", () => {
    const { result } = renderHook(() =>
      useRoomState({
        initialMembers: [
          { userId: "me", name: "Ken", color: "yellow" },
          { userId: "u1", name: "Taro", color: "blue" },
          { userId: "u2", name: "Hana", color: "pink" },
        ],
        initialPhase: buildLobbyPhase(),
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
    expect(toast).not.toHaveBeenCalled();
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

  it("書く → 共有 → 投票 → 決定と進めると、サーバーが進行の前に snapshot を送り直しても、各ステップを 1 件ずつ数える", () => {
    const { result } = renderHook(() =>
      useRoomState({
        initialMembers: buildMembers(2),
        initialPhase: buildLobbyPhase(),
      }),
    );
    const steps = [1, 2, 4, 5].map((step) => buildPhaseStep(step));
    steps.forEach((phase, index) => {
      // 進行のたびに、サーバーは snapshot を送り直してから phase:updated を配る（workers/room/phase-broadcast.ts）。
      act(() =>
        result.current.applyMessage({
          type: "snapshot",
          phaseRevision: index + 1,
          notes: [],
          members: buildMembers(2),
          completedVoterIds: [],
          phase,
          decision: null,
          carryovers: [],
          timer: { status: "idle" },
          serverNow: 0,
        }),
      );
      act(() =>
        result.current.applyMessage({
          type: "phase:updated",
          phase,
          phaseRevision: index + 1,
        }),
      );
    });
    expect(
      captureAnalyticsEvent.mock.calls.map(([event, properties]) => [
        event,
        properties.kind,
      ]),
    ).toEqual([
      ["room_step_entered", "write"],
      ["room_step_entered", "share"],
      ["room_step_entered", "vote"],
      ["room_step_entered", "decide"],
    ]);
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

describe("予告が「まって！」で止まった知らせ", () => {
  const notice = {
    noticeId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    phaseRevision: 0,
    trigger: "member" as const,
    initiatorUserId: "22222222-2222-4222-8222-222222222222",
    endsAt: 5_000,
  };

  function setup() {
    toast.mockReset();
    const { result } = renderHook(() =>
      useRoomState({ initialMembers: [], initialPhase: buildPhaseStep(1) }),
    );
    const start = () =>
      act(() =>
        result.current.applyMessage({
          type: "phase:notice",
          notice,
          serverNow: 0,
        }),
      );
    const end = (reason: "held" | "withdrawn" | "unmet") =>
      act(() =>
        result.current.applyMessage({
          type: "phase:notice",
          notice: null,
          reason,
          serverNow: 0,
        }),
      );
    return { result, start, end };
  }

  it.each([
    ["withdrawn", "進むのをやめました"],
    ["held", "「まって！」が押されました"],
  ] as const)(
    "スマホ縦では %s のトーストを出さず、読み上げの文だけを持つ",
    (reason, text) => {
      mockPhoneWidth();
      const { result, start, end } = setup();
      start();
      end(reason);
      expect(toast).not.toHaveBeenCalled();
      expect(result.current.advanceNoticeAnnouncement).toBe(text);
      // 次の予告で空に戻し、同じ文でももう一度読み上げられるようにする。
      start();
      expect(result.current.advanceNoticeAnnouncement).toBe("");
    },
  );

  it.each([
    ["withdrawn", "進むのをやめました"],
    ["held", "「まって！」が押されました"],
  ] as const)(
    "広い画面では %s を今までどおりトーストで出す",
    (reason, text) => {
      const { result, start, end } = setup();
      start();
      end(reason);
      expect(toast).toHaveBeenCalledExactlyOnceWith(text, expect.anything());
      expect(result.current.advanceNoticeAnnouncement).toBe("");
    },
  );

  it("予告が再接続の snapshot から始まっても、前の読み上げの文を空に戻す", () => {
    mockPhoneWidth();
    const { result, start, end } = setup();
    start();
    end("held");
    act(() =>
      result.current.applyMessage({
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [],
        completedVoterIds: [],
        phase: buildPhaseStep(1),
        decision: null,
        carryovers: [],
        timer: { status: "idle" },
        advanceNotice: notice,
        serverNow: 0,
      }),
    );
    expect(result.current.advanceNoticeAnnouncement).toBe("");
  });

  it("条件を満たさなくなって止まったときは、スマホ縦でも理由をトーストで出す", () => {
    mockPhoneWidth();
    const { start, end } = setup();
    start();
    end("unmet");
    expect(toast).toHaveBeenCalledExactlyOnceWith(
      "進める条件を満たさなくなったので、進むのをやめました",
      expect.anything(),
    );
  });
});
