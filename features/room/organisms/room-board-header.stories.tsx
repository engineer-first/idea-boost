import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { emptyAiConnectionsFixture } from "@/contracts/ai-connections.fixture";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import {
  buildMembers,
  buildSharingState,
} from "@/contracts/room-protocol.fixture";
import { AiConnectProvider } from "@/features/ai-connect";
import type { PhaseProgressState } from "../logic/room-reducer";
import { stepGuideSeenStorageKey } from "../logic/step-guide-seen";
import { STEP_BAR_FOLDED_STORAGE_KEY } from "../logic/use-step-bar-folded";
import { RoomBoardHeader } from "./room-board-header";
import { buildPausedTimer } from "./room-timer.fixture";

const ME = "11111111-1111-4111-8111-111111111111";
const STEP_1_1 = buildPhaseStep(1);
const STEP_1_4 = buildPhaseStep(4);
const STEP_1_5 = buildPhaseStep(5);
const STEP_2_2 = buildPhaseStep(2, 2);
const STEP_3_4 = buildPhaseStep(4, 3);
const STEP_3_5 = buildPhaseStep(5, 3);
const VOTING_MEMBERS = buildMembers(3, ME);
const HUD_MEMBERS = buildMembers(12, ME);

function completedProgress(
  members: readonly { userId: string }[],
): PhaseProgressState {
  return {
    progressRevision: 1,
    connectedUserIds: members.map(({ userId }) => userId),
  };
}

const meta = {
  title: "Room/RoomBoardHeader",
  component: RoomBoardHeader,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    roomName: "J05",
    onRenameRoom: fn(),
    hmwDecidedIssue: null,
    decidedHmw: null,
    inviteCode: "AB12CD",
    inviteUrl: "https://idea-flow.example/invite/AB12CD",
    phase: STEP_1_1,
    timer: { status: "idle" },
    timerServerOffsetMs: 0,

    isDisconnected: false,
    connectionStatus: "open",
    members: buildMembers(3, ME),
    currentUserId: ME,

    isNextPhasePending: false,
    isNextPhaseBlocked: false,
    hasFinalDecision: false,
    outcomePublished: false,
    onPublishOutcome: fn(),
    onOpenFeedback: fn(),
    signOutAction: fn(),
    isLeaving: false,

    onLeaveClick: fn(),
    onNextPhase: fn(),
    onTimerStart: fn(),
    onTimerPause: fn(),
    onTimerResume: fn(),
    onTimerExtend: fn(),
    onTimerStop: fn(),
  },
  decorators: [
    (Story, context) => {
      const firstStepGuideKey = stepGuideSeenStorageKey(
        context.args.currentUserId,
        "1-1",
      );
      for (const member of context.args.members) {
        for (const step of [
          "1-1",
          "1-2",
          "1-3",
          "1-4",
          "1-5",
          "2-1",
          "3-1",
          "3-3",
        ]) {
          window.localStorage.setItem(
            stepGuideSeenStorageKey(member.userId, step),
            "seen",
          );
        }
      }
      if (context.parameters.firstVisitOnboarding) {
        window.localStorage.removeItem(firstStepGuideKey);
      } else {
        window.localStorage.setItem(firstStepGuideKey, "seen");
      }
      // 上中央のステップの部品は、たたんだ story だけたたんで始める。
      if (context.parameters.stepBarFolded) {
        window.localStorage.setItem(STEP_BAR_FOLDED_STORAGE_KEY, "true");
      } else {
        window.localStorage.removeItem(STEP_BAR_FOLDED_STORAGE_KEY);
      }
      return (
        <div
          data-testid="room-board-view-root"
          className="relative min-h-screen overflow-hidden bg-muted/20"
        >
          <Story />
        </div>
      );
    },
  ],
} satisfies Meta<typeof RoomBoardHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Host: Story = {};

// 上中央のステップの部品をたたんだ状態。上端の開くつまみだけを残し、次へは右上の操作欄に出す。
export const StepBarFolded: Story = {
  args: { phase: buildPhaseStep(3, 3) },
  parameters: { stepBarFolded: true },
};

// 接続中が自分 1 人の投票で、1 票入れたところ。票を使い切らなくても投票がそろったとみなし、「次のステップへ」を目立たせる（ADR 0037 の 1 人の例外）。
export const SoloVoteCast: Story = {
  args: {
    phase: buildPhaseStep(4),
    members: buildMembers(1, ME),
    progress: completedProgress(buildMembers(1, ME)),
    completedVoterIds: [],
    hasCastVote: true,
  },
};

// 自分の AI が席に入っている。人の数には入れず、水色のひし形の印だけを並べる。
export const WithAiSeat: Story = {
  args: { aiSeats: [{ seatId: "33333333-3333-4333-8333-333333333333" }] },
};

// いつでも押せるステップ（個人・整理・2軸評価）。「次のステップへ」は光らせず、
// 横に次のステップを小さく出す。
export const ProgressControls: Story = {
  args: {
    phase: buildPhaseStep(3),
    members: VOTING_MEMBERS,
    progress: completedProgress(VOTING_MEMBERS),
    timer: {
      status: "running",
      endsAt: Date.now() + 600_000,
      durationMs: 600_000,
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("button", { name: "次のステップへ" }),
    ).toBeEnabled();
    await expect(canvas.queryByTestId("next-step-hint")).toBeNull();
  },
};

// 予告の間は「次のステップへ」をもう一度押せない。
export const AdvanceNoticeActive: Story = {
  args: { ...ProgressControls.args, advanceNoticeActive: true },
};

// 自分が「まって！」で止めた後。準備ができたら自分で押すよう、次へを光らせる。
export const NextEmphasizedAfterHold: Story = {
  args: { ...ProgressControls.args, nextEmphasized: true },
};

// 参加者視点（招待情報とフェーズ移行が出ない）。
export const NonHost: Story = {
  args: {},
};

export const CollapsedGuide: Story = {
  args: {},
};

// 3フェーズの現在地と、フェーズ別の5/4/5ステップ進捗を確認する。
export const PhaseTwoProgress: Story = {
  args: {
    phase: STEP_2_2,
  },
};

export const PhaseThreeProgress: Story = {
  args: {
    phase: STEP_3_4,
  },
};

// 狭いカード幅でも上段のフェーズ名が省略されず、下段と分離して読める。
export const NarrowPhaseProgress: Story = {
  args: {
    phase: STEP_2_2,
  },
  decorators: [
    (Story) => (
      <div className="relative h-96 w-[280px] overflow-hidden bg-muted/20">
        <Story />
      </div>
    ),
  ],
};

// loading相当: WebSocket 接続の確立中（操作が無効化される）。
export const Connecting: Story = {
  args: {
    isDisconnected: true,
    connectionStatus: "connecting",
  },
};

// error相当: 切断からの自動再接続待ち。
export const Reconnecting: Story = {
  args: {
    isDisconnected: true,
    connectionStatus: "closed",
  },
};

// Step 1-5: 結果は付箋上で確認し、採用するまで進行を止める。
export const VoteTotaled: Story = {
  args: {
    phase: STEP_1_5,
  },
};

/** 前のステップへ戻せるとき。 */
export const WithRollback: Story = {
  args: {
    phase: buildPhaseStep(2),
    rollbackTarget: buildPhaseStep(1),
    onRollbackPhase: fn(),
  },
};

export const OutcomePublished: Story = {
  args: {
    onEditSelf: fn(),
    phase: STEP_3_5,
    hasFinalDecision: true,
    hasCurrentDecision: true,
    outcomePublished: true,
  },
};

export const FinalDecisionPending: Story = {
  args: {
    phase: STEP_3_5,
    hasFinalDecision: true,
    hasCurrentDecision: true,
  },
};

// Step 1-4: ステルス投票中は個別の票を他者へ表示しない。
export const StealthVoting: Story = {
  args: {
    phase: STEP_1_4,
  },
};

// 投票ステップで全員が完了した状態。
export const VotingComplete: Story = {
  args: {
    phase: STEP_1_4,
    members: VOTING_MEMBERS,
    completedVoterIds: VOTING_MEMBERS.map(({ userId }) => userId),
    progress: completedProgress(VOTING_MEMBERS),
  },
};

export const Leaving: Story = {
  args: {
    isLeaving: true,
  },
};

// タイマーが一時停止中（公開Storybookで残り時間を固定して確認できる）。
export const TimerPaused: Story = {
  args: {
    timer: buildPausedTimer(),
  },
};

export const VoteResultAwaitingDecision: Story = {
  args: { phase: STEP_1_5, isNextPhaseBlocked: true, members: HUD_MEMBERS },
};
export const VoteResultDecided: Story = {
  args: {
    ...VoteResultAwaitingDecision.args,
    hasCurrentDecision: true,
    isNextPhaseBlocked: false,
  },
};
export const HmwResultDecided: Story = {
  args: { ...VoteResultDecided.args, phase: buildPhaseStep(4, 2) },
};
export const IdeaVoting: Story = {
  args: { phase: STEP_3_4, members: HUD_MEMBERS },
};
export const IdeaResultAwaitingDecision: Story = {
  args: { phase: STEP_3_5, isNextPhaseBlocked: true, members: HUD_MEMBERS },
};

export const IdeaResultDecided: Story = {
  args: {
    ...IdeaResultAwaitingDecision.args,
    timer: { status: "ended", durationMs: 180_000 },
    hasFinalDecision: true,
    hasCurrentDecision: true,
    isNextPhaseBlocked: false,
  },
};

export const IdeaVotingComplete: Story = {
  args: {
    phase: STEP_3_4,
    members: HUD_MEMBERS,
    completedVoterIds: HUD_MEMBERS.map(({ userId }) => userId),
    progress: completedProgress(HUD_MEMBERS),
  },
};

export const VotingHud: Story = {
  args: { phase: STEP_1_4, members: HUD_MEMBERS },
};
export const VotingCompleteHud: Story = {
  args: {
    phase: STEP_1_4,
    members: HUD_MEMBERS,
    completedVoterIds: HUD_MEMBERS.map(({ userId }) => userId),
    progress: completedProgress(HUD_MEMBERS),
  },
};

// 少人数・参加者視点・停止中タイマーでも完了表示が操作を動かさない。
export const VotingNonHostPaused: Story = {
  args: {
    phase: STEP_1_4,

    members: VOTING_MEMBERS,
    timer: buildPausedTimer(),
  },
};
export const VotingCompleteNonHostPaused: Story = {
  args: {
    ...VotingNonHostPaused.args,
    completedVoterIds: VOTING_MEMBERS.map(({ userId }) => userId),
    progress: completedProgress(VOTING_MEMBERS),
  },
};
export const VoteResultNonHostPaused: Story = {
  args: { ...VotingNonHostPaused.args, phase: STEP_1_5 },
};

const SHARING_MEMBERS = buildMembers(3, ME);
export const PresentingMember: Story = {
  args: {
    phase: buildPhaseStep(2),

    currentUserId: SHARING_MEMBERS[1].userId,
    sharing: buildSharingState({
      order: SHARING_MEMBERS,
      status: "active",
      currentIndex: 1,
    }),
    onSharingAdvance: fn(),
  },
};

/** 「次の人へ」を押した直後の本人。リアクションの代わりに「自分の番に戻す」を短い間出す。 */
export const SharingJustHandedOff: Story = {
  args: {
    phase: buildPhaseStep(2),
    currentUserId: SHARING_MEMBERS[0].userId,
    sharing: buildSharingState({
      order: SHARING_MEMBERS,
      status: "active",
      currentIndex: 1,
      results: ["done"],
      startsAt: Date.now() + 2000,
    }),
    onSharingAdvance: fn(),
    onSharingReclaim: fn(),
  },
};

/** 「次の人へ」を押した直後に、次の人の接続が切れているとき。「パスする」と「自分の番に戻す」を並べる。 */
export const SharingJustHandedOffDisconnected: Story = {
  args: {
    ...SharingJustHandedOff.args,
    members: SHARING_MEMBERS,
    progress: completedProgress([SHARING_MEMBERS[0]]),
  },
};

export const SharingCompletionCue: Story = {
  args: {
    phase: buildPhaseStep(2, 1),
    sharing: buildSharingState({
      order: SHARING_MEMBERS,
      status: "active",
      currentIndex: 0,
      startsAt: null,
    }),
    hasNoUnsharedNotes: true,
    onSharingAdvance: fn(),
  },
};

export const SharingCompletion: Story = {
  args: { ...PresentingMember.args, members: buildMembers(2, ME) },
  render: function Render(args) {
    const [phase, setPhase] = useState(buildPhaseStep(2));
    const [sharing, setSharing] = useState(() =>
      buildSharingState({
        order: args.members,
        status: "active",
        currentIndex: 0,
        startsAt: null,
      }),
    );
    return (
      <RoomBoardHeader
        {...args}
        phase={phase}
        sharing={phase.step === 2 ? sharing : null}
        currentUserId={sharing.order[sharing.currentIndex ?? 0].userId}
        timer={
          phase.step === 2
            ? {
                status: "running",
                endsAt: Date.now() + 180_000,
                durationMs: 180_000,
              }
            : { status: "idle" }
        }
        onSharingAdvance={(outcome) => {
          const next = (sharing.currentIndex ?? 0) + 1;
          if (next >= sharing.order.length) setPhase(buildPhaseStep(3));
          else
            setSharing({
              ...sharing,
              currentIndex: next,
              revision: crypto.randomUUID(),
              results: [...sharing.results, outcome],
            });
        }}
      />
    );
  },
};
export const WaitingMember: Story = {
  args: { ...PresentingMember.args, currentUserId: SHARING_MEMBERS[2].userId },
};
export const PresenterTransitioning: Story = {
  args: {
    ...PresentingMember.args,
    sharing: buildSharingState({
      order: SHARING_MEMBERS,
      status: "active",
      currentIndex: 1,
      startsAt: Date.now() + 2000,
    }),
  },
};
export const PresenterDisconnected: Story = {
  args: {
    ...PresentingMember.args,
    isDisconnected: true,
    connectionStatus: "closed",
  },
};

// 常設の操作バーから招待を外し、既存メニュー項目と揃えた招待入口。
export const ShareMenu: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: "ルームメニューを開く",
      }),
    );
    await expect(
      within(document.body).getByRole("button", { name: "招待" }),
    ).toBeVisible();
  },
};

// 表示名は上限15文字。参加者一覧とルームメニューで、上限の名前を最後まで読める。
// 「…」で切れた要素も visible と判定されるため、はみ出していないことを確かめる。
async function expectNameNotClipped(name: string): Promise<void> {
  const element = within(document.body).getByText(name);
  await expect(element).toBeVisible();
  await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
}

const LONG_NAME_MEMBERS = buildMembers(3, ME).map((member, index) => ({
  ...member,
  name:
    ["ながいなまえのじぶんのなまえだ", "ながいなまえのメンバーさんです"][
      index
    ] ?? member.name,
}));

export const LongNamesParticipants: Story = {
  args: { members: LONG_NAME_MEMBERS, onEditSelf: fn() },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: /参加者 3人/ }),
    );
    await expectNameNotClipped("ながいなまえのじぶんのなまえだ");
    await expectNameNotClipped("ながいなまえのメンバーさんです");
  },
};

export const LongNameMenu: Story = {
  args: { members: LONG_NAME_MEMBERS, onEditSelf: fn() },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: "ルームメニューを開く",
      }),
    );
    await expectNameNotClipped("ながいなまえのじぶんのなまえだ");
  },
};

export const ShareInvite: Story = {
  play: async (context) => {
    await ShareMenu.play?.(context);
    await userEvent.click(
      within(document.body).getByRole("button", { name: "招待" }),
    );
    await expect(
      within(document.body).getByRole("button", { name: "招待リンクをコピー" }),
    ).toBeVisible();
  },
};

export const FinalCompletionConfirmation: Story = {
  args: { ...FinalDecisionPending.args },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "完了して成果を表示" }),
    );
    await expect(
      within(canvasElement.ownerDocument.body).getByRole("alertdialog"),
    ).toBeVisible();
  },
};
export const FinalCompletionDisconnected: Story = {
  args: {
    ...FinalDecisionPending.args,
    isDisconnected: true,
    connectionStatus: "reconnecting",
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("button", { name: "再接続中…" }),
    ).toBeDisabled();
  },
};

export const TimeUpProgress: Story = {
  args: {
    members: buildMembers(5, ME),
    timer: { status: "ended", durationMs: 300_000 },
    progress: completedProgress(buildMembers(5, ME)),
  },
  render: function Render(args) {
    const [count, setCount] = useState(0);
    return (
      <>
        <RoomBoardHeader {...args} onNextPhase={() => setCount((v) => v + 1)} />
        <output className="sr-only" data-testid="phase-next-count">
          {count}
        </output>
      </>
    );
  },
};
export const TimeUpProgressPending: Story = {
  ...TimeUpProgress,
  args: { ...TimeUpProgress.args, isNextPhasePending: true },
};

export const GuestSession: Story = {
  args: { sessionKind: "guest", signOutAction: fn() },
};

// 招待（メニュー → 招待）の中で、入室を締め切った状態。参加者なら誰でも解除できる。
export const EntryLocked: Story = {
  args: {
    entryLock: {
      locked: true,
      supported: true,
      pending: false,
      error: null,
      disabled: false,
      setLocked: fn(),
    },
  },
};

/** 右上の操作欄の「AI をつなぐ」。参加者と「…」の間に置き、タイマーと進む操作は動かさない。 */
export const WithAiConnect: Story = {
  decorators: [
    (Story) => (
      <AiConnectProvider
        fetchConnections={async () => emptyAiConnectionsFixture()}
      >
        <Story />
      </AiConnectProvider>
    ),
  ],
};

/** スマホ縦（360px）では入口を「AI」だけにして、操作欄からはみ出さない。 */
export const WithAiConnectPhone: Story = {
  ...WithAiConnect,
  parameters: { viewport: { defaultViewport: "mobile1" } },
};

// 決まる前の決定のステップ。丸い矢印の左に決選投票の入口を置く。
export const VoteResultWithRunoff: Story = {
  args: {
    ...VoteResultAwaitingDecision.args,
    runoff: { disabled: false, onStart: fn() },
  },
};

// 最後の決定のステップ（3-5）。完了の左に決選投票の入口を置く。
export const IdeaResultWithRunoff: Story = {
  args: {
    ...IdeaResultAwaitingDecision.args,
    runoff: { disabled: false, onStart: fn() },
  },
};
