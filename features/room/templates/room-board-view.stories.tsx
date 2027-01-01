import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { NextIntlClientProvider } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { expect, fireEvent, fn, userEvent, within } from "storybook/test";
import { NOTE_HEIGHT, NOTE_WIDTH } from "@/contracts/board";
import { BOARD_BRANCH_GAP_X } from "@/contracts/board-branch";
import { type BoardShape, sortBoardShapes } from "@/contracts/board-shape";
import { buildStroke, ellipsePoints } from "@/contracts/board-stroke.fixture";
import { FREE_BOARD_GAP } from "@/contracts/free-board-placement";
import type { FreePresentationState } from "@/contracts/free-presentation";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import {
  ADVANCE_NOTICE_MS,
  type Decision,
  type TimerState,
} from "@/contracts/room-protocol";
import {
  buildCarryover,
  buildDecision,
  buildGroup,
  buildMembers,
  buildNote,
  buildNotes,
  buildSharingState,
} from "@/contracts/room-protocol.fixture";
import { useFeedback } from "@/features/feedback";
import { NoteDraftRecovery } from "@/features/notes";
import appEn from "@/messages/en/app.json";
import { placeAskCard } from "../logic/board-ask";
import { getBoardFitInsets } from "../logic/board-fit-insets";
import { boardAreas } from "../logic/board-minimap";
import {
  applyMindMapLayout,
  boardNoteSize,
  layoutMindMap,
} from "../logic/mind-map-layout";
import { GRAPH_CARD_WIDTH, GRAPH_STEP_Y } from "../logic/outcome-graph-layout";
import type { PhaseProgressState } from "../logic/room-reducer";
import { stepGuideSeenStorageKey } from "../logic/step-guide-seen";
import { useBoardHelp } from "../logic/use-board-help";
import { useBoardShapes } from "../logic/use-board-shapes";
import { useCanvasCamera } from "../logic/use-canvas-camera";
import {
  type RoomBoardInteractions,
  useRoomBoardInteractions,
} from "../logic/use-room-board-interactions";
import { AskChips } from "../molecules/ask-chips";
import { BoardAskBubble } from "../molecules/board-ask-bubble";
import { SAMPLE_SCREEN_SHAPES } from "../molecules/board-shape.fixture";
import { FreeInvestmentStepper } from "../molecules/free-investment-stepper";
import { FreePresentationStatus } from "../molecules/free-presentation-status";
import { NOTE_COMMENTS_FIXTURE } from "../molecules/note-comment.fixture";
import { PrdSidePanel } from "../molecules/prd-side-panel";
import { SharingReactionControls } from "../molecules/sharing-reaction-controls";
import { SharingReactionDisplay } from "../molecules/sharing-reaction-display";
import { buildSharingReactionDisplayFixture } from "../molecules/sharing-reaction-display.fixture";
import { BoardMinimap } from "../organisms/board-minimap";
import { RoomBoardView, type RoomBoardViewProps } from "./room-board-view";
import {
  ADDITIONAL_WRITING_PRIVATE_NOTES,
  additionalWritingSharedNotes,
  storyBoardCamera,
} from "./room-board-view.fixture";

const ME = "11111111-1111-4111-8111-111111111111";
const STEP_1_1 = buildPhaseStep(1);
const STEP_1_2 = buildPhaseStep(2);
const STEP_1_3 = buildPhaseStep(3);
const STEP_1_4 = buildPhaseStep(4);
const STEP_1_5 = buildPhaseStep(5);
const STEP_2_1 = buildPhaseStep(1, 2);
const STEP_3_5 = buildPhaseStep(5, 3);
const GUIDE_ISSUE = "会議で発言する人が偏ってしまう";
const GUIDE_QUESTION = "どうすれば全員が安心してアイデアを共有できるだろうか？";
const CANVAS_HUD_POSITIONS = [
  [180, 120],
  [380, 220],
  [630, 280],
  [180, 380],
  [470, 520],
  [850, 410],
] as const;
const CANVAS_HUD_CONTENTS = [
  "ユーザーが最初に何を迷うか？",
  "オンボーディングの離脱ポイントはどこか？",
  "どの機能が最も使われていないか？",
  "価値を感じるまでの時間が長い？",
  "サポートへの問い合わせが多い内容は？",
  "チームで共有しづらい理由は？",
] as const;
const CANVAS_HUD_NOTES = buildNotes(6).map((note, index) => ({
  ...note,
  content: CANVAS_HUD_CONTENTS[index] ?? note.content,
  x: CANVAS_HUD_POSITIONS[index]?.[0] ?? note.x,
  y: CANVAS_HUD_POSITIONS[index]?.[1] ?? note.y,
}));
const INTERACTIONS: RoomBoardInteractions = {
  boardRootRef: { current: null },
  boardScrollerRef: { current: null },
  ideaMapPlaneRef: { current: null },
  privateToolbarRef: { current: null },
  notes: buildNotes(3),
  privateNotes: [],
  dragGhost: null,
  isNoteDragging: false,
  camera: { x: 0, y: 0, zoom: 1 },
  gridStyle: {
    backgroundImage:
      "radial-gradient(circle at 1px 1px, var(--foreground) 1px, transparent 1.5px)",
    backgroundPosition: "0 0",
    backgroundSize: "20px 20px",
  },
  isPanning: false,
  onCanvasPointerDown: fn(),
  onCanvasPointerMove: fn(),
  onCanvasPointerEnd: fn(),
  onPresencePointerMove: fn(),
  onPresencePointerLeave: fn(),
  onZoomIn: fn(),
  onZoomOut: fn(),
  onResetZoom: fn(),
  onFitToNotes: fn(),
  onSharedNotesDragIntent: fn(),
  onPointerMove: fn(),
  onPointerEnd: fn(),
  onPointerCancel: fn(),
  cancelCurrentNoteDrag: fn(),
  onNoteDragStart: fn(),
  onPrivateNoteDragStart: fn(),
};

const STORY_MEMBERS = buildMembers(3, ME);
const STORY_PROGRESS: PhaseProgressState = {
  progressRevision: 1,
  connectedUserIds: STORY_MEMBERS.map(({ userId }) => userId),
};

const meta = {
  title: "Room/RoomBoardView",
  component: RoomBoardView,
  render: function Render(args) {
    const help = useBoardHelp(args.phase);
    return (
      <RoomBoardView
        {...args}
        help={help}
        interactions={{
          ...args.interactions,
          notes: args.notes,
          camera: storyBoardCamera(
            args.interactions.camera,
            args.phase,
            args.ideaMapSizeLevel,
          ),
        }}
      />
    );
  },
  argTypes: { help: { control: false } },
  parameters: {
    layout: "fullscreen",
  },
  args: {
    notes: buildNotes(3),
    inviteCode: "AB12CD",
    inviteUrl: "https://idea-flow.example/invite/AB12CD",
    phase: STEP_1_1,
    timer: {
      status: "running",
      endsAt: Date.now() + 60_000,
      durationMs: 60_000,
    },
    timerServerOffsetMs: 0,

    decision: null,
    outcomePublished: false,
    connectionStatus: "open",
    draggingNoteId: null,
    members: STORY_MEMBERS,
    progress: STORY_PROGRESS,
    currentUserId: ME,

    isNextPhasePending: false,
    signOutAction: fn(),
    interactions: INTERACTIONS,
    help: {
      kind: null,
      isOpen: false,
      tab: "write",
      onOpenChange: fn(),
      onTabChange: fn(),
    },
    hmwDecidedIssue: null,
    decidedHmw: null,
    onAddPrivateNote: fn(),
    onPrivateNoteContentChange: fn(),
    onPrivateNoteDelete: fn(),
    onNoteContentChange: fn(),
    onNoteDelete: fn(),
    onNoteBringToFront: fn(),
    onGroupCreate: fn(),
    onGroupUpdateName: fn(),
    groups: [],
    onNoteVote: fn(),
    onNoteVoteRemove: fn(),
    onNoteVoteStickerRemove: fn(),
    onVoteWithdrawOne: fn(),
    onNoteVoteStickerMove: fn(),
    pendingVoteOperations: [],
    voteFeedback: null,
    onNoteDecide: fn(),
    onDecisionClear: fn(),
    onPublishOutcome: fn(),

    onLeave: fn(),
    isLeaving: false,
    onNextPhase: fn(),
    onTimerStart: fn(),
    onTimerPause: fn(),
    onTimerResume: fn(),
    onTimerExtend: fn(),
    onTimerStop: fn(),
    remoteCursors: [],
  },
  decorators: [
    (Story, context) => {
      const firstStepGuideKey = stepGuideSeenStorageKey(
        context.args.currentUserId,
        "1-1",
      );
      for (const step of ["1-2", "1-3", "1-4", "1-5", "2-1", "3-1", "3-3"]) {
        window.localStorage.setItem(
          stepGuideSeenStorageKey(context.args.currentUserId, step),
          "seen",
        );
      }
      if (context.parameters.firstVisitOnboarding) {
        window.localStorage.removeItem(firstStepGuideKey);
      } else {
        window.localStorage.setItem(firstStepGuideKey, "seen");
      }
      return (
        <div style={{ height: "100vh" }}>
          <Story />
        </div>
      );
    },
  ],
} satisfies Meta<typeof RoomBoardView>;

export default meta;
type Story = StoryObj<typeof meta>;

// 1 枚目の付箋にコメントを付ける。コメントは書く・共有のステップ以外で、道具の列と件数の印に出る（ADR 0070）。
function guideNotes() {
  const [first, ...rest] = buildNotes(3);
  return first
    ? [{ ...first, comments: NOTE_COMMENTS_FIXTURE }, ...rest]
    : rest;
}

function guideStory(phase: 1 | 2 | 3, step: number): Story {
  return {
    name: `フェーズ${phase} Step ${step}`,
    args: {
      phase: buildPhaseStep(step, phase),
      notes: step === 1 ? [] : guideNotes(),
      onNoteCommentAdd: fn(),
      onNoteCommentDelete: fn(),
      hmwDecidedIssue: phase >= 2 ? GUIDE_ISSUE : null,
      decidedHmw: phase === 3 ? GUIDE_QUESTION : null,
    },
  };
}

// success相当: 付箋が配置されている状態。
export const WithNotes: Story = {};

// 本人が直す必要のある失敗（保存できない・上限）は、接続の案内の所に閉じるまで出す。
export const FailureNotice: Story = {
  name: "失敗の帯が出ている",
  args: {
    failureNotice: {
      message:
        "板に描ける線がいっぱいです。いらない線を消してから描いてください。",
      onDismiss: fn(),
    },
  },
};

// empty相当: ルーム作成直後、まだ誰も付箋を置いていない状態。
export const Empty: Story = {
  args: {
    notes: [],
  },
};

export const PrivateNoteAdditionDelayed: Story = {
  args: {
    phase: STEP_1_1,
    notes: [],
  },
  render: function Render(args) {
    const [privateNotes, setPrivateNotes] = useState([
      buildNote({
        id: "private-writing",
        authorId: ME,
        visibility: "private",
        content: "最初の下書き",
      }),
    ]);
    const [pendingOperationId, setPendingOperationId] = useState<string | null>(
      null,
    );
    const [receipt, setReceipt] = useState<
      { operationId: string; noteId: string } | undefined
    >();
    const pendingRef = useRef<string | null>(null);
    const pendingContentRef = useRef("");
    useEffect(() => {
      if (!pendingOperationId) return;
      const timer = window.setTimeout(() => {
        const noteId = crypto.randomUUID();
        setPrivateNotes((current) => [
          ...current,
          buildNote({
            id: noteId,
            authorId: ME,
            visibility: "private",
            content: pendingContentRef.current,
          }),
        ]);
        setReceipt({ operationId: pendingOperationId, noteId });
        pendingRef.current = null;
        setPendingOperationId(null);
      }, 1800);
      return () => window.clearTimeout(timer);
    }, [pendingOperationId]);
    const interactions = useRoomBoardInteractions({
      notes: [],
      privateNotes,
      currentUserId: ME,
      draggingNoteId: null,
      phase: args.phase,
      getFitInsets: getBoardFitInsets,
      onNoteDragStart: () => undefined,
      onNoteDragMove: () => undefined,
      onNoteDragEnd: () => undefined,
      onNoteDragCancel: () => undefined,
      onPrivateNotePublish: () => undefined,
      onCursorMove: () => undefined,
      onCursorLeave: () => undefined,
    });
    const help = useBoardHelp(args.phase);
    return (
      <RoomBoardView
        {...args}
        interactions={interactions}
        help={help}
        noteCreationPending={pendingOperationId !== null}
        noteCreationReceipt={receipt}
        onAddPrivateNote={(content = "") => {
          if (pendingRef.current) return null;
          const operationId = crypto.randomUUID();
          pendingRef.current = operationId;
          pendingContentRef.current = content;
          setPendingOperationId(operationId);
          return operationId;
        }}
        onPrivateNoteContentChange={(id, content) =>
          setPrivateNotes((current) =>
            current.map((note) =>
              note.id === id ? { ...note, content } : note,
            ),
          )
        }
      />
    );
  },
};

export const PrivateNoteAdditionBeforeTimer: Story = {
  ...PrivateNoteAdditionDelayed,
  name: "1-1でタイマー未開始",
  args: {
    ...PrivateNoteAdditionDelayed.args,
    phase: STEP_1_1,
    timer: { status: "idle" },
  },
};

export const StepIntro: Story = {
  name: "ステップ開始の短い案内",
  args: {
    phase: buildPhaseStep(1, 2),
    notes: [],
    hmwDecidedIssue: "会議で発言する人が偏ってしまう",
  },
};

export const Phase1FirstStepIntro: Story = {
  name: "フェーズ1 Step 1の最初の一歩",
  args: {
    phase: buildPhaseStep(1, 1),
    notes: [],
  },
};

export const Phase1SecondStepIntro: Story = {
  name: "フェーズ1 Step 2の付箋共有",
  args: {
    phase: buildPhaseStep(2, 1),
  },
};

export const GuidePhase1Step1: Story = guideStory(1, 1);
export const GuidePhase1Step2: Story = guideStory(1, 2);
export const GuidePhase1Step3: Story = guideStory(1, 3);
export const GuidePhase1Step4: Story = guideStory(1, 4);
export const GuidePhase1Step5: Story = guideStory(1, 5);
// 広い画面では、テーマ・ステップの帯・次への矢印を中央の 1 つの部品にまとめる（#1680 案B）。
export const ThemeInStepBar: Story = {
  ...guideStory(1, 3),
  name: "テーマ入りのステップの部品",
  args: {
    ...guideStory(1, 3).args,
    roomName: {
      name: "AIに何を肩代わりさせようか",
      loaded: true,
      open: false,
      draft: "",
      pending: false,
      error: null,
      disabled: false,
      request: fn(),
      onDraftChange: fn(),
      onOpenChange: fn(),
      onConfirm: fn(),
      onClosed: fn(),
    },
  },
};
export const GuidePhase2Step1: Story = guideStory(2, 1);
// 2-1 でタイマーを一時停止した状態。付箋は書けず、マイ付箋の入力欄が消える。
export const GuidePhase2Step1Paused: Story = {
  ...guideStory(2, 1),
  name: "フェーズ2 Step 1 / タイマー一時停止中",
  args: {
    ...guideStory(2, 1).args,
    timer: { status: "paused", remainingMs: 60_000, durationMs: 60_000 },
  },
};
export const GuidePhase2Step2: Story = guideStory(2, 2);
export const GuidePhase2Step3: Story = guideStory(2, 3);
export const GuidePhase2Step4: Story = guideStory(2, 4);
export const GuidePhase3Step1: Story = guideStory(3, 1);
export const GuidePhase3Step2: Story = guideStory(3, 2);
export const GuidePhase3Step3: Story = guideStory(3, 3);
export const GuidePhase3Step4: Story = guideStory(3, 4);
export const GuidePhase3Step5: Story = guideStory(3, 5);
// 英語の一言は吹き出しの幅の上限より長いので、折り返して収める。
export const GuidePhase3Step5English: Story = {
  name: "フェーズ3 Step 5 / 投票なし・英語",
  args: { ...guideStory(3, 5).args, skippedSteps: ["3-4"] },
  decorators: [
    (Story) => (
      <div lang="en" className="contents">
        <NextIntlClientProvider locale="en" messages={{ app: appEn }}>
          <Story />
        </NextIntlClientProvider>
      </div>
    ),
  ],
};
// 共有のステップに入った直後。ヒントくんの吹き出しと発表者の帯が同時に出る（#1705）。
// 2-2 は聞く人の画面（「◯さんの順番です」）、3-2 は発表者本人の画面（「次の人へ」つき）。
export const GuidePhase2Step2Sharing: Story = {
  name: "フェーズ2 Step 2 / 共有中（聞く人）",
  args: {
    ...guideStory(2, 2).args,
    sharing: buildSharingState({
      status: "active",
      order: STORY_MEMBERS,
      currentIndex: 1,
    }),
  },
};
// スマホ縦の聞く番で、盤面を自分で動かしてフォローから外れたところ。下に「発表に戻る」が出る（案 B）。
export const PhoneSharingReturnToPresentation: Story = {
  name: "共有中（聞く人・スマホ縦）：発表に戻る",
  args: {
    ...GuidePhase2Step2Sharing.args,
    canFollowPresenterView: true,
    presenterViewColor: "blue",
    onFollowPresenterView: fn(),
  },
  parameters: { viewport: { defaultViewport: "mobile1" } },
};
export const GuidePhase3Step2Sharing: Story = {
  name: "フェーズ3 Step 2 / 共有中（発表者）",
  args: {
    ...guideStory(3, 2).args,
    sharing: buildSharingState({
      status: "active",
      order: STORY_MEMBERS,
      currentIndex: 0,
    }),
  },
};

// 自分がドラッグ中の付箋がある状態（影が深くなり「持ち上げた」見た目になる）。
export const Dragging: Story = {
  args: {
    draggingNoteId: "note-1",
    interactions: {
      ...INTERACTIONS,
      isNoteDragging: true,
    },
  },
};

// 付箋がボード上に密集している状態（スクロールの確認用）。
export const ManyNotes: Story = {
  args: {
    notes: buildNotes(12),
  },
};

// 参加者が多い状態（メンバー一覧の +N 省略が発火する）。
export const ManyMembers: Story = {
  args: {
    members: buildMembers(20, ME),
  },
};

// 選定した Canvas HUD 案の基準状態。
// 10人・課題整理 Step 1・タイマー稼働中を同時に表示して幅と視線集中を確認する。
export const CanvasHud: Story = {
  args: {
    members: buildMembers(10, ME),
    notes: CANVAS_HUD_NOTES,
    phase: STEP_1_1,
    timer: {
      status: "running",
      endsAt: Date.now() + 138_000,
      durationMs: 180_000,
    },
  },
};

export const NonHost: Story = {
  args: {},
};

export const DotVoting: Story = {
  args: {
    phase: buildPhaseStep(4),
    notes: buildNotes(3).map((note, index) => ({
      ...note,
      dotVotes: {
        subjective: {
          count: index === 0 ? 1 : 0,
          votedByMe: index === 0,
          ownCount: index === 0 ? 1 : 0,
        },
        objective: {
          count: index + 1,
          votedByMe: index < 2,
          ownCount: index < 2 ? 1 : 0,
        },
      },
    })),
  },
};

// 投票中は受信者向け射影で count を持たず、本人の投票状態だけを表示する。
export const StealthVoting: Story = {
  args: {
    phase: STEP_1_4,
    notes: buildNotes(3).map((note, index) => ({
      ...note,
      dotVotes: {
        subjective: {
          votedByMe: index === 0,
          ownCount: index === 0 ? 1 : 0,
        },
        objective: {
          votedByMe: index < 2,
          ownCount: index < 2 ? 1 : 0,
        },
      },
    })),
  },
};

export const VotingPending: Story = {
  args: {
    phase: STEP_1_4,
    notes: buildNotes(1).map((note) => ({
      ...note,
      dotVotes: {
        subjective: { votedByMe: true, ownCount: 1 },
        objective: { votedByMe: false, ownCount: 0 },
      },
    })),
    pendingVoteOperations: [{ noteId: "note-1", kind: "subjective" }],
  },
};

export const VotingFailure: Story = {
  args: {
    phase: STEP_1_4,
    voteFeedback: {
      state: "failed",
      message: "投票上限を超えています。",
    },
  },
};

export const VoteTotaled: Story = {
  args: {
    phase: STEP_1_5,
    members: buildMembers(2, ME),
    notes: buildNotes(3).map((note, index) => ({
      ...note,
      dotVotes: {
        subjective: {
          count: index === 0 ? 2 : 0,
          votedByMe: false,
          ownCount: 0,
        },
        objective: {
          count: index === 0 ? 1 : 5,
          votedByMe: false,
          ownCount: 0,
        },
      },
    })),
  },
};

export const VoteTotaledWithoutVotes: Story = {
  args: {
    phase: STEP_1_5,
    notes: buildNotes(3),
  },
};

export const VoteTotaledTie: Story = {
  args: {
    phase: STEP_1_5,
    notes: buildNotes(3).map((note, index) => ({
      ...note,
      dotVotes: {
        subjective: { count: index < 2 ? 2 : 0, votedByMe: false, ownCount: 0 },
        objective: { count: index < 2 ? 3 : 1, votedByMe: false, ownCount: 0 },
      },
    })),
  },
};

export const VoteTotaledMany: Story = {
  args: {
    phase: STEP_1_5,
    notes: buildNotes(12).map((note, index) => ({
      ...note,
      dotVotes: {
        subjective: { count: index % 3, votedByMe: false, ownCount: 0 },
        objective: { count: index + 1, votedByMe: false, ownCount: 0 },
      },
    })),
  },
};

export const VotingAt1280x720: Story = {
  args: {
    phase: STEP_1_4,
    members: buildMembers(10, ME),
    notes: CANVAS_HUD_NOTES,
  },
  decorators: [
    (Story) => (
      <div style={{ width: 1280, height: 720, overflow: "hidden" }}>
        <Story />
      </div>
    ),
  ],
};

export const ReadyToDecide: Story = {
  args: {
    phase: STEP_1_5,

    notes: buildNotes(3).map((note, index) => ({
      ...note,
      x: 120 + index * 280,
      y: 180,
    })),
  },
};

export const DecisionWithoutNotes: Story = {
  name: "決定のステップに付箋が 1 枚も無い",
  args: {
    phase: STEP_1_5,
    notes: [],
    rollbackTarget: STEP_1_4,
    onRollbackPhase: fn(),
  },
};

export const DecisionWithoutNotesArranged: Story = {
  name: "決定のステップに付箋が 1 枚も無い（次へも進める並び）",
  args: {
    ...DecisionWithoutNotes.args,
    phase: {
      kind: "step",
      phase: 1,
      step: 3,
      stepKind: "decide",
      stepId: "1-5",
    },
  },
};

export const SelectingCandidate: Story = {
  args: {
    phase: STEP_1_5,

    notes: buildNotes(3).map((note, index) => ({
      ...note,
      x: 120 + index * 280,
      y: 180,
    })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // 決定のステップは、開いた直後から決定するモードに入っている。
    await canvas.findByText("決定するモード");
    await userEvent.hover(
      canvas.getAllByRole("button", { name: /採用する付箋:/ })[0],
    );
  },
};

export const SelectingAt768px: Story = {
  args: {
    phase: STEP_1_5,

    notes: buildNotes(3).map((note, index) => ({
      ...note,
      x: 80 + index * 210,
      y: 220,
    })),
  },
  decorators: [
    (Story) => (
      <div style={{ width: 768, height: 720, overflow: "hidden" }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // 決定のステップは、開いた直後から決定するモードに入っている。
    await canvas.findByText("決定するモード");
    await userEvent.hover(
      canvas.getAllByRole("button", { name: /採用する付箋:/ })[0],
    );
  },
};

export const SelectingIdeaMapCandidate: Story = {
  args: {
    phase: buildPhaseStep(5, 3),

    notes: buildNotes(3).map((note, index) => ({
      ...note,
      x: 20 + index * 30,
      y: 25 + index * 20,
    })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // 決定のステップは、開いた直後から決定するモードに入っている。
    await canvas.findByText("決定するモード");
    await userEvent.hover(
      canvas.getAllByRole("button", { name: /採用するアイデア:/ })[0],
    );
  },
};

export const Decided: Story = {
  args: {
    phase: STEP_1_5,
    notes: buildNotes(3).map((note, index) => ({
      ...note,
      x: 120 + index * 280,
      y: 180,
    })),
    decision: buildDecision({
      noteId: "note-1",
      decidedBy: ME,
    }),
  },
};

// 決めた内容が長いとき。確定済みの帯は画面の幅に収め、本文を省略記号で切る。
export const DecidedLongContent: Story = {
  args: {
    ...Decided.args,
    notes: Decided.args?.notes?.map((note) => ({
      ...note,
      content:
        "授業のグループワークで、発言する人がいつも同じになり、ほかの人の考えが出ないまま決まってしまう",
    })),
  },
};

// 1-5 の案内動画（public/onboarding/step-1-5.webm）の撮影用。架空の付箋・グループ・票の盤面で、
// 開いた直後から決定するモードになり、はんこのカーソルで押すとはんこが落ちるまでを撮る。
const DECIDE_GUIDE_NOTES = [
  [
    "decide-a-1",
    "空きコマに一緒に勉強する仲間が見つからない",
    "pink",
    100,
    430,
    3,
    2,
  ],
  ["decide-a-2", "授業の後に質問できる人がいない", "blue", 320, 430, 0, 3],
  ["decide-a-3", "同じ授業を受けている人を知らない", "yellow", 540, 430, 1, 1],
  ["decide-b-1", "昼休みが短く感じる", "yellow", 800, 430, 0, 2],
  ["decide-b-2", "学食の席が見つからない", "blue", 1020, 430, 1, 4],
] as const;

const DECIDE_GUIDE_GROUPS = [
  buildGroup({
    id: "decide-group-a",
    name: "学び合う相手探し",
    noteIds: ["decide-a-1", "decide-a-2", "decide-a-3"],
  }),
  buildGroup({
    id: "decide-group-b",
    name: "昼休みの混雑",
    noteIds: ["decide-b-1", "decide-b-2"],
  }),
];

export const DecideGuideRecording: Story = {
  name: "1-5 決定の案内動画の撮影用",
  args: {
    phase: STEP_1_5,
    members: buildMembers(3, ME),
    notes: DECIDE_GUIDE_NOTES.map(
      ([id, content, color, x, y, subjective, objective], index) =>
        buildNote({
          id,
          content,
          color,
          x,
          y,
          stackOrder: index,
          dotVotes: {
            subjective: { count: subjective, votedByMe: false, ownCount: 0 },
            objective: { count: objective, votedByMe: false, ownCount: 0 },
          },
        }),
    ),
    groups: DECIDE_GUIDE_GROUPS,
  },
  render: function Render(args) {
    const [decision, setDecision] = useState<Decision | null>(null);
    const help = useBoardHelp(args.phase);
    return (
      <RoomBoardView
        {...args}
        help={help}
        interactions={{
          ...args.interactions,
          notes: args.notes,
          camera: storyBoardCamera(
            args.interactions.camera,
            args.phase,
            args.ideaMapSizeLevel,
          ),
        }}
        decision={decision}
        onNoteDecide={(noteId) => {
          args.onNoteDecide(noteId);
          setDecision(buildDecision({ noteId, decidedBy: ME }));
        }}
        onDecisionClear={() => setDecision(null)}
      />
    );
  },
};

export const FinalDecisionPending: Story = {
  args: {
    phase: STEP_3_5,
    notes: buildNotes(3).map((note, index) => ({
      ...note,
      x: 120 + index * 280,
      y: 180,
    })),
    decision: buildDecision({ phase: 3, noteId: "note-1", decidedBy: ME }),
    hmwDecidedIssue: "決定した課題",
    decidedHmw: "決定した問い",
  },
};

export const OutcomePublished: Story = {
  args: {
    ...FinalDecisionPending.args,
    outcomePublished: true,
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("link", { name: "ホームへ戻る" }));
    await expect(
      canvas.getByRole("link", { name: "ホームへ戻る" }),
    ).toHaveAttribute("href", "/home");
    await expect(args.onLeave).not.toHaveBeenCalled();
    await expect(
      within(canvasElement.ownerDocument.body).queryByRole("alertdialog"),
    ).not.toBeInTheDocument();
  },
};

// loading相当: WebSocket 接続の確立中（初回接続時。snapshot 未着なので付箋も空）。
export const Connecting: Story = {
  args: {
    notes: [],
    connectionStatus: "connecting",
  },
};

// error相当: 予期しない切断から自動再接続を待っている状態。
export const Reconnecting: Story = {
  args: {
    connectionStatus: "closed",
  },
};

export const HostCanMovePhase: Story = {
  args: {
    phase: STEP_1_1,
  },
};

export const Step1_1_PersonalWriting: Story = {
  args: {
    phase: STEP_1_1,
    notes: [],
    interactions: {
      ...INTERACTIONS,
      privateNotes: buildNotes(2).map((note) => ({
        ...note,
        visibility: "private" as const,
      })),
    },
  },
  render: function Render(args) {
    const [privateNotes, setPrivateNotes] = useState(
      args.interactions.privateNotes,
    );
    return (
      <RoomBoardView
        {...args}
        interactions={{ ...args.interactions, privateNotes }}
        onPrivateNoteContentChange={(id, content) => {
          args.onPrivateNoteContentChange(id, content);
          setPrivateNotes((current) =>
            current.map((note) =>
              note.id === id ? { ...note, content } : note,
            ),
          );
        }}
        onPrivateNoteDelete={(id) => {
          args.onPrivateNoteDelete(id);
          setPrivateNotes((current) =>
            current.filter((note) => note.id !== id),
          );
        }}
      />
    );
  },
};

export const Step1_2_Sharing: Story = {
  args: {
    phase: STEP_1_2,
    notes: buildNotes(3),
    interactions: {
      ...INTERACTIONS,
      privateNotes: buildNotes(2).map((note) => ({
        ...note,
        visibility: "private" as const,
      })),
    },
  },
};

/** 共有で反応が上限まで出ている。道具・ズーム・ステップの表示は隠れない。 */
export const SharingReactionsUnderTools: Story = {
  args: Step1_2_Sharing.args,
  render: (args) => (
    <>
      <RoomBoardView {...args} />
      <SharingReactionDisplay
        reactions={buildSharingReactionDisplayFixture(18)}
      />
    </>
  ),
};

export const SharingWaitingForContentSave: Story = {
  args: { ...Step1_2_Sharing.args, isSavingBeforeShare: true },
};

export const Step1_3_Grouping: Story = {
  args: {
    phase: STEP_1_3,
    notes: buildNotes(5),
    groups: [],
  },
};

export const Step1_4_Voting: Story = {
  args: {
    phase: STEP_1_4,
    notes: buildNotes(5),
  },
};

export const Step1_5_Result: Story = {
  args: {
    phase: STEP_1_5,
    decision: null,
  },
};

export const TimeUpProgress: Story = {
  args: {
    phase: STEP_1_1,
    timer: { status: "ended", durationMs: 300_000 },
  },
};

// Step 2-1（問いの個人執筆）: 持ち越された決定課題バナー（上端）と問い
// テンプレートパネル（左端）がボード上に浮かび、ボード面は自分の付箋だけ
// （共有付箋・グループは出さない）。
export const HmwWritingStep: Story = {
  args: {
    phase: STEP_2_1,
    notes: [],
    hmwDecidedIssue: buildCarryover().content,
    issueReference: buildCarryover(),
    interactions: {
      ...INTERACTIONS,
      privateNotes: buildNotes(2).map((note) => ({
        ...note,
        visibility: "private" as const,
      })),
    },
  },
};

export const IdeaWritingWithCarryovers: Story = {
  args: {
    phase: buildPhaseStep(1, 3),
    issueReference: buildCarryover({
      color: "pink",
      fontSize: 18,
      dotVotes: { subjective: 5, objective: 2 },
    }),
    hmwReference: buildCarryover({
      phase: 2,
      color: "blue",
      fontSize: 16,
      dotVotes: { subjective: 3, objective: 4 },
    }),
    hmwDecidedIssue: buildCarryover({
      phase: 1,
      content: "ユーザーが作業を後回しにしてしまう",
    }).content,
    decidedHmw: buildCarryover({
      phase: 2,
      content: "どうすれば、楽しく最初の一歩を踏み出せるだろうか？",
    }).content,
  },
};

// 背景パン・付箋移動・ズームを同じカメラ上で確認する。
export const IdeaMapInteraction: Story = {
  args: {
    phase: buildPhaseStep(3, 3),
    notes: buildNotes(3).map((note, index) => ({
      ...note,
      x: [1, 50, 99][index],
      y: [99, 50, 1][index],
    })),
  },
};

export const CanvasPanInteraction: Story = {
  args: {
    phase: STEP_1_2,
    notes: CANVAS_HUD_NOTES,
    timer: { status: "idle" },
  },
  render: function Render(args) {
    const boardScrollerRef = useRef<HTMLDivElement>(null);
    const camera = useCanvasCamera({
      viewportRef: boardScrollerRef,
      notes: args.notes,
    });
    const help = useBoardHelp(args.phase);
    return (
      <RoomBoardView
        {...args}
        help={help}
        interactions={{
          ...args.interactions,
          notes: args.notes,
          boardScrollerRef,
          camera: camera.camera,
          liveCamera: camera.liveCamera,
          displayZoom: camera.displayZoom,
          onSelectionChange: camera.setSelectedNoteIds,
          gridStyle: camera.gridStyle,
          isPanning: camera.isPanning,
          onToolChange: camera.setInteractionTool,
          onGestureBlockedChange: camera.setGestureBlocked,
          hasPan: camera.hasPan,
          cancelPan: camera.cancelPan,
          consumePanClick: camera.consumePanClick,
          onCanvasPointerDown: camera.handlePointerDown,
          onCanvasPointerMove: camera.handlePointerMove,
          onCanvasPointerEnd: camera.handlePointerEnd,
          onZoomIn: camera.zoomIn,
          onZoomOut: camera.zoomOut,
          onResetZoom: camera.resetZoom,
          onFitToNotes: camera.fitToNotes,
        }}
      />
    );
  },
};

// 確定した後に付箋を探せる。左下の検索の欄・「元の場所」と、下中央の確定済みの帯を並べて見る。
export const DecidedNoteSearch: Story = {
  // 実際のルームと同じく、左下にコメントの道具を出す。
  args: { ...DecidedLongContent.args, onNoteCommentAdd: fn() },
  render: function Render(args) {
    const boardScrollerRef = useRef<HTMLDivElement>(null);
    const [searchOpen, setSearchOpen] = useState(false);
    const camera = useCanvasCamera({
      viewportRef: boardScrollerRef,
      notes: args.notes,
    });
    const help = useBoardHelp(args.phase);
    return (
      <RoomBoardView
        {...args}
        help={help}
        noteSearch={{ open: searchOpen, onOpenChange: setSearchOpen }}
        interactions={{
          ...args.interactions,
          notes: args.notes,
          boardScrollerRef,
          camera: camera.camera,
          liveCamera: camera.liveCamera,
          displayZoom: camera.displayZoom,
          gridStyle: camera.gridStyle,
          onFitBounds: camera.fitBounds,
          onMoveTo: camera.moveTo,
        }}
      />
    );
  },
};

export const VotingGuideScrollInteraction: Story = {
  ...CanvasPanInteraction,
  args: {
    phase: STEP_1_4,
    notes: CANVAS_HUD_NOTES,
  },
};

export const WithFeedback: Story = {
  render: function Render(args) {
    const feedback = useFeedback(
      "board-feedback-story",
      async (_room, input) => ({ ok: true, id: input.id }),
    );
    return <RoomBoardView {...args} feedback={feedback} />;
  },
};

// サーバー応答後に決定が解除された状態を再現し、取消から再採用まで操作できる。
const decisionReselectionRender: Story["render"] =
  function DecisionReselectionRender(args) {
    const [decision, setDecision] = useState<Decision | null>(args.decision);
    const help = useBoardHelp(args.phase);
    return (
      <RoomBoardView
        {...args}
        help={help}
        interactions={{ ...args.interactions, notes: args.notes }}
        decision={decision}
        onDecisionClear={() => {
          args.onDecisionClear?.();
          setDecision(null);
        }}
        onNoteDecide={(noteId) => {
          args.onNoteDecide(noteId);
          setDecision(
            buildDecision({
              noteId,
              phase: args.phase.kind === "step" ? args.phase.phase : 1,
              decidedBy: ME,
            }),
          );
        }}
      />
    );
  };
export const DecisionReselection: Story = {
  render: decisionReselectionRender,
  args: { ...Decided.args },
};
export const HmwDecisionReselection: Story = {
  render: decisionReselectionRender,
  args: {
    ...DecisionReselection.args,
    phase: buildPhaseStep(4, 2),
    decision: buildDecision({ phase: 2, noteId: "note-1", decidedBy: ME }),
    hmwDecidedIssue: GUIDE_ISSUE,
  },
};
export const IdeaDecisionReselection: Story = {
  render: decisionReselectionRender,
  args: {
    ...FinalDecisionPending.args,

    notes: buildNotes(3).map((note, index) => ({
      ...note,
      x: 20 + index * 30,
      y: 25 + index * 20,
    })),
  },
};

// スマホ縦の決定ステップ。候補をタップすると下のシートで本文と票数を読んでから決める（G1）。
// 幅はウィンドウで判定するので、Storybook の viewport を 640 未満（390 など）にして見る。
export const DecideOnPhone: Story = {
  render: decisionReselectionRender,
  args: {
    decision: null,
    phase: STEP_1_5,
    notes: buildNotes(3).map((note, index) => ({
      ...note,
      x: 40 + (index % 2) * 240,
      y: 160 + Math.floor(index / 2) * 220,
      dotVotes: {
        subjective: { count: 3 - index, votedByMe: false, ownCount: 0 },
        objective: { count: index, votedByMe: false, ownCount: 0 },
      },
    })),
  },
};

// スマホ縦で共有の付箋をタップで選び、下のシートの「直す」から大きなカードで直す（C1）。
// 「完了」で直した本文を盤面の付箋へ戻す。
export const EditNoteOnPhone: Story = {
  render: function EditNoteOnPhoneRender(args) {
    const [notes, setNotes] = useState(args.notes);
    const help = useBoardHelp(args.phase);
    return (
      <RoomBoardView
        {...args}
        help={help}
        notes={notes}
        interactions={{ ...args.interactions, notes }}
        onNoteContentChange={(noteId, content) => {
          args.onNoteContentChange(noteId, content);
          setNotes((current) =>
            current.map((note) =>
              note.id === noteId ? { ...note, content } : note,
            ),
          );
        }}
      />
    );
  },
  args: {
    phase: STEP_1_2,
    // 本流の板の付箋は書いた本人だけが直せる。自分が共有した付箋を直す。
    notes: buildNotes(3).map((note, index) => ({
      ...note,
      authorId: ME,
      x: 40 + (index % 2) * 240,
      y: 160 + Math.floor(index / 2) * 220,
    })),
  },
};

export const ExcludedVoteAttempt: Story = {
  name: "再投票で候補外に投票したとき",
  args: {
    phase: STEP_1_4,
    notes: buildNotes(2).map((note, index) => ({
      ...note,
      excluded: index === 0,
    })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "主観 イチオシ！シール 残り1票" }),
    );
    await userEvent.click(
      canvas.getByRole("button", { name: /^除外済みの付箋$/ }),
    );
    // 除外した付箋には貼らず、通知も出さない。選んだシールと残りの票はそのまま。
    await expect(
      canvas.getByRole("button", { name: "主観 イチオシ！シール 残り1票" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "客観 いいねシール 残り3票" }),
    ).toBeVisible();
  },
};

export const CanvasInputInteraction: Story = {
  args: {
    phase: STEP_1_3,
    notes: CANVAS_HUD_NOTES.slice(0, 3),
  },
  render: function Render(args) {
    const [notes, setNotes] = useState(args.notes);
    const [groups, setGroups] = useState(args.groups);
    const [ideaMapSizeLevel, setIdeaMapSizeLevel] = useState(
      args.ideaMapSizeLevel ?? 0,
    );
    const [adoptionCount, setAdoptionCount] = useState(0);
    const [privateNotes, setPrivateNotes] = useState(
      args.interactions.privateNotes,
    );
    const [draggingNoteId, setDraggingNoteId] = useState<string | null>(null);
    const interactions = useRoomBoardInteractions({
      notes,
      privateNotes,
      currentUserId: args.currentUserId,
      draggingNoteId,
      phase: args.phase,
      isDecided: args.decision !== null,
      sharing: args.sharing,
      ideaMapSizeLevel,
      ideaMapSizeInitialized: args.ideaMapSizeInitialized,
      getFitInsets: getBoardFitInsets,
      onNoteDragStart: (id) => setDraggingNoteId(id),
      onNoteDragMove: (id, x, y) => {
        setNotes((current) =>
          current.map((note) => (note.id === id ? { ...note, x, y } : note)),
        );
      },
      onNoteDragEnd: (id, x, y) => {
        setNotes((current) =>
          current.map((note) =>
            note.id === id
              ? {
                  ...note,
                  x,
                  y,
                }
              : note,
          ),
        );
        setDraggingNoteId(null);
      },
      onNoteDragCancel: () => setDraggingNoteId(null),
      onPrivateNotePublish: (id, x, y) => {
        const note = privateNotes.find((item) => item.id === id);
        if (!note) return;
        setPrivateNotes((current) => current.filter((item) => item.id !== id));
        setNotes((current) => [
          ...current,
          { ...note, visibility: "shared", x, y },
        ]);
      },
      onCursorMove: () => undefined,
      onCursorLeave: () => undefined,
    });
    const help = useBoardHelp(args.phase);
    return (
      <>
        <RoomBoardView
          {...args}
          ideaMapSizeLevel={ideaMapSizeLevel}
          onIdeaMapResize={setIdeaMapSizeLevel}
          notes={notes}
          groups={groups}
          onGroupCreate={(name, noteIds) => {
            args.onGroupCreate?.(name, noteIds);
            setGroups((current) => [
              ...(current ?? []),
              buildGroup({ id: crypto.randomUUID(), name, noteIds }),
            ]);
          }}
          interactions={interactions}
          help={help}
          draggingNoteId={draggingNoteId}
          onNoteDecide={(noteId) => {
            args.onNoteDecide(noteId);
            setAdoptionCount((count) => count + 1);
          }}
          onNoteVote={(noteId, kind, x, y) => {
            args.onNoteVote(noteId, kind, x, y);
            const id = crypto.randomUUID();
            setNotes((current) =>
              current.map((note) => {
                if (note.id !== noteId) return note;
                const votes = note.dotVotes[kind];
                return {
                  ...note,
                  dotVoteStickers: [
                    ...note.dotVoteStickers,
                    { id, kind, x, y },
                  ],
                  dotVotes: {
                    ...note.dotVotes,
                    [kind]: {
                      ...votes,
                      count: (votes.count ?? 0) + 1,
                      ownCount: votes.ownCount + 1,
                      votedByMe: true,
                    },
                  },
                };
              }),
            );
          }}
          onNoteVoteStickerMove={(id, noteId, x, y) => {
            args.onNoteVoteStickerMove(id, noteId, x, y);
            setNotes((current) => {
              const sticker = current
                .flatMap((note) => note.dotVoteStickers)
                .find((item) => item.id === id);
              if (!sticker) return current;
              return current.map((note) => {
                const hadSticker = note.dotVoteStickers.some(
                  (item) => item.id === id,
                );
                const receivesSticker = note.id === noteId;
                if (!hadSticker && !receivesSticker) return note;
                const delta = Number(receivesSticker) - Number(hadSticker);
                const votes = note.dotVotes[sticker.kind];
                const ownCount = votes.ownCount + delta;
                return {
                  ...note,
                  dotVoteStickers: [
                    ...note.dotVoteStickers.filter((item) => item.id !== id),
                    ...(receivesSticker ? [{ ...sticker, x, y }] : []),
                  ],
                  dotVotes: {
                    ...note.dotVotes,
                    [sticker.kind]: {
                      ...votes,
                      count: (votes.count ?? 0) + delta,
                      ownCount,
                      votedByMe: ownCount > 0,
                    },
                  },
                };
              });
            });
          }}
          onNoteVoteRemove={(noteId, kind) => {
            args.onNoteVoteRemove(noteId, kind);
            setNotes((current) =>
              current.map((note) => {
                if (note.id !== noteId) return note;
                const removed = note.dotVoteStickers.findLast(
                  (sticker) => sticker.kind === kind,
                );
                const votes = note.dotVotes[kind];
                const ownCount = Math.max(0, votes.ownCount - 1);
                return {
                  ...note,
                  dotVoteStickers: note.dotVoteStickers.filter(
                    (sticker) => sticker !== removed,
                  ),
                  dotVotes: {
                    ...note.dotVotes,
                    [kind]: {
                      ...votes,
                      count: Math.max(0, (votes.count ?? 0) - 1),
                      ownCount,
                      votedByMe: ownCount > 0,
                    },
                  },
                };
              }),
            );
          }}
          onNoteVoteStickerRemove={(id) => {
            args.onNoteVoteStickerRemove(id);
            setNotes((current) =>
              current.map((note) => {
                const removed = note.dotVoteStickers.find(
                  (sticker) => sticker.id === id,
                );
                if (!removed) return note;
                const votes = note.dotVotes[removed.kind];
                const ownCount = Math.max(0, votes.ownCount - 1);
                return {
                  ...note,
                  dotVoteStickers: note.dotVoteStickers.filter(
                    (sticker) => sticker.id !== id,
                  ),
                  dotVotes: {
                    ...note.dotVotes,
                    [removed.kind]: {
                      ...votes,
                      count: Math.max(0, (votes.count ?? 0) - 1),
                      ownCount,
                      votedByMe: ownCount > 0,
                    },
                  },
                };
              }),
            );
          }}
          onNoteContentChange={(id, content) =>
            setNotes((current) =>
              current.map((note) =>
                note.id === id ? { ...note, content } : note,
              ),
            )
          }
          onNoteBringToFront={(id) =>
            setNotes((current) =>
              current.map((note) =>
                note.id === id
                  ? {
                      ...note,
                      stackOrder:
                        Math.max(...current.map((item) => item.stackOrder)) + 1,
                    }
                  : note,
              ),
            )
          }
        />
        <output hidden data-testid="canvas-input-adoption-count">
          {adoptionCount}
        </output>
      </>
    );
  },
};

// 1-4 の案内動画（public/onboarding/step-1-4.webm）の撮影用。1-5 の動画と同じ架空の盤面で、
// シールを選んで付箋へ貼り、自分のシールを押して取り消すまでを撮る。
export const VoteGuideRecording: Story = {
  ...CanvasInputInteraction,
  name: "1-4 投票の案内動画の撮影用",
  args: {
    phase: STEP_1_4,
    members: buildMembers(3, ME),
    notes: DECIDE_GUIDE_NOTES.map(([id, content, color, x, y], index) =>
      buildNote({ id, content, color, x, y, stackOrder: index }),
    ),
    groups: DECIDE_GUIDE_GROUPS,
  },
};

export const GroupGuideRecording: Story = {
  ...CanvasInputInteraction,
  name: "1-3 整理の案内動画の撮影用",
  args: {
    phase: STEP_1_3,
    members: buildMembers(3, ME),
    notes: (
      [
        ["空きコマに一緒に勉強する仲間が見つからない", "pink", 90],
        ["学食の席が見つからない", "blue", 940],
        ["同じ授業を受けている人を知らない", "yellow", 600],
      ] as const
    ).map(([content, color, x], index) =>
      buildNote({
        id: `group-guide-${index + 1}`,
        content,
        color,
        x,
        y: 320,
        stackOrder: index,
      }),
    ),
    groups: [],
  },
};

export const IdeaMapWorkspace: Story = {
  ...CanvasInputInteraction,
  name: "3-2 共有 / 2軸マップとマイ付箋",
  args: {
    phase: buildPhaseStep(2, 3),
    sharing: buildSharingState({ status: "active", currentIndex: 0 }),
    moveHistory: {
      undo: { label: "戻せる移動はありません", reason: null, disabled: true },
      redo: {
        label: "やり直せる移動はありません",
        reason: null,
        disabled: true,
      },
      pending: false,
      onUndo: fn(),
      onRedo: fn(),
    },
    decidedHmw: GUIDE_QUESTION,
    hmwDecidedIssue: GUIDE_ISSUE,
    issueReference: buildCarryover({ phase: 1, content: GUIDE_ISSUE }),
    hmwReference: buildCarryover({ phase: 2, content: GUIDE_QUESTION }),
    notes: [
      buildNote({
        id: "map-workspace-placed",
        authorId: ME,
        content: "最初の一歩を小さくする",
        x: 70,
        y: 75,
      }),
      ...buildNotes(8).map((note, index) => ({
        ...note,
        id: `map-workspace-shared-${index + 1}`,
        authorId: ME,
        content: CANVAS_HUD_CONTENTS[index % CANVAS_HUD_CONTENTS.length],
        x: 10 + ((index * 29) % 80),
        y: 12 + ((index * 37) % 76),
      })),
    ],
    interactions: {
      ...INTERACTIONS,
      privateNotes: buildNotes(12).map((note, index) => ({
        ...note,
        id: `map-workspace-private-${index + 1}`,
        authorId: ME,
        visibility: "private" as const,
        content: CANVAS_HUD_CONTENTS[index % CANVAS_HUD_CONTENTS.length],
      })),
    },

    ideaMapSizeLevel: 4,
    ideaMapSizeInitialized: true,
  },
};

export const IdeaMapOnly: Story = {
  ...IdeaMapWorkspace,
  name: "3-3 評価 / マップのみ",
  args: {
    ...IdeaMapWorkspace.args,
    phase: buildPhaseStep(3, 3),
    sharing: null,
    interactions: { ...INTERACTIONS, privateNotes: [] },
  },
};
export const MapGuideRecording: Story = {
  ...IdeaMapOnly,
  name: "3-3 評価の案内動画の撮影用",
  args: {
    ...IdeaMapOnly.args,
    ideaMapSizeLevel: 0,
    notes: (
      [
        ["空きコマの仲間を探せる掲示板", "yellow", 22, 74],
        ["席の空きがわかる学食マップ", "blue", 40, 32],
        ["授業ごとの質問ボード", "pink", 82, 24],
      ] as const
    ).map(([content, color, x, y], index) =>
      buildNote({
        id: `map-guide-${index + 1}`,
        content,
        color,
        x,
        y,
        stackOrder: index,
      }),
    ),
  },
};

export const IdeaMapPhaseTransitions: Story = {
  ...IdeaMapWorkspace,
  name: "2軸マップ / 再読み込みしない工程切り替え",
  render: function Render(args) {
    const [step, setStep] = useState(1);
    const [timer, setTimer] = useState(args.timer);
    const phase = buildPhaseStep(step, 3);
    const help = useBoardHelp(phase);
    return (
      <>
        <RoomBoardView
          {...args}
          phase={phase}
          help={help}
          timer={timer}
          onTimerPause={() => {
            if (timer.status !== "running") return;
            setTimer({
              status: "paused",
              remainingMs: Math.max(0, timer.endsAt - Date.now()),
              durationMs: timer.durationMs,
            });
          }}
          onTimerResume={() => {
            if (timer.status !== "paused") return;
            setTimer({
              status: "running",
              endsAt: Date.now() + timer.remainingMs,
              durationMs: timer.durationMs,
            });
          }}
          interactions={{ ...args.interactions, notes: args.notes }}
        />
        <select
          aria-label="検証用の工程切り替え"
          className="fixed right-3 bottom-24 z-50 border bg-background"
          value={step}
          onChange={(event) => setStep(Number(event.target.value))}
        >
          <option value={1}>3-1 個人</option>
          <option value={2}>3-2 共有</option>
          <option value={3}>3-3 評価</option>
          <option value={4}>3-4 投票</option>
          <option value={5}>3-5 決定</option>
        </select>
      </>
    );
  },
};

export const IdeaMapVoting: Story = {
  ...IdeaMapOnly,
  name: "3-4 投票 / 評価と同じマップ",
  args: { ...IdeaMapOnly.args, phase: buildPhaseStep(4, 3) },
};

// 2 軸マップの投票。横に広い投票パレットと、左下の検索の欄を並べて見る。
export const IdeaMapVotingNoteSearch: Story = {
  ...DecidedNoteSearch,
  // 実際のルームと同じく、左下にコメントの道具を出す（スマホ縦のパレットは、この道具の段の上に載る）。
  args: { ...IdeaMapVoting.args, onNoteCommentAdd: fn() },
};

export const IdeaMapResult: Story = {
  ...IdeaMapOnly,
  name: "3-5 決定 / 評価と同じマップ",
  args: {
    ...IdeaMapOnly.args,
    phase: buildPhaseStep(5, 3),
    notes: IdeaMapOnly.args?.notes?.map((note, index) => ({
      ...note,
      dotVotes: {
        subjective: { count: index % 2, ownCount: 0, votedByMe: false },
        objective: { count: index + 1, ownCount: 0, votedByMe: false },
      },
    })),
  },
};

// 英語はフェーズの名前が長いので、スマホ縦でも右端の「Next」「Complete」を帯の中に収める。
export const PhoneFinalDecisionEnglish: Story = {
  name: "3-5 決定 / 採用済み・英語（スマホ縦）",
  args: {
    ...IdeaMapResult.args,
    decision: buildDecision({ phase: 3, noteId: "note-1", decidedBy: ME }),
  },
  decorators: GuidePhase3Step5English.decorators,
};
// 時間が切れると、今のステップの右に次への矢印も並ぶ。
export const PhoneFinalDecisionTimeUpEnglish: Story = {
  ...PhoneFinalDecisionEnglish,
  name: "3-5 決定 / 採用済み・時間切れ・英語（スマホ縦）",
  args: {
    ...PhoneFinalDecisionEnglish.args,
    timer: { status: "ended", durationMs: 60_000 },
  },
};
export const PhoneSharingEnglish: Story = {
  name: "3-2 共有 / 自分の発表・英語（スマホ縦）",
  args: IdeaMapWorkspace.args,
  decorators: GuidePhase3Step5English.decorators,
};

// 「次の人へ」を押した直後。右端に、いちばん長い「Back to my turn」が出る。
export const PhoneSharingReclaimEnglish: Story = {
  ...PhoneSharingEnglish,
  name: "3-2 共有 / 自分の番に戻せる・英語（スマホ縦）",
  args: {
    ...PhoneSharingEnglish.args,
    sharing: buildSharingState({
      status: "active",
      currentIndex: 1,
      results: ["done"],
      startsAt: Date.now() + 3_600_000,
    }),
    onSharingReclaim: fn(),
  },
};

export const IdeaMapSharingEdges: Story = {
  ...IdeaMapWorkspace,
  name: "2軸マップ / 共有付箋を四隅へ移動",
  args: {
    ...IdeaMapWorkspace.args,
    notes: [
      buildNote({
        id: "map-edge-movable",
        authorId: ME,
        content: "マップの端まで動かす付箋",
        x: 50,
        y: 60,
      }),
    ],
  },
};

export const IdeaMapEvaluationEdges: Story = {
  ...IdeaMapSharingEdges,
  name: "2軸マップ / 評価中の付箋を四隅へ移動",
  args: {
    ...IdeaMapSharingEdges.args,
    phase: buildPhaseStep(3, 3),
    sharing: null,
    interactions: { ...INTERACTIONS, privateNotes: [] },
  },
};

export const IdeaMapDecisionEdges: Story = {
  ...IdeaMapEvaluationEdges,
  name: "2軸マップ / 決定前の付箋を四隅へ移動",
  args: { ...IdeaMapEvaluationEdges.args, phase: buildPhaseStep(5, 3) },
};

export const IdeaMapVotingEdges: Story = {
  ...IdeaMapEvaluationEdges,
  name: "2軸マップ / 四隅に配置済みの投票候補",
  args: {
    ...IdeaMapEvaluationEdges.args,
    phase: buildPhaseStep(4, 3),
    notes: [
      [0, 0],
      [0, 100],
      [100, 0],
      [100, 100],
    ].map(([x, y], index) =>
      buildNote({
        id: `map-edge-${index}`,
        content: `投票候補 ${index + 1}`,
        x,
        y,
      }),
    ),
  },
};

export const CanvasInputSharing: Story = {
  ...CanvasInputInteraction,
  args: {
    ...CanvasInputInteraction.args,
    // 本流の板の付箋は書いた本人だけが直せる。自分が共有した付箋で、その場で直す操作を試す。
    notes: CANVAS_HUD_NOTES.slice(0, 3).map((note) => ({
      ...note,
      authorId: ME,
    })),
    phase: STEP_1_2,
    sharing: buildSharingState({ status: "active", currentIndex: 0 }),
  },
};

// スマホ縦の共有で、自分の番にマイ付箋を下のシートから選び「この付箋を出す」で出す（B1）。
// 盤面へのドラッグで出す操作も残る。
export const ShareMyNotesOnPhone: Story = {
  ...CanvasInputInteraction,
  args: {
    ...CanvasInputSharing.args,
    interactions: {
      ...INTERACTIONS,
      privateNotes: buildNotes(3).map((note, index) => ({
        ...note,
        id: `private-${index + 1}`,
        content: `自分の付箋 ${index + 1}`,
        visibility: "private" as const,
      })),
    },
  },
};

// スマホ縦の 1-3 で、付箋を選んでグループの一覧から行き先を選ぶ（D1）。
export const MoveToGroupOnPhone: Story = {
  ...CanvasInputInteraction,
  args: {
    ...CanvasInputInteraction.args,
    phase: STEP_1_3,
    notes: [
      buildNote({
        id: "group-a-1",
        authorId: ME,
        x: 0,
        y: 0,
        content: "通知が多すぎる",
      }),
      buildNote({
        id: "group-a-2",
        x: 220,
        y: 0,
        content: "大事な通知が埋もれる",
      }),
      buildNote({ id: "group-b-1", x: 0, y: 420, content: "朝の準備が遅れる" }),
      buildNote({
        id: "group-b-2",
        authorId: ME,
        x: 220,
        y: 420,
        content: "忘れ物をする",
      }),
      buildNote({
        id: "lone-note",
        authorId: ME,
        x: 110,
        y: 820,
        content: "どこに入れるか迷う付箋",
      }),
    ],
    groups: [
      {
        id: "group-a",
        name: "通知の悩み",
        noteIds: ["group-a-1", "group-a-2"],
      },
    ],
  },
};

export const CanvasInputPrivate: Story = {
  ...CanvasInputSharing,
  args: {
    ...CanvasInputSharing.args,
    interactions: {
      ...INTERACTIONS,
      privateNotes: [
        buildNote({
          id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
          authorId: ME,
          visibility: "private",
          content: "取消確認用のマイ付箋",
        }),
      ],
    },
  },
};

export const CanvasInputVoting: Story = {
  ...CanvasInputInteraction,
  args: {
    ...CanvasInputInteraction.args,
    phase: STEP_1_4,
    notes: CANVAS_HUD_NOTES.slice(0, 3).map((note, index) =>
      index === 0
        ? {
            ...note,
            dotVoteStickers: [
              {
                id: "cccccccc-dddd-4eee-8fff-aaaaaaaaaaaa",
                kind: "objective",
                x: 0.2,
                y: 0.3,
              },
            ],
            dotVotes: {
              subjective: { count: 0, ownCount: 0, votedByMe: false },
              objective: { count: 1, ownCount: 1, votedByMe: true },
            },
          }
        : note,
    ),
  },
};

export const CanvasInputQuestionVoting: Story = {
  ...CanvasInputVoting,
  args: {
    ...CanvasInputVoting.args,
    phase: buildPhaseStep(3, 2),

    hmwDecidedIssue: GUIDE_ISSUE,
    notes: CANVAS_HUD_NOTES.slice(0, 3).map((note, index) => ({
      ...note,
      x: index < 2 ? 180 + index * 48 : 580,
      y: index < 2 ? 180 + index * 32 : 320,
      dotVoteStickers:
        index === 1
          ? [
              {
                id: "cccccccc-dddd-4eee-8fff-aaaaaaaaaaaa",
                kind: "objective",
                x: 0.2,
                y: 0.3,
              },
            ]
          : [],
      dotVotes: {
        subjective: { ownCount: 0, votedByMe: false },
        objective: { ownCount: index === 1 ? 1 : 0, votedByMe: index === 1 },
      },
    })),
  },
};

export const QuestionVotingStickerSelected: Story = {
  ...CanvasInputQuestionVoting,
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: "客観 いいねシール 残り2票",
      }),
    );
    await expect(
      within(canvasElement).getByRole("img", { name: "付箋の移動：不可" }),
    ).toBeVisible();
  },
};

export const CanvasInputAdoption: Story = {
  ...CanvasInputInteraction,
  args: { ...CanvasInputInteraction.args, phase: STEP_1_5 },
};

export const MoveHistoryAvailable: Story = {
  args: {
    moveHistory: {
      undo: {
        label: "2枚の付箋の移動（note-a, note-b）",
        reason: null,
        disabled: false,
      },
      redo: {
        label: "やり直せる移動はありません",
        reason: "やり直せる移動はありません",
        disabled: true,
      },
      pending: false,
      onUndo: fn(),
      onRedo: fn(),
    },
  },
};
export const MoveHistoryPending: Story = {
  args: {
    ...MoveHistoryAvailable.args,
    moveHistory: {
      undo: {
        label: "2枚の付箋の移動（note-a, note-b）",
        reason: null,
        disabled: false,
      },
      redo: {
        label: "やり直せる移動はありません",
        reason: "やり直せる移動はありません",
        disabled: true,
      },
      pending: true,
      onUndo: fn(),
      onRedo: fn(),
    },
  },
};

export const MoveHistorySharing: Story = {
  args: {
    ...Step1_2_Sharing.args,
    ...MoveHistoryPending.args,
    phase: STEP_1_2,
  },
};

// 1-2 で聞く人が発表者をフォロー中。下中央の帯と左下のツールバー（リアクション付き）が並ぶ。
// 名前は表示名の上限（15文字）にして、帯がいちばん広い場合を再現する。
export const SharingFollowingPresenter: Story = {
  args: {
    ...MoveHistorySharing.args,
    isFollowingPresenterView: true,
    isPresenterViewOwner: false,
    presenterViewName: "たかはし みさき（企画チーム）",
    presenterViewColor: "blue",
    onUnfollowPresenterView: fn(),
    reactionControls: (disabled) => (
      <SharingReactionControls disabled={disabled} onSendReaction={fn()} />
    ),
  },
};
// 淡い作者色（薄い水色）でも、見ている画面の枠と下の帯の縁が白に溶けない。
export const SharingFollowingPalePresenter: Story = {
  args: { ...SharingFollowingPresenter.args, presenterViewColor: "orange" },
};
export const SharingPresentingPaleColor: Story = {
  args: {
    ...SharingFollowingPresenter.args,
    isFollowingPresenterView: false,
    isPresenterViewOwner: true,
    isPresenterViewFollowedByOthers: true,
    presenterViewColor: "orange",
  },
};
export const MoveHistoryMap: Story = {
  args: { ...MoveHistoryAvailable.args, phase: buildPhaseStep(3, 3) },
};

export const ConnectedEmpty: Story = {
  args: { notes: [], connectionStatus: "open" },
};

// 採用済み・未採用・候補外を同じ画面で実際にドラッグできる。
export const DecidedMoveInteraction: Story = {
  render: CanvasInputInteraction.render,
  args: {
    ...Decided.args,
    notes: Decided.args?.notes?.map((note, index) => ({
      ...note,
      excluded: index === 2,
    })),
  },
};

export const HmwDecidedMoveInteraction: Story = {
  ...DecidedMoveInteraction,
  args: {
    ...DecidedMoveInteraction.args,
    phase: buildPhaseStep(4, 2),
    decision: buildDecision({ phase: 2, noteId: "note-1", decidedBy: ME }),
    hmwDecidedIssue: GUIDE_ISSUE,
  },
};

export const IdeaDecidedMoveInteraction: Story = {
  ...DecidedMoveInteraction,
  args: {
    ...FinalDecisionPending.args,
    notes: buildNotes(3).map((note, index) => ({
      ...note,
      x: 20 + index * 30,
      y: 25 + index * 20,
      excluded: index === 2,
    })),
  },
};

function FloatingTimerPreview({
  args,
  complete = false,
  lastPresenter = false,
}: {
  args: RoomBoardViewProps;
  complete?: boolean;
  lastPresenter?: boolean;
}) {
  const [phase, setPhase] = useState(args.phase);
  const help = useBoardHelp(phase);
  const [sharing, setSharing] = useState(() =>
    buildSharingState({
      status: complete ? "complete" : "active",
      currentIndex: complete ? null : lastPresenter ? 2 : 0,
      durationMs: 180_000,
      results: complete
        ? ["done", "done", "done"]
        : lastPresenter
          ? ["done", "done"]
          : [],
    }),
  );
  const [timer, setTimer] = useState<TimerState>(() =>
    complete
      ? { status: "ended", durationMs: 180_000 }
      : { status: "running", durationMs: 180_000, endsAt: Date.now() + 90_000 },
  );
  return (
    <RoomBoardView
      {...args}
      phase={phase}
      help={help}
      timer={timer}
      currentUserId={
        lastPresenter ? sharing.order[2].userId : args.currentUserId
      }
      sharing={phase.kind === "step" && phase.step === 2 ? sharing : null}
      onNextPhase={() => {
        args.onNextPhase();
        if (phase.kind === "step") setPhase(buildPhaseStep(3, phase.phase));
        setTimer({ status: "idle" });
      }}
      interactions={{ ...args.interactions, notes: args.notes }}
      onTimerStart={(durationMs) => {
        args.onTimerStart(durationMs);
        setTimer({
          status: "running",
          durationMs,
          endsAt: Date.now() + durationMs,
        });
      }}
      onTimerPause={() => {
        args.onTimerPause();
        if (timer.status !== "running") return;
        setTimer({
          status: "paused",
          remainingMs: Math.max(0, timer.endsAt - Date.now()),
          durationMs: timer.durationMs,
        });
      }}
      onTimerResume={() => {
        args.onTimerResume();
        if (timer.status !== "paused") return;
        setTimer({
          status: "running",
          endsAt: Date.now() + timer.remainingMs,
          durationMs: timer.durationMs,
        });
      }}
      onSharingAdvance={(outcome) => {
        args.onSharingAdvance?.(outcome);
        const nextIndex = (sharing.currentIndex ?? 0) + 1;
        const complete = nextIndex >= sharing.order.length;
        setSharing({
          ...sharing,
          status: complete ? "complete" : "active",
          currentIndex: complete ? null : nextIndex,
          results: [...sharing.results, outcome],
        });
        setTimer(
          complete
            ? { status: "ended", durationMs: sharing.durationMs }
            : {
                status: "running",
                endsAt: Date.now() + sharing.durationMs,
                durationMs: sharing.durationMs,
              },
        );
      }}
      onSharingStart={(durationMs) => {
        args.onSharingStart?.(durationMs);
        setSharing((current) => ({
          ...current,
          status: "active",
          currentIndex: 0,
          results: [],
        }));
        setTimer({
          status: "running",
          durationMs,
          endsAt: Date.now() + durationMs,
        });
      }}
    />
  );
}

export const FloatingTimerRunning: Story = {
  args: { ...Step1_2_Sharing.args },
  render: (args) => <FloatingTimerPreview args={args} />,
};
export const FloatingTimerSharingComplete: Story = {
  name: "共有一巡後の操作",
  args: {
    ...Step1_2_Sharing.args,
    onRestartWriting: fn(),
    onSharingStart: fn(),
  },
  render: (args) => <FloatingTimerPreview args={args} complete />,
};
export const SharingLastPresenter: Story = {
  name: "最後の発表から共有一巡へ",
  args: {
    ...FloatingTimerSharingComplete.args,
    currentUserId: buildSharingState().order[2].userId,
  },
  render: (args) => <FloatingTimerPreview args={args} lastPresenter />,
};

export const FloatingTimerSharingEmpty: Story = {
  args: {
    ...FloatingTimerSharingComplete.args,
    phase: buildPhaseStep(2, 2),
    notes: [],
  },
  render: (args) => <FloatingTimerPreview args={args} complete />,
};

export const GuestSession: Story = {
  args: { sessionKind: "guest", signOutAction: fn() },
};

function AdditionalWritingExperience(args: RoomBoardViewProps) {
  const [phase, setPhase] = useState(args.phase);
  const [additionalWriting, setAdditionalWriting] = useState(
    args.isAdditionalWriting ?? true,
  );
  const [privateNotes, setPrivateNotes] = useState(
    args.interactions.privateNotes,
  );
  const [receipt, setReceipt] = useState<{
    operationId: string;
    noteId: string;
  }>();
  const [timer, setTimer] = useState(args.timer);
  const help = useBoardHelp(phase);
  const interactions = useRoomBoardInteractions({
    notes: args.notes,
    privateNotes,
    phase,
    isAdditionalWriting: additionalWriting,
    currentUserId: ME,
    draggingNoteId: null,
    getFitInsets: getBoardFitInsets,
    onNoteDragStart: () => undefined,
    onNoteDragMove: () => undefined,
    onNoteDragEnd: () => undefined,
    onNoteDragCancel: () => undefined,
    onPrivateNotePublish: () => undefined,
    onCursorMove: () => undefined,
    onCursorLeave: () => undefined,
  });
  return (
    <RoomBoardView
      {...args}
      phase={phase}
      isAdditionalWriting={additionalWriting}
      interactions={interactions}
      help={help}
      timer={timer}
      noteCreationReceipt={receipt}
      onTimerStart={(durationMs) =>
        setTimer({
          status: "running",
          durationMs,
          endsAt: Date.now() + durationMs,
        })
      }
      onAddPrivateNote={(content = "") => {
        const operationId = crypto.randomUUID();
        const noteId = crypto.randomUUID();
        setPrivateNotes((current) => [
          ...current,
          buildNote({
            id: noteId,
            authorId: ME,
            visibility: "private",
            content,
            stackOrder:
              Math.max(0, ...current.map((note) => note.stackOrder)) + 1,
          }),
        ]);
        setReceipt({ operationId, noteId });
        return operationId;
      }}
      onPrivateNoteContentChange={(id, content) =>
        setPrivateNotes((current) =>
          current.map((note) =>
            note.id === id
              ? {
                  ...note,
                  content,
                  contentRevision: note.contentRevision + 1,
                  updatedAt: new Date().toISOString(),
                }
              : note,
          ),
        )
      }
      onPrivateNoteDelete={(id) =>
        setPrivateNotes((current) => current.filter((note) => note.id !== id))
      }
      onRestartWriting={() => {
        if (phase.kind === "step") setPhase(buildPhaseStep(1, phase.phase));
        setAdditionalWriting(true);
        setTimer({ status: "idle" });
      }}
      onNextPhase={() => {
        if (phase.kind === "step") setPhase(buildPhaseStep(2, phase.phase));
        setAdditionalWriting(false);
      }}
    />
  );
}

function additionalWritingStory(phase: 1 | 2 | 3): Story {
  return {
    name: `追加執筆 / フェーズ${phase}`,
    args: {
      phase: buildPhaseStep(1, phase),
      isAdditionalWriting: true,
      notes: additionalWritingSharedNotes(phase),
      timer: { status: "idle" },
      interactions: {
        ...INTERACTIONS,
        privateNotes: ADDITIONAL_WRITING_PRIVATE_NOTES,
      },
      hmwDecidedIssue: phase >= 2 ? GUIDE_ISSUE : null,
      decidedHmw: phase === 3 ? GUIDE_QUESTION : null,
    },
    render: (args) => <AdditionalWritingExperience {...args} />,
  };
}
export const AdditionalWriting: Story = additionalWritingStory(1);
export const AdditionalWritingQuestion: Story = additionalWritingStory(2);
export const AdditionalWritingIdea: Story = additionalWritingStory(3);
export const AdditionalWritingEmpty: Story = {
  ...AdditionalWriting,
  name: "追加執筆 / 付箋0枚",
  args: {
    ...AdditionalWriting.args,
    notes: [],
    interactions: { ...INTERACTIONS, privateNotes: [] },
  },
};
/** 1-1 を 0 枚から書く。Enter のたびにその場で付箋が増える。 */
export const WritingFromEmpty: Story = {
  ...AdditionalWritingEmpty,
  name: "1-1 / 0枚から書く",
  args: {
    ...AdditionalWritingEmpty.args,
    phase: STEP_1_1,
    isAdditionalWriting: false,
  },
};
export const AdditionalWritingConnecting: Story = {
  ...AdditionalWriting,
  name: "追加執筆 / 再接続中",
  args: { ...AdditionalWriting.args, connectionStatus: "reconnecting" },
};
export const AdditionalWritingFromSharing: Story = {
  ...AdditionalWriting,
  name: "追加執筆 / 共有から戻る",
  args: {
    ...AdditionalWriting.args,
    phase: buildPhaseStep(2),
    isAdditionalWriting: false,
    sharing: buildSharingState({ status: "complete" }),
  },
};
export const AdditionalWritingFromIdeaEvaluation: Story = {
  ...AdditionalWritingIdea,
  name: "追加執筆 / アイデア評価から戻る",
  args: {
    ...AdditionalWritingIdea.args,
    phase: buildPhaseStep(3, 3),
    isAdditionalWriting: false,
  },
};

export const AdditionalWritingGroups: Story = {
  ...AdditionalWriting,
  name: "追加執筆 / 共有グループの参照",
  args: {
    ...AdditionalWriting.args,
    notes: additionalWritingSharedNotes(1).map((note, index) => ({
      ...note,
      x: 160 + index * 220,
      y: 160,
    })),
    groups: [
      {
        id: "shared-group",
        name: "共有したまとまり",
        noteIds: ["reference-one", "reference-two"],
      },
    ],
  },
};

// 予告の帯。story では残り時間が 0 になったら数え直し、いつ開いても帯を確かめられるようにする。
const NOTICE_INITIATOR_ID = "22222222-2222-4222-8222-222222222222";
const NOTICE_MEMBERS = [
  { userId: ME, name: "わたし", color: "yellow" as const },
  { userId: NOTICE_INITIATOR_ID, name: "あおい", color: "green" as const },
  {
    userId: "33333333-3333-4333-8333-333333333333",
    name: "はると",
    color: "blue" as const,
  },
];

function AdvanceNoticePreview({
  trigger,
  initiatorUserId,
  ...args
}: RoomBoardViewProps & {
  trigger: "member" | "votes" | "timer";
  initiatorUserId: string | null;
}) {
  const [endsAt, setEndsAt] = useState(() => Date.now() + ADVANCE_NOTICE_MS);
  useEffect(() => {
    const timer = setTimeout(
      () => setEndsAt(Date.now() + ADVANCE_NOTICE_MS),
      Math.max(0, endsAt - Date.now()) + 600,
    );
    return () => clearTimeout(timer);
  }, [endsAt]);
  return (
    <RoomBoardView
      {...args}
      advanceNotice={{
        notice: {
          noticeId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          phaseRevision: args.phaseRevision ?? 0,
          trigger,
          initiatorUserId,
          endsAt,
        },
        serverOffsetMs: 0,
      }}
    />
  );
}

function advanceNoticeStory(
  name: string,
  trigger: "member" | "votes" | "timer",
  initiatorUserId: string | null,
  args: Partial<RoomBoardViewProps> = {},
): Story {
  return {
    name,
    args: {
      phase: buildPhaseStep(3),
      phaseRevision: 3,
      members: NOTICE_MEMBERS,
      progress: {
        progressRevision: 1,
        connectedUserIds: NOTICE_MEMBERS.map(({ userId }) => userId),
      },
      onHoldAdvanceNotice: fn(),
      ...args,
    } as Story["args"],
    render: (storyArgs) => (
      <AdvanceNoticePreview
        {...storyArgs}
        trigger={trigger}
        initiatorUserId={initiatorUserId}
      />
    ),
  };
}

// ほかの人が「次のステップへ」を押した。全員の画面の中央に帯が出て、「まって！」で止められる。
export const AdvanceNoticeByMember: Story = {
  ...advanceNoticeStory(
    "予告 / ほかの人が進める",
    "member",
    NOTICE_INITIATOR_ID,
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const band = await canvas.findByRole("status", {
      name: "次のステップへ進む予告",
    });
    await expect(band).toHaveTextContent("あおいさんが進めます");
    await expect(band).toHaveTextContent("1-4 投票");
    await expect(
      canvas.getByRole("button", { name: "次のステップへ" }),
    ).toBeDisabled();
    await userEvent.click(
      within(band).getByRole("button", { name: "まって！" }),
    );
    await expect(args.onHoldAdvanceNotice).toHaveBeenCalledOnce();
  },
};

// 自分が押した。ほかの人と同じ「まって！」で取り消せる。
export const AdvanceNoticeBySelf: Story = advanceNoticeStory(
  "予告 / 自分が進める",
  "member",
  ME,
);

// 全員が票を使い切った。誰も押していないので名前は出ない。
export const AdvanceNoticeVotesComplete: Story = advanceNoticeStory(
  "予告 / 全員の投票がそろった",
  "votes",
  null,
  {
    phase: buildPhaseStep(4),
    completedVoterIds: NOTICE_MEMBERS.map(({ userId }) => userId),
  },
);

// 時間切れ。ほかの予告と同じ長さを数え、「＋1分」で1回だけ延ばせる。
export const AdvanceNoticeTimeUp: Story = advanceNoticeStory(
  "予告 / 時間切れ",
  "timer",
  null,
  { timer: { status: "ended", durationMs: 240_000 } },
);

// 延長を使った後の時間切れ。止めるボタンは無い。
export const AdvanceNoticeTimeUpAfterExtension: Story = advanceNoticeStory(
  "予告 / 延長後の時間切れ",
  "timer",
  null,
  { timer: { status: "ended", durationMs: 60_000, extensionUsed: true } },
);

// 自分が「まって！」で止めた後。準備ができたら自分で押すよう、次へを光らせる。
export const NextEmphasizedAfterHold: Story = {
  name: "予告を止めた後",
  args: {
    phase: buildPhaseStep(3),
    members: NOTICE_MEMBERS,
    nextEmphasized: true,
  },
};

// フリーボード。書いた付箋がすぐ全員の板に出て、置き場所はアプリが決める。
export const FreeBoard: Story = {
  name: "フリーボード",
  args: {
    phase: { kind: "free" },
    notes: buildNotes(5).map((note) => ({ ...note, visibility: "shared" })),
    timer: { status: "idle" },
  },
};

// 続きのキャンバス。盤面を動かす操作は右下の地図のそばにまとめ、左下にはズームの列を出さない。
const CONTINUATION_MAP = (
  <BoardMinimap
    areas={boardAreas({
      outcome: [{ x: -720, y: 0, width: 620, height: 540 }],
      mockup: [],
      ai: [{ x: 160, y: 120, width: 280, height: 600 }],
      prd: [{ x: -360, y: -560, width: 360, height: 420 }],
    })}
    items={[]}
    camera={{ x: 600, y: 300, zoom: 0.75 }}
    getViewportSize={() => ({ width: 1280, height: 800 })}
    onAreaSelect={fn()}
    onCenter={fn()}
    onZoomIn={fn()}
    onZoomOut={fn()}
    onResetZoom={fn()}
    onFitAll={fn()}
  />
);
// 成果を開いた直後。物があるのは成果の区画だけで、先の区画は点線で右に待つ。
const CONTINUATION_MAP_FRESH = (
  <BoardMinimap
    areas={boardAreas({
      outcome: [{ x: 0, y: 0, width: 1400, height: 700 }],
      mockup: [],
      ai: [],
      prd: [],
    })}
    items={[]}
    camera={{ x: 0, y: 0, zoom: 0.75 }}
    getViewportSize={() => ({ width: 1280, height: 800 })}
    onAreaSelect={fn()}
    onCenter={fn()}
    onZoomIn={fn()}
    onZoomOut={fn()}
    onResetZoom={fn()}
    onFitAll={fn()}
  />
);
export const FreeBoardContinuationMapFresh: Story = {
  name: "続きのキャンバスの地図（開いた直後）",
  args: { ...FreeBoard.args, boardMap: CONTINUATION_MAP_FRESH },
};
export const FreeBoardContinuationMap: Story = {
  name: "続きのキャンバスの地図",
  args: { ...FreeBoard.args, boardMap: CONTINUATION_MAP },
};

// 続きのキャンバスで付箋を 2 枚選び、下の決まった場所の欄で AI に頼む。選んだ物は紫に光る。
const ASK_NOTES = buildNotes(5).map((note) => ({
  ...note,
  visibility: "shared" as const,
}));
const ASK_BOXES = [ASK_NOTES[0], ASK_NOTES[4]].flatMap((note) =>
  note ? [{ x: note.x, y: note.y, ...boardNoteSize(note, "sticky") }] : [],
);
export const FreeBoardContinuationAsk: Story = {
  name: "続きのキャンバスで選んで AI に頼む",
  args: {
    ...FreeBoardContinuationMap.args,
    boardImages: {
      layer: null,
      tool: () => null,
      actions: {
        placement: "ask",
        boxes: ASK_BOXES,
        placed: [],
        node: (
          <div
            data-graph-keep=""
            data-board-ask=""
            className="board-hud pointer-events-auto w-[min(640px,100%)]"
          >
            <BoardAskBubble
              from="付箋 1・付箋 5 の先に書く"
              count={2}
              mode={{ kind: "compose" }}
              onPlace={async () => true}
              placing={false}
              error={null}
              chips={
                <AskChips
                  chips={[
                    { key: "note:note-1", label: "付箋 1" },
                    { key: "note:note-5", label: "付箋 5" },
                  ]}
                  onRemove={fn()}
                />
              }
            />
          </div>
        ),
      },
    },
  },
};

// 選んだまま 2 枚続けて置いた直後。欄は動かず、置いたカードを隠さない。
const ASK_SPOT = placeAskCard(ASK_BOXES, []);
const ASK_PLACED = [0, 1].map((index) => ({
  x: ASK_SPOT.x,
  y: ASK_SPOT.y + index * GRAPH_STEP_Y,
  width: GRAPH_CARD_WIDTH,
  height: 80,
}));
export const FreeBoardContinuationAskPlaced: Story = {
  name: "続きのキャンバスで選んだまま 2 枚置いた直後",
  args: {
    ...FreeBoardContinuationAsk.args,
    boardImages: {
      tool: () => null,
      layer: ASK_PLACED.map((box, index) => (
        <div
          key={box.y}
          data-testid="ask-placed-card"
          className="absolute rounded-lg bg-card p-3 text-sm text-card-foreground shadow-tool"
          style={{
            left: box.x,
            top: box.y,
            width: box.width,
            height: box.height,
          }}
        >
          {`置いたカード ${index + 1}`}
        </div>
      )),
      actions: FreeBoardContinuationAsk.args?.boardImages?.actions
        ? {
            ...FreeBoardContinuationAsk.args.boardImages.actions,
            placed: ASK_PLACED,
          }
        : null,
    },
  },
};

// 右の欄（PRD）を開いている間は、地図とふきだしの入力欄を欄の左に寄せる。
export const FreeBoardContinuationMapWithSidePanel: Story = {
  name: "続きのキャンバスの地図と右の欄",
  args: {
    ...FreeBoardContinuationMap.args,
    sidePanel: (
      <PrdSidePanel onViewChange={fn()} onClose={fn()}>
        <p className="text-sm">PRD</p>
      </PrdSidePanel>
    ),
  },
};

// フリーボードの発表（ADR 0048）。右上に今の人と何人目か、下の帯は書く欄の上に積む。
function freePresentationStory(currentIndex: number): FreePresentationState {
  return {
    id: "55555555-5555-4555-8555-555555555555",
    revision: "66666666-6666-4666-8666-666666666666",
    status: "active",
    order: STORY_MEMBERS.map(({ userId, name }) => ({ userId, name })),
    currentIndex,
    results: Array.from({ length: currentIndex }, () => "done" as const),
  };
}
function freePresentationStatusFor(currentIndex: number) {
  return (
    <FreePresentationStatus
      presentation={freePresentationStory(currentIndex)}
      currentUserId={ME}
      members={STORY_MEMBERS}
      connectedUserIds={STORY_MEMBERS.map(({ userId }) => userId)}
      onAdvance={fn()}
      onMove={fn()}
      onStop={fn()}
    />
  );
}

// 自分が発表している。右上に「次の人へ」、下の帯で見られていると分かる。
export const FreeBoardPresenting: Story = {
  name: "フリーボード：発表している",
  args: {
    ...FreeBoard.args,
    freePresentation: { presenting: true, onStart: fn(), onStop: fn() },
    freePresentationStatus: freePresentationStatusFor(0),
    isPresenterViewOwner: true,
    isPresenterViewFollowedByOthers: true,
    presenterViewName: STORY_MEMBERS[0].name,
    presenterViewColor: "blue",
  },
};

// 聞いている人。最初から発表者の画面に合わせ、下の帯で外せる。
export const FreeBoardFollowingPresenter: Story = {
  name: "フリーボード：発表をフォロー中",
  args: {
    ...FreeBoard.args,
    freePresentation: { presenting: true, onStart: fn(), onStop: fn() },
    freePresentationStatus: freePresentationStatusFor(1),
    isFollowingPresenterView: true,
    isPresenterViewOwner: false,
    presenterViewName: STORY_MEMBERS[1].name,
    presenterViewColor: "yellow",
    onUnfollowPresenterView: fn(),
  },
};

// 聞いている人が自分で動かしてフォローを外した。帯から戻れる。
export const FreeBoardListeningPresentation: Story = {
  name: "フリーボード：発表を聞いている（フォローを外した）",
  args: {
    ...FreeBoardFollowingPresenter.args,
    isFollowingPresenterView: false,
    canFollowPresenterView: true,
    onFollowPresenterView: fn(),
  },
};

// 発表ごとの投資（ADR 0049）。前の人の案が開き、盤面の下（フォローの帯の上）に額の欄が出る。
export const FreeBoardInvestingWhileFollowing: Story = {
  name: "フリーボード：発表をフォロー中に投資",
  args: {
    ...FreeBoardFollowingPresenter.args,
    freePresentation: {
      presenting: true,
      investing: true,
      onStart: fn(),
      onStop: fn(),
    },
    freeInvestmentControl: (
      <FreeInvestmentStepper
        investCase={{
          turnIndex: 0,
          presenter: {
            userId: STORY_MEMBERS[0].userId,
            name: STORY_MEMBERS[0].name,
          },
          amount: 3,
          max: 20,
          remaining: 17,
          budget: 20,
        }}
        name={STORY_MEMBERS[0].name}
        onChange={fn()}
      />
    ),
  },
};

// スマホ縦。ヘッダーは 1 行に収め、帯は書く欄の上に出す。
export const PhoneFreeBoardPresenting: Story = {
  name: "フリーボード：発表している（スマホ縦）",
  args: FreeBoardPresenting.args,
  parameters: { viewport: { defaultViewport: "mobile1" } },
};

// スマホ縦で発表中にタイマーを計っているところ。右上は残り時間が付いても 1 行に収まる。
export const PhoneFreeBoardPresentingTimer: Story = {
  name: "フリーボード：発表中にタイマーを計っている（スマホ縦）",
  args: {
    ...FreeBoardPresenting.args,
    timer: {
      status: "running",
      endsAt: Date.now() + 270_000,
      durationMs: 300_000,
    },
  },
  parameters: { viewport: { defaultViewport: "mobile1" } },
};

// フリーボードで、送れなかった文章の案内（未反映の文章）が出ているところ。左の道具の列に重ねない。
export const FreeBoardWithDraft: Story = {
  name: "フリーボード：未反映の文章",
  args: FreeBoard.args,
  decorators: [
    (Story) => (
      <>
        <Story />
        <NoteDraftRecovery
          items={[
            {
              noteId: "recovered-note",
              text: "送れなかった書きかけの文章",
              reason: "send-failed",
            },
          ]}
        />
      </>
    ),
  ],
};

// フリーボードで付箋を 2 枚選んだところ。すぐ上に複製と並べ直しの操作が出る。
export const FreeBoardSelection: Story = {
  name: "フリーボード：選んだ付箋の操作",
  args: {
    ...FreeBoard.args,
    onDuplicateNotes: fn(),
    onPlaceNotes: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const surfaces = await canvas.findAllByRole("button", { name: "付箋" });
    for (const [index, surface] of surfaces.slice(3, 5).entries()) {
      const point = {
        pointerId: 1,
        clientX: 10,
        clientY: 10,
        shiftKey: index > 0,
      };
      await fireEvent.pointerDown(surface, point);
      await fireEvent.pointerUp(surface, point);
    }
    await expect(
      await canvas.findByRole("toolbar", { name: "選んだ付箋" }),
    ).toBeVisible();
  },
};

// フリーボードで票の入った付箋。投票モードの外でも票の数を出す。
export const FreeBoardVoteResults: Story = {
  name: "フリーボード：票の数",
  args: {
    ...FreeBoard.args,
    notes: buildNotes(5).map((note, index) => ({
      ...note,
      visibility: "shared",
      dotVotes: {
        subjective: {
          count: index === 0 ? 2 : 0,
          votedByMe: index === 0,
          ownCount: index === 0 ? 1 : 0,
        },
        objective: {
          count: index < 3 ? 3 - index : 0,
          votedByMe: false,
          ownCount: 0,
        },
      },
    })),
  },
};

/**
 * 右上の「タイマー・投票・決定」の札から、投票・決定の節がある欄を開く。
 * 札は 1 つなので、どの道具でも同じ札を押す。
 */
async function openFreeBoardTool(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(
    await canvas.findByTestId("free-board-session-trigger"),
  );
}

// 右上の札から投票モードに入ったところ。書く欄の代わりに投票パレットが出る。
export const FreeBoardVoteMode: Story = {
  name: "フリーボード：投票モード",
  args: FreeBoardVoteResults.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openFreeBoardTool(canvasElement);
    await userEvent.click(
      await within(document.body).findByRole("button", {
        name: "投票を始める",
      }),
    );
    await expect(
      await canvas.findByRole("region", { name: "投票パレット" }),
    ).toBeVisible();
  },
};

// 発表を聞きながら投票モードに入った。帯は投票パレットの上に積み、パレットに覆われない。
export const FreeBoardVotingWhileFollowing: Story = {
  name: "フリーボード：発表をフォロー中に投票",
  args: { ...FreeBoardVoteResults.args, ...FreeBoardFollowingPresenter.args },
  play: async (context) => {
    await FreeBoardVoteMode.play?.(context);
  },
};

// 右上のまとまりの決定の絵から決定するモードに入ったところ。書く欄の代わりに決める案内が出る。
export const FreeBoardDecideMode: Story = {
  name: "フリーボード：決定するモード",
  args: FreeBoardVoteResults.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openFreeBoardTool(canvasElement);
    await userEvent.click(
      await within(document.body).findByRole("button", { name: "決定する" }),
    );
    await expect(await canvas.findByText("決定するモード")).toBeVisible();
  },
};

// フリーボードで決めた後。普通の板に戻り、右上から完了して成果を表示できる。
export const FreeBoardDecided: Story = {
  name: "フリーボード：決めた後",
  args: {
    ...FreeBoardVoteResults.args,
    decision: buildDecision({ phase: 3, noteId: "note-1", decidedBy: ME }),
  },
};

// 付箋 1 を囲む赤い線と、付箋 5 へ向かう青い線。
const FREE_BOARD_STROKES = [
  buildStroke({
    id: "stroke-1",
    authorId: ME,
    color: "red",
    points: ellipsePoints(180, 135, 130, 100),
  }),
  buildStroke({
    id: "stroke-2",
    authorId: "22222222-2222-4222-8222-222222222222",
    color: "blue",
    width: 2,
    points: [320, 140, 380, 180, 420, 230],
  }),
];

// フリーボードで枝を伸ばしている途中。2 段目の付箋（下の子）の右に、子の書きかけをその場に出した。
// 書きかけはほかの付箋に重ならない所に置く。
const BRANCH_ROOT = buildNote({
  id: "branch-root",
  content: "週末の過ごし方",
  visibility: "shared",
  x: 40,
  y: 240,
});
const BRANCH_ABOVE = buildNote({
  id: "branch-above",
  content: "朝のうちに出かける",
  visibility: "shared",
  x: 40 + NOTE_WIDTH + BOARD_BRANCH_GAP_X,
  y: 240,
  stackOrder: 1,
});
const BRANCH_SELECTED = buildNote({
  id: "branch-selected",
  content: "散歩",
  visibility: "shared",
  x: 40 + NOTE_WIDTH + BOARD_BRANCH_GAP_X,
  y: 240 + NOTE_HEIGHT + FREE_BOARD_GAP,
  stackOrder: 2,
});
export const FreeBoardBranchGrowBelowSibling: Story = {
  name: "フリーボード：枝の先の書きかけ",
  args: {
    ...FreeBoard.args,
    notes: [BRANCH_ROOT, BRANCH_ABOVE, BRANCH_SELECTED],
    branches: [
      { parentId: BRANCH_ROOT.id, childId: BRANCH_ABOVE.id },
      { parentId: BRANCH_ROOT.id, childId: BRANCH_SELECTED.id },
    ],
    branchStartNoteId: BRANCH_SELECTED.id,
    onBranchStartHandled: fn(),
    onGrowBranch: fn(() => true),
    onConnectBranch: fn(),
    onDisconnectBranch: fn(),
    onDuplicateNotes: fn(),
    onPlaceNotes: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("textbox", { name: "枝の先に書く" }),
    ).toBeVisible();
  },
};

// マインドマップで作った部屋。吹き出しで書き、枝の形で自動に並べる（親は子の並びの真ん中、
// 子は親の右）。根から何段目かで線の色を変える（歌は 2 段目なので branch-3）。
// 並べた位置はコンテナが決めるので、ここでは並べ終えた位置を渡す。
const MIND_MAP_NOTES = (() => {
  const make = (id: string, content: string, order: number) =>
    buildNote({
      id: `map-${id}`,
      content,
      visibility: "shared",
      x: 80,
      y: 320 + order,
      stackOrder: order,
    });
  const notes = [
    make("root", "文化祭の出し物", 0),
    make("food", "食べ物", 1),
    make("show", "展示", 2),
    make("stage", "ステージ", 3),
    make("yakisoba", "焼きそば", 4),
    make("crepe", "クレープ", 5),
    make("photo", "写真", 6),
    make("drama", "劇", 7),
    make("song", "歌", 8),
  ];
  const branches = [
    ["root", "food"],
    ["root", "show"],
    ["root", "stage"],
    ["food", "yakisoba"],
    ["food", "crepe"],
    ["show", "photo"],
    ["stage", "drama"],
    ["stage", "song"],
  ].map(([parent, child]) => ({
    parentId: `map-${parent}`,
    childId: `map-${child}`,
  }));
  const positions = layoutMindMap(
    notes.map((note) => ({
      id: note.id,
      x: note.x,
      y: note.y,
      ...boardNoteSize(note, "bubble"),
    })),
    branches,
  );
  return { notes: applyMindMapLayout(notes, positions), branches };
})();
export const MindMapAutoLayout: Story = {
  name: "マインドマップ：枝の形で並べる",
  args: {
    ...FreeBoard.args,
    notes: MIND_MAP_NOTES.notes,
    branches: MIND_MAP_NOTES.branches,
    noteStyle: "bubble",
    boardFeatures: {
      features: { pen: true, autoLayout: true },
      disabled: false,
      change: fn(),
    },
    onGrowBranch: fn(() => true),
    onConnectBranch: fn(),
    onDisconnectBranch: fn(),
    onDuplicateNotes: fn(),
    onPlaceNotes: fn(),
  },
  play: async ({ canvasElement }) => {
    await expect(
      canvasElement.querySelectorAll('[data-testid="board-branch"]'),
    ).toHaveLength(8);
    await expect(
      canvasElement.querySelector('[data-branch-child="map-song"]'),
    ).toHaveAttribute("data-branch-color", "3");
  },
};

// フリーボードでペンを選んだところ。書く欄の代わりにペンの道具が出る。線は付箋の上に描く。
export const FreeBoardPen: Story = {
  name: "フリーボード：ペン",
  args: {
    ...FreeBoard.args,
    strokes: FREE_BOARD_STROKES,
    onAddStroke: fn(),
    onEraseStrokes: fn(),
    onRestoreStrokes: fn(),
    boardFeatures: { features: { pen: true }, disabled: false, change: fn() },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "ペン" }));
    await expect(
      await canvas.findByRole("toolbar", { name: "ペンの道具" }),
    ).toBeVisible();
  },
};

// フリーボードの文字と図形（ADR 0060）。送った操作をそのまま受け取ったことにして、置いた物を手元に反映する。
function FreeBoardShapesRender(args: Parameters<typeof RoomBoardView>[0]) {
  const help = useBoardHelp(args.phase);
  const [shapes, setShapes] = useState<BoardShape[]>(SAMPLE_SCREEN_SHAPES);
  const controller = useBoardShapes({
    shapes,
    connected: true,
    enabled: true,
    send: (message) => {
      if (message.type === "shape:add")
        setShapes((current) =>
          sortBoardShapes([
            ...current,
            {
              ...message.shape,
              authorId: ME,
              z: current.length + 1,
            } as BoardShape,
          ]),
        );
      if (message.type === "shape:update")
        setShapes((current) =>
          sortBoardShapes(
            current.map((shape) => {
              const next = message.shapes.find((item) => item.id === shape.id);
              return next ? ({ ...shape, ...next } as BoardShape) : shape;
            }),
          ),
        );
      if (message.type === "shape:delete")
        setShapes((current) =>
          current.filter((shape) => !message.shapeIds.includes(shape.id)),
        );
    },
  });
  return (
    <RoomBoardView
      {...args}
      help={help}
      shapeBoard={{ shapes: controller.shapes, controller }}
    />
  );
}

// 図形の道具を選んだところ。下の帯に 四角・丸・三角｜線・矢印｜色｜うすく塗る が出る。
export const FreeBoardShapes: Story = {
  name: "フリーボード：図形",
  render: FreeBoardShapesRender,
  args: {
    ...FreeBoardPen.args,
    strokes: [],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "図形" }));
    await expect(
      await canvas.findByRole("toolbar", { name: "図形の道具" }),
    ).toBeVisible();
  },
};

// 文字の道具を選んだところ。下の帯に 大きさ 3 つ｜色 が出る。
export const FreeBoardText: Story = {
  name: "フリーボード：文字",
  render: FreeBoardShapesRender,
  args: FreeBoardShapes.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "文字" }));
    await expect(
      await canvas.findByRole("toolbar", { name: "文字の道具" }),
    ).toBeVisible();
  },
};

// 1 人で書くステップで 3 枚書いたところ。問いはまだ届いていない。
export const SoloWriting: Story = {
  name: "1 人で書く",
  args: {
    phase: STEP_1_1,
    notes: [],
    members: buildMembers(1, ME),
    interactions: {
      ...INTERACTIONS,
      privateNotes: buildNotes(3).map((note, index) => ({
        ...note,
        content: [
          "朝の電車が混んでいて座れない",
          "乗り換えの階段が長い",
          "雨の日は駅まで歩くのがつらい",
        ][index],
        visibility: "private" as const,
      })),
    },
  },
};

// 3 枚書いた後に、課題を掘るインタビューがマイ付箋の書く欄に届いた状態（ADR 0056）。
export const SoloWritingWithInterview: Story = {
  name: "1 人で書く・インタビュー",
  args: {
    ...SoloWriting.args,
    writingInterviews: [
      {
        phase: 1,
        step: 1,
        prompts: [
          "混雑で座れない時、具体的に何が一番つらいですか？",
          "雨の日の移動で、今どんな工夫をしていますか？",
          "乗り換えの階段で、誰が一番苦労していますか？",
        ],
      },
    ],
  },
};
