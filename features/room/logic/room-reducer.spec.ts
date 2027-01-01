import { describe, expect, it } from "vitest";
import { buildBoardImage } from "@/contracts/board-image.fixture";
import { buildBoxShape, buildTextShape } from "@/contracts/board-shape.fixture";
import { DEFAULT_IDEA_MAP_SETTINGS } from "@/contracts/idea-map-settings";
import type { RoomPhase } from "@/contracts/phase";
import { buildLobbyPhase, buildPhaseStep } from "@/contracts/phase.fixture";
import type {
  AdvanceNotice,
  ProtocolMember,
  ServerMessage,
  SharingState,
} from "@/contracts/room-protocol";
import {
  buildCarryover,
  buildDecision,
} from "@/contracts/room-protocol.fixture";
import {
  applyAdvanceNoticeServerMessage,
  applyAiSeatsServerMessage,
  applyBoardBranchServerMessage,
  applyBoardBranchSideServerMessage,
  applyBoardFeaturesServerMessage,
  applyBoardImageServerMessage,
  applyBoardModeServerMessage,
  applyBoardShapeServerMessage,
  applyBoardStrokeServerMessage,
  applyCarryoverServerMessage,
  applyContinuationServerMessage,
  applyDecisionServerMessage,
  applyFlowStepsServerMessage,
  applyGraphPositionsServerMessage,
  applyIdeaMapServerMessage,
  applyIdeaMapSettingsServerMessage,
  applyMemberServerMessage,
  applyNoteStyleServerMessage,
  applyOutcomeItemPositionsServerMessage,
  applyOutcomePublishedServerMessage,
  applyPhaseProgressServerMessage,
  applyPhaseServerMessage,
  applyPrdCardServerMessage,
  applySharingServerMessage,
  applySkippedStepsServerMessage,
  applyStartPhaseServerMessage,
  applyStepMinutesServerMessage,
  applyTimerServerMessage,
  applyVotingCompletionServerMessage,
  applyWritingInterviewServerMessage,
  INITIAL_ADVANCE_NOTICE,
} from "./room-reducer";

const A: ProtocolMember = {
  userId: "11111111-1111-4111-8111-111111111111",
  name: "Yuki Tanaka",
  color: "yellow",
};
const B: ProtocolMember = {
  userId: "22222222-2222-4222-8222-222222222222",
  name: "Taro Yamada",
  color: "green",
};
const LOBBY = buildLobbyPhase();

describe("applyIdeaMapServerMessage", () => {
  it("snapshotでサイズと初期化状態を復元する", () => {
    expect(
      applyIdeaMapServerMessage(
        { sizeLevel: 0, initialized: false, isDragging: false },
        {
          type: "snapshot",
          phaseRevision: 0,
          notes: [],
          members: [A],
          phase: buildPhaseStep(3, 2),

          decision: null,
          carryovers: [],
          completedVoterIds: [],
          timer: { status: "idle" },
          serverNow: 1_000,
          ideaMapSizeLevel: 3,
          ideaMapSizeInitialized: true,
          ideaMapDragging: true,
        },
      ),
    ).toEqual({ sizeLevel: 3, initialized: true, isDragging: true });
  });

  it("匿名のidea-map stateを反映する", () => {
    expect(
      applyIdeaMapServerMessage(
        { sizeLevel: 0, initialized: false, isDragging: false },
        {
          type: "idea-map:state",
          sizeLevel: 2,
          initialized: true,
          isDragging: false,
        },
      ),
    ).toEqual({ sizeLevel: 2, initialized: true, isDragging: false });
  });
});

describe("applyMemberServerMessage", () => {
  it("snapshot.members で members state を丸ごと置き換える", () => {
    const message: ServerMessage = {
      type: "snapshot",
      phaseRevision: 0,
      notes: [],
      members: [A, B],
      phase: LOBBY,

      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "idle" },
      serverNow: 1_000,
    };
    expect(applyMemberServerMessage([], message)).toEqual([A, B]);
  });

  it("member_joined で新しいメンバーを追加する", () => {
    const message: ServerMessage = {
      type: "member_joined",
      member: B,
    };
    expect(applyMemberServerMessage([A], message)).toEqual([A, B]);
  });

  it("member_joined で同一 userId は name を最新化して反映（重複しない）", () => {
    const renamed: ProtocolMember = {
      userId: A.userId,
      name: "新しい名前",
      color: "yellow",
    };
    const message: ServerMessage = {
      type: "member_joined",
      member: renamed,
    };
    const result = applyMemberServerMessage([A, B], message);
    expect(result).toEqual([renamed, B]);
    // 同じ userId の重複がない
    expect(result.filter((m) => m.userId === A.userId)).toHaveLength(1);
  });

  it("ノート系メッセージは members を変えない", () => {
    const message: ServerMessage = {
      type: "note:inserted",
      note: {
        id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        authorId: A.userId,
        content: "",
        contentRevision: 0,
        visibility: "shared",
        excluded: false,
        color: "yellow",
        fontSize: 14,
        x: 0,
        y: 0,
        stackOrder: 0,
        createdAt: "2026-07-07T00:00:00.000Z",
        updatedAt: "2026-07-07T00:00:00.000Z",
        dotVotes: {
          subjective: { count: 0, votedByMe: false, ownCount: 0 },
          objective: { count: 0, votedByMe: false, ownCount: 0 },
        },
        dotVoteStickers: [],
      },
    };
    expect(applyMemberServerMessage([A], message)).toEqual([A]);
  });

  it("phase:updated は members を変えない", () => {
    const message: ServerMessage = {
      type: "phase:updated",
      phaseRevision: 0,
      phase: buildPhaseStep(1),
    };
    expect(applyMemberServerMessage([A], message)).toEqual([A]);
  });

  it("decision:updated は members を変えない", () => {
    const message: ServerMessage = {
      type: "decision:updated",
      decision: {
        phase: 1,
        noteId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        decidedBy: A.userId,
      },
    };
    expect(applyMemberServerMessage([A], message)).toEqual([A]);
  });

  it("member_left で退出したユーザーを members から取り除く", () => {
    const message: ServerMessage = {
      type: "member_left",
      userId: A.userId,
    };
    expect(applyMemberServerMessage([A, B], message)).toEqual([B]);
  });

  it("member_left で存在しない userId は何も変えない", () => {
    const message: ServerMessage = {
      type: "member_left",
      userId: "44444444-4444-4444-8444-444444444444",
    };
    expect(applyMemberServerMessage([A, B], message)).toEqual([A, B]);
  });
});

describe("applyVotingCompletionServerMessage", () => {
  it("投票完了イベントで完了者を追加・取り消しできる", () => {
    const completed = applyVotingCompletionServerMessage([], {
      type: "member_vote_status",
      userId: A.userId,
      isComplete: true,
    });

    expect(completed).toEqual([A.userId]);
    expect(
      applyVotingCompletionServerMessage(completed, {
        type: "member_vote_status",
        userId: A.userId,
        isComplete: false,
      }),
    ).toEqual([]);
  });

  it("ほかの人が残っていても、取り消した人・抜けた人だけを完了から外し、同じ人を重ねない", () => {
    const both = [A.userId, B.userId];
    expect(
      applyVotingCompletionServerMessage(both, {
        type: "member_vote_status",
        userId: A.userId,
        isComplete: false,
      }),
    ).toEqual([B.userId]);
    expect(
      applyVotingCompletionServerMessage(both, {
        type: "member_left",
        userId: A.userId,
      }),
    ).toEqual([B.userId]);
    expect(
      applyVotingCompletionServerMessage(both, {
        type: "member_vote_status",
        userId: A.userId,
        isComplete: true,
      }),
    ).toEqual(both);
  });

  it("フェーズ変更では前フェーズの完了状態を持ち越さない", () => {
    expect(
      applyVotingCompletionServerMessage([A.userId], {
        type: "phase:updated",
        phaseRevision: 0,
        phase: buildPhaseStep(5),
      }),
    ).toEqual([]);
  });

  it("snapshot はサーバーから受け取った完了者一覧へ置き換える", () => {
    expect(
      applyVotingCompletionServerMessage([A.userId], {
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [A, B],
        completedVoterIds: [B.userId],
        phase: buildPhaseStep(4),

        decision: null,
        carryovers: [],
        timer: { status: "idle" },
        serverNow: 1_000,
      }),
    ).toEqual([B.userId]);
  });
});

describe("applyPhaseServerMessage", () => {
  it("初期値は lobby", () => {
    expect(
      applyPhaseServerMessage(LOBBY, {
        type: "error",
        code: "forbidden",
        message: "x",
      }),
    ).toEqual(LOBBY);
  });

  it("phase:updated で phase が進む", () => {
    expect(
      applyPhaseServerMessage(LOBBY, {
        type: "phase:updated",
        phaseRevision: 0,
        phase: buildPhaseStep(1),
      }),
    ).toEqual(buildPhaseStep(1));
    expect(
      applyPhaseServerMessage(buildPhaseStep(1), {
        type: "phase:updated",
        phaseRevision: 0,
        phase: buildPhaseStep(2),
      }),
    ).toEqual(buildPhaseStep(2));
  });

  it("ノート系メッセージは phase を変えない", () => {
    const message: ServerMessage = {
      type: "note:inserted",
      note: {
        id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        authorId: A.userId,
        content: "",
        contentRevision: 0,
        visibility: "shared",
        excluded: false,
        color: "yellow",
        fontSize: 14,
        x: 0,
        y: 0,
        stackOrder: 0,
        createdAt: "2026-07-07T00:00:00.000Z",
        updatedAt: "2026-07-07T00:00:00.000Z",
        dotVotes: {
          subjective: { count: 0, votedByMe: false, ownCount: 0 },
          objective: { count: 0, votedByMe: false, ownCount: 0 },
        },
        dotVoteStickers: [],
      },
    };
    expect(applyPhaseServerMessage(LOBBY, message)).toEqual(LOBBY);
  });

  it("member_joined は phase を変えない", () => {
    const message: ServerMessage = { type: "member_joined", member: B };
    expect(applyPhaseServerMessage(buildPhaseStep(1), message)).toEqual(
      buildPhaseStep(1),
    );
  });

  it("decision:updated は phase を変えない", () => {
    const message: ServerMessage = {
      type: "decision:updated",
      decision: {
        phase: 1,
        noteId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        decidedBy: A.userId,
      },
    };
    expect(applyPhaseServerMessage(buildPhaseStep(5), message)).toEqual(
      buildPhaseStep(5),
    );
  });

  it("snapshot.phase で再接続後の進行状態を復元する", () => {
    const message: ServerMessage = {
      type: "snapshot",
      phaseRevision: 0,
      notes: [],
      members: [A],
      phase: buildPhaseStep(1),

      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "running", endsAt: 10_000, durationMs: 10_000 },
      serverNow: 1_000,
    };
    expect(applyPhaseServerMessage(LOBBY as RoomPhase, message)).toEqual(
      buildPhaseStep(1),
    );
  });
});

describe("applyPhaseProgressServerMessage", () => {
  const current = {
    progressRevision: 7,
    connectedUserIds: [A.userId, B.userId],
  };
  const fromServer = {
    phaseRevision: 4,
    progressRevision: 8,
    connectedUserIds: [A.userId],
    readyUserIds: [A.userId],
    notReadyUserIds: [],
    canAdvance: true,
    allReady: true,
  };

  it("phase:progress は接続中の参加者と更新番号だけを取り込む", () => {
    expect(
      applyPhaseProgressServerMessage(current, {
        type: "phase:progress",
        progress: fromServer,
      }),
    ).toEqual({ progressRevision: 8, connectedUserIds: [A.userId] });
  });

  it("ステップが進んでも接続中の参加者を保つ", () => {
    expect(
      applyPhaseProgressServerMessage(current, {
        type: "phase:updated",
        phaseRevision: 4,
        phase: buildPhaseStep(2, 1),
      }),
    ).toBe(current);
  });
});

describe("applyAdvanceNoticeServerMessage", () => {
  const notice = {
    noticeId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    phaseRevision: 3,
    trigger: "member" as const,
    initiatorUserId: A.userId,
    endsAt: 105_000,
  };
  const showing = { notice, serverOffsetMs: 0 };

  it("phase:notice で予告を持ち、サーバー時刻との差を覚える", () => {
    expect(
      applyAdvanceNoticeServerMessage(
        INITIAL_ADVANCE_NOTICE,
        { type: "phase:notice", notice, serverNow: 100_000 },
        99_400,
      ),
    ).toEqual({ notice, serverOffsetMs: 600 });
  });

  it("notice が null の phase:notice で予告を消す", () => {
    expect(
      applyAdvanceNoticeServerMessage(
        showing,
        { type: "phase:notice", notice: null, reason: "held", serverNow: 1 },
        1,
      ).notice,
    ).toBeNull();
  });

  it("ステップが進んだら予告を消す", () => {
    expect(
      applyAdvanceNoticeServerMessage(
        showing,
        {
          type: "phase:updated",
          phaseRevision: 4,
          phase: buildPhaseStep(2, 1),
        },
        1,
      ).notice,
    ).toBeNull();
  });

  it("関係のないメッセージでは予告を保つ", () => {
    expect(
      applyAdvanceNoticeServerMessage(
        showing,
        { type: "timer:updated", timer: { status: "idle" }, serverNow: 5 },
        1,
      ),
    ).toBe(showing);
  });
});

describe("applyTimerServerMessage", () => {
  it("タイマー以外のメッセージでは状態を変えない", () => {
    const current = {
      timer: { status: "idle" } as const,
      serverOffsetMs: 0,
      timerUpdateVersion: 0,
    };
    expect(
      applyTimerServerMessage(
        current,
        { type: "phase:updated", phaseRevision: 0, phase: buildPhaseStep(2) },
        1_000,
      ),
    ).toBe(current);
  });

  it("snapshot と timer:updated からタイマーとサーバー時計補正を復元する", () => {
    const snapshot: Extract<ServerMessage, { type: "snapshot" }> = {
      type: "snapshot",
      phaseRevision: 0,
      notes: [],
      members: [A],
      phase: buildPhaseStep(1),

      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "running", endsAt: 10_000, durationMs: 10_000 },
      serverNow: 1_000,
    };
    expect(
      applyTimerServerMessage(
        {
          timer: { status: "idle" },
          serverOffsetMs: 0,
          timerUpdateVersion: 0,
        },
        snapshot,
        900,
      ),
    ).toEqual({
      timer: snapshot.timer,
      serverOffsetMs: 100,
      timerUpdateVersion: 0,
    });

    const updated: ServerMessage = {
      type: "timer:updated",
      timer: { status: "paused", remainingMs: 5_000, durationMs: 10_000 },
      serverNow: 2_000,
    };
    expect(
      applyTimerServerMessage(
        {
          timer: snapshot.timer,
          serverOffsetMs: 100,
          timerUpdateVersion: 0,
        },
        updated,
        1_850,
      ),
    ).toEqual({
      timer: updated.timer,
      serverOffsetMs: 150,
      timerUpdateVersion: 1,
    });
  });
});

describe("applyDecisionServerMessage", () => {
  const decision = buildDecision({ decidedBy: A.userId });

  it("decision:updated で最新の決定を反映する", () => {
    expect(
      applyDecisionServerMessage(null, {
        type: "decision:updated",
        decision,
      }),
    ).toEqual(decision);
  });

  it("decision:updated の null でサーバー権威の決定解除を反映する", () => {
    expect(
      applyDecisionServerMessage(decision, {
        type: "decision:updated",
        decision: null,
      }),
    ).toBeNull();
  });

  it("snapshot の決定状態で再接続後の表示を復元する", () => {
    expect(
      applyDecisionServerMessage(null, {
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [A],
        phase: buildPhaseStep(5),

        decision,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: 1_000,
      }),
    ).toEqual(decision);
  });

  it("phase:updated で前フェーズの決定をクリアする", () => {
    expect(
      applyDecisionServerMessage(decision, {
        type: "phase:updated",
        phaseRevision: 0,
        phase: buildPhaseStep(2),
      }),
    ).toBeNull();
  });

  it("phase:updated に決定が付いていれば、進んだ後も残す（並べ替えたルーム）", () => {
    expect(
      applyDecisionServerMessage(null, {
        type: "phase:updated",
        phaseRevision: 0,
        phase: { ...buildPhaseStep(2), stepKind: "group", stepId: "xg1" },
        decision,
      }),
    ).toEqual(decision);
  });

  it("決定に関係しないメッセージでは現在の決定を維持する", () => {
    expect(
      applyDecisionServerMessage(decision, {
        type: "member_joined",
        member: B,
      }),
    ).toEqual(decision);
  });
});

describe("applyCarryoverServerMessage", () => {
  const carryover = buildCarryover();

  it("snapshot の carryovers で持ち越しを復元する", () => {
    expect(
      applyCarryoverServerMessage([], {
        type: "snapshot",
        phaseRevision: 0,
        notes: [],
        members: [A],
        phase: buildPhaseStep(1, 2),

        decision: null,
        carryovers: [carryover],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: 1_000,
      }),
    ).toEqual([carryover]);
  });

  it("phase:updated では持ち越しを維持する（フェーズ境界の真実は snapshot 再送が運ぶ）", () => {
    expect(
      applyCarryoverServerMessage([carryover], {
        type: "phase:updated",
        phaseRevision: 0,
        phase: buildPhaseStep(1, 2),
      }),
    ).toEqual([carryover]);
  });

  it("持ち越しに関係しないメッセージでは現在の持ち越しを維持する", () => {
    expect(
      applyCarryoverServerMessage([carryover], {
        type: "member_joined",
        member: B,
      }),
    ).toEqual([carryover]);
  });
});

// 改名はuserIdで現在表示だけへ畳み込み、順番・色・投票識別を保つ。
it("同じ表示名でも別の参加者として保持し現在の発表者名へ反映する", () => {
  const first = { userId: "a", name: "同じ表示名", color: "yellow" as const };
  const second = { userId: "b", name: "以前", color: "green" as const };
  const message = {
    type: "member:renamed" as const,
    member: { ...second, name: first.name },
    operationId: "operation",
  };
  expect(applyMemberServerMessage([first, second], message)).toEqual([
    first,
    message.member,
  ]);
});

it("顔変更通知で対象の顔IDだけを更新し、他の参加者は変えない", () => {
  const members = [
    {
      userId: "self",
      name: "はな",
      color: "yellow" as const,
      avatarId: "face-01" as const,
    },
    {
      userId: "peer",
      name: "たろう",
      color: "blue" as const,
      avatarId: "face-02" as const,
    },
  ];
  const next = applyMemberServerMessage(members, {
    type: "member:avatar-updated",
    member: { ...members[0], avatarId: "face-03" },
    operationId: "operation",
  });
  expect(next).toEqual([{ ...members[0], avatarId: "face-03" }, members[1]]);
});

describe("applyStepMinutesServerMessage", () => {
  const operationId = "33333333-3333-4333-8333-333333333333";
  it("snapshot で変えた時間を丸ごと置き換え、欠落はすべて既定に戻す", () => {
    const snapshot = {
      type: "snapshot",
      members: [],
      notes: [],
      phase: LOBBY,
      phaseRevision: 0,
      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "idle" },
      serverNow: 0,
    } satisfies ServerMessage;
    expect(
      applyStepMinutesServerMessage(
        { "1-1": 5 },
        { ...snapshot, stepMinutes: { "1-2": 8 } },
      ),
    ).toEqual({ "1-2": 8 });
    expect(applyStepMinutesServerMessage({ "1-1": 5 }, snapshot)).toEqual({});
  });

  it("変更の通知でサーバーの時間に置き換え、ほかのメッセージでは変えない", () => {
    const current = { "1-1": 5 };
    expect(
      applyStepMinutesServerMessage(current, {
        type: "room:step-minutes-changed",
        stepMinutes: { "1-1": 5, "2-2": 9 },
        operationId,
      }),
    ).toEqual({ "1-1": 5, "2-2": 9 });
    expect(
      applyStepMinutesServerMessage(current, {
        type: "room:entry-lock-changed",
        locked: true,
        operationId,
      }),
    ).toBe(current);
  });
});

describe("applyIdeaMapSettingsServerMessage", () => {
  const operationId = "44444444-4444-4444-8444-444444444444";
  const custom = {
    axisLabels: { y: "効果", x: "手軽さ" },
    background: "cross",
  } as const;
  it("snapshot の設定に置き換え、欠落は既定に戻す", () => {
    const snapshot = {
      type: "snapshot",
      members: [],
      notes: [],
      phase: LOBBY,
      phaseRevision: 0,
      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "idle" },
      serverNow: 0,
    } satisfies ServerMessage;
    expect(
      applyIdeaMapSettingsServerMessage(DEFAULT_IDEA_MAP_SETTINGS, {
        ...snapshot,
        ideaMapSettings: custom,
      }),
    ).toEqual(custom);
    expect(applyIdeaMapSettingsServerMessage(custom, snapshot)).toEqual(
      DEFAULT_IDEA_MAP_SETTINGS,
    );
  });

  it("変更の通知でサーバーの設定に置き換え、ほかのメッセージでは変えない", () => {
    expect(
      applyIdeaMapSettingsServerMessage(DEFAULT_IDEA_MAP_SETTINGS, {
        type: "room:idea-map-settings-changed",
        ideaMapSettings: custom,
        operationId,
      }),
    ).toEqual(custom);
    expect(
      applyIdeaMapSettingsServerMessage(custom, {
        type: "room:entry-lock-changed",
        locked: true,
        operationId,
      }),
    ).toBe(custom);
  });
});

describe("applySkippedStepsServerMessage", () => {
  const operationId = "55555555-5555-4555-8555-555555555555";
  it("snapshot の外したステップに置き換え、欠落は何も外さない", () => {
    const snapshot = {
      type: "snapshot",
      members: [],
      notes: [],
      phase: LOBBY,
      phaseRevision: 0,
      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "idle" },
      serverNow: 0,
    } satisfies ServerMessage;
    expect(
      applySkippedStepsServerMessage([], {
        ...snapshot,
        skippedSteps: ["3-3"],
      }),
    ).toEqual(["3-3"]);
    expect(applySkippedStepsServerMessage(["3-3"], snapshot)).toEqual([]);
  });

  it("変更の通知でサーバーの形に置き換え、ほかのメッセージでは変えない", () => {
    expect(
      applySkippedStepsServerMessage([], {
        type: "room:skipped-steps-changed",
        skippedSteps: ["1-3", "1-4"],
        operationId,
      }),
    ).toEqual(["1-3", "1-4"]);
    expect(
      applySkippedStepsServerMessage(["1-3"], {
        type: "room:entry-lock-changed",
        locked: true,
        operationId,
      }),
    ).toEqual(["1-3"]);
  });
});

describe("applyFlowStepsServerMessage", () => {
  const operationId = "55555555-5555-4555-8555-555555555555";
  const steps = [
    { id: "1-1", phase: 1, kind: "write" },
    { id: "1-2", phase: 1, kind: "share" },
    { id: "1-5", phase: 1, kind: "decide" },
  ] as const;
  const snapshot = {
    type: "snapshot",
    members: [],
    notes: [],
    phase: LOBBY,
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 0,
  } satisfies ServerMessage;

  it("snapshot の並びに置き換え、欠落（並びを持たないサーバー）は null にする", () => {
    expect(
      applyFlowStepsServerMessage(null, { ...snapshot, flowSteps: [...steps] }),
    ).toEqual(steps);
    expect(applyFlowStepsServerMessage([...steps], snapshot)).toBeNull();
  });

  it("変更の通知でサーバーの並びに置き換え、ほかのメッセージでは変えない", () => {
    expect(
      applyFlowStepsServerMessage(null, {
        type: "room:flow-steps-changed",
        steps: [...steps],
        operationId,
      }),
    ).toEqual(steps);
    expect(
      applyFlowStepsServerMessage([...steps], {
        type: "room:entry-lock-changed",
        locked: true,
        operationId,
      }),
    ).toEqual(steps);
  });
});

describe("applyStartPhaseServerMessage", () => {
  const snapshot = {
    type: "snapshot",
    members: [],
    notes: [],
    phase: LOBBY,
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 0,
  } satisfies ServerMessage;

  it("snapshot の始めるフェーズに置き換え、欠落（旧サーバー）は課題から始める", () => {
    expect(
      applyStartPhaseServerMessage(1, { ...snapshot, startPhase: 3 }),
    ).toBe(3);
    expect(applyStartPhaseServerMessage(3, snapshot)).toBe(1);
  });

  it("変更の通知で置き換え、ほかのメッセージでは変えない", () => {
    expect(
      applyStartPhaseServerMessage(1, {
        type: "room:start-phase-changed",
        startPhase: 3,
        operationId: "55555555-5555-4555-8555-555555555555",
      }),
    ).toBe(3);
    expect(
      applyStartPhaseServerMessage(3, {
        type: "room:board-mode-changed",
        boardMode: "free",
        operationId: "55555555-5555-4555-8555-555555555555",
      }),
    ).toBe(3);
  });
});

describe("applyBoardModeServerMessage", () => {
  const snapshot = {
    type: "snapshot",
    members: [],
    notes: [],
    phase: LOBBY,
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 0,
  } satisfies ServerMessage;

  it("snapshot の進め方に置き換え、欠落（旧サーバー）は流れに沿って進める", () => {
    expect(
      applyBoardModeServerMessage("flow", { ...snapshot, boardMode: "free" }),
    ).toBe("free");
    expect(applyBoardModeServerMessage("free", snapshot)).toBe("flow");
  });

  it("変更の通知で置き換え、ほかのメッセージでは変えない", () => {
    expect(
      applyBoardModeServerMessage("flow", {
        type: "room:board-mode-changed",
        boardMode: "free",
        operationId: "55555555-5555-4555-8555-555555555555",
      }),
    ).toBe("free");
    expect(
      applyBoardModeServerMessage("free", {
        type: "room:skipped-steps-changed",
        skippedSteps: [],
        operationId: "55555555-5555-4555-8555-555555555555",
      }),
    ).toBe("free");
  });
});

describe("applyBoardShapeServerMessage", () => {
  const box = buildBoxShape({ z: 2 });
  const label = buildTextShape({ z: 1 });
  const snapshot = {
    type: "snapshot",
    members: [],
    notes: [],
    phase: { kind: "free" },
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 0,
  } satisfies ServerMessage;

  it("snapshot の物を重なり順に並べて置き換え、欠落は物なしにする", () => {
    expect(
      applyBoardShapeServerMessage([], { ...snapshot, shapes: [box, label] }),
    ).toEqual([label, box]);
    expect(applyBoardShapeServerMessage([box], snapshot)).toEqual([]);
  });

  it("届いた物を足し（同じ id は重ねない）、書き換えを重なり順に映し、消えた物を除く", () => {
    const added = applyBoardShapeServerMessage([box], {
      type: "shape:added",
      shape: label,
    });
    expect(added).toEqual([label, box]);
    expect(
      applyBoardShapeServerMessage(added, {
        type: "shape:added",
        shape: label,
      }),
    ).toBe(added);
    const front = { ...label, z: 5, text: "前へ" };
    expect(
      applyBoardShapeServerMessage(added, {
        type: "shape:updated",
        shapes: [front],
      }),
    ).toEqual([box, front]);
    expect(
      applyBoardShapeServerMessage(added, {
        type: "shape:deleted",
        shapeIds: [box.id],
      }),
    ).toEqual([label]);
  });

  it("板に無い物の書き換えは足さない（消した後に届いた書き換え）", () => {
    expect(
      applyBoardShapeServerMessage([box], {
        type: "shape:updated",
        shapes: [label],
      }),
    ).toEqual([box]);
  });
});

describe("applyBoardStrokeServerMessage", () => {
  const line = {
    id: "33333333-3333-4333-8333-333333333333",
    authorId: A.userId,
    kind: "pen" as const,
    color: "black" as const,
    width: 4 as const,
    points: [0, 0, 10, 10],
  };
  const snapshot = {
    type: "snapshot",
    members: [],
    notes: [],
    phase: { kind: "free" },
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 0,
  } satisfies ServerMessage;

  it("snapshot の線に置き換え、欠落は線なしにする", () => {
    expect(
      applyBoardStrokeServerMessage([], { ...snapshot, strokes: [line] }),
    ).toEqual([line]);
    expect(applyBoardStrokeServerMessage([line], snapshot)).toEqual([]);
  });

  it("届いた線を足し（同じ id は重ねない）、消えた線を除く", () => {
    const added = applyBoardStrokeServerMessage([], {
      type: "stroke:added",
      stroke: line,
    });
    expect(added).toEqual([line]);
    expect(
      applyBoardStrokeServerMessage(added, {
        type: "stroke:added",
        stroke: line,
      }),
    ).toBe(added);
    expect(
      applyBoardStrokeServerMessage(added, {
        type: "stroke:deleted",
        strokeId: line.id,
      }),
    ).toEqual([]);
  });

  it("ほかの線があるとき、届いた線はその後ろへ足し、消した線だけを除く", () => {
    const other = { ...line, id: "44444444-4444-4444-8444-444444444444" };
    const both = applyBoardStrokeServerMessage([line], {
      type: "stroke:added",
      stroke: other,
    });
    expect(both).toEqual([line, other]);
    expect(
      applyBoardStrokeServerMessage(both, {
        type: "stroke:deleted",
        strokeId: line.id,
      }),
    ).toEqual([other]);
  });
});

describe("applyBoardFeaturesServerMessage", () => {
  const snapshot = {
    type: "snapshot",
    members: [],
    notes: [],
    phase: LOBBY,
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 0,
  } satisfies ServerMessage;

  it("snapshot の機能に置き換え、欠落（旧サーバー）は既定のとおり使える", () => {
    expect(
      applyBoardFeaturesServerMessage(
        { pen: true },
        { ...snapshot, boardFeatures: { pen: false } },
      ),
    ).toEqual({ pen: false });
    expect(applyBoardFeaturesServerMessage({ pen: false }, snapshot)).toEqual({
      pen: true,
    });
  });

  it("変更の通知で置き換える", () => {
    expect(
      applyBoardFeaturesServerMessage(
        { pen: true },
        {
          type: "room:board-features-changed",
          features: { pen: false },
          operationId: "55555555-5555-4555-8555-555555555555",
        },
      ),
    ).toEqual({ pen: false });
  });
});

describe("applyNoteStyleServerMessage", () => {
  const snapshot = {
    type: "snapshot",
    members: [],
    notes: [],
    phase: LOBBY,
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 0,
  } satisfies ServerMessage;

  it("欠落（旧サーバー）は付箋型、届いた形はそのまま使う", () => {
    expect(applyNoteStyleServerMessage("bubble", snapshot)).toBe("sticky");
    expect(
      applyNoteStyleServerMessage("sticky", {
        ...snapshot,
        noteStyle: "bubble",
      }),
    ).toBe("bubble");
    expect(
      applyNoteStyleServerMessage("sticky", {
        type: "room:note-style-changed",
        noteStyle: "bubble",
        operationId: "55555555-5555-4555-8555-555555555555",
      }),
    ).toBe("bubble");
  });
});

describe("applyBoardBranchSideServerMessage", () => {
  const left = "55555555-5555-4555-8555-555555555555";
  const other = "66666666-6666-4666-8666-666666666666";

  it("入室で左の枝を受け取り、向きが変わったら足し・外し、枝や付箋が消えたら忘れる", () => {
    const snapshot = applyBoardBranchSideServerMessage(new Set(), {
      type: "snapshot",
      phaseRevision: 0,
      notes: [],
      members: [A],
      phase: buildPhaseStep(1),
      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "idle" },
      serverNow: 1_000,
      leftBranches: [left],
    });
    expect([...snapshot]).toEqual([left]);
    const sided = applyBoardBranchSideServerMessage(snapshot, {
      type: "branch:sided",
      childId: other,
      side: "left",
    });
    expect([...sided].sort()).toEqual([left, other].sort());
    expect([
      ...applyBoardBranchSideServerMessage(sided, {
        type: "branch:sided",
        childId: other,
        side: "right",
      }),
    ]).toEqual([left]);
    expect([
      ...applyBoardBranchSideServerMessage(sided, {
        type: "branch:deleted",
        childId: left,
      }),
    ]).toEqual([other]);
    expect([
      ...applyBoardBranchSideServerMessage(sided, {
        type: "note:deleted",
        noteId: left,
      }),
    ]).toEqual([other]);
    // 関係のない知らせでは、同じものを返す（描き直さない）。
    expect(
      applyBoardBranchSideServerMessage(sided, {
        type: "image:deleted",
        imageId: other,
      }),
    ).toBe(sided);
  });
});

describe("applyBoardBranchServerMessage", () => {
  const parentId = "44444444-4444-4444-8444-444444444444";
  const childId = "55555555-5555-4555-8555-555555555555";
  const otherId = "66666666-6666-4666-8666-666666666666";

  it("届いた枝を足し、同じ子の枝はつなぎ直しとして置き換える", () => {
    const first = applyBoardBranchServerMessage([], {
      type: "branch:added",
      branch: { parentId, childId },
    });
    expect(first).toEqual([{ parentId, childId }]);
    expect(
      applyBoardBranchServerMessage(first, {
        type: "branch:added",
        branch: { parentId: otherId, childId },
      }),
    ).toEqual([{ parentId: otherId, childId }]);
  });

  it("兄弟の順が届いたら、その子の前へ並べ替える（null と知らない子は最後）", () => {
    const thirdId = "77777777-7777-4777-8777-777777777777";
    const state = [
      { parentId, childId },
      { parentId, childId: otherId },
      { parentId, childId: thirdId },
    ];
    const order = (beforeChildId: string | null) =>
      applyBoardBranchServerMessage(state, {
        type: "branch:reordered",
        childId: thirdId,
        beforeChildId,
      }).map((branch) => branch.childId);
    expect(order(childId)).toEqual([thirdId, childId, otherId]);
    expect(order(otherId)).toEqual([childId, thirdId, otherId]);
    expect(order(null)).toEqual([childId, otherId, thirdId]);
    expect(order(parentId)).toEqual([childId, otherId, thirdId]);
  });

  it("外した枝と、消えた付箋につながる枝を消す", () => {
    const state = [
      { parentId, childId },
      { parentId: childId, childId: otherId },
    ];
    expect(
      applyBoardBranchServerMessage(state, {
        type: "branch:deleted",
        childId: otherId,
      }),
    ).toEqual([{ parentId, childId }]);
    expect(
      applyBoardBranchServerMessage(state, {
        type: "note:deleted",
        noteId: childId,
      }),
    ).toEqual([]);
  });

  it("関係のない枝は、枝を足したとき・付箋が消えたときも残す", () => {
    const thirdId = "77777777-7777-4777-8777-777777777777";
    const kept = { parentId, childId };
    const added = applyBoardBranchServerMessage([kept], {
      type: "branch:added",
      branch: { parentId, childId: otherId },
    });
    expect(added).toEqual([kept, { parentId, childId: otherId }]);
    expect(
      applyBoardBranchServerMessage(
        [...added, { parentId: otherId, childId: thirdId }],
        { type: "note:deleted", noteId: otherId },
      ),
    ).toEqual([kept]);
  });
});

describe("applyContinuationServerMessage", () => {
  const continuation = {
    originRoomId: "44444444-4444-4444-8444-444444444444",
    cards: [{ phase: 3 as const, content: "決めたアイデア", x: 152, y: 300 }],
  };
  const snapshot = {
    type: "snapshot",
    members: [],
    notes: [],
    phase: { kind: "free" },
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 0,
  } satisfies ServerMessage;

  it("snapshot の引き継いだ札に置き換え、欠落は続きのルームではないとする", () => {
    expect(
      applyContinuationServerMessage(null, { ...snapshot, continuation }),
    ).toEqual(continuation);
    expect(applyContinuationServerMessage(continuation, snapshot)).toBeNull();
  });
  it("ほかのメッセージでは変えない", () => {
    expect(
      applyContinuationServerMessage(continuation, {
        type: "member_left",
        userId: "55555555-5555-4555-8555-555555555555",
      }),
    ).toBe(continuation);
  });
});

describe("applyBoardImageServerMessage", () => {
  const one = buildBoardImage();
  const two = buildBoardImage({
    id: "72222222-2222-4222-8222-222222222222",
    seq: 2,
    x: 400,
  });
  it("snapshot で置き換え、置いた・戻した画面を番号の順に足し、同じ画面は重ねない", () => {
    const snapshot = {
      type: "snapshot",
      images: [two],
    } as unknown as ServerMessage;
    let state = applyBoardImageServerMessage([], snapshot);
    expect(state).toEqual([two]);
    state = applyBoardImageServerMessage(state, {
      type: "image:added",
      image: one,
    });
    expect(state).toEqual([one, two]);
    expect(
      applyBoardImageServerMessage(state, { type: "image:added", image: one }),
    ).toBe(state);
  });
  it("動かした・並べた位置と大きさを当て、消した画面を外す", () => {
    let state = [one, two];
    state = applyBoardImageServerMessage(state, {
      type: "image:placed",
      placements: [{ imageId: two.id, x: 5, y: 6, width: 100, height: 80 }],
    });
    expect(state[1]).toEqual({ ...two, x: 5, y: 6, width: 100, height: 80 });
    state = applyBoardImageServerMessage(state, {
      type: "image:deleted",
      imageId: one.id,
    });
    expect(state.map((image) => image.id)).toEqual([two.id]);
  });
});

describe("applyPrdCardServerMessage", () => {
  const snapshot = {
    type: "snapshot",
    members: [],
    notes: [],
    phase: { kind: "free" },
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 0,
  } satisfies ServerMessage;

  it("snapshot の札に置き換え、欠落は札が無いとする", () => {
    expect(
      applyPrdCardServerMessage(null, {
        ...snapshot,
        prdCard: { x: 10, y: 20 },
      }),
    ).toEqual({ x: 10, y: 20 });
    expect(applyPrdCardServerMessage({ x: 10, y: 20 }, snapshot)).toBeNull();
  });
  it("置いた・動かした札の位置に変える", () => {
    expect(
      applyPrdCardServerMessage(null, {
        type: "prd-card:updated",
        card: { x: 300, y: 400 },
      }),
    ).toEqual({ x: 300, y: 400 });
  });
  it("snapshot の幅は札に合わせて持つ。札が無ければ幅も持たない", () => {
    expect(
      applyPrdCardServerMessage(null, {
        ...snapshot,
        prdCard: { x: 10, y: 20 },
        prdCardWidth: 720,
      }),
    ).toEqual({ x: 10, y: 20, width: 720 });
    expect(
      applyPrdCardServerMessage(null, { ...snapshot, prdCardWidth: 720 }),
    ).toBeNull();
  });
  it("幅の知らせで位置と幅を変え、その後に動かしても幅は残す", () => {
    const resized = applyPrdCardServerMessage(
      { x: 10, y: 20 },
      { type: "prd-card:resized", card: { x: 40, y: 80 }, width: 720 },
    );
    expect(resized).toEqual({ x: 40, y: 80, width: 720 });
    expect(
      applyPrdCardServerMessage(resized, {
        type: "prd-card:updated",
        card: { x: 300, y: 400 },
      }),
    ).toEqual({ x: 300, y: 400, width: 720 });
  });
});

describe("applyAiSeatsServerMessage", () => {
  const seat = { seatId: "33333333-3333-4333-8333-333333333333" };
  const snapshot = {
    type: "snapshot",
    members: [A],
    notes: [],
    phase: LOBBY,
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 0,
  } satisfies ServerMessage;

  it("持ち主が AI を外したら、その席を一覧から消す", () => {
    const other = { seatId: "44444444-4444-4444-8444-444444444444" };
    expect(
      applyAiSeatsServerMessage([seat, other], {
        type: "ai-seat:left",
        seatId: seat.seatId,
      }),
    ).toEqual([other]);
  });

  it("snapshot の AI の席で置き換え、欠落（旧サーバー）は席なしにする", () => {
    expect(applyAiSeatsServerMessage([seat], snapshot)).toEqual([]);
    expect(
      applyAiSeatsServerMessage([], { ...snapshot, aiSeats: [seat] }),
    ).toEqual([seat]);
  });

  it("AI の席が入ったら足し、同じ席は重ねない", () => {
    const joined = { type: "ai-seat:joined", seat } satisfies ServerMessage;
    expect(applyAiSeatsServerMessage([], joined)).toEqual([seat]);
    expect(applyAiSeatsServerMessage([seat], joined)).toEqual([seat]);
  });
});

describe("applyWritingInterviewServerMessage", () => {
  const interview = {
    phase: 1,
    step: 1,
    prompts: ["使う人は？", "反対する人は？", "ほかの業界なら？"],
  };
  const snapshot = {
    type: "snapshot",
    members: [A],
    notes: [],
    phase: LOBBY,
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 0,
  } satisfies ServerMessage;

  it("snapshot のインタビューで置き換え、欠落（旧サーバー）は無しにする", () => {
    expect(applyWritingInterviewServerMessage([interview], snapshot)).toEqual(
      [],
    );
    expect(
      applyWritingInterviewServerMessage([], {
        ...snapshot,
        writingInterviews: [interview],
      }),
    ).toEqual([interview]);
  });

  it("出たインタビューを足し、同じステップの分は置き換えない（一度出たものは変えない）", () => {
    const ready = {
      type: "writing-interview:ready",
      interview,
    } satisfies ServerMessage;
    expect(applyWritingInterviewServerMessage([], ready)).toEqual([interview]);
    const other = { ...interview, prompts: ["a", "b", "c"] };
    expect(
      applyWritingInterviewServerMessage([interview], {
        type: "writing-interview:ready",
        interview: other,
      }),
    ).toEqual([interview]);
  });
});

describe("applyGraphPositionsServerMessage", () => {
  const snapshot = {
    type: "snapshot",
    members: [],
    notes: [],
    phase: { kind: "free" },
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 0,
  } satisfies ServerMessage;
  const cardId = "11111111-1111-4111-8111-111111111111";
  const other = "22222222-2222-4222-8222-222222222222";

  it("snapshot の位置に置き換え、欠落はどれも動かしていないとする", () => {
    expect(
      applyGraphPositionsServerMessage([], {
        ...snapshot,
        graphPositions: [{ cardId, x: 1, y: 2 }],
      }),
    ).toEqual([{ cardId, x: 1, y: 2 }]);
    expect(
      applyGraphPositionsServerMessage([{ cardId, x: 1, y: 2 }], snapshot),
    ).toEqual([]);
  });
  it("動かしたカードの位置だけを変え、初めて動かしたカードは足す", () => {
    const state = [
      { cardId, x: 1, y: 2 },
      { cardId: other, x: 5, y: 5 },
    ];
    expect(
      applyGraphPositionsServerMessage(state, {
        type: "graph-card:moved",
        position: { cardId, x: 30, y: 40 },
      }),
    ).toEqual([
      { cardId, x: 30, y: 40 },
      { cardId: other, x: 5, y: 5 },
    ]);
    const added = "33333333-3333-4333-8333-333333333333";
    expect(
      applyGraphPositionsServerMessage([], {
        type: "graph-card:moved",
        position: { cardId: added, x: 7, y: 8 },
      }),
    ).toEqual([{ cardId: added, x: 7, y: 8 }]);
  });
});

describe("applyOutcomeItemPositionsServerMessage", () => {
  const snapshot = {
    type: "snapshot",
    members: [],
    notes: [],
    phase: { kind: "free" },
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 0,
  } satisfies ServerMessage;

  it("snapshot の位置に置き換え、欠落はどれも動かしていないとする", () => {
    expect(
      applyOutcomeItemPositionsServerMessage([], {
        ...snapshot,
        outcomeItemPositions: [{ item: "map", x: 1, y: 2 }],
      }),
    ).toEqual([{ item: "map", x: 1, y: 2 }]);
    expect(
      applyOutcomeItemPositionsServerMessage(
        [{ item: "map", x: 1, y: 2 }],
        snapshot,
      ),
    ).toEqual([]);
  });
  it("動かした札の位置だけを変え、初めて動かした札は足す", () => {
    const state = [{ item: "map" as const, x: 1, y: 2 }];
    expect(
      applyOutcomeItemPositionsServerMessage(state, {
        type: "outcome-item:moved",
        position: { item: "map", x: 30, y: 40 },
      }),
    ).toEqual([{ item: "map", x: 30, y: 40 }]);
    expect(
      applyOutcomeItemPositionsServerMessage(state, {
        type: "outcome-item:moved",
        position: { item: "nextSteps", x: 7, y: 8 },
      }),
    ).toEqual([
      { item: "map", x: 1, y: 2 },
      { item: "nextSteps", x: 7, y: 8 },
    ]);
  });
});

describe("入り直したときと、ほかの物がある盤面への知らせ", () => {
  const snapshot = {
    type: "snapshot",
    members: [A, B],
    notes: [],
    phase: buildPhaseStep(1),
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 1_000,
  } satisfies ServerMessage;
  const first = "33333333-3333-4333-8333-333333333333";
  const second = "44444444-4444-4444-8444-444444444444";

  it("入り直したら、snapshot の進行の版と、つながっている人を引き継ぐ", () => {
    const restored = {
      progressRevision: 7,
      connectedUserIds: [A.userId, B.userId],
    };
    const progress = {
      ...restored,
      phaseRevision: 0,
      readyUserIds: [],
      notReadyUserIds: [],
      canAdvance: false,
      allReady: false,
    };
    expect(
      applyPhaseProgressServerMessage(
        { progressRevision: 0, connectedUserIds: [] },
        { ...snapshot, progress },
      ),
    ).toEqual(restored);
  });

  it("入り直したら、snapshot の枝を引き継ぎ、欠落は枝なしにする", () => {
    const branch = { parentId: first, childId: second };
    expect(
      applyBoardBranchServerMessage([], { ...snapshot, branches: [branch] }),
    ).toEqual([branch]);
    expect(applyBoardBranchServerMessage([branch], snapshot)).toEqual([]);
  });

  it("別のステップのインタビューは、前のステップの分を残して足す", () => {
    const prompts = ["使う人は？", "反対する人は？", "ほかの業界なら？"];
    const shown = { phase: 1, step: 1, prompts };
    for (const next of [
      { phase: 2, step: 1, prompts },
      { phase: 1, step: 2, prompts },
    ])
      expect(
        applyWritingInterviewServerMessage([shown], {
          type: "writing-interview:ready",
          interview: next,
        }),
      ).toEqual([shown, next]);
  });

  it("別のカードをもう動かしていても、初めて動かしたカードの位置を足す", () => {
    const moved = { cardId: first, x: 1, y: 2 };
    const position = { cardId: second, x: 5, y: 6 };
    expect(
      applyGraphPositionsServerMessage([moved], {
        type: "graph-card:moved",
        position,
      }),
    ).toEqual([moved, position]);
  });

  it("まとめマップを動かしても、次に試すことの札は動かない", () => {
    const map = { item: "map" as const, x: 1, y: 2 };
    const next = { item: "nextSteps" as const, x: 3, y: 4 };
    const position = { ...map, x: 50, y: 60 };
    expect(
      applyOutcomeItemPositionsServerMessage([map, next], {
        type: "outcome-item:moved",
        position,
      }),
    ).toEqual([position, next]);
  });

  it("成果を公開したら次へ進む予告を消し、フェーズが戻ったら公開済みを解く", () => {
    const published = {
      type: "outcome:published",
      published: true,
    } satisfies ServerMessage;
    const notice = {
      noticeId: first,
      phaseRevision: 1,
      trigger: "timer",
      initiatorUserId: null,
      endsAt: 5_000,
    } satisfies AdvanceNotice;
    expect(
      applyAdvanceNoticeServerMessage(
        { notice, serverOffsetMs: 10 },
        published,
        0,
      ),
    ).toEqual({ notice: null, serverOffsetMs: 10 });
    expect(applyOutcomePublishedServerMessage(false, published)).toBe(true);
    expect(
      applyOutcomePublishedServerMessage(true, {
        type: "phase:updated",
        phaseRevision: 1,
        phase: buildPhaseStep(5),
      }),
    ).toBe(false);
  });

  it("共有中に名前を変えると、発表の順のその人の名前だけが変わる", () => {
    const sharing = {
      revision: first,
      order: [A, B],
      status: "active",
      currentIndex: 0,
      results: [],
      durationMs: 60_000,
      startsAt: null,
    } satisfies SharingState;
    const renamed = { ...B, name: "Jiro Yamada" };
    expect(
      applySharingServerMessage(sharing, {
        type: "member:renamed",
        member: renamed,
        operationId: second,
      }),
    ).toEqual({ ...sharing, order: [A, renamed] });
  });
});
