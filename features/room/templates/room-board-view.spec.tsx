import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { toast } from "sonner";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";

const { captureAnalyticsEvent } = vi.hoisted(() => ({
  captureAnalyticsEvent: vi.fn(),
}));
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

import { Toaster } from "@/components/ui/sonner";
import { getNoteHeight } from "@/contracts/board";
import { type BoardShape, sortBoardShapes } from "@/contracts/board-shape";
import { defaultFlowSteps, recommendedFlowSteps } from "@/contracts/flow-steps";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import {
  buildDecision,
  buildMembers,
  buildNote,
  buildNotes,
  buildSharingState,
} from "@/contracts/room-protocol.fixture";
import { useFeedback } from "@/features/feedback";
import type { Note } from "@/features/notes";
import { getBoardFitInsets } from "../logic/board-fit-insets";
import { buildRoomNameControls } from "../logic/room-name.fixture";
import { stepGuideSeenStorageKey } from "../logic/step-guide-seen";
import { AUTO_GROUP_INTRODUCED_STORAGE_KEY } from "../logic/use-auto-group-entrance";
import { useBoardHelp } from "../logic/use-board-help";
import { useBoardShapes } from "../logic/use-board-shapes";
import type { RoomBoardInteractions } from "../logic/use-room-board-interactions";
import {
  mockPhoneWidth,
  mockSwitchablePhoneWidth,
} from "../logic/use-wide-board.fixture";
import {
  NOTE_COMMENT_MINE_FIXTURE,
  NOTE_COMMENT_OTHERS_FIXTURE,
} from "../molecules/note-comment.fixture";
import { SharingReactionDisplay } from "../molecules/sharing-reaction-display";
import { buildSharingReactionDisplayFixture } from "../molecules/sharing-reaction-display.fixture";
import { RoomBoardView, type RoomBoardViewProps } from "./room-board-view";

beforeEach(() => {
  // jsdom にない hit test を毎回用意し、テスト間で上書きを持ち越さない。
  const original = Object.getOwnPropertyDescriptor(
    document,
    "elementFromPoint",
  );
  Object.defineProperty(document, "elementFromPoint", {
    configurable: true,
    value: vi.fn(() => null),
  });
  onTestFinished(() => {
    if (original) Object.defineProperty(document, "elementFromPoint", original);
    else delete (document as { elementFromPoint?: unknown }).elementFromPoint;
  });
  sessionStorage.clear();
  localStorage.clear();
  // jsdomには寸法観測がない。通知との重なりはPlaywright側で検証する。
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
});

function getPrivateNoteComposer() {
  return screen.getByRole("textbox", { name: "付箋を書く" });
}

function submitPrivateNote(content: string) {
  const composer = getPrivateNoteComposer();
  composer.focus();
  fireEvent.change(composer, { target: { value: content } });
  fireEvent.keyDown(composer, { key: "Enter" });
  return composer;
}

const ME = "11111111-1111-4111-8111-111111111111";

/** 決定のステップを開いた直後から、決定するモードに入っていることを確かめる。 */
function expectDecideMode() {
  expect(screen.getByRole("button", { name: "決定" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getByTestId("board-scroller")).toHaveAttribute(
    "data-adopt-mode",
  );
}

/** 決選投票の付箋選びで、付箋に重ねた選択の当たり判定。 */
function runoffPick(content: string): HTMLElement {
  const pick = screen
    .getAllByRole("button", { name: content })
    .find((element) => element.hasAttribute("data-runoff-pick"));
  if (!pick) throw new Error(`決選投票の選択がない: ${content}`);
  return pick;
}

function expectRunoffPick(content: string, picked: boolean): void {
  expect(runoffPick(content)).toHaveAttribute("aria-pressed", String(picked));
}

/** 決定するモードの外（普通のモード）にいることを確かめる。 */
function expectNormalMode() {
  expect(screen.getByTestId("board-scroller")).not.toHaveAttribute(
    "data-adopt-mode",
  );
}

describe("タイマーの画面中央の通知", () => {
  it("作業中に残り1分と時間切れを画面中央へ一時表示する", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    onTestFinished(() => {
      vi.useRealTimers();
    });
    setup({
      phase: buildPhaseStep(1, 1),
      timer: { status: "running", endsAt: 90_000, durationMs: 90_000 },
    });
    expect(screen.queryByTestId("board-alert")).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(30_000));
    expect(screen.getByTestId("board-alert")).toHaveTextContent("あと1分！");
    act(() => vi.advanceTimersByTime(5_000));
    expect(screen.queryByTestId("board-alert")).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(55_000));
    expect(screen.getByTestId("board-alert")).toHaveTextContent(
      "時間になりました！",
    );
  });
});

describe("共有で自分の番になった知らせ", () => {
  // 順番は 自分 → もう 1 人。
  const order = buildMembers(2, ME);
  const turnOf = (index: number, revision: string) =>
    buildSharingState({
      order,
      status: "active",
      currentIndex: index,
      results: order.slice(0, index).map(() => "done" as const),
      revision,
      startsAt: 2_000,
    });
  const OTHERS_TURN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const MY_TURN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

  it("番が自分に回ってきたときだけ「あなたの番です！」を中央に出し、しばらくすると消す", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const { rerender, props } = setup({
      phase: buildPhaseStep(2),
      timer: { status: "idle" },
      sharing: turnOf(1, OTHERS_TURN),
    });
    expect(screen.queryByTestId("board-alert")).not.toBeInTheDocument();

    rerender(<TestBoardView {...props} sharing={turnOf(0, MY_TURN)} />);
    expect(screen.getByTestId("board-alert")).toHaveTextContent(
      /^あなたの番です！$/,
    );
    act(() => vi.advanceTimersByTime(3_000));
    expect(screen.queryByTestId("board-alert")).not.toBeInTheDocument();
  });

  it("時間切れの知らせが出ている間に番が回ってきたら、「あなたの番です！」1 枚に替える", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const { rerender, props } = setup({
      phase: buildPhaseStep(2),
      timer: { status: "running", endsAt: 30_000, durationMs: 180_000 },
      sharing: { ...turnOf(1, OTHERS_TURN), startsAt: null },
    });
    act(() => vi.advanceTimersByTime(30_000));
    expect(screen.getByTestId("board-alert")).toHaveTextContent(
      "時間になりました！",
    );

    act(() => vi.advanceTimersByTime(1_000));
    rerender(
      <TestBoardView
        {...props}
        timer={{ status: "idle" }}
        sharing={turnOf(0, MY_TURN)}
      />,
    );
    expect(screen.getAllByTestId("board-alert")).toHaveLength(1);
    expect(screen.getByTestId("board-alert")).toHaveTextContent(
      /^あなたの番です！$/,
    );
    act(() => vi.advanceTimersByTime(3_000));
    expect(screen.queryByTestId("board-alert")).not.toBeInTheDocument();
  });

  it("初めての共有でステップガイドが開いている間は出さず、ガイドを閉じたときに出す", async () => {
    setup(
      {
        phase: buildPhaseStep(2),
        timer: { status: "idle" },
        sharing: turnOf(0, MY_TURN),
      },
      { showOnboarding: true },
    );
    const guide = await screen.findByRole("dialog");
    expect(screen.queryByTestId("board-alert")).not.toBeInTheDocument();

    fireEvent.click(within(guide).getByRole("button", { name: "閉じる" }));
    expect(await screen.findByTestId("board-alert")).toHaveTextContent(
      /^あなたの番です！$/,
    );
  });

  it("1人目を待つ間に案内を開いていることと、閉じたことをサーバーへ知らせる", async () => {
    const onSharingGuide = vi.fn();
    setup(
      {
        phase: buildPhaseStep(2),
        timer: { status: "idle" },
        sharing: turnOf(0, MY_TURN),
        onSharingGuide,
      },
      { showOnboarding: true },
    );
    const guide = await screen.findByRole("dialog");
    expect(onSharingGuide.mock.calls).toEqual([[MY_TURN, true]]);
    fireEvent.click(within(guide).getByRole("button", { name: "閉じる" }));
    await waitFor(() =>
      expect(onSharingGuide.mock.calls).toEqual([
        [MY_TURN, true],
        [MY_TURN, false],
      ]),
    );
  });

  it("離れていた人が自分の番の途中で戻っても案内を重ねず、番が終わった後も開かない", async () => {
    const mine = { ...turnOf(0, MY_TURN), startsAt: null };
    const onSharingGuide = vi.fn();
    const { rerender, props } = setup(
      {
        phase: buildPhaseStep(2),
        timer: {
          status: "running",
          endsAt: Date.now() + 90_000,
          durationMs: 180_000,
        },
        sharing: mine,
        onSharingGuide,
      },
      { showOnboarding: true },
    );
    expect(await screen.findByTestId("board-alert")).toHaveTextContent(
      /^あなたの番です！$/,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    rerender(<TestBoardView {...props} sharing={turnOf(1, OTHERS_TURN)} />);
    rerender(
      <TestBoardView
        {...props}
        sharing={turnOf(1, OTHERS_TURN)}
        connectionStatus="reconnecting"
      />,
    );
    rerender(<TestBoardView {...props} sharing={turnOf(1, OTHERS_TURN)} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onSharingGuide).not.toHaveBeenCalled();
  });

  it("案内を開いたまま自分の番が始まったら、案内を閉じる", async () => {
    const { rerender, props } = setup(
      {
        phase: buildPhaseStep(2),
        timer: {
          status: "running",
          endsAt: Date.now() + 90_000,
          durationMs: 180_000,
        },
        sharing: { ...turnOf(1, OTHERS_TURN), startsAt: null },
      },
      { showOnboarding: true },
    );
    expect(await screen.findByRole("dialog")).toBeVisible();
    rerender(
      <TestBoardView
        {...props}
        sharing={{ ...turnOf(0, MY_TURN), startsAt: null }}
      />,
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("共有ではないステップでは、順番の状態が残っていても出さない", () => {
    setup({
      phase: buildPhaseStep(1, 1),
      timer: { status: "idle" },
      sharing: turnOf(0, MY_TURN),
    });
    expect(screen.queryByTestId("board-alert")).not.toBeInTheDocument();
  });
});

describe("個人で書く欄の薄い字", () => {
  it.each([
    [1, "付箋を書く"],
    [2, "どうすれば、〜だろう？"],
    [3, "付箋を書く"],
  ] as const)("フェーズ %s では「%s」を出す", (phase, placeholder) => {
    setup({ phase: buildPhaseStep(1, phase) });
    expect(
      within(screen.getByTestId("private-notes-toolbar")).getByRole("textbox", {
        name: "付箋を書く",
      }),
    ).toHaveAttribute("placeholder", placeholder);
  });
});

describe("時間切れの通知と未開始のタイマー", () => {
  it("延長後の自動進行で未開始に戻っても、時間切れの通知を出し切った後に中央へ案内を重ねない", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const { rerender, props } = setup({
      phase: buildPhaseStep(1, 1),
      timer: { status: "running", endsAt: 60_000, durationMs: 60_000 },
    });
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByTestId("board-alert")).toBeInTheDocument();
    rerender(<TestBoardView {...props} timer={{ status: "idle" }} />);
    expect(screen.getByTestId("board-alert")).toHaveTextContent(
      "時間になりました！",
    );
    act(() => vi.advanceTimersByTime(3_000));
    expect(screen.queryByTestId("board-alert")).not.toBeInTheDocument();
    expect(
      screen.queryByText("タイマーが開始されていません"),
    ).not.toBeInTheDocument();
  });

  it("ステップ遷移直後に自動開始を待つ間、未開始の案内で付箋エリアを覆わない", () => {
    const { rerender, props } = setup({
      phase: buildPhaseStep(2, 1),
      timer: { status: "running", endsAt: 60_000, durationMs: 60_000 },
    });
    rerender(
      <TestBoardView
        {...props}
        phase={buildPhaseStep(3, 1)}
        timer={{ status: "idle" }}
      />,
    );
    expect(
      screen.queryByText("タイマーが開始されていません"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /未開始.*規定時間で開始/ }),
    ).toBeInTheDocument();
  });
});

describe("2-1のキャラクターによる問いのヒント", () => {
  it("先生の通常案内を重ねず、問いの呼びかけと残り時間通知を表示する", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    onTestFinished(() => {
      vi.useRealTimers();
    });
    setup({
      phase: buildPhaseStep(1, 2),
      hmwDecidedIssue: "睡眠不足で眠たい",
      timer: { status: "running", endsAt: 180_000, durationMs: 180_000 },
      progress: {
        progressRevision: 1,
        connectedUserIds: [ME],
      },
    });
    expect(screen.queryByTestId("board-character")).not.toBeInTheDocument();
    for (let second = 1; second <= 150; second++) {
      act(() => vi.advanceTimersByTime(1_000));
      if ([30, 45, 90].includes(second)) {
        expect(screen.queryByTestId("board-character")).not.toBeInTheDocument();
      }
      if ([45, 90].includes(second)) {
        expect(screen.getByTestId("hmw-hint-nudge")).toBeVisible();
      }
    }
    expect(screen.getByTestId("board-character-bubble")).toHaveTextContent(
      "残り30秒",
    );
  });

  it("ワード3つから選んだ問いに決定課題を含め、使う操作でマイ付箋へ渡す", async () => {
    sessionStorage.setItem(`hmw-hint-nudge:AB12CD:${ME}:0:0`, "seen");
    const { props } = setup({
      phase: buildPhaseStep(1, 2),
      hmwDecidedIssue: "睡眠不足で眠たい",
    });

    await userEvent.click(
      screen.getByRole("button", { name: "問いのヒントを開く" }),
    );
    const dialog = screen.getByRole("dialog", { name: "問いのヒント" });
    const words = within(dialog).getByRole("group", { name: "考え方のワード" });
    expect(within(words).getAllByRole("button")).toHaveLength(3);
    await userEvent.click(
      within(words).getByRole("button", { name: "先回り" }),
    );
    const question =
      "どうしたら、「睡眠不足で眠たい」という状況を前もって防げるか？";
    expect(
      within(dialog).getByRole("region", { name: "問いの文例" }),
    ).toHaveTextContent(question);
    expect(props.onAddPrivateNote).not.toHaveBeenCalled();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "この問いにする" }),
    );
    expect(props.onAddPrivateNote).toHaveBeenCalledExactlyOnceWith(question);
  });

  it("問いのヒントを使った後に開くと、使った組の次の3語から始まる", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    setup({
      phase: buildPhaseStep(1, 2),
      hmwDecidedIssue: "睡眠不足で眠たい",
    });
    const openHints = () => {
      fireEvent.click(
        screen.getByRole("button", { name: "問いのヒントを開く" }),
      );
      return within(screen.getByRole("dialog", { name: "問いのヒント" }));
    };

    const first = openHints();
    fireEvent.click(first.getByRole("button", { name: "別の3つ" }));
    fireEvent.click(first.getByRole("button", { name: "減らす" }));
    fireEvent.click(first.getByRole("button", { name: "この問いにする" }));
    // 書き出しの演出が終わると、キャラクターは付け直される。
    act(() => vi.advanceTimersByTime(2_000));

    const second = openHints();
    expect(second.getByRole("button", { name: "回避" })).toBeInTheDocument();
    expect(
      second.queryByRole("button", { name: "減らす" }),
    ).not.toBeInTheDocument();
  });

  it.each([buildPhaseStep(2, 2), buildPhaseStep(1, 3)])(
    "2-1以外の工程ではキャラクターの問いヒントを表示しない（%j）",
    (phase) => {
      setup({ phase, hmwDecidedIssue: "睡眠不足で眠たい" });
      expect(
        screen.queryByRole("button", { name: "問いのヒントを開く" }),
      ).not.toBeInTheDocument();
    },
  );
});

function buildInteractions(
  notes: Note[],
  privateNotes: Note[],
): RoomBoardInteractions {
  return {
    boardRootRef: { current: null },
    boardScrollerRef: { current: null },
    ideaMapPlaneRef: { current: null },
    privateToolbarRef: { current: null },
    notes,
    privateNotes,
    dragGhost: null,
    isNoteDragging: false,
    camera: { x: 0, y: 0, zoom: 1 },
    gridStyle: {
      backgroundImage:
        "radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--foreground) 30%, transparent) 1px, transparent 1.5px)",
      backgroundPosition: "0 0",
      backgroundSize: "20px 20px",
    },
    isPanning: false,
    onCanvasPointerDown: vi.fn(),
    onCanvasPointerMove: vi.fn(),
    onCanvasPointerEnd: vi.fn(),
    onPresencePointerMove: vi.fn(),
    onPresencePointerLeave: vi.fn(),
    onZoomIn: vi.fn(),
    onZoomOut: vi.fn(),
    onResetZoom: vi.fn(),
    onFitToNotes: vi.fn(),
    onPointerMove: vi.fn(),
    onPointerEnd: vi.fn(),
    onPointerCancel: vi.fn(),
    cancelCurrentNoteDrag: vi.fn(),
    onSharedNotesDragIntent: vi.fn(),
    onNoteDragStart: vi.fn(),
    onPrivateNoteDragStart: vi.fn(),
  };
}

// 既存の画面操作シナリオではコンテナ相当の状態を注入する。
// 外部制御のテストでは明示的な help を優先する。
function TestBoardView(props: RoomBoardViewProps) {
  const help = useBoardHelp(props.phase);
  return <RoomBoardView {...props} help={props.help ?? help} />;
}

function TestBoardWithFeedback(props: RoomBoardViewProps) {
  const feedback = useFeedback("room", vi.fn());
  return <TestBoardView {...props} feedback={feedback} />;
}

function setup(
  overrides: Partial<Parameters<typeof RoomBoardView>[0]> = {},
  options: { showOnboarding?: boolean } = {},
) {
  const props = {
    notes: buildNotes(2),
    inviteCode: "AB12CD",
    inviteUrl: "https://idea-flow.example/invite/AB12CD",
    phase: buildPhaseStep(2),
    decision: null,
    outcomePublished: false,
    timer: {
      status: "running",
      endsAt: Date.now() + 60_000,
      durationMs: 60_000,
    } as const,
    timerServerOffsetMs: 0,

    isNextPhasePending: false,
    hmwDecidedIssue: null,
    decidedHmw: null,
    draggingNoteId: null,
    members: buildMembers(2, ME),
    currentUserId: ME,

    progress: {
      phaseRevision: 0,
      progressRevision: 1,
      connectedUserIds: [ME, "22222222-2222-4222-8222-222222222222"],
    },
    onNextPhase: vi.fn(),
    onTimerStart: vi.fn(),
    onTimerPause: vi.fn(),
    onTimerResume: vi.fn(),
    onTimerExtend: vi.fn(),
    onTimerStop: vi.fn(),
    onAddPrivateNote: vi.fn(),
    onPrivateNoteContentChange: vi.fn(),
    onPrivateNoteDelete: vi.fn(),
    onNoteContentChange: vi.fn(),
    onNoteDelete: vi.fn(),
    onNoteBringToFront: vi.fn(),
    onGroupCreate: vi.fn(),
    onGroupUpdateName: vi.fn(),
    onLeave: vi.fn(),
    isLeaving: false,
    onNoteVote: vi.fn(),
    onNoteVoteRemove: vi.fn(),
    onNoteVoteStickerRemove: vi.fn(),
    onVoteWithdrawOne: vi.fn(),
    onNoteVoteStickerMove: vi.fn(),
    pendingVoteOperations: [],
    voteFeedback: null,
    onNoteDecide: vi.fn(),
    onDecisionClear: vi.fn(),
    onPublishOutcome: vi.fn(),

    connectionStatus: "open" as const,
    groups: [],
    remoteCursors: [],
    ...overrides,
  } as RoomBoardViewProps;
  const resolvedProps: RoomBoardViewProps = {
    ...props,
    interactions: props.interactions ?? buildInteractions(props.notes, []),
  };

  if (!options.showOnboarding) {
    window.localStorage.setItem(AUTO_GROUP_INTRODUCED_STORAGE_KEY, "1");
    for (const step of ["1-2", "1-3", "1-4", "1-5", "2-1", "3-1", "3-3"])
      localStorage.setItem(
        stepGuideSeenStorageKey(resolvedProps.currentUserId, step),
        "seen",
      );
    localStorage.setItem(
      stepGuideSeenStorageKey(resolvedProps.currentUserId, "1-1"),
      "seen",
    );
  }

  const renderResult = render(<TestBoardView {...resolvedProps} />);

  return { ...renderResult, props: resolvedProps };
}

describe("盤面の大見出し", () => {
  it.each<[string, RoomBoardViewProps["phase"], string]>([
    ["1-1", buildPhaseStep(1, 1), "自分の課題（個人）"],
    ["2-1", buildPhaseStep(1, 2), "課題に対する問い（個人）"],
    ["3-1", buildPhaseStep(1, 3), "アイデアを書き出す（個人）"],
    ["フリーボード", { kind: "free" }, "フリーボード"],
  ])("%s では、今いる所の名前の h1 が 1 つだけある", (_, phase, name) => {
    setup({ phase });
    expect(
      screen
        .getAllByRole("heading", { level: 1 })
        .map(({ textContent }) => textContent),
    ).toEqual([name]);
  });

  it("ルームの並びが届く前は、違うかもしれないステップの名前ではなくフェーズの名前にする", () => {
    setup({
      phase: buildPhaseStep(1, 2),
      roomName: buildRoomNameControls({ name: null, loaded: false }),
    });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "問いの整理",
    );
  });
});

describe("並べ替えたルームのボード（ADR 0045）", () => {
  it("ルームの並びを受け取り、現在地にその位置のステップの名前を出す", () => {
    const moved = defaultFlowSteps([], 1);
    [moved[2], moved[3]] = [moved[3], moved[2]];
    setup({
      phase: {
        kind: "step",
        phase: 1,
        step: 3,
        stepKind: "vote",
        stepId: "1-4",
      },
      flowSteps: moved,
    });

    for (const step of screen.getAllByTestId("board-location-step"))
      expect(step).toHaveTextContent("投票");
  });
});

describe("ルームメニューのフィードバック", () => {
  it("グループ化のある問いのフェーズの決定では、画面と同じ「2-5 問い決定」を対象にして開く", async () => {
    const user = userEvent.setup();
    const { props, unmount } = setup({
      phase: {
        kind: "step",
        phase: 2,
        step: 5,
        stepKind: "decide",
        stepId: "2-4",
      },
      flowSteps: recommendedFlowSteps(1),
    });
    unmount();
    render(<TestBoardWithFeedback {...props} />);
    await user.click(
      screen.getByRole("button", { name: "ルームメニューを開く" }),
    );
    await user.click(screen.getByRole("button", { name: "フィードバック" }));
    expect(screen.getByLabelText("対象")).toHaveDisplayValue("2-5 問い決定");
  });
});

describe("「AI の学習に使われません」の吹き出し", () => {
  const noTrainingBubble = () =>
    screen
      .queryAllByRole("tooltip")
      .find((tip) => tip.textContent?.includes("AI の学習に使われません"));

  it("整理のステップが続いても、次のステップに入ったらもう一度出す", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    // 整理のステップを 2 つ続けた並び（1-3 の後ろに整理をもう 1 つ置く）。
    const steps = defaultFlowSteps([], 1);
    steps.splice(3, 0, { id: "xg", phase: 1, kind: "group" });
    const autoGrouping = {
      status: "ready",
      reason: null,
      pending: false,
      connected: true,
      open: false,
      previewing: false,
      proposal: null,
      proposalError: null,
      onPreview: vi.fn(),
      onClose: vi.fn(),
      onApply: vi.fn(),
    } as const;
    const first = {
      kind: "step",
      phase: 1,
      step: 3,
      stepKind: "group",
      stepId: "1-3",
    } as const;
    const { rerender, props } = setup({
      phase: first,
      flowSteps: steps,
      autoGrouping,
    });
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(noTrainingBubble()).toBeDefined();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(noTrainingBubble()).toBeUndefined();

    rerender(
      <TestBoardView {...props} phase={{ ...first, step: 4, stepId: "xg" }} />,
    );
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(noTrainingBubble()).toBeDefined();
  });
});

describe("「AI でグループ分け」の登場", () => {
  it("初めての整理では、進め方の案内を閉じてから登場の動きを見せる", async () => {
    setup(
      {
        phase: buildPhaseStep(3),
        timer: { status: "idle" },
        autoGrouping: {
          status: "ready",
          reason: null,
          pending: false,
          connected: true,
          open: false,
          previewing: false,
          proposal: null,
          proposalError: null,
          onPreview: vi.fn(),
          onClose: vi.fn(),
          onApply: vi.fn(),
        },
      },
      { showOnboarding: true },
    );
    const bar = () =>
      screen
        .getByRole("button", { name: "AI でグループ分け", hidden: true })
        .closest("[data-entering]");
    const guide = await screen.findByRole("dialog");
    expect(bar()).toBeNull();

    fireEvent.click(within(guide).getByRole("button", { name: "閉じる" }));
    await waitFor(() => expect(bar()).not.toBeNull());
  });
});

describe("共有ステップのマイ付箋の欄の案内", () => {
  const privateNote = buildNote({
    id: "private",
    authorId: ME,
    visibility: "private",
  });
  const sharingStatus = () =>
    within(screen.getByTestId("private-notes-toolbar")).getByRole("status");

  it.each([
    ["パスされた", "passed"],
    ["発表し終えた", "done"],
  ] as const)(
    "自分の番が%s後は、ほかの人が発表中でも番を待つ案内を出さない",
    (_label, result) => {
      setup({
        phase: buildPhaseStep(2),
        notes: [],
        interactions: buildInteractions([], [privateNote]),
        sharing: buildSharingState({
          status: "active",
          currentIndex: 1,
          results: [result],
        }),
      });

      expect(sharingStatus()).toHaveTextContent("発表は終わりました");
      expect(sharingStatus()).not.toHaveTextContent("自分の番で発表できます");
    },
  );

  it("自分の番がまだ来ていなければ、番を待つ案内を出す", () => {
    setup({
      phase: buildPhaseStep(2),
      notes: [],
      interactions: buildInteractions([], [privateNote]),
      sharing: buildSharingState({
        status: "active",
        order: [...buildSharingState().order].reverse(),
        currentIndex: 0,
        results: [],
      }),
    });

    expect(sharingStatus()).toHaveTextContent("自分の番で発表できます");
  });
});

describe("インタビュー（ADR 0056）", () => {
  const interview = {
    phase: 1,
    step: 1,
    prompts: ["使う人は？", "反対する人は？", "ほかの業界なら？"],
  };
  const cards = () => screen.queryByRole("list", { name: "インタビュー" });

  it("今の個人で書くステップのインタビューを、マイ付箋の書く欄の中に出す", () => {
    setup({
      phase: buildPhaseStep(1),
      writingInterviews: [interview],
    });
    const list = cards();
    expect(list).not.toBeNull();
    expect(
      within(screen.getByTestId("private-notes-toolbar")).getByRole("list", {
        name: "インタビュー",
      }),
    ).toBe(list);
    expect(within(list as HTMLElement).getAllByRole("listitem")).toHaveLength(
      3,
    );
  });

  it("別のステップのインタビューや、書くステップでないときは出さない", () => {
    setup({
      phase: buildPhaseStep(1),
      writingInterviews: [{ ...interview, phase: 2 }],
    });
    expect(cards()).toBeNull();
    cleanup();
    setup({
      phase: buildPhaseStep(2),
      notes: [],
      writingInterviews: [{ ...interview, step: 2 }],
    });
    expect(cards()).toBeNull();
  });
});

describe("1日をふり返る", () => {
  const entry = () => screen.queryByRole("button", { name: "1日をふり返る" });

  it("1-1 の書く欄に出し、ほかの書くステップと共有では出さない", () => {
    setup({ phase: buildPhaseStep(1, 1) });
    expect(
      within(screen.getByTestId("private-notes-toolbar")).getByRole("button", {
        name: "1日をふり返る",
      }),
    ).toBe(entry());
    for (const phase of [
      buildPhaseStep(2, 1),
      buildPhaseStep(1, 2),
      buildPhaseStep(1, 3),
    ]) {
      cleanup();
      setup({ phase, notes: [] });
      expect(entry()).toBeNull();
    }
  });

  it("⌘/Ctrl＋Enter でも、空の付箋を足さずに書いた文を貼る", async () => {
    const user = userEvent.setup();
    const { props } = setup({
      phase: buildPhaseStep(1, 1),
      noteCreationSupported: true,
    });
    await user.click(entry() as HTMLElement);
    await user.click(screen.getByRole("button", { name: "昼" }));
    await user.click(screen.getByRole("button", { name: "待った" }));
    await user.type(
      screen.getByRole("textbox", { name: "昼、何を待った？" }),
      "列が長い{Control>}{Enter}{/Control}",
    );
    expect(props.onAddPrivateNote).toHaveBeenCalledExactlyOnceWith("列が長い");
  });

  it("切断中は、書けても貼れない", async () => {
    const user = userEvent.setup();
    const { props } = setup({
      phase: buildPhaseStep(1, 1),
      connectionStatus: "closed",
    });
    await user.click(entry() as HTMLElement);
    await user.click(screen.getByRole("button", { name: "昼" }));
    await user.click(screen.getByRole("button", { name: "待った" }));
    await user.type(
      screen.getByRole("textbox", { name: "昼、何を待った？" }),
      "列が長い{Enter}",
    );
    expect(screen.getByRole("button", { name: "貼る" })).toBeDisabled();
    expect(props.onAddPrivateNote).not.toHaveBeenCalled();
  });
});

describe("言葉をつまむ", () => {
  const entry = () => screen.queryByRole("button", { name: "言葉をつまむ" });
  const wordSwaps = { problem: "昼休みの列が長い", onOpen: vi.fn() };

  it("2-1 の書く欄にだけ出し、決めた課題が無い・AI を使わないときは出さない", () => {
    setup({ phase: buildPhaseStep(1, 2), wordSwaps });
    expect(
      within(screen.getByTestId("private-notes-toolbar")).getByRole("button", {
        name: "言葉をつまむ",
      }),
    ).toBe(entry());
    for (const props of [
      { phase: buildPhaseStep(1, 2) },
      { phase: buildPhaseStep(1, 1), wordSwaps },
      { phase: buildPhaseStep(2, 2), notes: [], wordSwaps },
      { phase: buildPhaseStep(1, 3), wordSwaps },
    ]) {
      cleanup();
      setup(props);
      expect(entry()).toBeNull();
    }
    expect(wordSwaps.onOpen).not.toHaveBeenCalled();
  });
});

describe("ほかの業界の工夫を見る", () => {
  it("3-1 の書く欄に出し、ほかの書くステップと共有では出さない", () => {
    const entry = () =>
      screen.queryByRole("button", { name: "ほかの業界の工夫を見る" });
    setup({ phase: buildPhaseStep(1, 3) });
    expect(
      within(screen.getByTestId("private-notes-toolbar")).getByRole("button", {
        name: "ほかの業界の工夫を見る",
      }),
    ).toBe(entry());
    for (const phase of [
      buildPhaseStep(1, 1),
      buildPhaseStep(1, 2),
      buildPhaseStep(2, 3),
    ]) {
      cleanup();
      setup({ phase, notes: [] });
      expect(entry()).toBeNull();
    }
  });
});

describe("共有中のいいねの表示", () => {
  it.each([1, 2, 3] as const)(
    "%i-2で受信したいいねを表示し、対象外工程へ進むと消す",
    (phase) => {
      const { props, rerender } = setup({
        phase: buildPhaseStep(2, phase),
        sharingReactionDisplay: (
          <SharingReactionDisplay
            reactions={buildSharingReactionDisplayFixture()}
          />
        ),
      });
      expect(screen.getByRole("img", { name: "いいね" })).toBeVisible();

      rerender(<TestBoardView {...props} phase={buildPhaseStep(3, phase)} />);
      expect(
        screen.queryByRole("img", { name: "いいね" }),
      ).not.toBeInTheDocument();
    },
  );

  it("成果公開後は残っているいいねの受信propsを表示しない", () => {
    const { props, rerender } = setup({
      phase: buildPhaseStep(2),
      sharingReactionDisplay: (
        <SharingReactionDisplay
          reactions={buildSharingReactionDisplayFixture()}
        />
      ),
    });
    expect(screen.getByRole("img", { name: "いいね" })).toBeVisible();

    rerender(<TestBoardView {...props} outcomePublished />);
    expect(
      screen.queryByRole("img", { name: "いいね" }),
    ).not.toBeInTheDocument();
  });
});

it("選択ツールからの単一移動は押下座標を移動hookへ渡す", () => {
  const { props } = setup({ phase: buildPhaseStep(2) });
  const surface = getNoteSurface(screen.getAllByTestId("note-card")[0]);
  fireEvent.pointerDown(surface, {
    pointerId: 91,
    button: 0,
    buttons: 1,
    clientX: 50,
    clientY: 60,
  });
  fireEvent.pointerMove(surface, {
    pointerId: 91,
    buttons: 1,
    clientX: 80,
    clientY: 90,
  });
  expect(props.interactions.onNoteDragStart).toHaveBeenCalledExactlyOnceWith(
    props.notes[0].id,
    expect.objectContaining({ clientX: 80, clientY: 90 }),
    { clientX: 50, clientY: 60 },
  );
});

function openRoomMenu() {
  fireEvent.click(screen.getByRole("button", { name: "ルームメニューを開く" }));
}

describe("2軸評価画面の周辺操作", () => {
  it.each([2, 3])(
    "3-%iでは考えるヒントを表示せず、問い・課題とマップを維持する",
    (step) => {
      setup({
        phase: buildPhaseStep(step, 3),
        hmwDecidedIssue: "決定した課題",
        decidedHmw: "決定した問い",
      });

      expect(screen.queryByTestId("board-help-panel")).not.toBeInTheDocument();
      expect(screen.queryByTestId("board-help-slot")).not.toBeInTheDocument();
      expect(screen.getByTestId("board-context-column")).toContainElement(
        screen.getByTestId("board-reference-hmw"),
      );
      expect(screen.getByTestId("board-context-column")).toContainElement(
        screen.getByTestId("board-reference-issue"),
      );
      expect(
        screen.getByTestId("idea-value-feasibility-map-plane"),
      ).toBeInTheDocument();
    },
  );

  it("3-1では考えるヒントを表示する", () => {
    setup({ phase: buildPhaseStep(1, 3) });

    expect(screen.getByTestId("board-help-panel")).toBeInTheDocument();
    expect(screen.getByTestId("board-help-slot")).toBeInTheDocument();
  });

  it("3-2でもマップの広さ操作を表示する", () => {
    const onIdeaMapResize = vi.fn();
    setup({
      phase: buildPhaseStep(2, 3),

      ideaMapSizeLevel: 2,
      ideaMapSizeInitialized: true,
      onIdeaMapResize,
    });

    const mapSizeHud = screen.getByTestId("idea-map-size-controls-hud");
    expect(mapSizeHud).toContainElement(
      screen.getByRole("group", { name: "2軸マップの広さ操作" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "マップを広くする" }));
    expect(onIdeaMapResize).toHaveBeenCalledWith(3);
  });

  it.each([2, 3])("3-%iで付箋をドラッグ中は広さ変更を送らない", (step) => {
    const interactions = buildInteractions([], []);
    const onIdeaMapResize = vi.fn();
    setup({
      phase: buildPhaseStep(step, 3),
      ideaMapSizeLevel: 4,
      ideaMapSizeInitialized: true,
      interactions: { ...interactions, isNoteDragging: true },
      onIdeaMapResize,
    });

    const increase = screen.getByRole("button", { name: "マップを広くする" });
    const decrease = screen.getByRole("button", { name: "マップを狭くする" });
    expect(increase).toBeDisabled();
    expect(decrease).toBeDisabled();
    fireEvent.click(increase);
    fireEvent.click(decrease);
    expect(onIdeaMapResize).not.toHaveBeenCalled();
  });

  it("3-3の周辺操作を左右と下部にまとめ、広さ操作からマップを変更できる", () => {
    const onIdeaMapResize = vi.fn();
    setup({
      phase: buildPhaseStep(3, 3),

      ideaMapSizeLevel: 2,
      ideaMapSizeInitialized: true,
      onIdeaMapResize,
      hmwDecidedIssue: "決定した課題",
      decidedHmw: "決定した問い",
      moveHistory: {
        undo: {
          label: "戻せる移動はありません",
          reason: null,
          disabled: true,
        },
        redo: {
          label: "やり直せる移動はありません",
          reason: null,
          disabled: true,
        },
        pending: false,
        onUndo: vi.fn(),
        onRedo: vi.fn(),
      },
      notes: [buildNote({ id: "shared-idea" })],
    });

    expect(
      screen.getByRole("button", { name: "個人に戻って書き足す" }),
    ).toBeVisible();
    const mapSizeHud = screen.getByTestId("idea-map-size-controls-hud");
    expect(mapSizeHud).toContainElement(
      screen.getByRole("group", { name: "2軸マップの広さ操作" }),
    );
    expect(mapSizeHud).not.toContainElement(
      screen.getByTestId("idea-value-feasibility-map-plane"),
    );
    fireEvent.click(screen.getByRole("button", { name: "マップを広くする" }));
    expect(onIdeaMapResize).toHaveBeenCalledWith(3);
    expect(screen.getByTestId("board-tools-hud")).toContainElement(
      screen.getByTestId("canvas-zoom-controls"),
    );
    expect(screen.getByTestId("board-tools-hud")).toContainElement(mapSizeHud);
    expect(screen.getByTestId("board-context-column")).toContainElement(
      screen.getByTestId("board-reference-hmw"),
    );
    expect(screen.getByTestId("board-context-column")).toContainElement(
      screen.getByTestId("board-reference-issue"),
    );
    expect(screen.queryByTestId("board-help-panel")).not.toBeInTheDocument();
    expect(screen.queryByTestId("board-help-slot")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("private-notes-toolbar"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("idea-map-unplaced-tray"),
    ).not.toBeInTheDocument();
  });
});

describe("問いの投票シールと付箋移動の排他", () => {
  function beginNoteMove(surface: HTMLElement, pointerId = 502): void {
    fireEvent.pointerDown(surface, {
      pointerId,
      button: 0,
      buttons: 1,
      clientX: 110,
      clientY: 110,
    });
    fireEvent.pointerMove(surface, {
      pointerId,
      buttons: 1,
      clientX: 150,
      clientY: 150,
    });
    fireEvent.pointerUp(surface, { pointerId, clientX: 150, clientY: 150 });
  }

  it.each([false, true])(
    "シール選択中は候補外%jの付箋も動かさず、解除後に動かせる",
    (excluded) => {
      const { props } = setup({
        phase: buildPhaseStep(3, 2),
        notes: [buildNote({ excluded })],
      });
      const palette = screen.getByRole("button", {
        name: "客観 いいねシール 残り3票",
      });
      const surface = within(screen.getByTestId("note-card")).getByRole(
        "button",
        { name: /付箋$/ },
      );
      fireEvent.click(palette);
      beginNoteMove(surface);
      expect(props.interactions.onNoteDragStart).not.toHaveBeenCalled();
      expect(props.onNoteBringToFront).not.toHaveBeenCalled();
      expect(props.onNoteVote).not.toHaveBeenCalled();
      fireEvent.click(palette);
      beginNoteMove(surface, 503);
      expect(props.interactions.onNoteDragStart).toHaveBeenCalledOnce();
    },
  );

  it("投票を貼った後にフォーカスがbodyへ移ってもEscapeでシール選択を解除し、付箋移動を再開する", () => {
    const note = buildNote();
    const { props, rerender } = setup({
      phase: buildPhaseStep(3, 2),
      notes: [note],
    });
    const palette = screen.getByRole("button", {
      name: "客観 いいねシール 残り3票",
    });
    const card = screen.getByTestId("note-card");
    card.getBoundingClientRect = () => new DOMRect(100, 100, 200, 150);
    const surface = getNoteSurface(card);
    palette.focus();
    fireEvent.click(palette);
    fireEvent.click(surface, { clientX: 150, clientY: 175 });
    expect(props.onNoteVote).toHaveBeenCalledExactlyOnceWith(
      note.id,
      "objective",
      0.25,
      0.5,
    );
    const votedNote = {
      ...note,
      dotVotes: {
        ...note.dotVotes,
        objective: { ownCount: 1, votedByMe: true },
      },
    };
    rerender(
      <TestBoardView
        {...props}
        notes={[votedNote]}
        interactions={{ ...props.interactions, notes: [votedNote] }}
      />,
    );
    expect(
      screen.getByRole("button", { name: "客観 いいねシール 残り2票" }),
    ).toHaveAttribute("aria-pressed", "true");
    // コントロールがフォーカスを失った後に、実ブラウザで発生するbody宛てのキーを再現する。
    palette.blur();
    expect(document.body).toHaveFocus();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(palette).toHaveAttribute("aria-pressed", "false");
    beginNoteMove(surface);
    expect(props.interactions.onNoteDragStart).toHaveBeenCalledOnce();
    expect(props.onNoteVote).toHaveBeenCalledTimes(1);
  });

  it("参加者がシール選択中にブラウザ外のupを取りこぼして次のパレット押下を拒否されても、ボタンなしの移動で入力を回復する", () => {
    const { props } = setup({
      phase: buildPhaseStep(3, 2),

      notes: [buildNote()],
    });
    const palette = screen.getByRole("button", {
      name: "客観 いいねシール 残り3票",
    });
    const card = screen.getByTestId("note-card");
    const surface = getNoteSurface(card);
    const viewport = screen.getByTestId("board-scroller");
    const selectTool = screen.getByRole("button", { name: "選択ツール" });
    function clickPalette(): void {
      fireEvent.pointerDown(palette, {
        pointerId: 1,
        pointerType: "mouse",
        button: 0,
        buttons: 1,
        clientX: 320,
        clientY: 24,
      });
      fireEvent.pointerUp(palette, {
        pointerId: 1,
        pointerType: "mouse",
        buttons: 0,
        clientX: 320,
        clientY: 24,
      });
      fireEvent.click(palette, { detail: 1 });
    }
    clickPalette();
    expect(palette).toHaveAttribute("aria-pressed", "true");
    const captureNote = vi.fn();
    surface.setPointerCapture = captureNote;
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      buttons: 1,
      clientX: 150,
      clientY: 175,
    });
    // シール選択中の付箋押下にはcaptureがないため、ルーム外のupを受信しない。
    expect(captureNote).not.toHaveBeenCalled();
    fireEvent.pointerMove(document.body, {
      pointerId: 1,
      pointerType: "mouse",
      buttons: 1,
      clientX: -20,
      clientY: -20,
    });
    // ブラウザ外で離し、up自体を受信し損ねた後の同じマウスポインターを再現する。
    clickPalette();
    beginNoteMove(surface, 1);
    expect(selectTool).toBeDisabled();
    expect(props.interactions.onNoteDragStart).not.toHaveBeenCalled();
    expect(props.onNoteVote).not.toHaveBeenCalled();

    // 離す合図を0.5秒待っても届かないので、押下を取り消す。
    vi.useFakeTimers();
    try {
      fireEvent.pointerMove(viewport, {
        pointerId: 1,
        pointerType: "mouse",
        buttons: 0,
        clientX: 350,
        clientY: 300,
      });
      expect(selectTool).toBeDisabled();
      act(() => {
        vi.advanceTimersByTime(501);
      });
    } finally {
      vi.useRealTimers();
    }
    expect(selectTool).toBeEnabled();
    clickPalette();
    expect(palette).toHaveAttribute("aria-pressed", "false");
    beginNoteMove(surface, 1);
    expect(props.interactions.onNoteDragStart).toHaveBeenCalledOnce();

    card.getBoundingClientRect = () => new DOMRect(100, 100, 200, 150);
    const originalHitTest = document.elementFromPoint;
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => card,
    });
    fireEvent.pointerDown(palette, {
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      buttons: 1,
      clientX: 320,
      clientY: 24,
    });
    fireEvent.pointerMove(palette, {
      pointerId: 1,
      pointerType: "mouse",
      buttons: 1,
      clientX: 150,
      clientY: 175,
    });
    fireEvent.pointerUp(palette, {
      pointerId: 1,
      pointerType: "mouse",
      buttons: 0,
      clientX: 150,
      clientY: 175,
    });
    expect(props.onNoteVote).toHaveBeenCalledExactlyOnceWith(
      props.notes[0].id,
      "objective",
      0.25,
      0.5,
    );
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: originalHitTest,
    });
  });

  it.each([
    ["付箋押下", "mouse", "pointerup"],
    ["付箋押下", "mouse", "pointercancel"],
    ["付箋押下", "touch", "pointerup"],
    ["付箋押下", "touch", "pointercancel"],
    ["パレット", "mouse", "pointerup"],
    ["パレット", "mouse", "pointercancel"],
    ["パレット", "touch", "pointerup"],
    ["パレット", "touch", "pointercancel"],
    ["配置済み", "mouse", "pointerup"],
    ["配置済み", "mouse", "pointercancel"],
    ["配置済み", "touch", "pointerup"],
    ["配置済み", "touch", "pointercancel"],
  ])(
    "参加者の%sの所有は別pointerで奪わず、ルーム外の%s %sで解放する",
    (source, pointerType, ending) => {
      const note = buildNote({
        dotVoteStickers: [
          { id: "outside-sticker", kind: "objective", x: 0.2, y: 0.3 },
        ],
        dotVotes: {
          subjective: { ownCount: 0, votedByMe: false },
          objective: { ownCount: 1, votedByMe: true },
        },
      });
      const { props } = setup({
        phase: buildPhaseStep(3, 2),

        notes: [note],
      });
      const surface = getNoteSurface(screen.getByTestId("note-card"));
      const palette = screen.getByRole("button", {
        name: "客観 いいねシール 残り2票",
      });
      const owner =
        source === "付箋押下"
          ? surface
          : source === "パレット"
            ? palette
            : screen.getByRole("button", {
                name: "「いいね」シール 1票を取り消す",
              });
      if (source === "付箋押下") fireEvent.click(palette);
      fireEvent.pointerDown(owner, {
        pointerId: 1,
        pointerType,
        button: 0,
        buttons: 1,
        clientX: 120,
        clientY: 120,
      });
      const selectTool = screen.getByRole("button", { name: "選択ツール" });
      expect(selectTool).toBeDisabled();
      fireEvent.pointerUp(document.body, {
        pointerId: 2,
        pointerType,
        buttons: 0,
      });
      expect(selectTool).toBeDisabled();
      if (ending === "pointerup")
        fireEvent.pointerUp(document.body, {
          pointerId: 1,
          pointerType,
          buttons: 0,
        });
      else
        fireEvent.pointerCancel(document.body, {
          pointerId: 1,
          pointerType,
          buttons: 0,
        });
      expect(selectTool).toBeEnabled();
      expect(props.onNoteVote).not.toHaveBeenCalled();
      expect(props.onNoteVoteStickerMove).not.toHaveBeenCalled();
      expect(props.onNoteVoteStickerRemove).not.toHaveBeenCalled();
      if (source === "付箋押下") fireEvent.click(palette);
      beginNoteMove(surface, 3);
      expect(props.interactions.onNoteDragStart).toHaveBeenCalledOnce();
    },
  );

  it.each([
    "input",
    "textarea",
    "contenteditable",
    "dialog",
    "menu",
    "ルーム外のボタン",
  ])("シール選択中でも%s宛てのEscapeを奪わない", (kind) => {
    setup({ phase: buildPhaseStep(3, 2), notes: [buildNote()] });
    const palette = screen.getByRole("button", {
      name: "客観 いいねシール 残り3票",
    });
    fireEvent.click(palette);
    const root = screen.getByTestId("room-board-view-root");
    const target = document.createElement(
      kind === "input" || kind === "textarea" ? kind : "button",
    );
    if (kind === "contenteditable")
      target.setAttribute("contenteditable", "true");
    if (kind === "dialog" || kind === "menu") target.setAttribute("role", kind);
    (kind === "ルーム外のボタン" ? document.body : root).append(target);
    target.focus();
    expect(fireEvent.keyDown(target, { key: "Escape" })).toBe(true);
    expect(palette).toHaveAttribute("aria-pressed", "true");
    target.remove();
  });

  it.each([
    ["パレット", "pointerup"],
    ["パレット", "pointercancel"],
    ["パレット", "Escape"],
    ["パレット", "blur"],
    ["パレット", "lostpointercapture"],
    ["配置済み", "pointerup"],
    ["配置済み", "pointercancel"],
    ["配置済み", "Escape"],
    ["配置済み", "blur"],
    ["配置済み", "lostpointercapture"],
  ])(
    "%sシールを掴んでいる間は付箋を動かさず、%sで解放すると動かせる",
    (source, ending) => {
      const note = buildNote({
        dotVoteStickers: [
          { id: "held-sticker", kind: "objective", x: 0.2, y: 0.3 },
        ],
        dotVotes: {
          subjective: { ownCount: 0, votedByMe: false },
          objective: { ownCount: 1, votedByMe: true },
        },
      });
      const { props } = setup({ phase: buildPhaseStep(3, 2), notes: [note] });
      const owner = screen.getByRole("button", {
        name:
          source === "パレット"
            ? "客観 いいねシール 残り2票"
            : "「いいね」シール 1票を取り消す",
      });
      const surface = getNoteSurface(screen.getByTestId("note-card"));
      fireEvent.pointerDown(owner, {
        pointerId: 501,
        button: 0,
        buttons: 1,
        clientX: 20,
        clientY: 20,
      });
      beginNoteMove(surface);
      expect(props.interactions.onNoteDragStart).not.toHaveBeenCalled();
      expect(props.onNoteVote).not.toHaveBeenCalled();
      expect(props.onNoteVoteStickerMove).not.toHaveBeenCalled();
      expect(props.onNoteVoteStickerRemove).not.toHaveBeenCalled();
      if (ending === "Escape") fireEvent.keyDown(owner, { key: "Escape" });
      else if (ending === "blur") fireEvent.blur(window);
      else if (ending === "pointerup")
        fireEvent.pointerUp(owner, { pointerId: 501 });
      else if (ending === "pointercancel")
        fireEvent.pointerCancel(owner, { pointerId: 501 });
      else fireEvent.lostPointerCapture(owner, { pointerId: 501 });
      beginNoteMove(surface, 503);
      expect(props.interactions.onNoteDragStart).toHaveBeenCalledOnce();
    },
  );

  it.each(["選択", "パレット", "配置済み"])(
    "%sシール保持中は移動履歴のボタンとショートカットを止め、解除後は再開する",
    (source) => {
      const history = {
        undo: { disabled: false, label: "直前の移動", reason: null },
        redo: { disabled: false, label: "次の移動", reason: null },
        pending: false,
        onUndo: vi.fn(),
        onRedo: vi.fn(),
      };
      setup({
        phase: buildPhaseStep(3, 2),
        moveHistory: history,
        notes: [
          buildNote({
            dotVoteStickers: [
              { id: "held-sticker", kind: "objective", x: 0.2, y: 0.3 },
            ],
            dotVotes: {
              subjective: { ownCount: 0, votedByMe: false },
              objective: { ownCount: 1, votedByMe: true },
            },
          }),
        ],
      });
      const palette = screen.getByRole("button", {
        name: "客観 いいねシール 残り2票",
      });
      const owner =
        source === "配置済み"
          ? screen.getByRole("button", {
              name: "「いいね」シール 1票を取り消す",
            })
          : palette;
      if (source === "選択") fireEvent.click(palette);
      else
        fireEvent.pointerDown(owner, { pointerId: 501, button: 0, buttons: 1 });
      const undo = screen.getByRole("button", { name: "移動を元に戻す" });
      const redo = screen.getByRole("button", { name: "移動をやり直す" });
      expect(undo).toBeDisabled();
      expect(redo).toBeDisabled();
      const viewport = screen.getByTestId("board-canvas").parentElement;
      if (!viewport) throw new Error("ボードスクローラーがありません");
      fireEvent.keyDown(viewport, { key: "z", ctrlKey: true });
      fireEvent.keyDown(viewport, { key: "z", ctrlKey: true, shiftKey: true });
      fireEvent.click(undo);
      fireEvent.click(redo);
      expect(history.onUndo).not.toHaveBeenCalled();
      expect(history.onRedo).not.toHaveBeenCalled();
      fireEvent.keyDown(owner, { key: "Escape" });
      expect(undo).toBeEnabled();
      expect(redo).toBeEnabled();
      fireEvent.keyDown(viewport, { key: "z", ctrlKey: true });
      fireEvent.click(redo);
      expect(history.onUndo).toHaveBeenCalledOnce();
      expect(history.onRedo).toHaveBeenCalledOnce();
    },
  );

  it("スマホ縦では投票中にシールを選んでいなくても付箋を掴んで動かせない", () => {
    mockPhoneWidth();
    const { props } = setup({
      phase: buildPhaseStep(3, 2),
      notes: [buildNote()],
    });
    // 入ると持つイチオシを、押して手放す。
    fireEvent.click(
      screen.getByRole("button", { name: "主観 イチオシ！シール 残り1票" }),
    );
    beginNoteMove(getNoteSurface(screen.getByTestId("note-card")));
    expect(props.interactions.onNoteDragStart).not.toHaveBeenCalled();
  });

  it("広い幅では選んだシールを自分が貼った付箋にもう一度タップすると重ねて貼る", () => {
    const note = buildNote({
      dotVotes: {
        subjective: { ownCount: 0, votedByMe: false },
        objective: { ownCount: 1, votedByMe: true },
      },
    });
    const { props } = setup({
      phase: buildPhaseStep(3, 2),
      notes: [note],
    });
    const card = screen.getByTestId("note-card");
    card.getBoundingClientRect = () => new DOMRect(100, 100, 200, 150);
    fireEvent.click(
      screen.getByRole("button", { name: "客観 いいねシール 残り2票" }),
    );
    const surface = card.querySelector<HTMLElement>(
      "[data-canvas-note-surface]",
    );
    if (!surface) throw new Error("付箋の面がありません");
    fireEvent.click(surface, { clientX: 150, clientY: 175 });
    expect(props.onNoteVote).toHaveBeenCalledOnce();
    expect(props.onNoteVoteRemove).not.toHaveBeenCalled();
  });
});

describe("マイ付箋の追加ショートカット", () => {
  it.each([1, 2, 3] as const)(
    "%d-1で入力欄の使い方を表示し、作成不可の工程では隠す",
    (phase) => {
      const privateNote = buildNote({
        id: "private",
        authorId: ME,
        visibility: "private",
      });
      const { props, rerender } = setup({
        phase: buildPhaseStep(1, phase),
        notes: [],
        interactions: buildInteractions([], [privateNote]),
      });
      const toolbar = within(screen.getByTestId("private-notes-toolbar"));
      expect(toolbar.getByText(/自分だけに表示/)).toBeVisible();
      expect(toolbar.getByText(/Enterで追加/)).toHaveTextContent(
        /Shift\+Enterで改行/,
      );
      expect(screen.getByTestId("private-notes-workspace")).toBeInTheDocument();

      rerender(<TestBoardView {...props} phase={buildPhaseStep(2, phase)} />);
      expect(
        toolbar.queryByText("Enterで追加 · Shift+Enterで改行"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId("private-notes-workspace"),
      ).not.toBeInTheDocument();
      expect(screen.getByTestId("private-notes-dock")).toBeInTheDocument();
      // 右端の縦長ドックは下端バーではない。fit の下端占有に数えない。
      // ボード上の2軸マップ（3-2）だけは、全体表示でドックの下へマップを入れない。
      if (phase === 3)
        expect(screen.getByTestId("private-notes-dock")).toHaveAttribute(
          "data-board-fit-edge",
          "right",
        );
      else
        expect(screen.getByTestId("private-notes-dock")).not.toHaveAttribute(
          "data-board-fit-edge",
        );

      rerender(<TestBoardView {...props} />);
      expect(screen.getByTestId("private-notes-workspace")).toBeInTheDocument();
    },
  );

  it("追加キーと同じ処理内で本文入力を再開したら、応答後も元の本文のフォーカスを維持する", () => {
    const oldNote = buildNote({
      id: "old-private",
      authorId: ME,
      visibility: "private",
      content: "指示前の本文",
    });
    const newNote = buildNote({
      id: "new-private",
      authorId: ME,
      visibility: "private",
      content: "",
    });
    const onAddPrivateNote = vi.fn(() => "create-1");
    const { props, rerender } = setup({
      phase: buildPhaseStep(1),
      notes: [],
      interactions: buildInteractions([], [oldNote]),
      onAddPrivateNote,
    });
    const surface = screen.getByRole("button", { name: "付箋" });
    fireEvent.keyDown(surface, { key: "Enter" });
    fireEvent.keyDown(surface, { key: "Enter" });
    const editor = within(screen.getByTestId("note-card")).getByRole("textbox");
    expect(editor).not.toHaveAttribute("readonly");
    expect(editor).toHaveFocus();
    act(() => {
      editor.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
      fireEvent.change(editor, { target: { value: "指示後も入力を続ける" } });
    });
    expect(onAddPrivateNote).toHaveBeenCalledOnce();
    rerender(
      <TestBoardView
        {...props}
        interactions={{
          ...props.interactions,
          privateNotes: [oldNote, newNote],
        }}
        noteCreationReceipt={{ operationId: "create-1", noteId: newNote.id }}
      />,
    );
    expect(editor).toHaveFocus();
    expect(editor).toHaveValue("指示後も入力を続ける");
    const added = screen
      .getAllByTestId("note-card")
      .find((card) => card.dataset.noteId === newNote.id);
    expect(added?.querySelector("textarea")).toHaveAttribute("readonly");
  });
  it.each([
    { noteCreationPending: true },
    { noteCreationSupported: false },
    { connectionStatus: "closed" as const },
    { phase: buildPhaseStep(2) },
  ])(
    "追加不可ではマイ付箋表面の修飾Enterの既定操作も抑止する: %j",
    (overrides) => {
      const privateNote = buildNote({
        id: "private",
        authorId: ME,
        visibility: "private",
      });
      const { props } = setup({
        ...overrides,
        notes: [],
        interactions: buildInteractions([], [privateNote]),
      });
      const expand = screen.queryByRole("button", { name: "マイ付箋を開く" });
      if (expand) fireEvent.click(expand);
      const event = new KeyboardEvent("keydown", {
        key: "Enter",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      fireEvent(screen.getByRole("button", { name: "付箋" }), event);
      expect(event.defaultPrevented).toBe(true);
      expect(props.onAddPrivateNote).not.toHaveBeenCalled();
    },
  );
  it.each([1, 2, 3] as const)(
    "個人作業%d-1では本人のマイ付箋表面から追加できる",
    (phase) => {
      const privateNote = buildNote({
        id: "private",
        authorId: ME,
        visibility: "private",
      });
      const { props } = setup({
        phase: buildPhaseStep(1, phase),
        notes: [],
        interactions: buildInteractions([], [privateNote]),
      });
      fireEvent.keyDown(screen.getByRole("button", { name: "付箋" }), {
        key: "Enter",
        ctrlKey: true,
      });
      expect(props.onAddPrivateNote).toHaveBeenCalledOnce();
    },
  );

  it("空の個人付箋ワークスペースでは入力した本文をEnterで追加できる", () => {
    const onAddPrivateNote = vi.fn(() => "create-1");
    const { props } = setup({
      phase: buildPhaseStep(1),
      notes: [],
      interactions: buildInteractions([], []),
      onAddPrivateNote,
    });
    submitPrivateNote("最初のアイデア");

    expect(props.onAddPrivateNote).toHaveBeenCalledOnce();
    expect(props.onAddPrivateNote).toHaveBeenCalledWith("最初のアイデア");
  });

  it.each([
    { key: "Enter" },
    { key: "Enter", ctrlKey: true, shiftKey: true },
    { key: "Enter", ctrlKey: true, altKey: true },
    { key: "Enter", ctrlKey: true, repeat: true },
    { key: "Enter", ctrlKey: true, isComposing: true },
    { key: "Enter", ctrlKey: true, keyCode: 229 },
    { key: "Enter", metaKey: true },
    { key: "Enter", ctrlKey: true, metaKey: true },
  ])(
    "マイ付箋の表面でも修飾・IME・リピートの除外条件では追加しない: %j",
    (event) => {
      const privateNote = buildNote({
        id: "private",
        authorId: ME,
        visibility: "private",
      });
      const { props } = setup({
        phase: buildPhaseStep(1),
        notes: [],
        interactions: buildInteractions([], [privateNote]),
      });
      fireEvent.keyDown(screen.getByRole("button", { name: "付箋" }), event);
      expect(props.onAddPrivateNote).not.toHaveBeenCalled();
    },
  );

  it("Macの⌘＋Enterはマイ付箋本文から追加し、Ctrl＋Enterでは追加しない", () => {
    const platform = vi
      .spyOn(window.navigator, "platform", "get")
      .mockReturnValue("MacIntel");
    onTestFinished(() => platform.mockRestore());
    const privateNote = buildNote({
      id: "private",
      authorId: ME,
      visibility: "private",
    });
    const { props } = setup({
      phase: buildPhaseStep(1),
      notes: [],
      interactions: buildInteractions([], [privateNote]),
    });
    const surface = screen.getByRole("button", { name: "付箋" });
    fireEvent.keyDown(surface, {
      key: "Enter",
      ctrlKey: true,
    });
    expect(props.onAddPrivateNote).not.toHaveBeenCalled();
    fireEvent.keyDown(surface, {
      key: "Enter",
      metaKey: true,
    });
    expect(props.onAddPrivateNote).toHaveBeenCalledOnce();
  });

  it.each([
    { phase: buildPhaseStep(2) },
    { connectionStatus: "closed" as const },
    { noteCreationSupported: false },
  ])("工程・接続・対応状態が作成不可なら追加しない: %j", (overrides) => {
    const { props } = setup({ phase: buildPhaseStep(1), ...overrides });
    const composer = screen.queryByRole("textbox", { name: "付箋を書く" });
    fireEvent.keyDown(composer ?? screen.getByTestId("private-notes-scroll"), {
      key: "Enter",
      ctrlKey: true,
    });
    expect(props.onAddPrivateNote).not.toHaveBeenCalled();
  });

  it("本文のIME中はKeyboardEventが未確定でも追加せず、変換終了後は追加できる", () => {
    const privateNote = buildNote({
      id: "private",
      authorId: ME,
      visibility: "private",
    });
    const { props } = setup({
      phase: buildPhaseStep(1),
      notes: [],
      interactions: buildInteractions([], [privateNote]),
    });
    const surface = screen.getByRole("button", { name: "付箋" });
    fireEvent.keyDown(surface, { key: "Enter" });
    fireEvent.keyDown(surface, { key: "Enter" });
    const editor = within(screen.getByTestId("note-card")).getByRole("textbox");
    expect(editor).not.toHaveAttribute("readonly");
    expect(editor).toHaveFocus();
    fireEvent.compositionStart(editor);
    fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
    expect(props.onAddPrivateNote).not.toHaveBeenCalled();
    fireEvent.compositionEnd(editor);
    fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
    expect(props.onAddPrivateNote).toHaveBeenCalledOnce();
  });

  it("共有付箋・通常ボタン・開いたメニューからは追加しない", () => {
    const { props } = setup({ phase: buildPhaseStep(2) });
    fireEvent.keyDown(getNoteSurface(screen.getAllByTestId("note-card")[0]), {
      key: "Enter",
      ctrlKey: true,
    });
    fireEvent.keyDown(
      screen.getByRole("button", { name: "ルームメニューを開く" }),
      {
        key: "Enter",
        ctrlKey: true,
      },
    );
    openRoomMenu();
    fireEvent.keyDown(screen.getByTestId("board-scroller"), {
      key: "Enter",
      ctrlKey: true,
    });
    expect(props.onAddPrivateNote).not.toHaveBeenCalled();
  });

  it.each(["isNoteDragging", "isPanning"] as const)(
    "%s中はマイ付箋エリアからも追加しない",
    (state) => {
      const interactions = buildInteractions([], []);
      interactions[state] = true;
      const { props } = setup({
        phase: buildPhaseStep(1),
        notes: [],
        interactions,
      });
      fireEvent.keyDown(screen.getByTestId("private-notes-scroll"), {
        key: "Enter",
        ctrlKey: true,
      });
      expect(props.onAddPrivateNote).not.toHaveBeenCalled();
    },
  );
  it.each([1, 2, 3] as const)(
    "%i-1の背景キャンバスでCtrl＋Enterを押しても付箋を作らない",
    (phaseNumber) => {
      const { props } = setup({ phase: buildPhaseStep(1, phaseNumber) });
      fireEvent.keyDown(screen.getByTestId("board-scroller"), {
        key: "Enter",
        ctrlKey: true,
      });
      expect(props.onAddPrivateNote).not.toHaveBeenCalled();
    },
  );

  it("作成待ちに Enter した本文は、前の付箋の作成が終わってから 1 枚の付箋として送る", () => {
    const { props, rerender } = setup({
      phase: buildPhaseStep(1),
      noteCreationPending: true,
    });
    const composer = getPrivateNoteComposer();
    expect(composer).toBeEnabled();
    fireEvent.change(composer, { target: { value: "待機中に書いた本文" } });
    fireEvent.keyDown(composer, { key: "Enter" });
    expect(props.onAddPrivateNote).not.toHaveBeenCalled();
    expect(composer).toHaveValue("");
    rerender(<TestBoardView {...props} noteCreationPending={false} />);
    expect(props.onAddPrivateNote).toHaveBeenCalledExactlyOnceWith(
      "待機中に書いた本文",
    );
  });
});

describe("付箋が 1 枚も無い決定ステップ", () => {
  const empty = { phase: buildPhaseStep(5), notes: [] };
  const guide = () =>
    screen.getAllByRole("status").map((status) => status.textContent);

  it("直前のステップに戻れるなら、その戻り方だけを案内する", () => {
    setup({
      ...empty,
      rollbackTarget: buildPhaseStep(4),
      onRollbackPhase: vi.fn(),
    });
    expect(guide()).toContain(
      "付箋がありません。メニューの「直前のステップに戻る」で戻れます。",
    );
    expect(guide().join()).not.toContain("除外");
  });

  it("戻れず、次へ進めるルームでは、進めることだけを案内する", () => {
    setup({
      ...empty,
      phase: {
        kind: "step",
        phase: 1,
        step: 3,
        stepKind: "decide",
        stepId: "1-5",
      },
    });
    expect(guide()).toContain("付箋がありません。次へ進めます。");
    expect(guide().join()).not.toMatch(/除外|直前のステップ/);
  });

  it("回線が切れている間は、押せない操作を案内しない", () => {
    setup({
      ...empty,
      rollbackTarget: buildPhaseStep(4),
      onRollbackPhase: vi.fn(),
      connectionStatus: "closed",
    });
    expect(guide()).toContain("付箋がありません。");
  });

  it("どちらもできないときは、できない操作を案内しない", () => {
    setup(empty);
    expect(guide()).toContain("付箋がありません。");
    expect(guide().join()).not.toMatch(/除外|直前のステップ|次へ/);
  });

  it("除外した付箋があるときだけ、除外を戻す案内を出す", () => {
    setup({
      ...empty,
      notes: [buildNote({ id: "note-1", excluded: true })],
      rollbackTarget: buildPhaseStep(4),
      onRollbackPhase: vi.fn(),
    });
    expect(guide().join()).toContain("除外を戻す");
  });
});

// 決定のステップは、入った時点で決定するモードにしておく（2026-12-08 のオーナーの指摘：
// ステップに入ってから下でモードを選ぶのが手間）。途中から入った人・再読み込みした人も同じ。
// 人がモードを抜けたら、同じステップのうちは戻さない。
describe("決定するモード", () => {
  it("決定のステップを開くと、最初から決定するモードで、付箋を押すと決める", () => {
    const onNoteDecide = vi.fn();
    setup({
      phase: buildPhaseStep(5),
      notes: [buildNote({ id: "note-1", content: "候補A" })],
      onNoteDecide,
    });
    // スマホ縦は下の台を出さず、入ったときから決めるモード（案 B）。
    expect(screen.getByTestId("board-scroller")).toHaveAttribute(
      "data-adopt-mode",
    );
    fireEvent.click(
      screen.getByRole("button", { name: "採用する付箋: 候補A" }),
    );
    expect(onNoteDecide).toHaveBeenCalledWith("note-1");
  });

  it("決めないステップから決定のステップへ進むと、決定するモードに入る", () => {
    const notes = [buildNote({ id: "note-1", content: "候補A" })];
    const { props, rerender } = setup({ phase: buildPhaseStep(4), notes });
    expectNormalMode();
    rerender(<TestBoardView {...props} phase={buildPhaseStep(5)} />);
    expectDecideMode();
  });

  it("モードを抜けたら、同じステップのうちは描き直しても決定するモードに戻さない", () => {
    const notes = [buildNote({ id: "note-1", content: "候補A" })];
    const { props, rerender } = setup({ phase: buildPhaseStep(5), notes });
    fireEvent.click(screen.getByRole("button", { name: "通常" }));
    rerender(
      <TestBoardView
        {...props}
        notes={[...notes, buildNote({ id: "note-2", content: "候補B" })]}
        phaseRevision={(props.phaseRevision ?? 0) + 1}
      />,
    );
    expectNormalMode();
    expect(screen.getByRole("button", { name: "決定" })).toBeVisible();
  });
});

describe("スマホ縦の決定ステップ（PC と同じワンタップ）", () => {
  it("候補を 1 回押すと、シートを挟まずにそのまま決める", () => {
    mockPhoneWidth();
    const onNoteDecide = vi.fn();
    setup({
      phase: buildPhaseStep(5),
      notes: [buildNote({ id: "note-1", content: "候補A" })],
      onNoteDecide,
    });
    // スマホ縦は下の台を出さず、入ったときから決めるモード（案 B）。
    expect(screen.getByTestId("board-scroller")).toHaveAttribute(
      "data-adopt-mode",
    );
    fireEvent.click(
      screen.getByRole("button", { name: "採用する付箋: 候補A" }),
    );
    expect(onNoteDecide).toHaveBeenCalledWith("note-1");
    expect(
      screen.queryByRole("dialog", { name: "採用する付箋" }),
    ).not.toBeInTheDocument();
  });
});

// 案 B：スマホ縦は下の台（選択・決定・除外）を出さず、付箋の長押しで除外とコメントを出す。
describe("スマホ縦の長押し（除外とコメント）", () => {
  function longPress(target: HTMLElement) {
    fireEvent.pointerDown(target, {
      pointerId: 31,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
      buttons: 1,
      clientX: 40,
      clientY: 40,
    });
    act(() => vi.advanceTimersByTime(600));
    fireEvent.pointerUp(target, {
      pointerId: 31,
      pointerType: "touch",
      isPrimary: true,
      clientX: 40,
      clientY: 40,
    });
    fireEvent.click(target, { detail: 1 });
  }

  it("決定のステップは下の台を出さず、長押しで除外できる。決めはしない", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    mockPhoneWidth();
    const onNoteDecide = vi.fn();
    const onNoteExclude = vi.fn();
    setup({
      phase: buildPhaseStep(5),
      notes: [buildNote({ id: "note-1", content: "候補A" })],
      onNoteDecide,
      onNoteExclude,
    });
    expect(screen.queryByRole("button", { name: "決定" })).toBeNull();
    expect(screen.queryByRole("button", { name: "除外" })).toBeNull();
    longPress(screen.getByRole("button", { name: "採用する付箋: 候補A" }));
    expect(onNoteDecide).not.toHaveBeenCalled();
    const sheet = screen.getByRole("dialog", { name: "選んだ付箋" });
    fireEvent.click(within(sheet).getByRole("button", { name: "除外する" }), {
      detail: 0,
    });
    expect(onNoteExclude).toHaveBeenCalledWith("note-1");
    expect(screen.queryByRole("dialog", { name: "選んだ付箋" })).toBeNull();
  });

  it("押したまま動かすか、2 本目の指が触れたら、長押しにしない", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    mockPhoneWidth();
    setup({
      phase: buildPhaseStep(5),
      notes: [buildNote({ id: "note-1", content: "候補A" })],
    });
    const target = screen.getByRole("button", { name: "採用する付箋: 候補A" });
    const finger = {
      pointerId: 31,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
      buttons: 1,
      clientX: 40,
      clientY: 40,
    };
    fireEvent.pointerDown(target, finger);
    fireEvent.pointerMove(target, { ...finger, clientX: 60 });
    act(() => vi.advanceTimersByTime(600));
    expect(screen.queryByRole("dialog", { name: "選んだ付箋" })).toBeNull();
    fireEvent.pointerUp(target, { ...finger, buttons: 0, clientX: 60 });

    fireEvent.pointerDown(target, finger);
    fireEvent.pointerDown(target, {
      ...finger,
      pointerId: 32,
      isPrimary: false,
    });
    act(() => vi.advanceTimersByTime(600));
    expect(screen.queryByRole("dialog", { name: "選んだ付箋" })).toBeNull();
  });

  it("待っている間に指の合図が取り消されたら、シートを開かない", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    mockPhoneWidth();
    setup({
      phase: buildPhaseStep(5),
      notes: [buildNote({ id: "note-1", content: "候補A" })],
    });
    const target = screen.getByRole("button", { name: "採用する付箋: 候補A" });
    const finger = { pointerId: 31, pointerType: "touch", isPrimary: true };
    fireEvent.pointerDown(target, {
      ...finger,
      button: 0,
      buttons: 1,
      clientX: 40,
      clientY: 40,
    });
    act(() => vi.advanceTimersByTime(200));
    fireEvent.pointerCancel(target, finger);
    act(() => vi.advanceTimersByTime(600));
    expect(screen.queryByRole("dialog", { name: "選んだ付箋" })).toBeNull();

    // 次の長押しは、いつもどおり開く。
    longPress(target);
    expect(screen.getByRole("dialog", { name: "選んだ付箋" })).toBeVisible();
  });

  it("長押しの「コメント」でコメントのシートを開く", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    mockPhoneWidth();
    setup({
      phase: buildPhaseStep(5),
      notes: [buildNote({ id: "note-1", content: "候補A" })],
    });
    longPress(screen.getByRole("button", { name: "採用する付箋: 候補A" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "選んだ付箋" })).getByRole(
        "button",
        { name: "コメント" },
      ),
      { detail: 0 },
    );
    expect(screen.getByTestId("note-comment-sheet")).toBeInTheDocument();
  });

  it("長押しから開いて書いたコメントも、開いた数と書いた数に入る", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    mockPhoneWidth();
    captureAnalyticsEvent.mockClear();
    const onNoteCommentAdd = vi.fn();
    setup({
      phase: buildPhaseStep(5),
      notes: [buildNote({ id: "note-1", content: "候補A" })],
      onNoteCommentAdd,
    });
    longPress(screen.getByRole("button", { name: "採用する付箋: 候補A" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "選んだ付箋" })).getByRole(
        "button",
        { name: "コメント" },
      ),
      { detail: 0 },
    );
    expect(captureAnalyticsEvent.mock.calls).toEqual([
      ["note_comment_opened", { mode: "write" }],
    ]);
    const sheet = screen.getByTestId("note-comment-sheet");
    fireEvent.change(within(sheet).getByRole("textbox"), {
      target: { value: "通学中の話です" },
    });
    fireEvent.keyDown(within(sheet).getByRole("textbox"), { key: "Enter" });
    // 書いた数（note_comment_added）は、ここで渡す addNoteComment が送る。
    expect(onNoteCommentAdd).toHaveBeenCalledExactlyOnceWith(
      "note-1",
      "通学中の話です",
    );
  });

  it("短いタップは今までどおり決める", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    mockPhoneWidth();
    const onNoteDecide = vi.fn();
    setup({
      phase: buildPhaseStep(5),
      notes: [buildNote({ id: "note-1", content: "候補A" })],
      onNoteDecide,
    });
    const target = screen.getByRole("button", { name: "採用する付箋: 候補A" });
    fireEvent.pointerDown(target, {
      pointerId: 32,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
      buttons: 1,
      clientX: 40,
      clientY: 40,
    });
    act(() => vi.advanceTimersByTime(150));
    fireEvent.pointerUp(target, {
      pointerId: 32,
      pointerType: "touch",
      isPrimary: true,
      clientX: 40,
      clientY: 40,
    });
    fireEvent.click(target, { detail: 1 });
    act(() => vi.advanceTimersByTime(600));
    expect(onNoteDecide).toHaveBeenCalledWith("note-1");
    expect(screen.queryByRole("dialog", { name: "選んだ付箋" })).toBeNull();
  });
});

describe("決定ステップの採用モードの既定", () => {
  it("キーボードで採用すると、フォーカスを採用した付箋に残す", () => {
    setup({
      phase: buildPhaseStep(5),
      notes: [
        buildNote({ id: "note-1", content: "候補A" }),
        buildNote({ id: "note-2", content: "候補B", x: 400 }),
      ],
    });
    expectDecideMode();
    const target = screen.getByRole("button", {
      name: "採用する付箋: 候補B",
    });
    target.focus();
    fireEvent.click(target);

    expect(
      screen.queryByRole("button", { name: "採用する付箋: 候補B" }),
    ).not.toBeInTheDocument();
    const focused = document.activeElement;
    expect(focused).toHaveAttribute("data-canvas-note-surface", "true");
    expect(
      focused?.closest('[data-testid="board-note-note-2"]'),
    ).not.toBeNull();
  });

  it("マウスで採用したときは、採用した付箋へフォーカスを移さない", () => {
    setup({
      phase: buildPhaseStep(5),
      notes: [buildNote({ id: "note-1", content: "候補A" })],
    });
    expectDecideMode();
    const target = screen.getByRole("button", {
      name: "採用する付箋: 候補A",
    });
    // Chrome・Firefox はマウスで押したボタンにもフォーカスを入れる。
    target.focus();
    fireEvent.click(target, { detail: 1 });

    expect(document.activeElement).not.toHaveAttribute(
      "data-canvas-note-surface",
    );
  });

  it("確定を取り消すと、そのまま別の付箋を採用できる", () => {
    const notes = [
      buildNote({ id: "note-1", content: "候補A" }),
      buildNote({ id: "note-2", content: "候補B" }),
    ];
    const { props, rerender } = setup({
      phase: buildPhaseStep(5),
      notes,
      decision: buildDecision({ noteId: "note-1" }),
    });
    rerender(<TestBoardView {...props} decision={null} />);
    expectDecideMode();

    fireEvent.click(
      screen.getByRole("button", { name: "採用する付箋: 候補B" }),
    );
    expect(props.onNoteDecide).toHaveBeenCalledWith("note-2");
  });

  it("採用モード中も付箋に重ねたポインターで除外できる", () => {
    const onNoteExclude = vi.fn();
    setup({
      phase: buildPhaseStep(5),
      notes: [buildNote({ id: "note-1", content: "候補A" })],
      onNoteExclude,
    });
    expectDecideMode();

    fireEvent.pointerEnter(
      screen.getByRole("button", { name: "採用する付箋: 候補A" }),
    );
    const exclude = screen.getByRole("button", { name: /^除外する/ });
    expect(exclude).not.toHaveClass("opacity-0");
    fireEvent.click(exclude);
    expect(onNoteExclude).toHaveBeenCalledWith("note-1");
  });

  it("採用の当たり判定から除外ボタンへポインターを移しても、除外ボタンを消さない", () => {
    vi.useFakeTimers();
    try {
      setup({
        phase: buildPhaseStep(5),
        notes: [buildNote({ id: "note-1", content: "候補A" })],
      });
      expectDecideMode();
      const target = screen.getByRole("button", {
        name: "採用する付箋: 候補A",
      });
      fireEvent.pointerEnter(target);
      const exclude = screen.getByRole("button", { name: /^除外する/ });
      // 実ブラウザでは離脱と進入が同じイベント処理の中で続き、描画はその後になる。
      act(() => {
        fireEvent.pointerOut(target, { relatedTarget: exclude });
        fireEvent.pointerOver(exclude, { relatedTarget: target });
      });
      act(() => vi.advanceTimersByTime(500));
      expect(exclude).not.toHaveClass("opacity-0");
    } finally {
      vi.useRealTimers();
    }
  });

  it("確定済みで開くと採用モードにせず、付箋を選べる", () => {
    setup({
      phase: buildPhaseStep(5),
      notes: [buildNote({ id: "note-1", content: "候補A" })],
      decision: buildDecision({ noteId: "note-1" }),
    });
    expectNormalMode();
    expect(screen.getByTestId("board-scroller")).not.toHaveAttribute(
      "data-adopt-mode",
    );
  });

  it("キャンセルした後は入口から採用モードに戻れる", () => {
    setup({
      phase: buildPhaseStep(5),
      notes: [buildNote({ id: "note-1", content: "候補A" })],
    });
    expectDecideMode();

    fireEvent.click(screen.getByRole("button", { name: "通常" }));
    expectNormalMode();
    fireEvent.click(screen.getByRole("button", { name: "決定" }));
    expectDecideMode();
  });
});

describe("採用する付箋の選択モード", () => {
  const reopenSelection = () =>
    fireEvent.click(screen.getByRole("button", { name: "決定" }));

  // 「決定する」モードは各自の画面だけが持つ。ほかの人の決定・取り消しでは、自分が選んだモードを変えない。
  it("普通のモードに切り替えた人は、ほかの人が決定して取り消しても普通のモードのまま", () => {
    const note = buildNote({ id: "note-1", content: "候補A" });
    const { props, rerender } = setup({
      phase: buildPhaseStep(5),
      notes: [note],
    });
    expectDecideMode();
    fireEvent.click(screen.getByRole("button", { name: "通常" }));
    expectNormalMode();

    rerender(
      <TestBoardView
        {...props}
        decision={buildDecision({ noteId: "note-1" })}
      />,
    );
    rerender(<TestBoardView {...props} decision={null} />);

    expectNormalMode();
    expect(screen.getByRole("button", { name: "決定" })).toBeInTheDocument();
  });

  it("決定するモードのままの人は、ほかの人が決定して取り消すと決定するモードで選び直せる", () => {
    const { props, rerender } = setup({
      phase: buildPhaseStep(5),
      notes: [buildNote({ id: "note-1", content: "候補A" })],
    });
    expectDecideMode();

    rerender(
      <TestBoardView
        {...props}
        decision={buildDecision({ noteId: "note-1" })}
      />,
    );
    expectNormalMode();
    rerender(<TestBoardView {...props} decision={null} />);

    expectDecideMode();
  });

  it("自分で決めた人は、ほかの人に取り消されると決定するモードで選び直せる", () => {
    const onNoteDecide = vi.fn();
    const { props, rerender } = setup({
      phase: buildPhaseStep(5),
      notes: [buildNote({ id: "note-1", content: "候補A" })],
      onNoteDecide,
    });
    fireEvent.click(
      screen.getByRole("button", { name: "採用する付箋: 候補A" }),
    );
    expect(onNoteDecide).toHaveBeenCalledWith("note-1");
    // 決定が届くまでの間も、もう 1 枚を押せない。
    expectNormalMode();

    rerender(
      <TestBoardView
        {...props}
        decision={buildDecision({ noteId: "note-1" })}
      />,
    );
    rerender(<TestBoardView {...props} decision={null} />);

    expectDecideMode();
  });

  it("普通のモードの人が自分で確定を取り消すと、決定するモードで選び直せる", () => {
    const onDecisionClear = vi.fn();
    const { props, rerender } = setup({
      phase: buildPhaseStep(5),
      notes: [buildNote({ id: "note-1", content: "候補A" })],
      onDecisionClear,
    });
    fireEvent.click(screen.getByRole("button", { name: "通常" }));
    rerender(
      <TestBoardView
        {...props}
        decision={buildDecision({ noteId: "note-1" })}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "確定を取り消す" }));
    expect(onDecisionClear).toHaveBeenCalled();
    rerender(<TestBoardView {...props} decision={null} />);

    expectDecideMode();
  });

  it("確定済みのステップを開いた人は、ほかの人が取り消すと決定するモードで選び直せる", () => {
    const { props, rerender } = setup({
      phase: buildPhaseStep(5),
      notes: [buildNote({ id: "note-1", content: "候補A" })],
      decision: buildDecision({ noteId: "note-1" }),
    });
    expectNormalMode();

    rerender(<TestBoardView {...props} decision={null} />);

    expectDecideMode();
  });

  it("対象を1件クリックすると確定して選択モードを終える", () => {
    const onNoteDecide = vi.fn();
    setup({
      phase: buildPhaseStep(5),

      notes: [buildNote({ id: "note-1", content: "候補A" })],
      onNoteDecide,
    });
    expectDecideMode();

    // 押し方のヒントは出さない（はんこのカーソルで分かる）。
    expect(screen.queryByText(/押してください/)).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "採用する付箋: 候補A" }),
    );
    expect(onNoteDecide).toHaveBeenCalledWith("note-1");
    expect(screen.getByTestId("board-scroller")).not.toHaveAttribute(
      "data-adopt-mode",
    );
  });

  it("Escape・キャンセル・ステップ変更・切断で選択モードを解除する", () => {
    const { props, rerender } = setup({
      phase: buildPhaseStep(5),
    });
    expectDecideMode();
    const expectSelectionModeOpen = () =>
      expect(screen.getByTestId("board-scroller")).toHaveAttribute(
        "data-adopt-mode",
      );
    const expectSelectionModeClosed = () =>
      expect(screen.getByTestId("board-scroller")).not.toHaveAttribute(
        "data-adopt-mode",
      );

    expectSelectionModeOpen();
    fireEvent.keyDown(screen.getByTestId("board-scroller"), { key: "Escape" });
    expectSelectionModeClosed();

    reopenSelection();
    fireEvent.click(screen.getByRole("button", { name: "通常" }));
    expectSelectionModeClosed();

    rerender(<TestBoardView {...props} phase={buildPhaseStep(1, 2)} />);
    expectSelectionModeClosed();

    // 別のステップから戻ると、決定するモードに入り直す。
    rerender(<TestBoardView {...props} phase={buildPhaseStep(5)} />);
    expectSelectionModeOpen();
    rerender(<TestBoardView {...props} connectionStatus="closed" />);
    expectSelectionModeClosed();
  });

  it("空白クリックでは確定せず、候補外を対象にしない", () => {
    const onNoteDecide = vi.fn();
    setup({
      phase: buildPhaseStep(5),

      notes: [buildNote({ id: "note-1", content: "候補外", excluded: true })],
      onNoteDecide,
    });
    fireEvent.pointerUp(screen.getByTestId("board-canvas"), {
      pointerId: 1,
      clientX: 20,
      clientY: 20,
    });
    expect(onNoteDecide).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: /採用する付箋:/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "決定" })).toBeDisabled();
  });

  it("決定済みの内容を全員に示し、参加者全員が取り消せる", () => {
    const notes = [buildNote({ id: "note-1", content: "決定した課題" })];
    const decision = buildDecision({ noteId: "note-1" });
    const { rerender, props } = setup({
      phase: buildPhaseStep(5),

      notes,
      decision,
    });
    expect(screen.getAllByText("決定した課題")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "確定を取り消す" }));
    expect(props.onDecisionClear).toHaveBeenCalledOnce();

    rerender(<TestBoardView {...props} />);
    expect(screen.getAllByText("決定した課題")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "確定を取り消す" }));
    expect(props.onDecisionClear).toHaveBeenCalledTimes(2);
  });
});

describe("考えるヒントの外部制御", () => {
  it("3-1から3-2に進むとヒントの開閉操作ごと消え、戻ると再び表示される", () => {
    const { props, rerender } = setup({ phase: buildPhaseStep(1, 3) });
    expect(
      screen.getByRole("button", { name: "考えるヒントを開く" }),
    ).toBeInTheDocument();
    rerender(<TestBoardView {...props} phase={buildPhaseStep(2, 3)} />);
    expect(
      screen.queryByRole("complementary", { name: "考えるヒント" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /考えるヒントを/ }),
    ).not.toBeInTheDocument();
    rerender(<TestBoardView {...props} phase={buildPhaseStep(1, 3)} />);
    expect(
      screen.getByRole("button", { name: "考えるヒントを開く" }),
    ).toBeInTheDocument();
  });
  it.each(["connecting", "closed"] as const)(
    "%s中の確定取消を無効にする",
    (connectionStatus) => {
      const { props } = setup({
        phase: buildPhaseStep(5),

        decision: buildDecision({ noteId: "note-1" }),
        connectionStatus,
      });
      const cancel = screen.getByRole("button", { name: "確定を取り消す" });
      expect(cancel).toBeDisabled();
      fireEvent.click(cancel);
      expect(props.onDecisionClear).not.toHaveBeenCalled();
    },
  );
  it("3-5で確定を取り消しても結果ダイアログを再度開かずボードで選び直せる", () => {
    const { props, rerender } = setup({
      phase: buildPhaseStep(5, 3),

      decision: buildDecision({ phase: 3, noteId: "note-1" }),
    });
    fireEvent.click(screen.getByRole("button", { name: "確定を取り消す" }));
    rerender(<TestBoardView {...props} decision={null} />);
    expectDecideMode();
    expect(
      screen.queryByRole("dialog", { name: "投票結果" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: /採用するアイデア:/ }),
    ).toHaveLength(2);
  });
  it("成果公開後は確定を取り消せない", () => {
    setup({
      phase: buildPhaseStep(5, 3),

      decision: buildDecision({ phase: 3, noteId: "note-1" }),
      outcomePublished: true,
      hmwDecidedIssue: "課題",
      decidedHmw: "問い",
    });
    expect(
      screen.queryByRole("button", { name: "確定を取り消す" }),
    ).not.toBeInTheDocument();
  });
  it("渡された開閉状態を表示し、操作をコールバックで返す", async () => {
    const help = {
      kind: "idea" as const,
      isOpen: false,
      tab: "expand" as const,
      onOpenChange: vi.fn(),
      onTabChange: vi.fn(),
    };
    const { props, rerender } = setup({ phase: buildPhaseStep(1, 3), help });
    fireEvent.click(screen.getByRole("button", { name: "考えるヒントを開く" }));
    expect(help.onOpenChange).toHaveBeenCalledWith(true);
    expect(
      screen.getByRole("button", { name: "考えるヒントを開く" }),
    ).toBeInTheDocument();
    rerender(<TestBoardView {...props} help={{ ...help, isOpen: true }} />);
    expect(screen.getByRole("tab", { name: "発想を広げる" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.click(screen.getByRole("tab", { name: "書き出し" }));
    expect(help.onTabChange).toHaveBeenCalledWith("write");
    fireEvent.click(
      screen.getByRole("button", { name: "考えるヒントを閉じる" }),
    );
    expect(help.onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("決定フェーズのルームメニュー", () => {
  it.each([1, 2, 3] as const)(
    "フェーズ%iの決定ステップでは一括整理の操作を表示しない",
    (phase) => {
      setup({
        phase: buildPhaseStep(phase === 2 ? 4 : 5, phase),

        notes: [buildNote({ id: "note-1" })],
        decision: null,
      });
      openRoomMenu();
      expect(screen.getByTestId("leave-button")).toBeVisible();
      expect(
        screen.queryByRole("button", {
          name: /投票なしをまとめて除外する/,
        }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText("候補を整理")).not.toBeInTheDocument();
    },
  );
});

describe("初回の画面表示", () => {
  it("初回表示で案内スライドを表示する", async () => {
    const { props } = setup(
      {
        phase: buildPhaseStep(1),
        notes: [],
        help: {
          kind: null,
          isOpen: true,
          tab: "write",
          onOpenChange: vi.fn(),
          onTabChange: vi.fn(),
        },
      },
      { showOnboarding: true },
    );
    expect(
      await screen.findByRole("dialog", {
        name: "最近あった困ったことを付箋に書き出そう。",
      }),
    ).toBeVisible();
    expect(screen.queryByTestId("step-guide")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "次へ" })).toBeVisible();
    expect(props.onAddPrivateNote).not.toHaveBeenCalled();
  });
});

describe("1280×720の補助UI", () => {
  it("左右のパネルを独立して開閉し、同じ付箋とカメラを保つ", () => {
    const privateNotes = [
      buildNote({ visibility: "private", content: "書きかけの案" }),
    ];
    const { props } = setup({
      phase: buildPhaseStep(1, 3),
      interactions: buildInteractions([], privateNotes),
    });
    expect(screen.getByTestId("private-notes-toolbar")).toHaveAttribute(
      "data-expanded",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "考えるヒントを開く" }));
    fireEvent.click(
      screen.getByRole("button", { name: "考えるヒントを閉じる" }),
    );
    expect(screen.getByText("書きかけの案")).toBeInTheDocument();
    expect(screen.queryByTestId("idea-guide-panel")).not.toBeInTheDocument();
    expect(props.interactions.camera).toEqual({ x: 0, y: 0, zoom: 1 });
    expect(props.interactions.onResetZoom).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "考えるヒントを開く" }));
    expect(screen.getByTestId("private-notes-toolbar")).toHaveAttribute(
      "data-expanded",
      "true",
    );
  });

  it("投票へ進むと執筆用の補助UIを隠し、投票パレットを表示する", () => {
    const { props, rerender } = setup({ phase: buildPhaseStep(1, 3) });
    expect(screen.getByTestId("board-help-panel")).toBeInTheDocument();
    rerender(<TestBoardView {...props} phase={buildPhaseStep(4, 3)} />);
    expect(screen.queryByTestId("board-help-panel")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("private-notes-toolbar"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "投票パレット" }),
    ).toBeInTheDocument();
  });
});

function openMembers() {
  fireEvent.click(screen.getByRole("button", { name: /参加者 \d+人/ }));
}

// カード内の選択・ドラッグ・キー操作を受けるサーフェス（透明なbutton）。
function getNoteSurface(card: HTMLElement) {
  return within(card).getByRole("button", { name: "付箋" });
}

// pointerdown → pointerup を同じ座標で行う「移動なしのクリック」。
function clickNote(card: HTMLElement) {
  const surface = getNoteSurface(card);
  fireEvent.pointerDown(surface, { pointerId: 1, clientX: 10, clientY: 10 });
  fireEvent.pointerUp(surface, { pointerId: 1, clientX: 10, clientY: 10 });
}

describe("RoomBoardView", () => {
  it.each([1, 2, 3] as const)(
    "フェーズ%sの個人入力画面で選択した付箋をMacのDeleteキー単体で削除できる",
    (phaseNumber) => {
      const privateNote = buildNote({
        id: "private-note",
        visibility: "private",
        content: "削除する付箋",
      });
      const { props } = setup({
        phase: buildPhaseStep(1, phaseNumber),
        notes: [],
        interactions: buildInteractions([], [privateNote]),
      });
      const card = screen.getByTestId("note-card");

      clickNote(card);
      const surface = getNoteSurface(card);
      expect(surface).toHaveFocus();
      fireEvent.keyDown(surface, { key: "Backspace" });

      expect(props.onPrivateNoteDelete).toHaveBeenCalledWith(privateNote.id);
      expect(props.onNoteDelete).not.toHaveBeenCalled();
    },
  );

  it("個人執筆中も既存HUDを保ち、共有キャンバスを操作できない背景として表示する", () => {
    setup({
      phase: buildPhaseStep(1),

      timer: { status: "paused", remainingMs: 30_000, durationMs: 60_000 },
    });

    expect(screen.getByTestId("board-header-row")).toBeInTheDocument();
    expect(screen.queryByTestId("step-guide")).not.toBeInTheDocument();
    expect(screen.getByTestId("board-control-hud")).toBeInTheDocument();
    expect(screen.getByTestId("timer-floating")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("00:30");
    expect(screen.getByTestId("phase-loop-hud")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "次のステップへ" }),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId("board-scroller").parentElement,
    ).not.toHaveAttribute("hidden");
    expect(screen.getByTestId("board-scroller")).toHaveAttribute("inert");
  });

  it("1-1では背景をぼかし、1-2では背景をぼかさない", () => {
    const { rerender, props } = setup({ phase: buildPhaseStep(1, 1) });
    const boardScroller = screen.getByTestId("board-scroller");

    expect(
      screen.getByTestId("private-workspace-canvas-backdrop"),
    ).toBeInTheDocument();
    expect(boardScroller).toHaveStyle({ filter: "blur(4px)" });
    expect(boardScroller).toHaveAttribute("inert");
    expect(screen.getByTestId("board-context-hud")).toBeInTheDocument();

    rerender(<TestBoardView {...props} phase={buildPhaseStep(1, 2)} />);

    expect(screen.getByTestId("board-scroller")).toHaveStyle({
      filter: "none",
    });
    expect(screen.getByTestId("board-scroller")).not.toHaveAttribute("inert");
  });

  it.each([1, 2, 3] as const)(
    "%i-1のパネル上端は現在地と上部メニューの真下に置き、接続案内・決定事項では動かない",
    (phaseNumber) => {
      let connectionHeight = 38;
      let contextHeight = 40;
      vi.spyOn(
        HTMLElement.prototype,
        "getBoundingClientRect",
      ).mockImplementation(function (this: HTMLElement) {
        switch (this.dataset.testid) {
          case "board-frame":
            return new DOMRect(0, 100, 1280, 700);
          case "board-context-hud":
            return new DOMRect(0, 110, 200, contextHeight);
          case "board-location-slot":
            return new DOMRect(0, 110, 200, 40);
          case "board-control-hud":
            return new DOMRect(900, 110, 300, 56);
          case "board-connection-slot":
            return new DOMRect(900, 174, 300, connectionHeight);
          default:
            return new DOMRect(0, 0, 0, 0);
        }
      });
      vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(
        function (this: HTMLElement) {
          return this.dataset.testid === "board-context-hud" ||
            this.dataset.testid === "board-location-slot" ||
            this.dataset.testid === "board-control-hud" ||
            this.dataset.testid === "board-connection-slot"
            ? ([this.getBoundingClientRect()] as unknown as DOMRectList)
            : ([] as unknown as DOMRectList);
        },
      );

      setup({ phase: buildPhaseStep(1, phaseNumber) });

      const root = screen.getByTestId("room-board-view-root");
      const top = () =>
        root.style.getPropertyValue("--board-private-expanded-top");
      // 上部メニュー（110 + 56）の下に12pxの余白を取る。接続案内はパネルの前面に重ねる。
      expect(top()).toBe("178px");

      // 640px以上では決定事項（board-context-hud）を測らず現在地の枠だけで決めるため、
      // 決定事項が伸びても上端は変わらない。
      contextHeight = 300;
      fireEvent(window, new Event("resize"));
      expect(top()).toBe("178px");

      connectionHeight = 0;
      fireEvent(window, new Event("resize"));
      expect(top()).toBe("178px");
    },
  );

  it("640px以上の1-1では、現在地の下のテーマ表示より下からマイ付箋エリアを始める", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        switch (this.dataset.testid) {
          case "board-frame":
            return new DOMRect(0, 100, 1280, 700);
          case "board-location-slot":
            return new DOMRect(0, 110, 200, 40);
          case "board-room-theme":
            return new DOMRect(0, 158, 200, 50);
          case "board-control-hud":
            return new DOMRect(900, 110, 300, 56);
          default:
            return new DOMRect(0, 0, 0, 0);
        }
      },
    );
    vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(
      function (this: HTMLElement) {
        return [
          "board-location-slot",
          "board-room-theme",
          "board-control-hud",
        ].includes(this.dataset.testid ?? "")
          ? ([this.getBoundingClientRect()] as unknown as DOMRectList)
          : ([] as unknown as DOMRectList);
      },
    );

    setup({ phase: buildPhaseStep(1, 1), roomName: buildRoomNameControls() });

    const root = screen.getByTestId("room-board-view-root");
    // テーマ表示の下端（158 + 50）から12px空け、テーマとマイ付箋の入力欄を重ねない。
    expect(root.style.getPropertyValue("--board-private-expanded-top")).toBe(
      "220px",
    );
  });

  it("キーボードでページごと上へずれている間に測っても、マイ付箋エリアの上端は変わらない", () => {
    // iPhone はキーボードを開いている間、ページごと上へずらす。閉じた後に欄が上の操作へ重ならないようにする。
    let shift = 0;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        if (this === document.documentElement)
          return new DOMRect(0, shift, 1280, 800);
        switch ((this as HTMLElement).dataset?.testid) {
          case "board-frame":
            return new DOMRect(0, shift, 1280, 800);
          case "board-location-slot":
            return new DOMRect(0, 110 + shift, 200, 40);
          case "board-control-hud":
            return new DOMRect(900, 110 + shift, 300, 56);
          default:
            return new DOMRect(0, 0, 0, 0);
        }
      },
    );
    vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(
      function (this: HTMLElement) {
        return ["board-location-slot", "board-control-hud"].includes(
          this.dataset.testid ?? "",
        )
          ? ([this.getBoundingClientRect()] as unknown as DOMRectList)
          : ([] as unknown as DOMRectList);
      },
    );
    setup({ phase: buildPhaseStep(1, 1) });
    const root = screen.getByTestId("room-board-view-root");
    const top = () =>
      root.style.getPropertyValue("--board-private-expanded-top");
    expect(top()).toBe("178px");
    shift = -118;
    fireEvent(window, new Event("resize"));
    expect(top()).toBe("178px");
  });

  type PersonalWorkspaceGeometry = {
    contextHeight: number;
    helpPanel: DOMRect | null;
    contextColumn: DOMRect | null;
  };
  function mockPersonalWorkspaceGeometry(
    overrides: Partial<PersonalWorkspaceGeometry> = {},
  ): PersonalWorkspaceGeometry {
    const geometry: PersonalWorkspaceGeometry = {
      contextHeight: 250,
      helpPanel: null,
      contextColumn: null,
      ...overrides,
    };
    const rectOf = (element: HTMLElement): DOMRect | null => {
      if (element.parentElement?.dataset.testid === "board-help-panel")
        return geometry.helpPanel;
      switch (element.dataset.testid) {
        case "board-frame":
          return new DOMRect(0, 100, 1280, 700);
        case "board-context-column":
          return geometry.contextColumn;
        case "board-context-hud":
          return new DOMRect(0, 110, 200, geometry.contextHeight);
        case "board-context-references":
          return new DOMRect(12, 160, 203, 200);
        case "board-location-slot":
          return new DOMRect(0, 110, 200, 40);
        case "private-notes-toolbar":
          return new DOMRect(20, 224, 1240, 476);
        default:
          return null;
      }
    };
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        return rectOf(this) ?? new DOMRect(0, 0, 0, 0);
      },
    );
    vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(
      function (this: HTMLElement) {
        const rect =
          this.dataset.testid === "private-notes-toolbar" ? null : rectOf(this);
        return (rect ? [rect] : []) as unknown as DOMRectList;
      },
    );
    return geometry;
  }
  const openIdeaHelp = {
    kind: "idea" as const,
    isOpen: true,
    tab: "write" as const,
    onOpenChange: vi.fn(),
    onTabChange: vi.fn(),
  };

  it("640px以上の2-1では付箋一覧を決定事項の右端から16px離して始める", () => {
    mockPersonalWorkspaceGeometry();
    setup({ phase: buildPhaseStep(1, 2), hmwDecidedIssue: "決定した課題" });

    const root = screen.getByTestId("room-board-view-root");
    // 決定事項の右端215px − マイ付箋エリアの左端20px + 16px。
    expect(root.style.getPropertyValue("--board-private-reference-inset")).toBe(
      "211px",
    );
  });

  it("640px未満の2-1では決定事項の下からマイ付箋エリアを始め、一覧を右へ寄せない", () => {
    const width = vi.spyOn(window, "innerWidth", "get").mockReturnValue(390);
    try {
      mockPersonalWorkspaceGeometry();
      setup({ phase: buildPhaseStep(1, 2), hmwDecidedIssue: "決定した課題" });

      const root = screen.getByTestId("room-board-view-root");
      // 決定事項の下端（110 + 250）の下に12pxの余白を取る。
      expect(root.style.getPropertyValue("--board-private-expanded-top")).toBe(
        "372px",
      );
      expect(
        root.style.getPropertyValue("--board-private-reference-inset"),
      ).toBe("0px");
    } finally {
      width.mockRestore();
    }
  });

  it.each([
    ["開いた", true],
    ["閉じた", false],
  ])(
    "640px以上の3-1で考えるヒントを%sときも、付箋一覧を左の列の右端から16px離して始める",
    (_label, isOpen) => {
      mockPersonalWorkspaceGeometry({
        helpPanel: isOpen
          ? new DOMRect(12, 372, 320, 330)
          : new DOMRect(12, 372, 200, 36),
        contextColumn: new DOMRect(12, 110, 360, 590),
      });
      setup({
        phase: buildPhaseStep(1, 3),
        hmwDecidedIssue: "決定した課題",
        decidedHmw: "決定した問い",
        help: { ...openIdeaHelp, isOpen },
      });

      const root = screen.getByTestId("room-board-view-root");
      // 左の列の右端372px − マイ付箋エリアの左端20px + 16px。開閉で変えない。
      expect(
        root.style.getPropertyValue("--board-private-reference-inset"),
      ).toBe("368px");
    },
  );

  it("640px未満の3-1で考えるヒントを開くと、ヒントの下からマイ付箋エリアを始める", () => {
    const width = vi.spyOn(window, "innerWidth", "get").mockReturnValue(390);
    try {
      mockPersonalWorkspaceGeometry({
        contextHeight: 40,
        helpPanel: new DOMRect(0, 200, 390, 140),
      });
      setup({ phase: buildPhaseStep(1, 3), help: openIdeaHelp });

      const root = screen.getByTestId("room-board-view-root");
      // ヒントの下端（200 + 140）の下に12pxの余白を取る。
      expect(root.style.getPropertyValue("--board-private-expanded-top")).toBe(
        "352px",
      );
    } finally {
      width.mockRestore();
    }
  });

  it("外側が pointer capture 中でもドラッグと通常 presence を同じ座標で更新し、cancel を分離する", () => {
    const interactions = buildInteractions(buildNotes(1), []);
    interactions.isNoteDragging = true;
    setup({ interactions });
    const root = screen.getByTestId("room-board-view-root");

    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 3,
      pointerType: "mouse",
      clientX: 240,
      clientY: 180,
    });
    expect(interactions.onPointerMove).toHaveBeenCalled();
    expect(interactions.onPresencePointerMove).toHaveBeenCalled();

    fireEvent.pointerCancel(root, { pointerId: 3, clientX: 240, clientY: 180 });
    expect(interactions.onPointerCancel).toHaveBeenCalled();
    expect(interactions.onPresencePointerLeave).toHaveBeenCalledWith(
      expect.objectContaining({ clientX: 240, clientY: 180 }),
    );
    expect(
      vi.mocked(interactions.onPresencePointerLeave).mock
        .invocationCallOrder[0],
    ).toBeLessThan(
      vi.mocked(interactions.onPointerCancel).mock.invocationCallOrder[0] ??
        Number.POSITIVE_INFINITY,
    );
    expect(interactions.onPointerEnd).not.toHaveBeenCalled();
  });

  describe("進め方ガイド", () => {
    it("1-1以外の工程に移動しても旧ガイドを表示しない", () => {
      const { props, rerender } = setup({ phase: buildPhaseStep(1, 2) });
      expect(screen.queryByTestId("step-guide")).not.toBeInTheDocument();
      rerender(<TestBoardView {...props} phase={buildPhaseStep(2, 2)} />);
      expect(screen.queryByTestId("step-guide")).not.toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("Step 3-5 は採用案の選択後もボードに留まり、ホストの完了操作を待つ", async () => {
    const onPublishOutcome = vi.fn();
    const { props, rerender } = setup({
      phase: buildPhaseStep(5, 3),
      decision: null,

      onPublishOutcome,
    });

    expect(
      screen.queryByRole("button", { name: "次のステップへ" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "完了して成果を表示" }),
    ).toBeDisabled();

    rerender(
      <TestBoardView
        {...props}
        phase={buildPhaseStep(5, 3)}
        decision={buildDecision({ phase: 3, noteId: "note-1" })}
      />,
    );

    expect(screen.getByTestId("room-board-view-root")).toBeVisible();
    expect(screen.queryByText("スプリント完了")).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "完了して成果を表示" }),
    );
    expect(onPublishOutcome).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("room-board-view-root")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "次のステップへ" }),
    ).not.toBeInTheDocument();
  });

  it("成果公開後に全員へ成果を表示し、作業へ戻る操作を出さない", async () => {
    const idea = buildNote({
      id: "99999999-9999-4999-8999-999999999999",
      content: "採用する案\n次の行",
    });
    const { props, rerender } = setup({
      phase: buildPhaseStep(5, 3),
      notes: [idea],
      hmwDecidedIssue: "決定課題",
      decidedHmw: "決定した問い",
      decision: null,
    });
    rerender(
      <TestBoardView
        {...props}
        phase={buildPhaseStep(5, 3)}
        notes={[idea]}
        hmwDecidedIssue="決定課題"
        decidedHmw="決定した問い"
        decision={buildDecision({ phase: 3, noteId: idea.id })}
        outcomePublished
      />,
    );
    expect(
      screen.getByRole("heading", { name: "チームで決めた成果" }),
    ).toBeVisible();
    expect(screen.getAllByText("決定課題")[0]).toBeVisible();
    expect(screen.getByRole("heading", { name: "決定した問い" })).toBeVisible();
    expect(screen.getAllByText(/採用する案/)[0]).toBeVisible();
    expect(
      screen.queryByRole("dialog", { name: /投票結果/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "ボードへ戻る" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "成果をコピー" })).toBeVisible();
  });

  it("アイデアから始めた部屋は、課題・問いが無くても決めたアイデアで成果を見せる", () => {
    const idea = buildNote({
      id: "99999999-9999-4999-8999-999999999999",
      content: "駅前で朝市を開く",
    });
    setup({
      phase: buildPhaseStep(5, 3),
      notes: [idea],
      decision: buildDecision({ phase: 3, noteId: idea.id }),
      outcomePublished: true,
      startPhase: 3,
    });
    expect(
      screen.getByRole("heading", { name: "チームで決めた成果" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "成果をコピー" })).toBeVisible();
  });

  it("成果が欠けた状態や切断時は保存を許さず再接続を案内する", () => {
    const idea = buildNote({
      id: "99999999-9999-4999-8999-999999999999",
      content: "案",
    });
    setup({
      phase: buildPhaseStep(5, 3),
      notes: [idea],
      decision: buildDecision({ phase: 3, noteId: idea.id }),
      outcomePublished: true,
      hmwDecidedIssue: null,
      decidedHmw: "問い",
      connectionStatus: "closed",
    });
    expect(screen.getByText(/再接続/)).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "テキストを保存" }),
    ).not.toBeInTheDocument();
  });

  it("コピー失敗後に切断したら手動コピー欄を隠し、表示中の内容を未確認と示す", async () => {
    const idea = buildNote({
      id: "99999999-9999-4999-8999-999999999999",
      content: "案",
    });
    const props = {
      phase: buildPhaseStep(5, 3),
      notes: [idea],
      decision: buildDecision({ phase: 3, noteId: idea.id }),
      outcomePublished: true,
      hmwDecidedIssue: "課題",
      decidedHmw: "問い",
      connectionStatus: "open" as const,
    };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    const { props: initial, rerender } = setup(props);
    await userEvent.click(screen.getByRole("button", { name: "成果をコピー" }));
    expect(
      await screen.findByRole("textbox", { name: "手動でコピーする成果全文" }),
    ).toBeVisible();
    rerender(
      <TestBoardView {...initial} {...props} connectionStatus="closed" />,
    );
    expect(
      screen.queryByRole("textbox", { name: "手動でコピーする成果全文" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/前回受信した内容は最新か確認できません/),
    ).toBeVisible();
    expect(screen.getAllByText("未確認")).toHaveLength(3);
  });

  it("完了後のホストにも作業ボードや全員のデータ削除を表示しない", async () => {
    const idea = buildNote({
      id: "99999999-9999-4999-8999-999999999999",
      content: "案",
    });
    const onLeave = vi.fn();
    setup({
      phase: buildPhaseStep(5, 3),
      notes: [idea],
      decision: buildDecision({ phase: 3, noteId: idea.id }),
      outcomePublished: true,
      hmwDecidedIssue: "課題",
      decidedHmw: "問い",

      onLeave,
    });
    expect(
      screen.queryByRole("button", { name: "ボードへ戻る" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /ルームを削除|退出する/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "チームで決めた成果" }),
    ).toBeVisible();
    expect(onLeave).not.toHaveBeenCalled();
  });

  it("非ホストもタイマーを一時停止・再開できる", () => {
    setup({
      timer: { status: "paused", remainingMs: 30_000, durationMs: 60_000 },
      timerServerOffsetMs: 0,
    });
    expect(screen.getByRole("timer")).toHaveTextContent("00:30");
    expect(screen.getByRole("button", { name: "再開" })).toBeVisible();
  });

  it("タイマーを押すと工程に定めた時間で開始する", () => {
    const onTimerStart = vi.fn();

    setup({
      timer: { status: "idle" },
      onTimerStart,
    });

    fireEvent.click(screen.getByTestId("room-timer"));

    expect(onTimerStart).toHaveBeenCalledWith(360_000);
  });

  it("タイマーに時間設定パネルを表示しない", () => {
    const notes = buildNotes(2);
    const interactions = buildInteractions(notes, []);
    const onNoteDecide = vi.fn();
    setup({
      notes,
      interactions,
      onNoteDecide,
      timer: { status: "idle" },
    });
    fireEvent.click(screen.getByTestId("room-timer"));
    expect(screen.queryByTestId("room-timer-panel")).toBeNull();
    expect(onNoteDecide).not.toHaveBeenCalled();
  });

  it("招待コードと「リンクをコピー」はルームメニューの招待から表示し、URLの全文は出さない", () => {
    setup({
      inviteCode: "ZZ99XX",
      inviteUrl: "https://idea-flow.example/invite/ZZ99XX",
    });

    expect(screen.queryByText("招待コード")).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "ルームメニューを開く" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "招待" }));

    expect(screen.getByText("招待コード")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "招待リンクをコピー" }),
    ).toHaveTextContent("リンクをコピー");
    expect(screen.getByTestId("board-view-invite").innerHTML).not.toContain(
      "https://idea-flow.example/invite/ZZ99XX",
    );
    expect(
      screen.getByRole("button", { name: / 招待コードをコピー$/ }),
    ).toHaveTextContent("ZZ99XX");
  });

  it("付箋を配置する", () => {
    setup({ notes: buildNotes(3) });

    expect(screen.getAllByTestId("note-card")).toHaveLength(3);
  });

  it("現在のズーム倍率を表示し、表示操作をそれぞれの処理へ渡す", () => {
    const interactions = buildInteractions(buildNotes(3), []);
    interactions.camera = { x: 40, y: -20, zoom: 1.25 };
    setup({ interactions });

    const reset = screen.getByRole("button", {
      name: /^\d+% ズームを100%に戻す$/,
    });
    expect(reset).toHaveTextContent("125%");
    fireEvent.click(screen.getByRole("button", { name: "キャンバスを拡大" }));
    expect(interactions.onZoomIn).toHaveBeenCalledOnce();
    expect(interactions.onZoomOut).not.toHaveBeenCalled();
    expect(interactions.onResetZoom).not.toHaveBeenCalled();
    expect(interactions.onFitToNotes).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "キャンバスを縮小" }));
    expect(interactions.onZoomOut).toHaveBeenCalledOnce();
    expect(interactions.onResetZoom).not.toHaveBeenCalled();
    expect(interactions.onFitToNotes).not.toHaveBeenCalled();
    fireEvent.click(reset);
    expect(interactions.onResetZoom).toHaveBeenCalledOnce();
    expect(interactions.onFitToNotes).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "付箋全体を表示" }));
    expect(interactions.onZoomIn).toHaveBeenCalledOnce();
    expect(interactions.onZoomOut).toHaveBeenCalledOnce();
    expect(interactions.onResetZoom).toHaveBeenCalledOnce();
    expect(interactions.onFitToNotes).toHaveBeenCalledOnce();
  });

  it("ヒントやマイ付箋で付箋を収める場所が無くても「付箋全体を表示」は効き、パネルを無視して収め直す（通知は出さない）", () => {
    const interactions = buildInteractions(buildNotes(3), []);
    interactions.onFitToNotes = vi
      .fn()
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const notify = vi.spyOn(toast, "error");
    setup({ interactions });

    fireEvent.click(screen.getByRole("button", { name: "付箋全体を表示" }));

    expect(interactions.onFitToNotes).toHaveBeenCalledTimes(2);
    expect(interactions.onFitToNotes).toHaveBeenLastCalledWith(
      { top: 0, right: 0, bottom: 0, left: 0 },
      { smooth: true },
    );
    expect(notify).not.toHaveBeenCalled();
    notify.mockRestore();
  });

  it("マイ付箋の入力欄から本文付きでonAddPrivateNoteを呼ぶ", () => {
    const onAddPrivateNote = vi.fn();
    setup({ phase: buildPhaseStep(1), onAddPrivateNote });

    submitPrivateNote("入力した本文");

    expect(onAddPrivateNote).toHaveBeenCalledExactlyOnceWith("入力した本文");
  });

  it("時間切れ後も投票を完了できる", () => {
    setup({
      phase: buildPhaseStep(4),
      timer: { status: "ended", durationMs: 60_000, extensionUsed: true },
      notes: buildNotes(1),
    });
    const palette = screen.getByRole("region", { name: "投票パレット" });
    expect(
      within(palette)
        .getAllByRole("button")
        .some((button) => !button.hasAttribute("disabled")),
    ).toBe(true);
  });

  it.each(["idle", "paused"] as const)(
    "タイマーが%sのときは接続待ちを表示せず投票操作を無効にする",
    (status) => {
      setup({
        phase: buildPhaseStep(4),
        timer:
          status === "idle"
            ? { status }
            : { status, remainingMs: 30_000, durationMs: 60_000 },
      });

      const palette = screen.getByRole("region", { name: "投票パレット" });
      expect(within(palette).queryByText(/再接続/)).not.toBeInTheDocument();
      expect(within(palette).queryByText("接続待ち")).not.toBeInTheDocument();
      for (const button of within(palette).getAllByRole("button")) {
        expect(button).toBeDisabled();
      }
    },
  );

  it("投票シールのドラッグ中にタイマーが未開始に戻ると、ドラッグを解除して投票しない", () => {
    const onNoteVote = vi.fn();
    const { props, rerender } = setup({
      phase: buildPhaseStep(4),
      timer: {
        status: "running",
        endsAt: Date.now() + 60_000,
        durationMs: 60_000,
      },
      notes: buildNotes(1),
      onNoteVote,
    });

    const note = screen.getByTestId("note-card");
    vi.spyOn(note, "getBoundingClientRect").mockReturnValue({
      x: 100,
      y: 100,
      top: 100,
      right: 300,
      bottom: 250,
      left: 100,
      width: 200,
      height: 150,
      toJSON: () => ({}),
    });

    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: vi.fn(() => note),
    });

    const paletteSticker = screen.getByRole("button", {
      name: "客観 いいねシール 残り3票",
    });

    const releasePointerCapture = vi.fn();

    Object.defineProperty(paletteSticker, "setPointerCapture", {
      configurable: true,
      value: vi.fn(),
    });
    Object.defineProperty(paletteSticker, "hasPointerCapture", {
      configurable: true,
      value: vi.fn(() => true),
    });
    Object.defineProperty(paletteSticker, "releasePointerCapture", {
      configurable: true,
      value: releasePointerCapture,
    });

    const root = screen.getByTestId("room-board-view-root");

    // シールを持ち上げ、ドラッグする。
    fireEvent.pointerDown(paletteSticker, {
      pointerId: 91,
      clientX: 320,
      clientY: 24,
    });

    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 91,
      clientX: 280,
      clientY: 80,
    });

    // 工程変更等でタイマーが未開始に戻る。
    rerender(<TestBoardView {...props} timer={{ status: "idle" }} />);

    expect(releasePointerCapture).toHaveBeenCalledWith(91);

    // その後にポインターを付箋上で解放しても、投票を確定しない。
    fireEvent.pointerUp(root, {
      pointerId: 91,
      clientX: 150,
      clientY: 175,
    });

    expect(onNoteVote).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", {
        name: "客観 いいねシール 残り3票",
      }),
    ).toBeDisabled();
  });

  it.each([
    ["パレット", "ステップの移動"],
    ["パレット", "切断"],
    ["配置済み", "ステップの移動"],
    ["配置済み", "切断"],
  ])(
    "%sシールを引いている途中に%sがあると、指から手放し、離しても票を動かさない",
    (source, change) => {
      const { props, rerender } = setup({
        phase: buildPhaseStep(4),
        notes: [
          buildNote({
            dotVoteStickers: [
              { id: "placed", kind: "objective", x: 0.2, y: 0.3 },
            ],
            dotVotes: {
              subjective: { ownCount: 0, votedByMe: false },
              objective: { ownCount: 1, votedByMe: true },
            },
          }),
        ],
      });
      const owner = screen.getByRole("button", {
        name:
          source === "パレット"
            ? "客観 いいねシール 残り2票"
            : "「いいね」シール 1票を取り消す",
      });
      const release = vi.fn();
      Object.assign(owner, {
        setPointerCapture: vi.fn(),
        hasPointerCapture: () => true,
        releasePointerCapture: release,
      });
      const at = {
        pointerId: 7,
        button: 0,
        buttons: 1,
        clientX: 10,
        clientY: 10,
      };
      fireEvent.pointerDown(owner, at);
      fireEvent.pointerMove(owner, { ...at, clientX: 90 });
      rerender(
        <TestBoardView
          {...props}
          {...(change === "切断"
            ? { connectionStatus: "reconnecting" }
            : { phase: buildPhaseStep(5) })}
        />,
      );
      expect(release).toHaveBeenCalledWith(7);
      fireEvent.pointerUp(screen.getByTestId("room-board-view-root"), {
        ...at,
        buttons: 0,
        clientX: 90,
      });
      expect(props.onNoteVote).not.toHaveBeenCalled();
      expect(props.onNoteVoteStickerMove).not.toHaveBeenCalled();
      expect(props.onNoteVoteStickerRemove).not.toHaveBeenCalled();
    },
  );

  it("手のひらツールでは、貼ったシールは引けないが、置き場からは引ける", () => {
    setup({
      phase: buildPhaseStep(4),
      notes: [
        buildNote({
          dotVoteStickers: [
            { id: "placed", kind: "objective", x: 0.2, y: 0.3 },
          ],
          dotVotes: {
            subjective: { ownCount: 0, votedByMe: false },
            objective: { ownCount: 1, votedByMe: true },
          },
        }),
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: "手のひらツール" }));
    const startsDrag = (name: string) => {
      const capture = vi.fn();
      const owner = screen.getByRole("button", { name });
      Object.assign(owner, { setPointerCapture: capture });
      fireEvent.pointerDown(owner, { pointerId: 7, button: 0, buttons: 1 });
      fireEvent.pointerUp(owner, { pointerId: 7, button: 0, buttons: 0 });
      return capture.mock.calls.length > 0;
    };
    expect(startsDrag("「いいね」シール 1票を取り消す")).toBe(false);
    expect(startsDrag("客観 いいねシール 残り2票")).toBe(true);
  });

  it("シール選択中にタイマーが停止したら、クリックしても投票しない", () => {
    const onNoteVote = vi.fn();
    const { props, rerender } = setup({
      phase: buildPhaseStep(4),
      timer: {
        status: "running",
        endsAt: Date.now() + 60_000,
        durationMs: 60_000,
      },
      notes: buildNotes(1),
      onNoteVote,
    });

    const note = screen.getByTestId("note-card");
    vi.spyOn(note, "getBoundingClientRect").mockReturnValue({
      x: 100,
      y: 100,
      top: 100,
      right: 300,
      bottom: 250,
      left: 100,
      width: 200,
      height: 150,
      toJSON: () => ({}),
    });

    const paletteSticker = screen.getByRole("button", {
      name: "客観 いいねシール 残り3票",
    });

    fireEvent.click(paletteSticker, {
      clientX: 320,
      clientY: 24,
    });

    expect(paletteSticker).toHaveAttribute("aria-pressed", "true");

    rerender(
      <TestBoardView
        {...props}
        timer={{ status: "paused", remainingMs: 30_000, durationMs: 60_000 }}
      />,
    );

    // タイマー停止後に付箋をクリックしても票を送らない。
    const noteSurface = within(note).getByRole("button", { name: /付箋/ });

    fireEvent.click(noteSurface, {
      clientX: 150,
      clientY: 175,
    });

    expect(onNoteVote).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", {
        name: "客観 いいねシール 残り3票",
      }),
    ).toBeDisabled();
  });

  it("投票パレットに残り投票可能数を表示する", () => {
    setup({
      phase: buildPhaseStep(4),
      notes: buildNotes(2).map((note, index) => ({
        ...note,
        dotVotes: {
          subjective: {
            count: index === 0 ? 1 : 0,
            votedByMe: index === 0,
            ownCount: index === 0 ? 1 : 0,
          },
          objective: { count: index + 1, votedByMe: true, ownCount: 1 },
        },
      })),
    });

    expect(
      screen.getByRole("button", { name: "主観 イチオシ！シール 残り0票" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "客観 いいねシール 残り1票" }),
    ).toBeInTheDocument();
  });

  it("投票パレットで投票対象を確認でき、投票基準はパレットに出さない", () => {
    setup({
      phase: buildPhaseStep(4),

      help: {
        kind: null,
        isOpen: true,
        tab: "write",
        onOpenChange: vi.fn(),
        onTabChange: vi.fn(),
      },
    });

    const palette = screen.getByRole("region", { name: "投票パレット" });
    expect(palette).toHaveAccessibleDescription(
      /投票対象は現在のフェーズの個々の付箋です。/,
    );
    expect(
      within(palette).queryByText(/激しく共感する、取り組みたい/),
    ).toBeNull();
    expect(
      within(palette).queryByText(/自分以外の人にも価値がありそう/),
    ).toBeNull();
  });

  it("パレットのシールを付箋へドロップすると、付箋内の相対座標で投票を送る", () => {
    const onNoteVote = vi.fn();
    setup({
      phase: buildPhaseStep(4),
      notes: buildNotes(1),
      onNoteVote,
    });
    const note = screen.getByTestId("note-card");
    vi.spyOn(note, "getBoundingClientRect").mockReturnValue({
      x: 100,
      y: 100,
      top: 100,
      right: 300,
      bottom: 250,
      left: 100,
      width: 200,
      height: 150,
      toJSON: () => ({}),
    });
    const elementFromPoint = vi.fn(() => note);
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: elementFromPoint,
    });

    fireEvent.pointerDown(
      screen.getByRole("button", { name: "客観 いいねシール 残り3票" }),
      { pointerId: 9, clientX: 320, clientY: 24 },
    );
    fireEvent.pointerMove(screen.getByTestId("room-board-view-root"), {
      buttons: 1,
      pointerId: 9,
      clientX: 280,
      clientY: 80,
    });
    fireEvent.pointerUp(screen.getByTestId("room-board-view-root"), {
      pointerId: 9,
      clientX: 150,
      clientY: 175,
    });

    expect(onNoteVote).toHaveBeenCalledWith("note-1", "objective", 0.25, 0.5);
  });

  it("候補外へのドロップは貼らずにシールを戻し、票を消費しない（通知は出さない）", () => {
    const notify = vi.spyOn(toast, "error");
    const onNoteVote = vi.fn();
    setup({
      phase: buildPhaseStep(4),
      notes: [buildNote({ id: "note-1", excluded: true })],
      onNoteVote,
    });
    const note = screen.getByTestId("note-card");
    vi.spyOn(note, "getBoundingClientRect").mockReturnValue({
      x: 100,
      y: 100,
      top: 100,
      right: 300,
      bottom: 250,
      left: 100,
      width: 200,
      height: 150,
      toJSON: () => ({}),
    });
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: vi.fn(() => note),
    });

    fireEvent.pointerDown(
      screen.getByRole("button", { name: "客観 いいねシール 残り3票" }),
      { pointerId: 9, clientX: 320, clientY: 24 },
    );
    fireEvent.pointerMove(screen.getByTestId("room-board-view-root"), {
      buttons: 1,
      pointerId: 9,
      clientX: 280,
      clientY: 80,
    });
    fireEvent.pointerUp(screen.getByTestId("room-board-view-root"), {
      pointerId: 9,
      clientX: 150,
      clientY: 175,
    });

    expect(onNoteVote).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "客観 いいねシール 残り3票" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "主観 イチオシ！シール 残り1票" }),
    ).toBeEnabled();
    notify.mockRestore();
  });

  it("キーボードで選んだシールは、マウスが動くまで画面の左上の角に出さない", () => {
    setup({ phase: buildPhaseStep(4), notes: buildNotes(1) });
    const paletteSticker = screen.getByRole("button", {
      name: "客観 いいねシール 残り3票",
    });

    // Enter / Space による native activation は detail=0 で、座標は (0, 0) になる。
    fireEvent.click(paletteSticker, { detail: 0, clientX: 0, clientY: 0 });

    expect(paletteSticker).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByTestId("vote-stamp-cursor")).toBeNull();

    fireEvent.pointerMove(screen.getByTestId("room-board-view-root"), {
      pointerType: "mouse",
      clientX: 150,
      clientY: 175,
    });
    expect(screen.getByTestId("vote-stamp-cursor")).toHaveStyle({
      left: "150px",
      top: "175px",
    });
  });

  it("キーボードで付箋に貼った後も、シールを画面の左上の角に出さない", () => {
    const onNoteVote = vi.fn();
    setup({ phase: buildPhaseStep(4), notes: buildNotes(1), onNoteVote });
    const note = screen.getByTestId("note-card");
    note.getBoundingClientRect = () => new DOMRect(100, 100, 200, 150);
    fireEvent.click(
      screen.getByRole("button", { name: "客観 いいねシール 残り3票" }),
      { detail: 0, clientX: 0, clientY: 0 },
    );

    fireEvent.click(within(note).getByRole("button", { name: /付箋/ }), {
      detail: 0,
      clientX: 0,
      clientY: 0,
    });

    expect(onNoteVote).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("vote-stamp-cursor")).toBeNull();
  });

  it("マウスで選んだシールは、押した位置にすぐ出す", () => {
    setup({ phase: buildPhaseStep(4), notes: buildNotes(1) });

    fireEvent.click(
      screen.getByRole("button", { name: "客観 いいねシール 残り3票" }),
      { detail: 1, clientX: 320, clientY: 24 },
    );

    expect(screen.getByTestId("vote-stamp-cursor")).toHaveStyle({
      left: "320px",
      top: "24px",
    });
  });

  it("パレットで選択したシールをマウスへ追従させ、付箋へ連続で貼る", () => {
    const onNoteVote = vi.fn();
    setup({
      phase: buildPhaseStep(4),
      notes: buildNotes(1),
      onNoteVote,
    });
    const note = screen.getByTestId("note-card");
    vi.spyOn(note, "getBoundingClientRect").mockReturnValue({
      x: 100,
      y: 100,
      top: 100,
      right: 300,
      bottom: 250,
      left: 100,
      width: 200,
      height: 150,
      toJSON: () => ({}),
    });

    const paletteSticker = screen.getByRole("button", {
      name: "客観 いいねシール 残り3票",
    });
    fireEvent.click(paletteSticker, { clientX: 320, clientY: 24 });

    expect(paletteSticker).toHaveAttribute("aria-pressed", "true");

    const root = screen.getByTestId("room-board-view-root");
    fireEvent.pointerMove(root, {
      pointerType: "mouse",
      clientX: 150,
      clientY: 175,
    });

    const cursorSticker = screen.getByTestId("vote-stamp-cursor");
    expect(
      within(cursorSticker).getByTestId("dot-vote-sticker-image-objective"),
    ).toBeInTheDocument();
    expect(cursorSticker).toHaveStyle({
      left: "150px",
      top: "175px",
    });

    const surface = within(note).getByRole("button", { name: /付箋/ });
    fireEvent.click(surface, { clientX: 150, clientY: 175 });
    fireEvent.click(surface, { clientX: 250, clientY: 130 });

    expect(onNoteVote).toHaveBeenNthCalledWith(
      1,
      "note-1",
      "objective",
      0.25,
      0.5,
    );
    expect(onNoteVote).toHaveBeenNthCalledWith(
      2,
      "note-1",
      "objective",
      0.75,
      0.2,
    );
    expect(paletteSticker).toHaveAttribute("aria-pressed", "true");
  });

  it.each([buildPhaseStep(4), buildPhaseStep(3, 2), buildPhaseStep(4, 3)])(
    "投票ステップ %j で候補外へのクリックは貼らず、残票とシール選択を保つ（通知は出さない）",
    (phase) => {
      const objectiveName =
        phase.kind === "step" && phase.phase === 3
          ? "客観 需要ありそうシール 残り3票"
          : "客観 いいねシール 残り3票";
      const notify = vi.spyOn(toast, "error");
      const onNoteVote = vi.fn();
      setup({
        phase,
        notes: [buildNote({ id: "note-1", excluded: true })],
        onNoteVote,
      });
      vi.spyOn(
        screen.getByTestId("note-card"),
        "getBoundingClientRect",
      ).mockReturnValue({
        x: 100,
        y: 100,
        top: 100,
        right: 300,
        bottom: 250,
        left: 100,
        width: 200,
        height: 150,
        toJSON: () => ({}),
      });

      fireEvent.click(screen.getByRole("button", { name: objectiveName }), {
        clientX: 320,
        clientY: 24,
      });
      fireEvent.click(screen.getByRole("button", { name: "除外済みの付箋" }), {
        clientX: 150,
        clientY: 175,
      });

      expect(onNoteVote).not.toHaveBeenCalled();
      expect(notify).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: objectiveName })).toBeEnabled();
      expect(
        screen.getByRole("button", { name: "主観 イチオシ！シール 残り1票" }),
      ).toBeEnabled();
      expect(
        screen.getByRole("button", { name: objectiveName }),
      ).toHaveAttribute("aria-pressed", "true");
      notify.mockRestore();
    },
  );

  it("選択中のシールは同じボタンの再クリックまたはEscapeで解除する", () => {
    setup({ phase: buildPhaseStep(4), notes: buildNotes(1) });
    const paletteSticker = screen.getByRole("button", {
      name: "主観 イチオシ！シール 残り1票",
    });

    fireEvent.click(paletteSticker, { clientX: 280, clientY: 24 });
    expect(paletteSticker).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(paletteSticker, { clientX: 280, clientY: 24 });
    expect(paletteSticker).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(paletteSticker, { clientX: 280, clientY: 24 });
    fireEvent.keyDown(screen.getByTestId("board-scroller"), { key: "Escape" });
    expect(paletteSticker).toHaveAttribute("aria-pressed", "false");
  });

  it("シールのドラッグがキャンセルされたときは投票しない", () => {
    const onNoteVote = vi.fn();
    setup({
      phase: buildPhaseStep(4),
      notes: buildNotes(1),
      onNoteVote,
    });

    fireEvent.pointerDown(
      screen.getByRole("button", { name: "客観 いいねシール 残り3票" }),
      { pointerId: 9, clientX: 320, clientY: 24 },
    );
    fireEvent.pointerMove(screen.getByTestId("room-board-view-root"), {
      buttons: 1,
      pointerId: 9,
      clientX: 150,
      clientY: 175,
    });
    fireEvent.pointerCancel(screen.getByTestId("room-board-view-root"), {
      pointerId: 9,
      clientX: 150,
      clientY: 175,
    });

    expect(onNoteVote).not.toHaveBeenCalled();
  });

  it("投票中は付箋上のシールを別の付箋へドラッグして移動する", () => {
    const onNoteVoteStickerMove = vi.fn();
    const stickerId = "33333333-3333-4333-8333-333333333333";
    const notes = [
      buildNotes(1)[0],
      {
        ...buildNotes(1)[0],
        id: "note-2",
        content: "移動先",
        x: 400,
      },
    ].map((note, index) =>
      index === 0
        ? {
            ...note,
            dotVotes: {
              subjective: { count: 0, votedByMe: false, ownCount: 0 },
              objective: { count: 1, votedByMe: true, ownCount: 1 },
            },
            dotVoteStickers: [
              { id: stickerId, kind: "objective" as const, x: 0.2, y: 0.3 },
            ],
          }
        : note,
    );
    setup({
      phase: buildPhaseStep(4),
      notes,
      onNoteVoteStickerMove,
    });

    const [, target] = screen.getAllByTestId("note-card");
    if (!target) throw new Error("移動先の付箋が見つかりません");
    vi.spyOn(target, "getBoundingClientRect").mockReturnValue({
      x: 400,
      y: 100,
      top: 100,
      right: 600,
      bottom: 250,
      left: 400,
      width: 200,
      height: 150,
      toJSON: () => ({}),
    });
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => target,
    });

    const root = screen.getByTestId("room-board-view-root");
    fireEvent.pointerDown(
      screen.getByRole("button", {
        name: "「いいね」シール 1票を取り消す",
      }),
      { pointerId: 12, clientX: 140, clientY: 145 },
    );
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 12,
      clientX: 450,
      clientY: 175,
    });
    fireEvent.pointerUp(root, {
      pointerId: 12,
      clientX: 450,
      clientY: 175,
    });

    expect(onNoteVoteStickerMove).toHaveBeenCalledWith(
      stickerId,
      "note-2",
      0.25,
      0.5,
    );
  });

  it("貼ったシールを候補外へ移動しても元の票を維持する（通知は出さない）", () => {
    const notify = vi.spyOn(toast, "error");
    const onNoteVoteStickerMove = vi.fn();
    const stickerId = "33333333-3333-4333-8333-333333333333";
    const notes = [
      buildNotes(1)[0],
      {
        ...buildNotes(1)[0],
        id: "note-2",
        content: "移動先",
        excluded: true,
        x: 400,
      },
    ].map((note, index) =>
      index === 0
        ? {
            ...note,
            dotVotes: {
              subjective: { count: 0, votedByMe: false, ownCount: 0 },
              objective: { count: 1, votedByMe: true, ownCount: 1 },
            },
            dotVoteStickers: [
              { id: stickerId, kind: "objective" as const, x: 0.2, y: 0.3 },
            ],
          }
        : note,
    );
    setup({
      phase: buildPhaseStep(4),
      notes,
      onNoteVoteStickerMove,
    });

    const target = screen
      .getAllByTestId("note-card")
      .find((note) => note.dataset.noteId === "note-2");
    if (!target) throw new Error("移動先の付箋が見つかりません");
    vi.spyOn(target, "getBoundingClientRect").mockReturnValue({
      x: 400,
      y: 100,
      top: 100,
      right: 600,
      bottom: 250,
      left: 400,
      width: 200,
      height: 150,
      toJSON: () => ({}),
    });
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => target,
    });

    const root = screen.getByTestId("room-board-view-root");
    fireEvent.pointerDown(
      screen.getByRole("button", {
        name: "「いいね」シール 1票を取り消す",
      }),
      { pointerId: 12, clientX: 140, clientY: 145 },
    );
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 12,
      clientX: 450,
      clientY: 175,
    });
    fireEvent.pointerUp(root, {
      pointerId: 12,
      clientX: 450,
      clientY: 175,
    });

    expect(onNoteVoteStickerMove).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "客観 いいねシール 残り2票" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", {
        name: "「いいね」シール 1票を取り消す",
      }),
    ).toBeInTheDocument();
    expect(notify).not.toHaveBeenCalled();
    notify.mockRestore();
  });

  it("自分のシールを投票パレットへ戻すと、そのシールIDで削除を1回要求する", () => {
    const onNoteVoteStickerRemove = vi.fn();
    const stickerId = "33333333-3333-4333-8333-333333333333";
    const notes = [
      {
        ...buildNotes(1)[0],
        dotVotes: {
          subjective: { count: 0, votedByMe: false, ownCount: 0 },
          objective: { count: 1, votedByMe: true, ownCount: 1 },
        },
        dotVoteStickers: [
          { id: stickerId, kind: "objective" as const, x: 0.2, y: 0.3 },
        ],
      },
    ];
    setup({
      phase: buildPhaseStep(4),
      notes,
      onNoteVoteStickerRemove,
    });

    const sticker = screen.getByRole("button", {
      name: "「いいね」シール 1票を取り消す",
    });
    const palette = screen.getByRole("region", { name: "投票パレット" });
    const root = screen.getByTestId("room-board-view-root");
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => palette,
    });

    fireEvent.pointerDown(sticker, {
      pointerId: 13,
      clientX: 140,
      clientY: 145,
    });
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 13,
      clientX: 320,
      clientY: 700,
    });

    expect(palette).toHaveAttribute("data-return-drop-target", "true");

    fireEvent.pointerUp(root, {
      pointerId: 13,
      clientX: 320,
      clientY: 700,
    });

    expect(onNoteVoteStickerRemove).toHaveBeenCalledTimes(1);
    expect(onNoteVoteStickerRemove).toHaveBeenCalledWith(stickerId);
  });

  it("投票シールをパレット以外の無効位置へドロップしても何もしない", () => {
    const onNoteVoteStickerRemove = vi.fn();
    const onNoteVoteStickerMove = vi.fn();
    const stickerId = "33333333-3333-4333-8333-333333333333";
    const notes = [
      {
        ...buildNotes(1)[0],
        dotVotes: {
          subjective: { count: 0, votedByMe: false, ownCount: 0 },
          objective: { count: 1, votedByMe: true, ownCount: 1 },
        },
        dotVoteStickers: [
          { id: stickerId, kind: "objective" as const, x: 0.2, y: 0.3 },
        ],
      },
    ];
    setup({
      phase: buildPhaseStep(4),
      notes,
      onNoteVoteStickerRemove,
      onNoteVoteStickerMove,
    });

    const sticker = screen.getByRole("button", {
      name: "「いいね」シール 1票を取り消す",
    });
    const root = screen.getByTestId("room-board-view-root");
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => root,
    });

    fireEvent.pointerDown(sticker, {
      pointerId: 14,
      clientX: 140,
      clientY: 145,
    });
    fireEvent.pointerMove(root, {
      buttons: 1,
      pointerId: 14,
      clientX: 320,
      clientY: 700,
    });
    fireEvent.pointerUp(root, {
      pointerId: 14,
      clientX: 320,
      clientY: 700,
    });

    expect(onNoteVoteStickerRemove).not.toHaveBeenCalled();
    expect(onNoteVoteStickerMove).not.toHaveBeenCalled();
  });

  it("Step 1-4 のホストは Step 1-5 へ進める", () => {
    setup({
      phase: buildPhaseStep(4),
      completedVoterIds: [ME, "22222222-2222-4222-8222-222222222222"],
      timer: { status: "ended", durationMs: 300_000 },
    });

    expect(
      screen.getByRole("button", { name: "次のステップへ" }),
    ).not.toBeDisabled();
  });

  it("パレットをクリックしても投票せず、ドロップ操作を待つ", () => {
    const onNoteVote = vi.fn();

    setup({
      phase: buildPhaseStep(4),
      onNoteVote,
    });

    fireEvent.click(
      screen.getByRole("button", { name: "主観 イチオシ！シール 残り1票" }),
    );

    expect(onNoteVote).not.toHaveBeenCalled();
  });

  describe("接続状態の表示", () => {
    it("接続確立中は接続中の表示を出す（loading）", () => {
      setup({ connectionStatus: "connecting" });

      expect(screen.getByTestId("board-connection-status")).toHaveTextContent(
        "接続中",
      );
    });

    it("切断中は再接続中の表示を出す（error）", () => {
      setup({ connectionStatus: "closed" });

      expect(screen.getByTestId("board-connection-status")).toHaveTextContent(
        "再接続",
      );
    });

    it("接続済みならインジケータを出さない（success）", () => {
      setup({ connectionStatus: "open" });

      expect(
        screen.queryByTestId("board-connection-status"),
      ).not.toBeInTheDocument();
    });
  });

  describe("未接続時の操作無効化", () => {
    // WebSocket が connecting / closed の間に編集させると、room-client が
    // 送信を黙って破棄するため「入力したのに再接続後のsnapshotで消える」
    // ことになる。未接続中はボタン・付箋の操作自体を無効化する。
    it.each(["connecting", "closed"] as const)(
      "%sの間も入力欄を残して書けるが、付箋にはしない",
      (connectionStatus) => {
        const onAddPrivateNote = vi.fn(() => null);
        setup({ phase: buildPhaseStep(1), connectionStatus, onAddPrivateNote });

        const composer = submitPrivateNote("切れている間の文");
        expect(composer).toBeEnabled();
        expect(composer).toHaveValue("切れている間の文");
        expect(onAddPrivateNote).not.toHaveBeenCalled();
      },
    );

    it("openの間は本文入力欄を利用できる", () => {
      setup({ phase: buildPhaseStep(1), connectionStatus: "open" });

      expect(getPrivateNoteComposer()).toBeEnabled();
    });

    it("closedの間は付箋をクリックしても選択されない", () => {
      setup({ connectionStatus: "closed" });

      const [first] = screen.getAllByTestId("note-card");
      clickNote(first);

      expect(first).not.toHaveAttribute("data-selected");
    });
  });

  describe("付箋の選択", () => {
    it("移動可能フェーズでは選択した付箋を永続的に最前面へ移すよう通知する", () => {
      const onNoteBringToFront = vi.fn();
      setup({
        phase: buildPhaseStep(2),
        onNoteBringToFront,
      });

      const [first] = screen.getAllByTestId("note-card");
      clickNote(first);

      expect(first).toHaveAttribute("data-selected", "true");
      expect(onNoteBringToFront).toHaveBeenCalledWith("note-1");
    });

    it("移動不可フェーズでも選択できるが、最前面への移動は通知しない", () => {
      const onNoteBringToFront = vi.fn();
      setup({
        phase: buildPhaseStep(4),
        notes: [buildNote({ id: "note-1", stackOrder: 1 })],
        onNoteBringToFront,
      });

      const [first] = screen.getAllByTestId("note-card");
      clickNote(first);

      expect(first).toHaveAttribute("data-selected", "true");
      expect(first.parentElement).toHaveStyle({ zIndex: "1" });
      expect(onNoteBringToFront).not.toHaveBeenCalled();
    });

    it("移動可能フェーズでも個人付箋の選択では最前面への移動を通知しない", () => {
      const onNoteBringToFront = vi.fn();
      const privateNote = buildNote({
        id: "private-note",
        visibility: "private",
        content: "個人付箋",
      });
      setup({
        phase: buildPhaseStep(2),
        notes: [],
        interactions: buildInteractions([], [privateNote]),
        onNoteBringToFront,
      });
      const card = within(
        screen.getByTestId("private-notes-toolbar"),
      ).getByTestId("note-card");
      clickNote(card);

      expect(card).toHaveAttribute("data-selected", "true");
      expect(onNoteBringToFront).not.toHaveBeenCalled();
    });

    it("付箋の選択・背景での解除を表示とカメラに伝える", () => {
      const interactions = buildInteractions(buildNotes(3), []);
      const onSelectionChange = vi.fn();
      setup({ interactions: { ...interactions, onSelectionChange } });

      const [first] = screen.getAllByTestId("note-card");
      clickNote(first);
      expect(first).toHaveAttribute("data-selected", "true");
      expect(onSelectionChange).toHaveBeenLastCalledWith([
        interactions.notes[0].id,
      ]);

      fireEvent.pointerDown(screen.getByTestId("board-canvas"), {
        pointerId: 1,
        button: 0,
        pointerType: "mouse",
        isPrimary: true,
        clientX: 20,
        clientY: 20,
      });
      fireEvent.pointerUp(screen.getByTestId("board-canvas"), {
        pointerId: 1,
        clientX: 20,
        clientY: 20,
      });
      expect(first).not.toHaveAttribute("data-selected");
      expect(onSelectionChange).toHaveBeenLastCalledWith([]);
    });

    it("別の付箋をクリックすると選択が移る（同時に選択されるのは1枚だけ）", () => {
      setup();

      const [first, second] = screen.getAllByTestId("note-card");
      clickNote(first);
      clickNote(second);

      expect(first).not.toHaveAttribute("data-selected");
      expect(second).toHaveAttribute("data-selected", "true");
    });

    it("選択済みの付箋をもう一度クリックすると編集モードに入る", () => {
      setup({
        phase: buildPhaseStep(2),
        notes: [buildNote({ authorId: ME })],
      });

      const [first] = screen.getAllByTestId("note-card");
      clickNote(first);
      clickNote(first);

      expect(within(first).getByRole("textbox")).toHaveFocus();
    });

    it("付箋を1回クリックして選択後に文字を打つと、その文字から編集を開始する", () => {
      setup({
        phase: buildPhaseStep(2),
        notes: [buildNote({ content: "既存の本文", authorId: ME })],
      });

      const [first] = screen.getAllByTestId("note-card");
      clickNote(first);
      const textarea = within(first).getByRole("textbox");
      expect(textarea).toHaveFocus();
      // 選んだ付箋の欄に打った字は、そのまま本文に続いて入る。
      fireEvent.keyDown(textarea, { key: "a" });
      fireEvent.change(textarea, { target: { value: "既存の本文a" } });

      expect(first).toHaveAttribute("data-editing");
      expect(textarea).toHaveValue("既存の本文a");
    });

    it("選択中の付箋でBackspaceを押すと個人中の共有済み付箋は削除しない", () => {
      const onNoteDelete = vi.fn();
      setup({ phase: buildPhaseStep(2), onNoteDelete });

      const [first] = screen.getAllByTestId("note-card");
      clickNote(first);
      fireEvent.keyDown(getNoteSurface(first), { key: "Backspace" });

      expect(onNoteDelete).not.toHaveBeenCalledWith("note-1");
    });
  });

  describe("付箋のグループ化表示", () => {
    it("近くに置かれた複数の付箋がある場合、グループ枠が描画されること", () => {
      const note1 = buildNote({ id: "note-1", x: 100, y: 100 });
      const note2 = buildNote({ id: "note-2", x: 350, y: 100 }); // 隙間 50px (閾値 60px 以下)
      setup({
        notes: [note1, note2],
        phase: buildPhaseStep(3),
      });

      expect(screen.getByTestId("note-group-card")).toBeInTheDocument();
      expect(screen.getByText("グループ A")).toBeInTheDocument();
    });

    it("離れた位置に置かれた複数の付箋がある場合、グループ枠は描画されないこと", () => {
      const note1 = buildNote({ id: "note-1", x: 100, y: 100 });
      const note2 = buildNote({ id: "note-2", x: 361, y: 100 }); // 隙間 61px (閾値 60px 超)
      setup({
        notes: [note1, note2],
        phase: buildPhaseStep(3),
      });

      expect(screen.queryByTestId("note-group-card")).not.toBeInTheDocument();
    });

    it("グループ内の付箋に名前が紐づいている場合、その名前でグループが表示されること", () => {
      const note1 = buildNote({ id: "note-1", x: 100, y: 100 });
      const note2 = buildNote({ id: "note-2", x: 350, y: 100 });
      setup({
        notes: [note1, note2],
        phase: buildPhaseStep(3),
        groups: [
          {
            id: "g1",
            name: "カスタム課題グループ",
            noteIds: ["note-1", "note-2"],
          },
        ],
      });

      expect(screen.getByText("カスタム課題グループ")).toBeInTheDocument();
    });

    it("無名の仮グループに名前を入力して確定すると onGroupCreate が呼ばれること", () => {
      const onGroupCreate = vi.fn();
      const note1 = buildNote({ id: "note-1", x: 100, y: 100 });
      const note2 = buildNote({ id: "note-2", x: 350, y: 100 });
      setup({
        notes: [note1, note2],
        phase: buildPhaseStep(3),
        onGroupCreate,
      });

      // ラベルをクリックして編集モードにする
      const label = screen.getByText("グループ A");
      fireEvent.click(label);

      // input要素が表示されることを確認
      const input = screen.getByTestId("group-name-input");
      expect(input).toBeInTheDocument();

      // 値を入力してEnterキーを押下
      fireEvent.change(input, { target: { value: "新規グループ名" } });
      fireEvent.keyDown(input, { key: "Enter" });

      // onGroupCreate コールバックが呼ばれ、名前と noteIds が渡されること
      expect(onGroupCreate).toHaveBeenCalledWith("新規グループ名", [
        "note-1",
        "note-2",
      ]);
    });

    it("既存グループの名前を編集して確定すると onGroupUpdateName が呼ばれること", () => {
      const onGroupUpdateName = vi.fn();
      const note1 = buildNote({ id: "note-1", x: 100, y: 100 });
      const note2 = buildNote({ id: "note-2", x: 350, y: 100 });
      setup({
        notes: [note1, note2],
        phase: buildPhaseStep(3),
        groups: [
          { id: "g1", name: "元々の名前", noteIds: ["note-1", "note-2"] },
        ],
        onGroupUpdateName,
      });

      const label = screen.getByText("元々の名前");
      fireEvent.click(label);

      const input = screen.getByTestId("group-name-input");
      fireEvent.change(input, { target: { value: "新しい名前" } });
      fireEvent.keyDown(input, { key: "Enter" });

      expect(onGroupUpdateName).toHaveBeenCalledWith("g1", "新しい名前");
    });
  });

  describe("決定のステップの進行", () => {
    it.each([
      [1, 5],
      [2, 4],
      [3, 5],
    ] as const)(
      "%i-%iでは参加者に完了の印を出さず、採用の確定・取消に応じて進行を切り替える",
      (phase, step) => {
        const members = buildMembers(3, ME);
        const { props, rerender } = setup({
          phase: buildPhaseStep(step, phase),
          timer: {
            status: "running",
            durationMs: 300_000,
            endsAt: Date.now() + 300_000,
          },
          notes: [buildNote({ id: "note-1" })],
          members,
          progress: {
            progressRevision: 1,
            connectedUserIds: members.map(({ userId }) => userId),
          },

          decision: null,
        });
        // 採用前も待ちの理由の文は出さず、同じ名前のまま押せない形にする。
        const actionName = (_decided: boolean) =>
          phase === 3 ? "完了して成果を表示" : "次のステップへ";
        const assertProgress = (decided: boolean) => {
          expect(
            screen.queryAllByTestId("member-voting-complete"),
          ).toHaveLength(0);
          if (decided)
            expect(
              screen.getByRole("button", { name: actionName(true) }),
            ).toBeEnabled();
          else
            expect(
              screen.getByRole("button", { name: actionName(false) }),
            ).toBeDisabled();
        };
        fireEvent.click(screen.getByRole("button", { name: /^参加者 3人/ }));
        assertProgress(false);
        rerender(
          <TestBoardView
            {...props}
            decision={buildDecision({ phase, noteId: "note-1" })}
          />,
        );
        assertProgress(true);
        rerender(<TestBoardView {...props} decision={null} />);
        assertProgress(false);
      },
    );
  });

  describe("次のステップへ進む前の予告", () => {
    const notice = {
      noticeId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      phaseRevision: 3,
      trigger: "member" as const,
      initiatorUserId: "22222222-2222-4222-8222-222222222222",
      endsAt: Date.now() + 5000,
    };
    const members = [
      { userId: ME, name: "わたし", color: "yellow" as const },
      {
        userId: "22222222-2222-4222-8222-222222222222",
        name: "あおい",
        color: "green" as const,
      },
    ];

    it("ほかの人が押した予告は、押した人の名前と次のステップを出し、「まって！」で取り消しを求める", () => {
      const onHoldAdvanceNotice = vi.fn();
      setup({
        phase: buildPhaseStep(1),
        phaseRevision: 3,
        members,
        advanceNotice: { notice, serverOffsetMs: 0 },
        onHoldAdvanceNotice,
      });
      const band = screen.getByRole("status", {
        name: "次のステップへ進む予告",
      });
      expect(band).toHaveTextContent("あおいさんが進めます");
      expect(band).toHaveTextContent("1-2 共有");
      fireEvent.click(within(band).getByRole("button", { name: "まって！" }));
      expect(onHoldAdvanceNotice).toHaveBeenCalledOnce();
    });

    it("予告の間は「次のステップへ」を押せない", () => {
      setup({
        phase: buildPhaseStep(1),
        phaseRevision: 3,
        members,
        advanceNotice: { notice, serverOffsetMs: 0 },
      });
      expect(
        screen.getByRole("button", { name: "次のステップへ" }),
      ).toBeDisabled();
    });

    it("自分が押した予告は「あなたが進めます」と出し、止めるボタンはほかの人と同じ「まって！」にする（ADR 0037）", () => {
      setup({
        phase: buildPhaseStep(1),
        phaseRevision: 3,
        members,
        advanceNotice: {
          notice: { ...notice, initiatorUserId: ME },
          serverOffsetMs: 0,
        },
        onHoldAdvanceNotice: vi.fn(),
      });
      const band = screen.getByRole("status", {
        name: "次のステップへ進む予告",
      });
      expect(band).toHaveTextContent("あなたが進めます");
      expect(
        within(band).getByRole("button", { name: "まって！" }),
      ).toBeEnabled();
      expect(
        within(band).queryByRole("button", { name: "やめる" }),
      ).not.toBeInTheDocument();
    });

    it("時間切れの予告は「＋1分」で延長を求め、延長済みなら止めるボタンを出さない", () => {
      const timerNotice = {
        ...notice,
        trigger: "timer" as const,
        initiatorUserId: null,
      };
      const { props, rerender } = setup({
        phase: buildPhaseStep(1),
        phaseRevision: 3,
        members,
        timer: { status: "ended", durationMs: 300_000 },
        advanceNotice: { notice: timerNotice, serverOffsetMs: 0 },
      });
      const band = screen.getByRole("status", {
        name: "次のステップへ進む予告",
      });
      expect(band).toHaveTextContent("時間になりました");
      fireEvent.click(within(band).getByRole("button", { name: "＋1分" }));
      expect(props.onTimerExtend).toHaveBeenCalledOnce();
      rerender(
        <TestBoardView
          {...props}
          timer={{ status: "ended", durationMs: 60_000, extensionUsed: true }}
        />,
      );
      expect(
        within(
          screen.getByRole("status", { name: "次のステップへ進む予告" }),
        ).queryByRole("button"),
      ).not.toBeInTheDocument();
    });

    it("時間切れの予告が出ている間は、同じ知らせと「＋1分」を帯のほかに重ねて出さない", () => {
      vi.useFakeTimers();
      vi.setSystemTime(0);
      onTestFinished(() => {
        vi.useRealTimers();
      });
      const { props, rerender } = setup({
        phase: buildPhaseStep(1),
        phaseRevision: 3,
        members,
        timer: { status: "running", endsAt: 60_000, durationMs: 60_000 },
      });
      act(() => vi.advanceTimersByTime(60_000));
      const ended = { status: "ended", durationMs: 60_000 } as const;
      rerender(<TestBoardView {...props} timer={ended} />);
      expect(screen.getByTestId("board-alert")).toBeInTheDocument();

      rerender(
        <TestBoardView
          {...props}
          timer={ended}
          advanceNotice={{
            notice: {
              ...notice,
              trigger: "timer",
              initiatorUserId: null,
              endsAt: 65_000,
            },
            serverOffsetMs: 0,
          }}
        />,
      );
      expect(screen.queryByTestId("board-alert")).not.toBeInTheDocument();
      expect(screen.getAllByRole("button", { name: /[+＋]1分/ })).toHaveLength(
        1,
      );
    });

    it("工程の更新番号が違う予告は出さない", () => {
      setup({
        phase: buildPhaseStep(2),
        phaseRevision: 4,
        members,
        advanceNotice: { notice, serverOffsetMs: 0 },
      });
      expect(
        screen.queryByRole("status", { name: "次のステップへ進む予告" }),
      ).not.toBeInTheDocument();
    });

    it("予告の間も、後ろのボードは操作を受け取れる", () => {
      setup({
        phase: buildPhaseStep(1),
        phaseRevision: 3,
        members,
        advanceNotice: { notice, serverOffsetMs: 0 },
      });
      expect(screen.getByTestId("advance-notice-overlay")).toHaveClass(
        "pointer-events-none",
      );
    });
  });

  describe("ステップ移行", () => {
    it("ホストの場合のみ「次のステップへ」ボタンを表示する", () => {
      setup({ timer: { status: "idle" } });

      expect(
        screen.getByRole("button", { name: "次のステップへ" }),
      ).toBeInTheDocument();
    });

    it("全員完了済みなら確認なしでonNextPhaseを呼ぶ", () => {
      const onNextPhase = vi.fn();
      setup({ onNextPhase, timer: { status: "idle" } });

      fireEvent.click(screen.getByRole("button", { name: "次のステップへ" }));

      expect(onNextPhase).toHaveBeenCalledTimes(1);
    });

    it("Step 1-5 は未決定なら次への操作を無効にする", () => {
      setup({
        phase: buildPhaseStep(5),
        decision: null,
        timer: { status: "ended", durationMs: 300_000 },
      });

      expect(
        screen.getByRole("button", { name: "次のステップへ" }),
      ).toBeDisabled();
    });

    it("Step 1-5 で課題が決定されると2-1への「次のステップへ」を表示する", () => {
      setup({
        phase: buildPhaseStep(5),
        decision: buildDecision({ noteId: "note-1" }),
        timer: { status: "ended", durationMs: 300_000 },
      });

      expect(
        screen.getByRole("button", { name: "次のステップへ" }),
      ).not.toBeDisabled();
    });

    it("Step 2-1 では次のステップ(2-2)へ進める", () => {
      setup({
        phase: buildPhaseStep(1, 2),
        notes: [],
        timer: { status: "ended", durationMs: 300_000 },
      });

      expect(
        screen.getByRole("button", { name: "次のステップへ" }),
      ).not.toBeDisabled();
    });
  });

  describe("ステップごとの付箋編集制御", () => {
    it("1-1はタイマー未開始でも個人付箋を編集・保存・削除できる", () => {
      const privateNote = buildNote({
        id: "private-note-before-timer",
        content: "変換前の本文",
        visibility: "private",
      });
      const { props } = setup({
        phase: buildPhaseStep(1, 1),
        timer: { status: "idle" },
        notes: [],
        interactions: buildInteractions([], [privateNote]),
      });

      expect(getPrivateNoteComposer()).toBeEnabled();

      const card = screen.getByTestId("note-card");
      clickNote(card);
      clickNote(card);
      const editor = within(card).getByRole("textbox");
      expect(editor).toHaveFocus();
      expect(editor).not.toHaveAttribute("readonly");

      fireEvent.change(editor, { target: { value: "日本語の変換確定" } });
      fireEvent.blur(editor);

      expect(props.onPrivateNoteContentChange).toHaveBeenCalledWith(
        privateNote.id,
        "日本語の変換確定",
      );

      fireEvent.keyDown(getNoteSurface(card), { key: "Backspace" });
      expect(props.onPrivateNoteDelete).toHaveBeenCalledWith(privateNote.id);
    });

    it("アイデアから始めた部屋は、最初のステップの 3-1 でタイマー未開始でも個人付箋を書ける", () => {
      setup({
        phase: buildPhaseStep(1, 3),
        timer: { status: "idle" },
        notes: [],
        startPhase: 3,
      });
      expect(getPrivateNoteComposer()).toBeEnabled();
    });

    it("個人執筆中は共有済み付箋を背景に表示して操作不可にし、個人付箋は入力できる", () => {
      const sharedNote = buildNote({
        id: "shared-note",
        content: "共有済みの付箋",
        visibility: "shared",
      });
      const privateNote = buildNote({
        id: "private-note",
        content: "自分だけの付箋",
        visibility: "private",
      });
      setup({
        phase: buildPhaseStep(1),
        notes: [sharedNote],
        interactions: buildInteractions([sharedNote], [privateNote]),
      });

      expect(screen.getByDisplayValue("共有済みの付箋")).toBeVisible();
      expect(screen.getByDisplayValue("共有済みの付箋")).toHaveAttribute(
        "readonly",
      );
      expect(screen.getByDisplayValue("自分だけの付箋")).toBeVisible();
      expect(
        screen.getByTestId("board-scroller").parentElement,
      ).not.toHaveAttribute("hidden");
      expect(screen.getByTestId("board-scroller")).toHaveAttribute("inert");
    });

    it("Step2では自分の付箋を編集できる", () => {
      setup({
        phase: buildPhaseStep(2),
        notes: [buildNote({ authorId: ME })],
      });

      const [first] = screen.getAllByTestId("note-card");

      clickNote(first);
      clickNote(first);

      expect(first).toHaveAttribute("data-editing");
    });

    it("Step2でもほかの人が書いた付箋は直せない", () => {
      setup({
        phase: buildPhaseStep(2),
        notes: [buildNote({ authorId: "someone-else" })],
      });

      const [first] = screen.getAllByTestId("note-card");

      clickNote(first);
      clickNote(first);

      expect(first).not.toHaveAttribute("data-editing");
    });

    it("Step3以降では付箋編集できない", () => {
      setup({
        phase: buildPhaseStep(3),
      });

      const [first] = screen.getAllByTestId("note-card");

      clickNote(first);

      clickNote(first);
      clickNote(first);

      expect(within(first).getByRole("textbox")).toHaveAttribute("readonly");
    });
    it("Step1-4では付箋入力欄を表示しない", () => {
      setup({
        phase: buildPhaseStep(4),
      });

      expect(
        screen.queryByRole("textbox", { name: "付箋を書く" }),
      ).not.toBeInTheDocument();
    });
  });

  describe("グループ編集制御", () => {
    it("Step1-2では自動グループ表示を行わない", () => {
      const note1 = buildNote({ id: "note-1", x: 100, y: 100 });
      const note2 = buildNote({ id: "note-2", x: 350, y: 100 });

      setup({
        phase: buildPhaseStep(2),
        notes: [note1, note2],
      });

      expect(screen.queryByTestId("note-group-card")).not.toBeInTheDocument();
    });

    it("Step3ではグループ名編集できる", () => {
      setup({
        phase: buildPhaseStep(3),
        groups: [
          {
            id: "g1",
            name: "テスト",
            noteIds: ["note-1", "note-2"],
          },
        ],
      });

      fireEvent.click(screen.getByText("テスト"));

      expect(screen.getByTestId("group-name-input")).toBeInTheDocument();
    });

    it("Step4ではグループ名編集できない", () => {
      setup({
        phase: buildPhaseStep(4),
        groups: [
          {
            id: "g1",
            name: "テスト",
            noteIds: ["note-1", "note-2"],
          },
        ],
      });

      fireEvent.click(screen.getByText("テスト"));

      expect(screen.queryByTestId("group-name-input")).not.toBeInTheDocument();
    });
  });

  describe("投票UI表示制御", () => {
    it("Step1-1では投票UIを表示しない", () => {
      setup({
        phase: buildPhaseStep(1),
      });

      expect(
        screen.queryByRole("region", { name: "投票パレット" }),
      ).not.toBeInTheDocument();
    });
    it("Step3では投票UIを表示しない", () => {
      setup({
        phase: buildPhaseStep(3),
      });

      expect(
        screen.queryByRole("region", { name: "投票パレット" }),
      ).not.toBeInTheDocument();
    });

    it("Step4では投票UIを表示する", () => {
      setup({
        phase: buildPhaseStep(4),
      });

      expect(
        screen.getByRole("region", { name: "投票パレット" }),
      ).toBeInTheDocument();
    });

    it("Step1-5ではパレットを閉じ、0票の結果表示を省略する", () => {
      setup({
        phase: buildPhaseStep(5),
      });

      expect(
        screen.queryByRole("region", { name: "投票パレット" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("img", { name: "「イチオシ！」シール 0票" }),
      ).not.toBeInTheDocument();
    });
  });
});

describe("退出・解散ボタン", () => {
  it("ホストは「退出する」ボタンが描画される", () => {
    setup({});
    openRoomMenu();
    expect(
      screen.getByRole("button", { name: "退出する" }),
    ).toBeInTheDocument();
  });

  it("非ホストは「退出する」ボタンが描画される", () => {
    setup({});
    openRoomMenu();
    expect(
      screen.getByRole("button", { name: "退出する" }),
    ).toBeInTheDocument();
  });

  it("ホストの「退出する」で確認 Dialog が開き、確定で onLeave が呼ばれる", async () => {
    const onLeave = vi.fn();
    const user = userEvent.setup();
    setup({ onLeave });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "ルームメニューを開く" }),
    );
    await user.click(screen.getByRole("button", { name: "退出する" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByText("退出しますか？")).toBeInTheDocument();
    await user.click(screen.getByTestId("leave-confirm-action"));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it("「キャンセル」で Dialog が閉じて onLeave は呼ばれない", async () => {
    const onLeave = vi.fn();
    const user = userEvent.setup();
    setup({ onLeave });
    await user.click(
      screen.getByRole("button", { name: "ルームメニューを開く" }),
    );
    await user.click(screen.getByRole("button", { name: "退出する" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onLeave).not.toHaveBeenCalled();
  });

  it("「退出する」の確認を Esc で閉じると、退出せずにメニューの開くボタンへ戻る", async () => {
    const onLeave = vi.fn();
    const user = userEvent.setup();
    setup({ onLeave });
    await user.click(
      screen.getByRole("button", { name: "ルームメニューを開く" }),
    );
    await user.click(screen.getByRole("button", { name: "退出する" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(onLeave).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "ルームメニューを開く" }),
    ).toHaveFocus();
  });

  it("isLeaving=true のときホストボタンは disabled で文言が「退出中…」になる", () => {
    setup({ isLeaving: true });
    openRoomMenu();
    const button = screen.getByRole("button", { name: /退出/ });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent("退出中…");
  });
});

describe("招待URL/コード（host 限定表示）", () => {
  it("非 host のとき招待URL/コードが出ない", () => {
    setup({
      inviteCode: "ZZ99XX",
      inviteUrl: "https://example/invite/ZZ99XX",
    });
    expect(screen.queryByText("ZZ99XX")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "招待リンクをコピー" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: / 招待コードをコピー$/ }),
    ).not.toBeInTheDocument();
  });
});

describe("参加者 HUD", () => {
  it("メンバー名は参加者ポップオーバーに表示する", () => {
    setup();
    expect(screen.queryByText("Yuki Tanaka")).not.toBeInTheDocument();
    openMembers();
    expect(screen.getByText("Yuki Tanaka")).toBeInTheDocument();
    expect(screen.getByText("Taro Yamada")).toBeInTheDocument();
  });

  it("自分メンバーは data-self と ring で識別する", () => {
    setup();
    openMembers();
    const meRow = screen.getByTestId(`member-row-${ME}`);
    expect(meRow).toHaveAttribute("data-self", "true");
    expect(meRow.textContent).toContain("Yuki Tanaka");
    expect(meRow.textContent).toContain("あなた");
  });

  it("10人を超えても HUD は最大10アバターと合計人数で折り返さない", () => {
    setup({ members: buildMembers(13) });
    expect(
      screen.getByRole("button", { name: /^参加者 13人/ }),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId("avatar")).toHaveLength(10);
  });
});

describe("ステップに結び付いた決定事項", () => {
  it("決定した課題を左上の開いた参照欄に残す", () => {
    setup({
      phase: buildPhaseStep(1, 2),
      hmwDecidedIssue: "忘れ物を減らしたい",
      decidedHmw: null,
    });

    const hud = screen.getByTestId("board-context-hud");
    const reference = screen.getByTestId("board-reference-issue");
    expect(hud).toContainElement(reference);
    expect(reference).toHaveAttribute("data-open", "true");
    expect(screen.getByText("忘れ物を減らしたい")).toBeVisible();
  });

  it("問いの作成では採用した課題を参照できる", () => {
    setup({
      phase: buildPhaseStep(1, 2),
      hmwDecidedIssue: "忘れ物を減らしたい",
      decidedHmw: null,
    });
    expect(screen.getByText("忘れ物を減らしたい")).toBeVisible();
    expect(
      screen.queryByRole("tab", { name: /決定事項/ }),
    ).not.toBeInTheDocument();
    fireEvent.click(document.body);
    expect(screen.getByText("忘れ物を減らしたい")).toBeVisible();
  });
  it("アイデア作成では問いを開いて始め、元の課題も独立して開閉できる", () => {
    setup({
      phase: buildPhaseStep(1, 3),
      hmwDecidedIssue: "全員が安心して意見を出せない",
      decidedHmw: "どうすれば全員が安心して話せるだろうか？",
    });
    expect(
      screen.getByText("どうすれば全員が安心して話せるだろうか？"),
    ).toBeVisible();
    expect(screen.getByText("全員が安心して意見を出せない")).not.toBeVisible();

    expect(
      screen.getByText("どうすれば全員が安心して話せるだろうか？"),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "決定した課題" }));
    expect(screen.getByText("全員が安心して意見を出せない")).toBeVisible();
    fireEvent.click(document.body);
    expect(screen.getByText("全員が安心して意見を出せない")).toBeVisible();
    expect(
      screen.getByText("どうすれば全員が安心して話せるだろうか？"),
    ).not.toBeVisible();
  });
  it("ステップ移行後は参照欄を初期状態に戻し、次フェーズの執筆では問いを開く", () => {
    const { props, rerender } = setup({
      phase: buildPhaseStep(1, 2),
      hmwDecidedIssue: "採用した課題",
      decidedHmw: null,
    });
    expect(screen.getByText("採用した課題")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "決定した課題" }));
    rerender(<TestBoardView {...props} phase={buildPhaseStep(2, 2)} />);
    expect(screen.getByText("採用した課題")).not.toBeVisible();
    rerender(
      <TestBoardView
        {...props}
        phase={buildPhaseStep(1, 3)}
        decidedHmw="採用した問い"
      />,
    );
    expect(screen.getByText("採用した問い")).toBeVisible();
    expect(screen.getByText("採用した課題")).not.toBeVisible();
  });
  it("持ち越しのないフェーズでは空の決定事項を表示しない", () => {
    setup({
      phase: buildPhaseStep(1),
      hmwDecidedIssue: null,
      decidedHmw: null,
    });
    expect(screen.queryByText("決定した課題")).not.toBeInTheDocument();
    expect(screen.queryByText("決定した問い")).not.toBeInTheDocument();
    expect(screen.queryByTestId("step-guide")).not.toBeInTheDocument();
  });
});

describe("反復ワークフロー", () => {
  it.each([1, 2, 3] as const)(
    "フェーズ%dの初回執筆は固定の入力欄から付箋を作成する",
    (phase) => {
      const { props } = setup({ phase: buildPhaseStep(1, phase) });
      expect(screen.getByRole("textbox", { name: "付箋を書く" })).toBeVisible();
      const composer = submitPrivateNote(`フェーズ${phase}の本文`);
      expect(composer).toHaveValue(`フェーズ${phase}の本文`);
      expect(props.onAddPrivateNote).toHaveBeenCalledExactlyOnceWith(
        `フェーズ${phase}の本文`,
      );
    },
  );

  it.each([1, 2, 3] as const)(
    "フェーズ%dの共有一巡後は共有付箋が0枚でも次へ進める",
    (phase) => {
      const { props } = setup({
        phase: buildPhaseStep(2, phase),
        notes: [],
        sharing: buildSharingState({
          status: "complete",
          currentIndex: null,
          results: ["passed", "passed", "passed"],
        }),
        timer: { status: "ended", durationMs: 180_000 },
      });
      const next = screen.getByRole("button", { name: "次のステップへ" });
      expect(next).toBeEnabled();
      fireEvent.click(next);
      expect(props.onNextPhase).toHaveBeenCalledOnce();
    },
  );

  it.each([1, 2, 3] as const)(
    "フェーズ%dの共有一巡後は行き先を確認してから付箋を書き足せる",
    (phase) => {
      const { props } = setup({
        phase: buildPhaseStep(2, phase),
        sharing: buildSharingState({
          status: "complete",
          results: ["done", "done", "done"],
          durationMs: 60_000,
        }),
        timer: { status: "idle" },
        onRestartWriting: vi.fn(),
        onSharingStart: vi.fn(),
      });
      const controls = within(screen.getByTestId("board-control-hud"));
      // 広い画面では、上部のステップバーの終えた「個人」から戻る。下部には出さない。
      expect(
        screen.getAllByRole("button", { name: "個人に戻って書き足す" }),
      ).toHaveLength(1);
      const addMore = within(screen.getByTestId("board-step-bar")).getByRole(
        "button",
        { name: "個人に戻って書き足す" },
      );
      expect(addMore).toBeEnabled();
      fireEvent.click(addMore);
      expect(props.onRestartWriting).not.toHaveBeenCalled();
      const dialog = screen.getByRole("alertdialog", {
        name: "全員で「個人」に戻って、付箋を書き足しますか？",
      });
      fireEvent.click(
        within(dialog).getByRole("button", { name: "キャンセル" }),
      );
      expect(props.onRestartWriting).not.toHaveBeenCalled();
      fireEvent.click(addMore);
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", {
          name: "個人に戻って書き足す",
        }),
      );
      expect(props.onRestartWriting).toHaveBeenCalledOnce();
      expect(
        controls.queryByRole("button", { name: "共有を続ける" }),
      ).toBeNull();
      expect(props.onSharingStart).not.toHaveBeenCalled();
      const next = within(screen.getByTestId("board-step-bar")).getByRole(
        "button",
        { name: "次のステップへ" },
      );
      expect(next).toBeEnabled();
      fireEvent.click(next);
      expect(props.onNextPhase).toHaveBeenCalledOnce();
      expect(screen.queryByTestId("timer-floating")).toBeNull();
      expect(screen.queryByRole("alertdialog")).toBeNull();
    },
  );
  it("共有中には書き足し操作を出さず、一巡したときに表示する", () => {
    const { props, rerender } = setup({
      phase: buildPhaseStep(2),
      sharing: buildSharingState({ status: "active", startsAt: null }),
      onRestartWriting: vi.fn(),
    });
    expect(
      screen.queryByRole("button", { name: "個人に戻って書き足す" }),
    ).toBeNull();
    rerender(
      <TestBoardView
        {...props}
        sharing={buildSharingState({
          status: "complete",
          currentIndex: null,
          results: ["done", "done", "done"],
        })}
      />,
    );
    expect(
      within(screen.getByTestId("board-step-bar")).getByRole("button", {
        name: "個人に戻って書き足す",
      }),
    ).toBeEnabled();
  });

  it("書き足しの確認中に切断したら確認を閉じ、再接続まで操作を止める", () => {
    const { props, rerender } = setup({
      phase: buildPhaseStep(2),
      sharing: buildSharingState({ status: "complete" }),
      onRestartWriting: vi.fn(),
    });
    fireEvent.click(
      screen.getByRole("button", { name: "個人に戻って書き足す" }),
    );
    expect(screen.getByRole("alertdialog")).toBeVisible();
    rerender(<TestBoardView {...props} connectionStatus="reconnecting" />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(
      screen.getByRole("button", { name: "個人に戻って書き足す" }),
    ).toBeDisabled();
    expect(props.onRestartWriting).not.toHaveBeenCalled();
  });

  it("確認後の送信待ちでは重複操作を止め、失敗後はもう一度確認できる", () => {
    const { props, rerender } = setup({
      phase: buildPhaseStep(2),
      sharing: buildSharingState({ status: "complete" }),
      onRestartWriting: vi.fn(),
    });
    fireEvent.click(
      screen.getByRole("button", { name: "個人に戻って書き足す" }),
    );
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "個人に戻って書き足す",
      }),
    );
    rerender(<TestBoardView {...props} isNextPhasePending />);
    expect(screen.getByRole("button", { name: "切り替え中…" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "次のステップへ" }),
    ).toBeDisabled();
    expect(props.onRestartWriting).toHaveBeenCalledOnce();
    rerender(<TestBoardView {...props} isNextPhasePending={false} />);
    fireEvent.click(
      screen.getByRole("button", { name: "個人に戻って書き足す" }),
    );
    expect(screen.getByRole("alertdialog")).toBeVisible();
    expect(props.onRestartWriting).toHaveBeenCalledOnce();
  });

  it("採用前は次への操作を無効にし、決選投票は除外していない付箋を選んだ状態から始める", () => {
    const onRunoff = vi.fn();
    setup({
      phase: buildPhaseStep(5),
      timer: { status: "ended", durationMs: 300_000 },
      notes: [
        buildNote({ id: "a", content: "案A" }),
        buildNote({ id: "b", content: "案B", excluded: true }),
        buildNote({ id: "c", content: "案C" }),
      ],
      onRunoff,
    });
    expect(
      screen.getByRole("button", { name: "次のステップへ" }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "決選投票" }));
    const bar = screen.getByTestId("runoff-picking-bar");
    expect(bar).toHaveTextContent("決選投票に使う付箋を選んでください");
    expectRunoffPick("案A", true);
    expectRunoffPick("案B", false);
    expectRunoffPick("案C", true);
    // 選んでいる間は、入口を重ねて出さない。決めるはんこも押せない。
    expect(
      screen.queryByRole("button", { name: "決選投票" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^採用する付箋/ }),
    ).not.toBeInTheDocument();

    fireEvent.click(runoffPick("案C"));
    expect(bar).toHaveTextContent("1枚");
    expect(within(bar).getByRole("button", { name: "始める" })).toBeDisabled();
    fireEvent.click(runoffPick("案B"));
    expect(bar).toHaveTextContent("2枚");
    fireEvent.click(within(bar).getByRole("button", { name: "始める" }));
    expect(onRunoff).toHaveBeenCalledExactlyOnceWith(["a", "b"]);
  });

  it("最後の決定のステップ（3-5）でも、完了の隣に決選投票を出す", () => {
    setup({
      phase: buildPhaseStep(5, 3),
      notes: [
        buildNote({ id: "a", content: "案A" }),
        buildNote({ id: "b", content: "案B" }),
      ],
    });
    expect(screen.getByRole("button", { name: "決選投票" })).toBeEnabled();
  });

  it("決選投票の付箋選びは、やめると元の台に戻り、誰にも送らない", () => {
    const onRunoff = vi.fn();
    setup({
      phase: buildPhaseStep(5),
      notes: [
        buildNote({ id: "a", content: "案A" }),
        buildNote({ id: "b", content: "案B" }),
      ],
      onRunoff,
    });
    fireEvent.click(screen.getByRole("button", { name: "決選投票" }));
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(screen.queryByTestId("runoff-picking-bar")).not.toBeInTheDocument();
    expect(
      screen.getByTestId("board-scroller").querySelector("[data-runoff-pick]"),
    ).toBeNull();
    expect(screen.getByRole("button", { name: "決定" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(onRunoff).not.toHaveBeenCalled();
  });

  it("除外のはんこを手に取ると、押した付箋を除外し、除外した付箋は戻せる。はんこは持ったまま", () => {
    const onNoteExclude = vi.fn();
    const onNoteRestore = vi.fn();
    setup({
      phase: buildPhaseStep(5),
      notes: [
        buildNote({ id: "a", content: "案A" }),
        buildNote({ id: "b", content: "案B", excluded: true }),
        buildNote({ id: "c", content: "案C" }),
      ],
      onNoteExclude,
      onNoteRestore,
    });
    fireEvent.click(screen.getByRole("button", { name: "除外" }));
    expectNormalMode();
    fireEvent.click(screen.getByRole("button", { name: "除外する: 案A" }));
    expect(onNoteExclude).toHaveBeenCalledExactlyOnceWith("a");
    fireEvent.click(screen.getByRole("button", { name: "除外を戻す: 案B" }));
    expect(onNoteRestore).toHaveBeenCalledExactlyOnceWith("b");
    expect(screen.getByRole("button", { name: "除外" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // Esc で通常に戻ると、付箋に重ねたはんこの当たり判定も消える。
    fireEvent.keyDown(screen.getByTestId("board-scroller"), {
      key: "Escape",
    });
    expect(screen.getByRole("button", { name: "通常" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      screen
        .getByTestId("board-scroller")
        .querySelector("[data-exclude-target]"),
    ).toBeNull();
  });

  it.each([
    [1, 5, "付箋"],
    [2, 4, "問い"],
    [3, 5, "アイデア"],
  ] as const)(
    "%i-%iでは候補を選ぶと確認ダイアログなしで採用する",
    (phase, step, label) => {
      const { props } = setup({
        phase: buildPhaseStep(step, phase),

        notes: [buildNote({ id: "candidate", content: "選んだ候補" })],
      });
      expectDecideMode();
      expect(props.onNoteDecide).not.toHaveBeenCalled();
      fireEvent.click(
        screen.getByRole("button", { name: `採用する${label}: 選んだ候補` }),
      );
      expect(props.onNoteDecide).toHaveBeenCalledExactlyOnceWith("candidate");
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "選択をキャンセル" }),
      ).not.toBeInTheDocument();
    },
  );
});

it("同じ決定ステップのsnapshot更新では結果一覧を再表示しない", () => {
  const { props, rerender } = setup({ phase: buildPhaseStep(5) });
  rerender(
    <TestBoardView
      {...props}
      phase={{ ...props.phase }}
      decision={buildDecision()}
    />,
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

function notificationFixture(): HTMLElement {
  const toaster = document.createElement("ol");
  toaster.setAttribute("data-sonner-toaster", "true");
  toaster.style.bottom = "32px";
  const toast = document.createElement("li");
  for (const [name, value] of Object.entries({
    "data-sonner-toast": "true",
    "data-visible": "true",
    "data-removed": "false",
    "data-y-position": "bottom",
  }))
    toast.setAttribute(name, value);
  toaster.append(toast);
  document.body.append(toaster);
  return toaster;
}

// スマホ縦は下にシールの置き場と「次へ」のつまみがあり、下に出る通知がつまみの文字を隠していた
// （2026-12-07 の実機の指摘）。スマホ縦のボードにいる間は通知を上中央に出す。
describe("スマホ縦の通知の位置", () => {
  it("スマホ縦のボードでは通知を上中央に出し、ボードを離れると右下へ戻す", async () => {
    mockPhoneWidth();
    const toaster = render(<Toaster />);
    const { unmount } = setup();
    act(() => {
      toast("「まって！」が押されました");
    });
    await waitFor(() => {
      const list = document.querySelector("[data-sonner-toaster]");
      expect(list).toHaveAttribute("data-y-position", "top");
      expect(list).toHaveAttribute("data-x-position", "center");
    });
    unmount();
    await waitFor(() => {
      const list = document.querySelector("[data-sonner-toaster]");
      expect(list).toHaveAttribute("data-y-position", "bottom");
    });
    act(() => {
      toast.dismiss();
    });
    toaster.unmount();
  });

  it("ボードを開いたまま広い幅に変えると、通知を右下へ戻す", async () => {
    const setPhone = mockSwitchablePhoneWidth(true);
    const toaster = render(<Toaster />);
    onTestFinished(() => {
      act(() => {
        toast.dismiss();
      });
      toaster.unmount();
    });
    setup();
    act(() => {
      toast("「まって！」が押されました");
    });
    await waitFor(() => {
      expect(document.querySelector("[data-sonner-toaster]")).toHaveAttribute(
        "data-y-position",
        "top",
      );
    });
    act(() => setPhone(false));
    await waitFor(() => {
      const list = document.querySelector("[data-sonner-toaster]");
      expect(list).toHaveAttribute("data-y-position", "bottom");
      expect(list).toHaveAttribute("data-x-position", "right");
    });
  });

  it("上に出すときは、どの幅でもステップの帯の下から始め、閉じるボタンを札の中に置く", async () => {
    mockPhoneWidth();
    const toaster = render(<Toaster />);
    onTestFinished(() => {
      act(() => {
        toast.dismiss();
      });
      toaster.unmount();
    });
    setup();
    act(() => {
      toast("「まって！」が押されました");
    });
    await waitFor(() => {
      const list = document.querySelector<HTMLElement>("[data-sonner-toaster]");
      // sonner の 600px 以下用（--mobile-offset-top）と、600〜639px 用（--offset-top）の両方。
      const belowStepBar =
        "calc(var(--board-phone-step-bar-bottom, 2.25rem) + 0.5rem)";
      expect(list?.style.getPropertyValue("--offset-top")).toBe(belowStepBar);
      expect(list?.style.getPropertyValue("--mobile-offset-top")).toBe(
        belowStepBar,
      );
      expect(list?.style.getPropertyValue("--toast-close-button-start")).toBe(
        "unset",
      );
    });
  });

  it("PC のボードでは通知の位置を変えない", async () => {
    const toaster = render(<Toaster />);
    setup();
    act(() => {
      toast("「まって！」が押されました");
    });
    await waitFor(() => {
      const list = document.querySelector("[data-sonner-toaster]");
      expect(list).toHaveAttribute("data-y-position", "bottom");
      expect(list).toHaveAttribute("data-x-position", "right");
    });
    act(() => {
      toast.dismiss();
    });
    toaster.unmount();
  });
});

describe("通知の重なり", () => {
  it("通知が表示されてもボードの配置を変える余白を追加しない", () => {
    const toaster = notificationFixture();
    try {
      setup();
      const board = screen.getByTestId("room-board-view-root");
      expect(board.style.getPropertyValue("--board-notification-inset")).toBe(
        "",
      );
      expect(
        board.style.getPropertyValue("--board-operation-bottom"),
      ).not.toContain("--board-notification-inset");
    } finally {
      toaster.remove();
    }
  });
});

describe("U13 通常入口の統合", () => {
  it("完了後は退出・削除を表示せず確認なしのホームへのリンクを出す", () => {
    const idea = buildNote({ id: "idea", content: "採用案" });
    const { props } = setup({
      phase: buildPhaseStep(5, 3),
      notes: [idea],
      decision: buildDecision({ phase: 3, noteId: idea.id }),
      outcomePublished: true,
    });
    expect(screen.getByRole("link", { name: "ホームへ戻る" })).toHaveAttribute(
      "href",
      "/home",
    );
    expect(
      screen.queryByRole("button", { name: /退出|ルームを削除/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(
      screen
        .getAllByRole("link")
        .filter((link) => link.getAttribute("href") === "/home"),
    ).toHaveLength(1);
    expect(props.onLeave).not.toHaveBeenCalled();
  });
  it("退出確認中に完了したら確認を閉じてホームへのリンクだけを出す", async () => {
    const idea = buildNote({ id: "idea", content: "採用案" });
    const { props, rerender } = setup({
      phase: buildPhaseStep(5, 3),
      notes: [idea],
      decision: buildDecision({ phase: 3, noteId: idea.id }),
    });
    openRoomMenu();
    await userEvent.click(screen.getByRole("button", { name: "退出する" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    rerender(<TestBoardView {...props} outcomePublished />);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ホームへ戻る" })).toHaveAttribute(
      "href",
      "/home",
    );
    expect(props.onLeave).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: "3-1 考えるヒントの書き出し",
      phase: buildPhaseStep(1, 3),
      help: undefined,
      opener: "考えるヒントを開く" as string | null,
    },
    {
      label: "2-1 問いの型",
      phase: buildPhaseStep(1, 2),
      help: {
        kind: "hmw" as const,
        isOpen: true,
        tab: "write" as const,
        onOpenChange: vi.fn(),
        onTabChange: vi.fn(),
      },
      opener: null,
    },
  ])(
    "$label を選ぶと、できた付箋がそのまま書ける状態になり言葉の後ろにカーソルが置かれる",
    async ({ phase, help, opener }) => {
      const privateNote = buildNote({
        id: "private-template",
        visibility: "private",
        authorId: ME,
        content: "もっと簡単に",
      });
      const onAddPrivateNote = vi.fn(() => "create-template");
      const { props, rerender } = setup({
        phase,
        notes: [],
        interactions: buildInteractions([], []),
        onAddPrivateNote,
        ...(help ? { help } : {}),
      });
      if (opener)
        await userEvent.click(screen.getByRole("button", { name: opener }));
      await userEvent.click(
        screen.getByRole("button", { name: "もっと簡単に" }),
      );
      expect(onAddPrivateNote).toHaveBeenCalledExactlyOnceWith("もっと簡単に");
      expect(screen.getByTestId("private-notes-toolbar")).toHaveAttribute(
        "data-expanded",
        "true",
      );
      rerender(
        <TestBoardView
          {...props}
          notes={[privateNote]}
          interactions={buildInteractions([], [privateNote])}
          noteCreationReceipt={{
            operationId: "create-template",
            noteId: privateNote.id,
          }}
        />,
      );
      const card = within(
        screen.getByTestId("private-notes-toolbar"),
      ).getByTestId("note-card");
      const textbox = within(card).getByRole("textbox");
      await waitFor(() => expect(textbox).toHaveFocus());
      expect(textbox).not.toHaveAttribute("readonly");
      const textarea = textbox as HTMLTextAreaElement;
      expect(textarea.selectionStart).toBe("もっと簡単に".length);
      expect(textarea.selectionEnd).toBe("もっと簡単に".length);
    },
  );

  it("タイマーが動いていないときは、書き出しを選んでも付箋を作らない", async () => {
    const { props } = setup({
      phase: buildPhaseStep(1, 3),
      notes: [],
      interactions: buildInteractions([], []),
      timer: { status: "ended", durationMs: 60_000 },
    });
    await userEvent.click(
      screen.getByRole("button", { name: "考えるヒントを開く" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "もっと簡単に" }));
    expect(props.onAddPrivateNote).not.toHaveBeenCalled();
  });
});

describe("盤面の横に開く欄", () => {
  it("依頼文の雛形の欄は、付箋や画面を置く所と全体を表示する範囲から外す（右の占有に数える）", () => {
    setup({
      phase: { kind: "free" },
      // 本物の欄は pointer-events-auto で、押せない外の箱の中でも押せる。
      sidePanel: (
        <aside data-testid="side-panel" style={{ pointerEvents: "auto" }}>
          欄
        </aside>
      ),
    });
    const panel = screen.getByTestId("side-panel");
    panel.getBoundingClientRect = () => new DOMRect(868, 72, 400, 720);
    const viewport = screen.getByTestId("board-scroller");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 800);
    expect(getBoardFitInsets(viewport as HTMLDivElement).right).toBe(412);
  });
});

describe("付箋上の投票結果", () => {
  it.each([
    [buildPhaseStep(4), buildPhaseStep(5)],
    [buildPhaseStep(3, 2), buildPhaseStep(4, 2)],
    [buildPhaseStep(4, 3), buildPhaseStep(5, 3)],
  ])(
    "%jから決定へ進んでもモーダルを開かず、各付箋の集計を表示する",
    (voting, result) => {
      const objectiveName =
        voting.kind === "step" && voting.phase === 3
          ? "「需要ありそう」シール 3票"
          : "「いいね」シール 3票";
      const notes = [
        buildNote({
          content: "比較する候補",
          dotVotes: {
            subjective: { count: 2, ownCount: 0, votedByMe: false },
            objective: { count: 3, ownCount: 0, votedByMe: false },
          },
        }),
      ];
      const { props, rerender } = setup({ phase: voting, notes });
      rerender(<TestBoardView {...props} phase={result} />);
      expect(
        screen.queryByRole("dialog", { name: "投票結果" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "投票結果を表示" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("img", { name: "「イチオシ！」シール 2票" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("img", { name: objectiveName }),
      ).toBeInTheDocument();
      expectDecideMode();
      fireEvent.click(
        screen.getByRole("button", { name: /^採用する.*比較する候補/ }),
      );
      expect(props.onNoteDecide).toHaveBeenCalledOnce();
    },
  );
});

it("参加者が作業画面で成果を選ばず退出を確認できる", async () => {
  const user = userEvent.setup();
  const { props } = setup();
  openRoomMenu();
  await user.click(screen.getByRole("button", { name: "退出する" }));
  expect(screen.queryAllByRole("radio")).toHaveLength(0);
  await user.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: "退出する",
    }),
  );
  expect(props.onLeave).toHaveBeenCalledExactlyOnceWith();
});

// AT-001/004/006/007: 本人選択は共有・本文・工程コマンドと分離する。
describe("キャンバス入力の統合", () => {
  function prepare() {
    const notes = buildNotes(3);
    const interactions = buildInteractions(notes, []);
    interactions.onSharedNotesDragIntent = vi.fn();
    const result = setup({ notes, interactions, phase: buildPhaseStep(3) });
    const viewport = screen.getByTestId("board-scroller");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600);
    const cards = screen.getAllByTestId("note-card");
    cards.forEach((card, index) => {
      card.getBoundingClientRect = () =>
        new DOMRect(100 + index * 100, 100, 80, 80);
    });
    return { ...result, viewport, cards, interactions, notes };
  }
  function rectangle(viewport: HTMLElement) {
    fireEvent.pointerDown(viewport, {
      pointerId: 31,
      pointerType: "mouse",
      isPrimary: true,
      button: 0,
      buttons: 1,
      clientX: 90,
      clientY: 90,
    });
    fireEvent.pointerMove(viewport, {
      pointerId: 31,
      buttons: 1,
      clientX: 380,
      clientY: 180,
    });
    fireEvent.pointerUp(viewport, {
      pointerId: 31,
      clientX: 380,
      clientY: 180,
    });
  }
  it.each([
    ["手のひら", buildPhaseStep(3), "手のひらツール"],
    ["投票のシールを持っている間", buildPhaseStep(4), /客観 いいねシール/],
    ["決定する付箋を選んでいる間", buildPhaseStep(5), null],
  ] as const)("%sは、背景を引いても範囲選択にしない", (_, phase, button) => {
    const notes = buildNotes(3);
    setup({ notes, interactions: buildInteractions(notes, []), phase });
    const viewport = screen.getByTestId("board-scroller");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600);
    screen.getAllByTestId("note-card").forEach((card, index) => {
      card.getBoundingClientRect = () =>
        new DOMRect(100 + index * 100, 100, 80, 80);
    });
    if (button)
      fireEvent.click(screen.getByRole("button", { name: button }), {
        detail: 0,
      });
    rectangle(viewport);
    expect(viewport).toHaveAttribute("data-selection-count", "0");
  });
  it("3枚の矩形選択・Shift解除で集合と表示を揃え、矩形は前面化しない", () => {
    const { viewport, cards, props } = prepare();
    rectangle(viewport);
    expect(viewport).toHaveAttribute("data-selection-count", "3");
    expect(cards.every((card) => card.dataset.selected === "true")).toBe(true);
    expect(props.onNoteBringToFront).not.toHaveBeenCalled();
    const surface = getNoteSurface(cards[1]);
    fireEvent.pointerDown(surface, {
      pointerId: 32,
      button: 0,
      shiftKey: true,
    });
    fireEvent.pointerUp(surface, { pointerId: 32, shiftKey: true });
    expect(viewport).toHaveAttribute("data-selection-count", "2");
    expect(cards[1]).not.toHaveAttribute("data-selected");
  });
  it("複数選択dragは全対象intentだけを渡し、文字・Deleteを先頭の付箋へ適用しない", () => {
    const { viewport, cards, interactions, notes, props } = prepare();
    rectangle(viewport);
    const surface = getNoteSurface(cards[0]);
    fireEvent.keyDown(surface, { key: "Delete" });
    fireEvent.keyDown(surface, { key: "h" });
    expect(props.onNoteDelete).not.toHaveBeenCalled();
    expect(cards[0]).not.toHaveAttribute("data-editing");
    fireEvent.pointerDown(surface, {
      pointerId: 32,
      button: 0,
      buttons: 1,
      clientX: 110,
      clientY: 110,
    });
    fireEvent.pointerMove(surface, {
      pointerId: 32,
      buttons: 1,
      clientX: 125,
      clientY: 110,
    });
    expect(interactions.onSharedNotesDragIntent).toHaveBeenCalledWith(
      notes.map(({ id }) => id),
      expect.anything(),
      { clientX: 110, clientY: 110 },
      notes[0].id,
    );
    expect(interactions.onNoteDragStart).not.toHaveBeenCalled();
    expect(viewport).toHaveAttribute("data-selection-count", "3");
  });
  it("矩形のEscapeは選択を元に戻す1段だけで、次のEscapeで選択解除、その次でhandへ戻る", () => {
    const { viewport, cards } = prepare();
    clickNote(cards[2]);
    fireEvent.pointerDown(viewport, {
      pointerId: 31,
      pointerType: "mouse",
      isPrimary: true,
      button: 0,
      buttons: 1,
      clientX: 90,
      clientY: 90,
    });
    fireEvent.pointerMove(viewport, {
      pointerId: 31,
      buttons: 1,
      clientX: 380,
      clientY: 180,
    });
    fireEvent.keyDown(viewport, { key: "Escape" });
    expect(viewport).toHaveAttribute("data-selection-count", "1");
    expect(cards[2]).toHaveAttribute("data-selected", "true");
    fireEvent.pointerUp(viewport, {
      pointerId: 31,
      clientX: 380,
      clientY: 180,
    });
    fireEvent.keyDown(viewport, { key: "Escape" });
    expect(viewport).toHaveAttribute("data-selection-count", "0");
    fireEvent.keyDown(viewport, { key: "h" });
    expect(
      screen.getByRole("button", { name: "手のひらツール" }),
    ).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(viewport, { key: "Escape" });
    expect(screen.getByRole("button", { name: "選択ツール" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
  it("フリーボードでは P でペンになり、Esc で選択に戻る。流れに沿って進めるときは P で変わらない", () => {
    const notes = buildNotes(1);
    const interactions = buildInteractions(notes, []);
    const { rerender, props } = setup({
      notes,
      interactions,
      phase: { kind: "free" },
      onAddStroke: vi.fn(),
    });
    const viewport = screen.getByTestId("board-scroller");
    fireEvent.keyDown(viewport, { key: "p" });
    expect(viewport).toHaveAttribute("data-interaction-tool", "pen");
    fireEvent.keyDown(viewport, { key: "Escape" });
    expect(viewport).toHaveAttribute("data-interaction-tool", "select");
    rerender(<TestBoardView {...props} phase={buildPhaseStep(3)} />);
    fireEvent.keyDown(screen.getByTestId("board-scroller"), { key: "p" });
    expect(screen.getByTestId("board-scroller")).toHaveAttribute(
      "data-interaction-tool",
      "select",
    );
  });
  it("フリーボードの枝は、たたむと子孫の付箋を自分の画面から隠し、広げると戻す。前に枝を切った部屋でも出し、フリーボードの外では出さない", () => {
    const notes = buildNotes(3).map((note) => ({
      ...note,
      visibility: "shared" as const,
    }));
    const branches = [
      { parentId: "note-1", childId: "note-2" },
      { parentId: "note-2", childId: "note-3" },
    ];
    const onBranchToolUsed = vi.fn();
    const { rerender, props } = setup({
      notes,
      interactions: buildInteractions(notes, []),
      phase: { kind: "free" },
      branches,
      onGrowBranch: vi.fn(() => true),
      onBranchToolUsed,
    });
    expect(screen.getAllByTestId("board-branch")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: "枝をたたむ" })[0]);
    expect(screen.queryByTestId("board-note-note-2")).toBeNull();
    expect(screen.queryByTestId("board-note-note-3")).toBeNull();
    expect(screen.queryAllByTestId("board-branch")).toHaveLength(0);
    expect(onBranchToolUsed).toHaveBeenLastCalledWith("collapse");
    fireEvent.click(
      screen.getByRole("button", { name: "たたんだ枝を広げる（2 枚）" }),
    );
    expect(screen.getByTestId("board-note-note-3")).toBeInTheDocument();
    expect(onBranchToolUsed).toHaveBeenLastCalledWith("expand");

    rerender(
      <TestBoardView
        {...props}
        boardFeatures={{
          features: { pen: true, branch: false },
          disabled: false,
          change: vi.fn(),
        }}
      />,
    );
    expect(screen.getAllByTestId("board-branch")).toHaveLength(2);
    rerender(<TestBoardView {...props} phase={buildPhaseStep(3)} />);
    expect(screen.queryAllByTestId("board-branch")).toHaveLength(0);
  });
  it("手のひらのまま画面がスマホ縦の幅になると、切り替えのボタンが無いので選択として扱う", () => {
    const { viewport, rerender, props } = prepare();
    fireEvent.keyDown(viewport, { key: "h" });
    expect(viewport).toHaveAttribute("data-interaction-tool", "hand");
    mockPhoneWidth();
    rerender(<TestBoardView {...props} />);
    expect(screen.getByTestId("board-scroller")).toHaveAttribute(
      "data-interaction-tool",
      "select",
    );
  });
  it("手のひらは工程変更後も保持し、付箋Enterでは投票・編集しない", () => {
    const { viewport, cards, rerender, props } = prepare();
    fireEvent.keyDown(viewport, { key: "h" });
    fireEvent.keyDown(getNoteSurface(cards[0]), { key: "Enter" });
    expect(cards[0]).toHaveAttribute("data-selected", "true");
    expect(cards[0]).not.toHaveAttribute("data-editing");
    expect(props.onNoteVote).not.toHaveBeenCalled();
    rerender(<TestBoardView {...props} phase={buildPhaseStep(4)} />);
    expect(
      screen.getByRole("button", { name: "手のひらツール" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(viewport).toHaveAttribute("data-selection-count", "0");
  });
});

describe("シールを持っている間に、票が入る付箋を見せる", () => {
  // 重なった付箋のうち、カーソルの下で票を受ける付箋（hit test の結果）を前に出して浮かせる。
  function pointAtNote(noteId: string) {
    const card = screen
      .getAllByTestId("note-card")
      .find((element) => element.dataset.noteId === noteId);
    if (!card) throw new Error(`note-card ${noteId} が無い`);
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: vi.fn(() => card),
    });
  }
  const frontZIndex = (noteId: string) =>
    screen.getByTestId(`board-note-${noteId}`).style.zIndex;

  it("選んだシールをマウスで付箋に合わせると、その付箋だけを前に出して票の入る先として示す", () => {
    setup({ phase: buildPhaseStep(4), notes: buildNotes(2) });
    fireEvent.click(
      screen.getByRole("button", { name: "客観 いいねシール 残り3票" }),
      { detail: 1, clientX: 320, clientY: 24 },
    );
    pointAtNote("note-2");

    fireEvent.pointerMove(screen.getByTestId("room-board-view-root"), {
      pointerType: "mouse",
      clientX: 150,
      clientY: 175,
    });

    expect(frontZIndex("note-2")).toBe("2147483647");
    expect(frontZIndex("note-1")).not.toBe("2147483647");
  });

  it("シールを付箋の外へ動かすか持つのをやめると、前に出した付箋を元の重なり順へ戻す", () => {
    setup({ phase: buildPhaseStep(4), notes: buildNotes(2) });
    const sticker = screen.getByRole("button", {
      name: "客観 いいねシール 残り3票",
    });
    fireEvent.click(sticker, { detail: 1, clientX: 320, clientY: 24 });
    const root = screen.getByTestId("room-board-view-root");
    pointAtNote("note-2");
    fireEvent.pointerMove(root, {
      pointerType: "mouse",
      clientX: 150,
      clientY: 175,
    });
    expect(frontZIndex("note-2")).toBe("2147483647");

    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: vi.fn(() => null),
    });
    fireEvent.pointerMove(root, {
      pointerType: "mouse",
      clientX: 900,
      clientY: 600,
    });
    expect(frontZIndex("note-2")).not.toBe("2147483647");

    pointAtNote("note-2");
    fireEvent.pointerMove(root, {
      pointerType: "mouse",
      clientX: 150,
      clientY: 175,
    });
    fireEvent.click(sticker, { detail: 1, clientX: 320, clientY: 24 });
    expect(sticker).toHaveAttribute("aria-pressed", "false");
    expect(frontZIndex("note-2")).not.toBe("2147483647");
  });

  it("パレットからシールを引いている間も、離せば票が入る付箋を前に出す", () => {
    setup({ phase: buildPhaseStep(4), notes: buildNotes(2) });
    pointAtNote("note-1");

    fireEvent.pointerDown(
      screen.getByRole("button", { name: "客観 いいねシール 残り3票" }),
      { pointerId: 9, clientX: 320, clientY: 24 },
    );
    fireEvent.pointerMove(screen.getByTestId("room-board-view-root"), {
      buttons: 1,
      pointerId: 9,
      clientX: 150,
      clientY: 175,
    });

    expect(frontZIndex("note-1")).toBe("2147483647");
    expect(frontZIndex("note-2")).not.toBe("2147483647");
  });

  it("候補外の付箋は、シールを合わせても前に出さない", () => {
    setup({
      phase: buildPhaseStep(4),
      notes: [buildNote({ id: "note-1", excluded: true })],
    });
    fireEvent.click(
      screen.getByRole("button", { name: "客観 いいねシール 残り3票" }),
      { detail: 1, clientX: 320, clientY: 24 },
    );
    pointAtNote("note-1");

    fireEvent.pointerMove(screen.getByTestId("room-board-view-root"), {
      pointerType: "mouse",
      clientX: 150,
      clientY: 175,
    });

    expect(frontZIndex("note-1")).not.toBe("2147483647");
  });
});

describe("投票pointer所有と取消", () => {
  it("貼ったシールdragをEscapeで取消し、同じup/clickを配送しても元票を取り消さない", () => {
    const stickerId = "33333333-3333-4333-8333-333333333333";
    const note = buildNote({
      dotVoteStickers: [{ id: stickerId, kind: "objective", x: 0.2, y: 0.3 }],
      dotVotes: {
        subjective: { count: 0, votedByMe: false, ownCount: 0 },
        objective: { count: 1, votedByMe: true, ownCount: 1 },
      },
    });
    const { props } = setup({ phase: buildPhaseStep(4), notes: [note] });
    const sticker = screen.getByRole("button", {
      name: "「いいね」シール 1票を取り消す",
    });
    fireEvent.pointerDown(sticker, {
      pointerId: 41,
      button: 0,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(sticker, {
      pointerId: 41,
      buttons: 1,
      clientX: 150,
      clientY: 100,
    });
    fireEvent.keyDown(sticker, { key: "Escape" });
    fireEvent.pointerUp(sticker, { pointerId: 41, clientX: 150, clientY: 100 });
    fireEvent.click(sticker);
    expect(props.onNoteVoteStickerMove).not.toHaveBeenCalled();
    expect(props.onNoteVoteStickerRemove).not.toHaveBeenCalled();
    expect(props.onNoteVoteRemove).not.toHaveBeenCalled();
    expect(sticker).toBeInTheDocument();
  });
  it("パレットからのdragを別pointerで奪えず、重複upは1回だけ投票する", () => {
    const { props } = setup({ phase: buildPhaseStep(4), notes: buildNotes(1) });
    const note = screen.getByTestId("note-card");
    note.getBoundingClientRect = () => new DOMRect(100, 100, 200, 150);
    const elementFromPoint = vi
      .spyOn(document, "elementFromPoint")
      .mockReturnValue(note);
    const palette = screen.getByRole("button", {
      name: "客観 いいねシール 残り3票",
    });
    fireEvent.pointerDown(palette, {
      pointerId: 41,
      button: 0,
      clientX: 20,
      clientY: 20,
    });
    fireEvent.pointerDown(palette, {
      pointerId: 42,
      button: 0,
      clientX: 20,
      clientY: 20,
    });
    const root = screen.getByTestId("room-board-view-root");
    fireEvent.pointerMove(root, {
      pointerId: 41,
      buttons: 1,
      clientX: 150,
      clientY: 175,
    });
    fireEvent.pointerUp(root, { pointerId: 42, clientX: 150, clientY: 175 });
    expect(props.onNoteVote).not.toHaveBeenCalled();
    fireEvent.pointerUp(root, { pointerId: 41, clientX: 150, clientY: 175 });
    fireEvent.pointerUp(root, { pointerId: 41, clientX: 150, clientY: 175 });
    expect(props.onNoteVote).toHaveBeenCalledTimes(1);
    expect(props.onNoteVote).toHaveBeenCalledWith(
      "note-1",
      "objective",
      0.25,
      0.5,
    );
    elementFromPoint.mockRestore();
  });
});

describe("AT-004: 所有gestureの取消経路", () => {
  it.each(["body", "toolbar"])(
    "private placeholder後の%s focusでもEscapeはdragだけを取消す",
    (focusTarget) => {
      const note = buildNote({
        id: "private-owned",
        authorId: ME,
        visibility: "private",
      });
      const interactions = buildInteractions([], [note]);
      const { props, rerender } = setup({
        notes: [],
        interactions,
        phase: buildPhaseStep(2),
      });
      const card = screen.getByTestId("note-card");
      clickNote(card);
      getNoteSurface(card).focus();
      interactions.isNoteDragging = true;
      interactions.privateDropPlaceholder = { noteId: note.id };
      rerender(<TestBoardView {...props} interactions={interactions} />);
      expect(document.activeElement).toBe(document.body);
      const toolbar = screen.getByTestId("private-notes-scroll");
      if (focusTarget === "toolbar") {
        toolbar.tabIndex = -1;
        toolbar.focus();
      }
      fireEvent.keyDown(document.activeElement ?? document.body, {
        key: "Escape",
      });
      expect(interactions.cancelCurrentNoteDrag).toHaveBeenCalledTimes(1);
      expect(interactions.cancelCurrentNoteDrag).toHaveBeenCalledWith(true);
      interactions.isNoteDragging = false;
      interactions.privateDropPlaceholder = undefined;
      rerender(<TestBoardView {...props} interactions={interactions} />);
      expect(screen.getByTestId("note-card")).toHaveAttribute(
        "data-selected",
        "true",
      );
      expect(interactions.privateNotes).toEqual([note]);
    },
  );
  it.each(["palette", "sticker"])(
    "%sの所有capture喪失の後、離す合図が0.5秒届かないと票を保持して取消し、遅れて届いたup/clickは無効",
    (source) => {
      const note = buildNote({
        dotVoteStickers: [
          {
            id: "33333333-3333-4333-8333-333333333333",
            kind: "objective",
            x: 0.2,
            y: 0.3,
          },
        ],
        dotVotes: {
          subjective: { count: 0, votedByMe: false, ownCount: 0 },
          objective: { count: 1, votedByMe: true, ownCount: 1 },
        },
      });
      const { props } = setup({ phase: buildPhaseStep(4), notes: [note] });
      const owner = screen.getByRole("button", {
        name:
          source === "palette"
            ? "客観 いいねシール 残り2票"
            : "「いいね」シール 1票を取り消す",
      });
      const root = screen.getByTestId("room-board-view-root");
      const hand = screen.getByRole("button", { name: "手のひらツール" });
      const card = screen.getByTestId("note-card");
      card.getBoundingClientRect = () => new DOMRect(100, 100, 200, 150);
      const hit = vi.fn(() => card);
      Object.defineProperty(document, "elementFromPoint", {
        configurable: true,
        value: hit,
      });
      fireEvent.pointerDown(owner, {
        pointerId: 51,
        button: 0,
        buttons: 1,
        clientX: 20,
        clientY: 20,
      });
      fireEvent.pointerMove(owner, {
        pointerId: 51,
        buttons: 1,
        clientX: 150,
        clientY: 150,
      });
      expect(hand).toBeDisabled();
      fireEvent.lostPointerCapture(owner, { pointerId: 52 });
      expect(hand).toBeDisabled();
      vi.useFakeTimers();
      try {
        fireEvent.lostPointerCapture(owner, { pointerId: 51 });
        expect(hand).toBeDisabled();
        act(() => {
          vi.advanceTimersByTime(501);
        });
      } finally {
        vi.useRealTimers();
      }
      expect(hand).not.toBeDisabled();
      fireEvent.pointerUp(root, { pointerId: 51, clientX: 150, clientY: 150 });
      fireEvent.click(owner, { detail: 1 });
      fireEvent.click(owner, { detail: 1 });
      expect(
        screen.getByRole("button", { name: "客観 いいねシール 残り2票" }),
      ).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(getNoteSurface(card), { detail: 1 });
      expect(props.onNoteVote).not.toHaveBeenCalled();
      expect(props.onNoteVoteStickerMove).not.toHaveBeenCalled();
      expect(props.onNoteVoteStickerRemove).not.toHaveBeenCalled();
      expect(props.onNoteVoteRemove).not.toHaveBeenCalled();
      expect(
        screen.getByRole("button", {
          name: "「いいね」シール 1票を取り消す",
        }),
      ).toBeInTheDocument();
      const palette = screen.getByRole("button", {
        name: "客観 いいねシール 残り2票",
      });
      fireEvent.pointerDown(palette, { pointerId: 53, button: 0, buttons: 1 });
      fireEvent.pointerUp(palette, { pointerId: 53 });
      fireEvent.click(palette);
      expect(palette).toHaveAttribute("aria-pressed", "true");
      hit.mockReset();
    },
  );
});

it("AT-004: 所有drag中でも外側のEscapeを奪わない", () => {
  const interactions = buildInteractions([], []);
  interactions.isNoteDragging = true;
  setup({ notes: [], interactions });
  const external = document.createElement("button");
  document.body.append(external);
  external.focus();
  vi.mocked(interactions.cancelCurrentNoteDrag).mockClear();
  fireEvent.keyDown(external, { key: "Escape" });
  expect(interactions.cancelCurrentNoteDrag).not.toHaveBeenCalled();
  external.remove();
});

it("AT-004: privateの閾値前pressをEscapeで取消した後move/upしてもdrag/editしない", () => {
  const note = buildNote({
    id: "private-pressed",
    authorId: ME,
    visibility: "private",
  });
  const interactions = buildInteractions([], [note]);
  setup({ notes: [], interactions, phase: buildPhaseStep(2) });
  const card = screen.getByTestId("note-card");
  clickNote(card);
  const surface = getNoteSurface(card);
  surface.focus();
  fireEvent.pointerDown(surface, {
    pointerId: 61,
    button: 0,
    buttons: 1,
    clientX: 20,
    clientY: 20,
  });
  fireEvent.keyDown(surface, { key: "Escape" });
  expect(card).toHaveAttribute("data-selected", "true");
  fireEvent.pointerMove(surface, {
    pointerId: 61,
    buttons: 1,
    clientX: 60,
    clientY: 50,
  });
  fireEvent.pointerUp(surface, { pointerId: 61, clientX: 60, clientY: 50 });
  expect(interactions.onPrivateNoteDragStart).not.toHaveBeenCalled();
  expect(card).not.toHaveAttribute("data-editing");
  fireEvent.click(screen.getByTestId("private-notes-scroll"), { detail: 1 });
  expect(card).toHaveAttribute("data-selected", "true");
});

describe("AT-002: private pressedの単一pointer所有", () => {
  function pressPrivate() {
    const note = buildNote({
      id: "private-owner",
      authorId: ME,
      visibility: "private",
    });
    const interactions = buildInteractions([], [note]);
    interactions.onGestureBlockedChange = vi.fn();
    const result = setup({ notes: [], interactions, phase: buildPhaseStep(2) });
    const surface = getNoteSurface(screen.getByTestId("note-card"));
    surface.focus();
    fireEvent.pointerDown(surface, {
      pointerId: 71,
      pointerType: "touch",
      button: 0,
      buttons: 1,
      clientX: 20,
      clientY: 20,
    });
    return {
      ...result,
      interactions,
      surface,
      hand: screen.getByRole("button", { name: "手のひらツール" }),
    };
  }
  it("閾値前private pressはtool切替とcameraをロックし第二canvas touchを受理しない", () => {
    const { interactions, hand } = pressPrivate();
    expect(hand).toBeDisabled();
    expect(interactions.onGestureBlockedChange).toHaveBeenLastCalledWith(true);
    fireEvent.pointerDown(screen.getByTestId("board-scroller"), {
      pointerId: 72,
      pointerType: "touch",
      button: 0,
      buttons: 1,
      clientX: 500,
      clientY: 300,
    });
    expect(interactions.onCanvasPointerDown).not.toHaveBeenCalled();
    fireEvent.click(hand);
    expect(hand).toHaveAttribute("aria-pressed", "false");
  });
  it.each(["up", "cancel", "lost", "Escape", "blur", "phase"])(
    "%sでprivate所有を解放し取消後の古いmove/upでdragを再開しない",
    (ending) => {
      const { interactions, hand, surface, props, rerender } = pressPrivate();
      expect(hand).toBeDisabled();
      if (ending === "up")
        fireEvent.pointerUp(surface, {
          pointerId: 71,
          clientX: 20,
          clientY: 20,
        });
      else if (ending === "cancel")
        fireEvent.pointerCancel(surface, { pointerId: 71 });
      else if (ending === "lost") {
        fireEvent.lostPointerCapture(surface, { pointerId: 72 });
        expect(hand).toBeDisabled();
        // 捕捉を失った後、離す合図が0.5秒届かない。
        vi.useFakeTimers();
        try {
          fireEvent.lostPointerCapture(surface, { pointerId: 71 });
          expect(hand).toBeDisabled();
          act(() => {
            vi.advanceTimersByTime(501);
          });
        } finally {
          vi.useRealTimers();
        }
      } else if (ending === "Escape")
        fireEvent.keyDown(surface, { key: "Escape" });
      else if (ending === "blur") fireEvent(window, new Event("blur"));
      else rerender(<TestBoardView {...props} phase={buildPhaseStep(3)} />);
      expect(hand).not.toBeDisabled();
      fireEvent.pointerMove(surface, {
        pointerId: 71,
        buttons: 1,
        clientX: 60,
        clientY: 50,
      });
      fireEvent.pointerUp(surface, { pointerId: 71, clientX: 60, clientY: 50 });
      expect(interactions.onPrivateNoteDragStart).not.toHaveBeenCalled();
    },
  );
});

it("AT-002: private press取消後の新native HUD press/upは古pointer抑止を引き継がない", () => {
  const note = buildNote({
    id: "private-native",
    authorId: ME,
    visibility: "private",
  });
  const interactions = buildInteractions([], [note]);
  setup({ notes: [], interactions, phase: buildPhaseStep(2) });
  const surface = getNoteSurface(screen.getByTestId("note-card"));
  surface.focus();
  fireEvent.pointerDown(surface, { pointerId: 1, button: 0, buttons: 1 });
  fireEvent.keyDown(surface, { key: "Escape" });
  const zoom = screen.getByRole("button", { name: "キャンバスを縮小" });
  fireEvent.pointerDown(zoom, { pointerId: 1, button: 0, buttons: 1 });
  expect(fireEvent.pointerUp(zoom, { pointerId: 1, cancelable: true })).toBe(
    true,
  );
  fireEvent.click(zoom, { detail: 1 });
  expect(interactions.onZoomOut).toHaveBeenCalledTimes(1);
});

it("付箋ドラッグ中の pointer capture 引き継ぎによる lostPointerCapture は pointerUp を抑止しない", () => {
  const note = buildNote({ id: "shared-handoff", authorId: ME });
  const interactions = {
    ...buildInteractions([note], []),
    hasActiveNoteDrag: vi.fn((pointerId: number) => pointerId === 77),
  };
  setup({ notes: [note], interactions, phase: buildPhaseStep(2) });
  const surface = getNoteSurface(screen.getByTestId("note-card"));
  const root = screen.getByTestId("room-board-view-root");
  fireEvent.pointerDown(surface, {
    pointerId: 77,
    button: 0,
    buttons: 1,
    clientX: 100,
    clientY: 100,
  });
  fireEvent.lostPointerCapture(surface, { pointerId: 77 });
  fireEvent.pointerUp(root, { pointerId: 77, clientX: 220, clientY: 180 });
  expect(interactions.onPointerEnd).toHaveBeenCalledTimes(1);
});

describe("AT-002: 第一note所有中の第二palette入力", () => {
  it.each(["first", "second"])(
    "%sを先にreleaseしても棄却paletteのcapture/ghost/投票/旧clickは0",
    (releaseFirst) => {
      const { props } = setup({
        phase: buildPhaseStep(4),
        notes: buildNotes(3),
      });
      const cards = screen.getAllByTestId("note-card");
      const surface = getNoteSurface(cards[0]);
      const palette = screen.getByRole("button", {
        name: "客観 いいねシール 残り3票",
      });
      const capture = vi.fn();
      palette.setPointerCapture = capture;
      cards[2].getBoundingClientRect = () => new DOMRect(100, 100, 200, 150);
      Object.defineProperty(document, "elementFromPoint", {
        configurable: true,
        value: vi.fn(() => cards[2]),
      });
      fireEvent.pointerDown(surface, {
        pointerId: 101,
        pointerType: "touch",
        button: 0,
        buttons: 1,
        clientX: 10,
        clientY: 10,
      });
      fireEvent.pointerDown(palette, {
        pointerId: 102,
        pointerType: "touch",
        button: 0,
        buttons: 1,
        clientX: 20,
        clientY: 20,
      });
      expect(capture).not.toHaveBeenCalled();
      const root = screen.getByTestId("room-board-view-root");
      fireEvent.pointerMove(root, {
        pointerId: 102,
        buttons: 1,
        clientX: 200,
        clientY: 175,
      });
      expect(root.querySelector("[data-state='preview']")).toBeNull();
      const firstUp = () =>
        fireEvent.pointerUp(surface, {
          pointerId: 101,
          clientX: 10,
          clientY: 10,
        });
      const secondUp = () =>
        fireEvent.pointerUp(cards[2], {
          pointerId: 102,
          clientX: 200,
          clientY: 175,
        });
      if (releaseFirst === "first") {
        firstUp();
        secondUp();
      } else {
        secondUp();
        expect(
          screen.getByRole("button", { name: "手のひらツール" }),
        ).toBeDisabled();
        firstUp();
      }
      fireEvent.click(palette, { detail: 1 });
      fireEvent.click(palette, { detail: 1 });
      expect(palette).toHaveAttribute("aria-pressed", "false");
      expect(cards[0]).toHaveAttribute("data-selected", "true");
      expect(props.onNoteVote).not.toHaveBeenCalled();
      expect(props.onNoteVoteStickerMove).not.toHaveBeenCalled();
      expect(props.onNoteVoteStickerRemove).not.toHaveBeenCalled();
      fireEvent.pointerDown(palette, { pointerId: 103, button: 0, buttons: 1 });
      fireEvent.pointerUp(palette, { pointerId: 103 });
      fireEvent.click(palette, { detail: 1 });
      expect(palette).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(palette, { detail: 0 });
      expect(palette).toHaveAttribute("aria-pressed", "false");
    },
  );
  it("第一press中はnative palette armingも配送せず、通常HUDの操作は受理する", () => {
    setup({ phase: buildPhaseStep(4), notes: buildNotes(1) });
    const surface = getNoteSurface(screen.getByTestId("note-card"));
    const palette = screen.getByRole("button", {
      name: "客観 いいねシール 残り3票",
    });
    fireEvent.pointerDown(surface, { pointerId: 101, button: 0, buttons: 1 });
    fireEvent.click(palette, { detail: 0 });
    expect(palette).toHaveAttribute("aria-pressed", "false");
    const fit = screen.getByRole("button", { name: "付箋全体を表示" });
    expect(fireEvent.click(fit, { detail: 0 })).toBe(true);
    fireEvent.pointerUp(surface, { pointerId: 101 });
    fireEvent.click(palette, { detail: 0 });
    expect(palette).toHaveAttribute("aria-pressed", "true");
  });
});

it("AT-023: hand toolでも本人シールnative keyboard clickは1回取消す", () => {
  const note = buildNote({
    dotVoteStickers: [
      {
        id: "33333333-3333-4333-8333-333333333333",
        kind: "objective",
        x: 0.2,
        y: 0.3,
      },
    ],
    dotVotes: {
      subjective: { count: 0, votedByMe: false, ownCount: 0 },
      objective: { count: 1, votedByMe: true, ownCount: 1 },
    },
  });
  const { props } = setup({ phase: buildPhaseStep(4), notes: [note] });
  fireEvent.click(screen.getByRole("button", { name: "手のひらツール" }), {
    detail: 0,
  });
  const sticker = screen.getByRole("button", {
    name: "「いいね」シール 1票を取り消す",
  });
  fireEvent.click(sticker, { detail: 0 });
  expect(props.onNoteVoteStickerRemove).toHaveBeenCalledTimes(1);
  expect(props.onNoteVoteStickerRemove).toHaveBeenCalledWith(
    note.dotVoteStickers[0].id,
  );
});

it("AT-002: 棄却palette内spanのimplicit touch captureも失効する", () => {
  setup({ phase: buildPhaseStep(4), notes: buildNotes(1) });
  const surface = getNoteSurface(screen.getByTestId("note-card"));
  const palette = screen.getByRole("button", {
    name: "客観 いいねシール 残り3票",
  });
  const child = palette.querySelector("span");
  if (!child) throw new Error("palette内spanが必要");
  child.hasPointerCapture = vi.fn(() => true);
  child.releasePointerCapture = vi.fn();
  fireEvent.pointerDown(surface, { pointerId: 201, button: 0, buttons: 1 });
  fireEvent.pointerDown(child, {
    pointerId: 202,
    pointerType: "touch",
    button: 0,
    buttons: 1,
  });
  expect(child.releasePointerCapture).toHaveBeenCalledWith(202);
});

describe("CI-IN002: active gesture中のnote custom semantic key", () => {
  it.each(["Enter", " "])(
    "active sticker drag中の%sはvoteを配送せず、owner dropと終了後keyは有効",
    (key) => {
      const notes = buildNotes(3);
      notes[0] = {
        ...notes[0],
        dotVoteStickers: [
          {
            id: "33333333-3333-4333-8333-333333333333",
            kind: "objective",
            x: 0.2,
            y: 0.3,
          },
        ],
        dotVotes: {
          subjective: { count: 0, ownCount: 0, votedByMe: false },
          objective: { count: 1, ownCount: 1, votedByMe: true },
        },
      };
      const { props } = setup({ phase: buildPhaseStep(4), notes });
      fireEvent.click(
        screen.getByRole("button", { name: "客観 いいねシール 残り2票" }),
        { detail: 0 },
      );
      const cards = screen.getAllByTestId("note-card");
      cards[2].getBoundingClientRect = () => new DOMRect(100, 100, 200, 150);
      Object.defineProperty(document, "elementFromPoint", {
        configurable: true,
        value: () => cards[2],
      });
      const owner = screen.getByRole("button", {
        name: "「いいね」シール 1票を取り消す",
      });
      fireEvent.pointerDown(owner, {
        pointerId: 301,
        buttons: 1,
        button: 0,
        clientX: 20,
        clientY: 20,
      });
      fireEvent.pointerMove(owner, {
        pointerId: 301,
        buttons: 1,
        clientX: 200,
        clientY: 175,
      });
      const surface = within(cards[2]).getByRole("button", { name: /付箋/ });
      expect(
        fireEvent.keyDown(surface, { key: "Enter", isComposing: true }),
      ).toBe(true);
      expect(fireEvent.keyDown(surface, { key: "Tab" })).toBe(true);
      expect(fireEvent.keyDown(owner, { key: " ", code: "Space" })).toBe(true);
      fireEvent.keyDown(surface, { key });
      expect(props.onNoteVote).not.toHaveBeenCalled();
      expect(
        screen.getByRole("button", { name: "手のひらツール" }),
      ).toBeDisabled();
      fireEvent.pointerUp(owner, {
        pointerId: 301,
        clientX: 200,
        clientY: 175,
      });
      expect(props.onNoteVoteStickerMove).toHaveBeenCalledTimes(1);
      fireEvent.keyDown(surface, { key });
      expect(props.onNoteVote).toHaveBeenCalledTimes(1);
    },
  );
});

it.each([
  { key: "f", ctrlKey: true },
  { key: "c", metaKey: true },
  { key: " ", altKey: true },
  { key: "F10" },
  { key: "Enter", ctrlKey: true },
  { key: " ", ctrlKey: true },
  { key: "Enter", metaKey: true },
  { key: " ", metaKey: true },
])(
  "CI-IN002 native shortcut $key $ctrlKey $metaKey $altKeyはactiveでもdefaultと票を保持",
  (input) => {
    const { props } = setup({ phase: buildPhaseStep(4), notes: buildNotes(1) });
    fireEvent.click(
      screen.getByRole("button", { name: "客観 いいねシール 残り3票" }),
      {
        detail: 0,
      },
    );
    props.interactions.isNoteDragging = true;
    screen.getByTestId("note-card").getBoundingClientRect = () =>
      new DOMRect(0, 0, 200, 150);
    const surface = within(screen.getByTestId("note-card")).getByRole(
      "button",
      {
        name: /付箋/,
      },
    );
    expect(fireEvent.keyDown(surface, input)).toBe(true);
    if (input.key === "Enter" || input.key === " ")
      fireEvent.click(surface, { detail: 0 });
    expect(props.onNoteVote).not.toHaveBeenCalled();
    expect(screen.getByTestId("note-card")).not.toHaveAttribute("data-editing");
  },
);

it("CI-IN002 owner終了後の古いmodified Space clickは取消し新keydownは受理", () => {
  const { props } = setup({ phase: buildPhaseStep(4), notes: buildNotes(1) });
  const card = screen.getByTestId("note-card");
  card.getBoundingClientRect = () => new DOMRect(0, 0, 200, 150);
  fireEvent.click(
    screen.getByRole("button", { name: "客観 いいねシール 残り3票" }),
    {
      detail: 0,
    },
  );
  const surface = within(card).getByRole("button", { name: /付箋/ });
  props.interactions.isNoteDragging = true;
  expect(
    fireEvent.keyDown(surface, { key: " ", code: "Space", ctrlKey: true }),
  ).toBe(true);
  props.interactions.isNoteDragging = false;
  expect(
    fireEvent.keyDown(surface, {
      key: " ",
      code: "Space",
      ctrlKey: true,
      repeat: true,
    }),
  ).toBe(true);
  fireEvent.keyUp(surface, { key: " ", code: "Space", ctrlKey: true });
  fireEvent.click(surface, { detail: 0 });
  expect(props.onNoteVote).not.toHaveBeenCalled();
  fireEvent.keyDown(surface, { key: "Enter" });
  expect(props.onNoteVote).toHaveBeenCalledTimes(1);
});

describe("CI-PHASE002: 採用semantic activationとgesture所有", () => {
  it.each([
    ["pan", "Enter"],
    ["pan", " "],
    ["note-drag", "Enter"],
    ["note-drag", " "],
  ])(
    "%s中の%s採用は待ちとownerを保ち、旧up/repeatは0・freshは1",
    (owner, key) => {
      const { props } = setup({
        phase: buildPhaseStep(5),

        notes: buildNotes(3),
      });
      expectDecideMode();
      const target = screen.getByRole("button", {
        name: "採用する付箋: 付箋 2",
      });
      let active = true;
      props.interactions.hasPan = () => owner === "pan" && active;
      props.interactions.isNoteDragging = owner === "note-drag";
      expect(fireEvent.keyDown(target, { key: "f", ctrlKey: true })).toBe(true);
      expect(
        fireEvent.keyDown(target, { key: "Enter", isComposing: true }),
      ).toBe(true);
      expect(fireEvent.keyDown(target, { key: "Tab" })).toBe(true);
      fireEvent.keyDown(target, { key });
      fireEvent.click(target, { detail: 0 });
      expect(props.onNoteDecide).not.toHaveBeenCalled();
      expect(target).toBeInTheDocument();
      expect(
        props.interactions.hasPan?.() || props.interactions.isNoteDragging,
      ).toBe(true);
      expect(fireEvent.keyDown(target, { key: " ", ctrlKey: true })).toBe(true);
      active = false;
      props.interactions.isNoteDragging = false;
      expect(
        fireEvent.keyDown(target, { key: " ", ctrlKey: true, repeat: true }),
      ).toBe(true);
      fireEvent.keyUp(target, { key: " ", ctrlKey: true });
      fireEvent.click(target, { detail: 0 });
      expect(props.onNoteDecide).not.toHaveBeenCalled();
      fireEvent.keyDown(target, { key });
      fireEvent.click(target, { detail: 0 });
      expect(props.onNoteDecide).toHaveBeenCalledTimes(1);
      expect(props.onNoteDecide).toHaveBeenCalledWith("note-2");
    },
  );
});

describe("移動履歴の入口", () => {
  function history(pending = false) {
    return {
      undo: {
        label: "2枚の移動（note-a, note-b）",
        reason: null,
        disabled: false,
      },
      redo: { label: "1枚の移動（note-c）", reason: null, disabled: false },
      pending,
      onUndo: vi.fn(),
      onRedo: vi.fn(),
    };
  }
  it("ボタンとキャンバスのCtrl/Cmd+Zが履歴操作へ接続する", () => {
    const moveHistory = history();
    setup({ moveHistory });
    fireEvent.click(screen.getByRole("button", { name: "移動を元に戻す" }));
    fireEvent.click(screen.getByRole("button", { name: "移動をやり直す" }));
    const canvas = screen.getByTestId("board-scroller");
    fireEvent.keyDown(canvas, { key: "z", ctrlKey: true });
    fireEvent.keyDown(canvas, { key: "Z", metaKey: true, shiftKey: true });
    expect(moveHistory.onUndo).toHaveBeenCalledTimes(2);
    expect(moveHistory.onRedo).toHaveBeenCalledTimes(2);
  });
  it.each(["盤面", "どこも選んでいないとき"])(
    "%sの Ctrl/Cmd+Z は、案内が開いている・付箋を動かしている・Alt つき・使えない間は受けない",
    (where) => {
      const moveHistory = history();
      const notes = buildNotes(1);
      const interactions = buildInteractions(notes, []);
      const { props, rerender } = setup({ moveHistory, notes, interactions });
      const target = () =>
        where === "盤面" ? screen.getByTestId("board-scroller") : document.body;
      const press = (init = {}) =>
        fireEvent.keyDown(target(), { key: "z", ctrlKey: true, ...init });
      expect(press({ altKey: true })).toBe(true);
      const dialog = document.createElement("div");
      dialog.setAttribute("role", "dialog");
      document.body.append(dialog);
      expect(press()).toBe(true);
      dialog.remove();
      for (const blocked of [
        { interactions: { ...interactions, isNoteDragging: true } },
        { moveHistory: { ...moveHistory, pending: true } },
        {
          moveHistory: {
            ...moveHistory,
            undo: { ...moveHistory.undo, disabled: true },
          },
        },
      ]) {
        rerender(<TestBoardView {...props} {...blocked} />);
        expect(press()).toBe(true);
      }
      expect(moveHistory.onUndo).not.toHaveBeenCalled();
      rerender(<TestBoardView {...props} />);
      expect(press()).toBe(false);
      expect(moveHistory.onUndo).toHaveBeenCalledOnce();
    },
  );
  it("付箋を動かしている途中に Delete・Backspace・文字のキーを押しても、消さず、書き始めない", () => {
    const notes = buildNotes(1).map((note) => ({ ...note, authorId: ME }));
    const interactions = {
      ...buildInteractions(notes, []),
      isNoteDragging: true,
    };
    const { props } = setup({ notes, interactions, phase: { kind: "free" } });
    const card = screen.getByTestId("note-card");
    const surface = getNoteSurface(card);
    surface.focus();
    for (const key of ["Delete", "Backspace", "a"])
      expect(fireEvent.keyDown(surface, { key }), key).toBe(false);
    expect(props.onNoteDelete).not.toHaveBeenCalled();
    expect(card).not.toHaveAttribute("data-editing");
  });
  it("決定するモードで手のひらを持っていれば、Escape は 1 回目でモードだけを抜け、2 回目で選択に戻す", () => {
    const notes = buildNotes(1);
    setup({
      notes,
      interactions: buildInteractions(notes, []),
      phase: buildPhaseStep(5),
    });
    const hand = screen.getByRole("button", { name: "手のひらツール" });
    fireEvent.click(hand);
    const canvas = screen.getByTestId("board-scroller");
    const decide = screen.getByRole("button", { name: "決定" });
    expect(decide).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(decide).toHaveAttribute("aria-pressed", "false");
    expect(hand).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(hand).toHaveAttribute("aria-pressed", "false");
  });
  it("フリーボードの決定するモードは、Escape で「キャンセル」と同じく抜け、次の Escape で選択に戻す", () => {
    const notes = buildNotes(1).map((note) => ({
      ...note,
      visibility: "shared" as const,
    }));
    setup({
      notes,
      interactions: buildInteractions(notes, []),
      phase: { kind: "free" },
    });
    const hand = screen.getByRole("button", { name: "手のひらツール" });
    fireEvent.click(hand);
    fireEvent.click(
      screen.getByRole("button", { name: /^タイマー・投票・決定/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "決定する" }));
    const canvas = screen.getByTestId("board-scroller");
    expect(canvas).toHaveAttribute("data-adopt-mode");
    captureAnalyticsEvent.mockClear();

    // マウスで欄の「決定する」を押すと、欄が閉じてフォーカスは body に落ちる。
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(canvas).not.toHaveAttribute("data-adopt-mode");
    expect(hand).toHaveAttribute("aria-pressed", "true");
    expect(captureAnalyticsEvent).toHaveBeenCalledWith(
      "free_board_decide_mode",
      { action: "leave" },
    );
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(hand).toHaveAttribute("aria-pressed", "false");
  });
  it("フリーボードで付箋を Delete で消した後も、Ctrl/Cmd+Z で元に戻せる。書く欄での Ctrl/Cmd+Z は盤面の元に戻すにしない", () => {
    const moveHistory = history();
    const notes = buildNotes(1).map((note) => ({
      ...note,
      visibility: "shared" as const,
      authorId: ME,
    }));
    const onNoteDelete = vi.fn();
    const { rerender, props } = setup({
      moveHistory,
      notes,
      interactions: buildInteractions(notes, []),
      phase: { kind: "free" },
      onNoteDelete,
    });
    const surface = getNoteSurface(screen.getByTestId("note-card"));
    surface.focus();
    fireEvent.keyDown(surface, { key: "Delete" });
    fireEvent.keyDown(surface, { key: "Delete" });
    expect(onNoteDelete).toHaveBeenCalledWith(notes[0]?.id);
    // 消した付箋が盤面から外れると、その上にあったフォーカスも行き場を失う。
    rerender(
      <TestBoardView
        {...props}
        notes={[]}
        interactions={buildInteractions([], [])}
      />,
    );
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "z",
      metaKey: true,
    });
    expect(moveHistory.onUndo).toHaveBeenCalledTimes(1);

    const composer = screen.getByPlaceholderText("付箋を書く");
    composer.focus();
    fireEvent.keyDown(composer, { key: "z", ctrlKey: true });
    expect(moveHistory.onUndo).toHaveBeenCalledTimes(1);
  });
  it("選んでいた付箋がほかの操作で板から消え、フォーカスが行き場を失っても、Ctrl/Cmd+Z と Shift を足したやり直しが届く", () => {
    const moveHistory = history();
    const notes = buildNotes(1).map((note) => ({
      ...note,
      visibility: "shared" as const,
      authorId: ME,
    }));
    const { rerender, props } = setup({
      moveHistory,
      notes,
      interactions: buildInteractions(notes, []),
      phase: { kind: "free" },
    });
    getNoteSurface(screen.getByTestId("note-card")).focus();
    rerender(
      <TestBoardView
        {...props}
        notes={[]}
        interactions={buildInteractions([], [])}
      />,
    );
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: "z", metaKey: true });
    fireEvent.keyDown(document.body, {
      key: "Z",
      ctrlKey: true,
      shiftKey: true,
    });
    expect(moveHistory.onUndo).toHaveBeenCalledTimes(1);
    expect(moveHistory.onRedo).toHaveBeenCalledTimes(1);
  });
  it("送信中はボタンとショートカットの多重操作を止める", () => {
    const moveHistory = history(true);
    setup({ moveHistory });
    expect(
      screen.getByRole("button", { name: "移動を元に戻す" }),
    ).toBeDisabled();
    fireEvent.keyDown(screen.getByTestId("board-scroller"), {
      key: "z",
      ctrlKey: true,
    });
    expect(moveHistory.onUndo).not.toHaveBeenCalled();
  });
  it.each([
    "input",
    "textarea",
    "select",
    "editable",
    "dialog",
    "IME",
    "repeat",
  ])("%sのnative操作を奪わない", (kind) => {
    const moveHistory = history();
    setup({ moveHistory });
    const canvas = screen.getByTestId("board-scroller");
    const element = document.createElement(
      ["input", "textarea", "select"].includes(kind) ? kind : "div",
    );
    if (kind === "editable") element.setAttribute("contenteditable", "true");
    if (kind === "dialog") element.setAttribute("role", "dialog");
    canvas.append(element);
    expect(
      fireEvent.keyDown(element, {
        key: "z",
        ctrlKey: true,
        isComposing: kind === "IME",
        repeat: kind === "repeat",
      }),
    ).toBe(true);
    expect(moveHistory.onUndo).not.toHaveBeenCalled();
  });
});

it("作者の退出・表示名更新後も共有付箋に作者名のホバーヒントを表示しない", () => {
  const [author] = buildMembers(1);
  const note = buildNote({ authorId: author.userId, visibility: "shared" });
  const { props, rerender } = setup({
    notes: [note],
    members: [],
  });
  expect(screen.getByTestId("note-card")).toBeInTheDocument();
  expect(screen.queryByTitle(/^作者:/)).not.toBeInTheDocument();
  rerender(
    <TestBoardView
      {...props}
      members={[{ ...author, name: "現在の表示名" }]}
    />,
  );
  expect(screen.queryByTitle(/^作者:/)).not.toBeInTheDocument();
});

it.each([1, 3] as const)(
  "フェーズ%dの整理・評価では、上部のステップバーの「個人」から追加執筆へ戻る",
  (phaseNumber) => {
    const { props } = setup({
      phase: buildPhaseStep(3, phaseNumber),
      onRestartWriting: vi.fn(),
    });
    expect(
      screen.getAllByRole("button", { name: "個人に戻って書き足す" }),
    ).toHaveLength(1);
    expect(
      within(screen.getByTestId("board-control-hud")).queryByRole("button", {
        name: "個人に戻って書き足す",
      }),
    ).toBeNull();
    const controls = within(screen.getByTestId("board-step-bar"));
    fireEvent.click(
      controls.getByRole("button", { name: "個人に戻って書き足す" }),
    );
    const dialog = screen.getByRole("alertdialog", {
      name: "全員で「個人」に戻って、付箋を書き足しますか？",
    });
    expect(dialog).toHaveAccessibleDescription(
      "共有済みの付箋と下書きは残ります。",
    );
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "個人に戻って書き足す",
      }),
    );
    expect(props.onRestartWriting).toHaveBeenCalledOnce();
  },
);

describe("ステップバーを出さない狭い画面の追加執筆", () => {
  const original = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = original;
  });

  it("共有中は戻る操作を出さず、現在地はふだんの表示のまま", () => {
    setup({
      phase: buildPhaseStep(2),
      sharing: buildSharingState({ status: "active" }),
      onRestartWriting: vi.fn(),
    });

    expect(
      screen.queryByRole("button", { name: "個人に戻って書き足す" }),
    ).toBeNull();
    expect(screen.queryByTestId("board-location-restart")).toBeNull();
  });

  it.each([1, 3] as const)(
    "フェーズ%dの整理・評価でも、上部の現在地の「個人」から追加執筆へ戻る",
    (phaseNumber) => {
      setup({
        phase: buildPhaseStep(3, phaseNumber),
        onRestartWriting: vi.fn(),
      });

      expect(
        screen.queryByTestId("phase-loop-hud")?.textContent ?? "",
      ).not.toContain("個人に戻って書き足す");
      expect(
        within(screen.getByTestId("board-location-card")).getByRole("button", {
          name: "個人に戻って書き足す",
        }),
      ).toBeEnabled();
    },
  );

  it("共有の一巡後は、上部の現在地の「個人」から追加執筆へ戻り、下部には出さない", () => {
    const { props } = setup({
      phase: buildPhaseStep(2),
      sharing: buildSharingState({ status: "complete" }),
      onRestartWriting: vi.fn(),
    });

    expect(screen.queryByTestId("board-step-bar")).toBeNull();
    expect(
      screen.getAllByRole("button", { name: "個人に戻って書き足す" }),
    ).toHaveLength(1);
    const back = within(screen.getByTestId("board-location-card")).getByRole(
      "button",
      { name: "個人に戻って書き足す" },
    );
    expect(back).toHaveTextContent(/^個人$/);
    fireEvent.click(back);
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "個人に戻って書き足す",
      }),
    );
    expect(props.onRestartWriting).toHaveBeenCalledOnce();
  });
});

it("手のひらを選んでから追加執筆へ戻っても、入力欄から追加できる", () => {
  const notes = buildNotes(2);
  const { props, rerender } = setup({
    notes,
    interactions: buildInteractions(notes, []),
  });
  fireEvent.click(screen.getByRole("button", { name: "手のひらツール" }));
  rerender(
    <TestBoardView {...props} phase={buildPhaseStep(1)} isAdditionalWriting />,
  );
  const toolbar = screen.getByTestId("private-notes-toolbar");
  fireEvent.click(screen.getByTestId("private-notes-scroll"));
  expect(toolbar).toHaveAttribute("data-expanded", "true");
  submitPrivateNote("続けて書く本文");
  expect(toolbar).toHaveAttribute("data-expanded", "true");
  fireEvent.pointerDown(screen.getByTestId("board-scroller"));
  expect(toolbar).toHaveAttribute("data-expanded", "false");
  expect(screen.getByRole("textbox", { name: "付箋を書く" })).toBeVisible();
  expect(props.onAddPrivateNote).toHaveBeenCalledExactlyOnceWith(
    "続けて書く本文",
  );
});

// 速く振りながら離すと、ブラウザは「ボタンが離れた移動」（buttons=0）を離す合図より先に届け、
// Chrome はその移動の直前にポインターの捕捉を外す（計測の flick-release-*）。
// 捕捉が無いので、以後のイベントはカーソルの下の要素へ届く。
describe("離す合図より先に、捕捉を失ってボタンが離れた移動が届く入力", () => {
  function prepareNotes() {
    const notes = buildNotes(3);
    const interactions = buildInteractions(notes, []);
    const result = setup({ notes, interactions, phase: buildPhaseStep(3) });
    const viewport = screen.getByTestId("board-scroller");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600);
    const cards = screen.getAllByTestId("note-card");
    cards.forEach((card, index) => {
      card.getBoundingClientRect = () =>
        new DOMRect(100 + index * 100, 100, 80, 80);
    });
    const root = screen.getByTestId("room-board-view-root");
    return { ...result, viewport, cards, interactions, notes, root };
  }
  function startRectangle(viewport: HTMLElement) {
    fireEvent.pointerDown(viewport, {
      pointerId: 31,
      pointerType: "mouse",
      isPrimary: true,
      button: 0,
      buttons: 1,
      clientX: 90,
      clientY: 90,
    });
    fireEvent.pointerMove(viewport, {
      pointerId: 31,
      buttons: 1,
      clientX: 200,
      clientY: 150,
    });
    fireEvent.lostPointerCapture(viewport, { pointerId: 31 });
  }

  it.each(["盤面の上", "盤面の外"])(
    "範囲選択を%sで離すと、離した位置までの枠に入る付箋を選ぶ",
    (where) => {
      const { viewport, cards, root } = prepareNotes();
      const under = where === "盤面の上" ? viewport : root;
      startRectangle(viewport);
      fireEvent.pointerMove(under, {
        pointerId: 31,
        buttons: 0,
        clientX: 380,
        clientY: 180,
      });
      fireEvent.pointerUp(under, { pointerId: 31, clientX: 380, clientY: 180 });
      expect(viewport).toHaveAttribute("data-selection-count", "3");
      expect(cards.every((card) => card.dataset.selected === "true")).toBe(
        true,
      );
    },
  );

  it("Shift を押しながら付箋を押し、捕捉を失って付箋の外で離しても、ほかの付箋を選んだまま足す", () => {
    const { cards, viewport, root } = prepareNotes();
    clickNote(cards[0]);
    const surface = getNoteSurface(cards[1]);
    const at = { pointerId: 51, clientX: 210, clientY: 110, shiftKey: true };
    fireEvent.pointerDown(surface, { ...at, button: 0, buttons: 1 });
    fireEvent.lostPointerCapture(surface, { pointerId: 51 });
    fireEvent.pointerMove(root, { ...at, buttons: 0, clientX: 211 });
    fireEvent.pointerUp(root, { ...at, clientX: 211 });
    expect(viewport).toHaveAttribute("data-selection-count", "2");
  });

  it("範囲選択で離す合図が0.5秒届かないと、押す前の選択へ戻し、遅れて届いた合図で選ばない", () => {
    const { viewport, cards } = prepareNotes();
    clickNote(cards[2]);
    vi.useFakeTimers();
    try {
      startRectangle(viewport);
      fireEvent.pointerMove(viewport, {
        pointerId: 31,
        buttons: 0,
        clientX: 380,
        clientY: 180,
      });
      act(() => {
        vi.advanceTimersByTime(501);
      });
    } finally {
      vi.useRealTimers();
    }
    fireEvent.pointerUp(viewport, {
      pointerId: 31,
      clientX: 380,
      clientY: 180,
    });
    expect(viewport).toHaveAttribute("data-selection-count", "1");
    expect(cards[2]).toHaveAttribute("data-selected", "true");
  });

  it("捕捉を失った範囲選択は、盤面の外へ届いた pointercancel で押す前の選択へ戻し、枠を残さない", () => {
    const { viewport, cards, root } = prepareNotes();
    clickNote(cards[2]);
    startRectangle(viewport);
    fireEvent.pointerCancel(root, { pointerId: 31 });
    expect(viewport).toHaveAttribute("data-selection-count", "1");
    expect(
      screen.getByRole("button", { name: "手のひらツール" }),
    ).toBeEnabled();
  });

  function prepareVote() {
    const result = setup({ phase: buildPhaseStep(4), notes: buildNotes(1) });
    const note = screen.getByTestId("note-card");
    note.getBoundingClientRect = () => new DOMRect(100, 100, 200, 150);
    const elementFromPoint = vi
      .spyOn(document, "elementFromPoint")
      .mockReturnValue(note);
    const palette = screen.getByRole("button", {
      name: "客観 いいねシール 残り3票",
    });
    const root = screen.getByTestId("room-board-view-root");
    fireEvent.pointerDown(palette, {
      pointerId: 41,
      button: 0,
      clientX: 20,
      clientY: 20,
    });
    fireEvent.pointerMove(palette, {
      pointerId: 41,
      buttons: 1,
      clientX: 120,
      clientY: 140,
    });
    fireEvent.lostPointerCapture(palette, { pointerId: 41 });
    fireEvent.pointerMove(root, {
      pointerId: 41,
      buttons: 0,
      clientX: 150,
      clientY: 175,
    });
    return { ...result, root, elementFromPoint };
  }

  it("パレットから運んだ投票シールを、離した位置の付箋へ貼る", () => {
    const { props, root, elementFromPoint } = prepareVote();
    fireEvent.pointerUp(root, { pointerId: 41, clientX: 150, clientY: 175 });
    expect(props.onNoteVote).toHaveBeenCalledExactlyOnceWith(
      "note-1",
      "objective",
      0.25,
      0.5,
    );
    elementFromPoint.mockRestore();
  });

  it("投票シールを運んでいて離す合図が0.5秒届かないと取り消し、遅れて届いた合図で貼らない", () => {
    vi.useFakeTimers();
    try {
      const { props, root, elementFromPoint } = prepareVote();
      act(() => {
        vi.advanceTimersByTime(501);
      });
      fireEvent.pointerUp(root, { pointerId: 41, clientX: 150, clientY: 175 });
      expect(props.onNoteVote).not.toHaveBeenCalled();
      elementFromPoint.mockRestore();
    } finally {
      vi.useRealTimers();
    }
  });

  it("付箋を押して動き出す前に離すと、その付箋を選ぶ", () => {
    const { cards, interactions } = prepareNotes();
    const surface = getNoteSurface(cards[0]);
    fireEvent.pointerDown(surface, {
      pointerId: 51,
      button: 0,
      buttons: 1,
      clientX: 110,
      clientY: 110,
    });
    fireEvent.lostPointerCapture(surface, { pointerId: 51 });
    fireEvent.pointerMove(surface, {
      pointerId: 51,
      buttons: 0,
      clientX: 112,
      clientY: 111,
    });
    fireEvent.pointerUp(surface, { pointerId: 51, clientX: 112, clientY: 111 });
    expect(cards[0]).toHaveAttribute("data-selected", "true");
    expect(interactions.onNoteDragStart).not.toHaveBeenCalled();
  });

  it.each(["同じ付箋の上", "付箋の外"])(
    "付箋を押した直後に振って%sで離すと、押した位置を起点に移動を始め、離した位置で終える",
    (where) => {
      const { cards, interactions, root, notes } = prepareNotes();
      const surface = getNoteSurface(cards[0]);
      const under = where === "同じ付箋の上" ? surface : root;
      fireEvent.pointerDown(surface, {
        pointerId: 51,
        button: 0,
        buttons: 1,
        clientX: 110,
        clientY: 110,
      });
      fireEvent.lostPointerCapture(surface, { pointerId: 51 });
      fireEvent.pointerMove(under, {
        pointerId: 51,
        buttons: 0,
        clientX: 170,
        clientY: 140,
      });
      fireEvent.pointerUp(under, { pointerId: 51, clientX: 170, clientY: 140 });
      expect(interactions.onNoteDragStart).toHaveBeenCalledExactlyOnceWith(
        notes[0].id,
        expect.objectContaining({ clientX: 170, clientY: 140 }),
        { clientX: 110, clientY: 110 },
      );
      expect(interactions.onPointerEnd).toHaveBeenLastCalledWith(
        expect.objectContaining({ clientX: 170, clientY: 140 }),
      );
      expect(
        vi.mocked(interactions.onNoteDragStart).mock.invocationCallOrder[0],
      ).toBeLessThan(
        vi
          .mocked(interactions.onPointerEnd)
          .mock.invocationCallOrder.at(-1) as number,
      );
    },
  );

  it("付箋を押して離す合図が0.5秒届かないと押下を取り消し、遅れて届いた合図で選ばず、次の押下から動かせる", () => {
    const { cards, interactions } = prepareNotes();
    const surface = getNoteSurface(cards[0]);
    vi.useFakeTimers();
    try {
      fireEvent.pointerDown(surface, {
        pointerId: 51,
        button: 0,
        buttons: 1,
        clientX: 110,
        clientY: 110,
      });
      fireEvent.lostPointerCapture(surface, { pointerId: 51 });
      fireEvent.pointerMove(surface, {
        pointerId: 51,
        buttons: 0,
        clientX: 112,
        clientY: 111,
      });
      act(() => {
        vi.advanceTimersByTime(501);
      });
    } finally {
      vi.useRealTimers();
    }
    fireEvent.pointerUp(surface, { pointerId: 51, clientX: 112, clientY: 111 });
    expect(cards[0]).not.toHaveAttribute("data-selected");
    fireEvent.pointerDown(surface, {
      pointerId: 51,
      button: 0,
      buttons: 1,
      clientX: 110,
      clientY: 110,
    });
    fireEvent.pointerMove(surface, {
      pointerId: 51,
      buttons: 1,
      clientX: 150,
      clientY: 150,
    });
    expect(interactions.onNoteDragStart).toHaveBeenCalledOnce();
  });
});

describe("スマホ縦の付箋を直す（選ぶ → 下のシート → 大きなカード）", () => {
  it("共有の付箋をタップで選ぶと下のシートに「直す」が出て、大きなカードで直して閉じると保存する", () => {
    mockPhoneWidth();
    const onNoteContentChange = vi.fn();
    const onDraftChange = vi.fn();
    setup({
      phase: buildPhaseStep(2),
      notes: [buildNote({ id: "note-1", content: "元の本文", authorId: ME })],
      onNoteContentChange,
      onDraftChange,
    });
    clickNote(screen.getByTestId("note-card"));
    const sheet = screen.getByRole("dialog", { name: "選んだ付箋" });
    expect(within(sheet).getByTestId("board-sheet-note")).toHaveTextContent(
      "元の本文",
    );
    fireEvent.click(within(sheet).getByRole("button", { name: "直す" }));

    const editor = screen.getByRole("textbox", { name: "付箋を直す" });
    expect(editor).toHaveValue("元の本文");
    expect(editor).toHaveFocus();
    fireEvent.change(editor, { target: { value: "直した本文" } });
    expect(onDraftChange).toHaveBeenLastCalledWith("note-1", "直した本文");
    fireEvent.click(screen.getByRole("button", { name: "完了" }));
    expect(onNoteContentChange).toHaveBeenCalledWith("note-1", "直した本文");
    expect(
      screen.queryByRole("textbox", { name: "付箋を直す" }),
    ).not.toBeInTheDocument();
  });

  it("直して完了した後にシートを閉じると、直した付箋へフォーカスを戻す", () => {
    mockPhoneWidth();
    setup({
      phase: buildPhaseStep(2),
      notes: [buildNote({ id: "note-1", content: "元の本文", authorId: ME })],
    });
    const card = screen.getByTestId("note-card");
    clickNote(card);
    fireEvent.click(screen.getByRole("button", { name: "直す" }));
    fireEvent.click(screen.getByRole("button", { name: "完了" }));
    const sheet = screen.getByRole("dialog", { name: "選んだ付箋" });
    expect(sheet).toHaveFocus();

    fireEvent.click(within(sheet).getByRole("button", { name: "閉じる" }));
    expect(
      screen.queryByRole("dialog", { name: "選んだ付箋" }),
    ).not.toBeInTheDocument();
    expect(card.contains(document.activeElement)).toBe(true);
  });

  it("直せないステップ（投票）では選んでも「直す」を出さない", () => {
    mockPhoneWidth();
    setup({
      phase: buildPhaseStep(4),
      notes: [buildNote({ id: "note-1", content: "元の本文", authorId: ME })],
    });
    // 入ると持つイチオシを、押して手放す。
    fireEvent.click(
      screen.getByRole("button", { name: "主観 イチオシ！シール 残り1票" }),
    );
    clickNote(screen.getByTestId("note-card"));
    expect(
      screen.queryByRole("button", { name: "直す" }),
    ).not.toBeInTheDocument();
  });

  it("広い幅では選んでも下のシートを出さない", () => {
    setup({
      phase: buildPhaseStep(2),
      notes: [buildNote({ id: "note-1", content: "元の本文", authorId: ME })],
    });
    clickNote(screen.getByTestId("note-card"));
    expect(
      screen.queryByRole("dialog", { name: "選んだ付箋" }),
    ).not.toBeInTheDocument();
  });

  it("選んだ付箋をもう一度タップしても、盤面の小さな入力欄は開かない", () => {
    mockPhoneWidth();
    setup({
      phase: buildPhaseStep(2),
      notes: [buildNote({ id: "note-1", content: "元の本文", authorId: ME })],
    });
    const card = screen.getByTestId("note-card");
    clickNote(card);
    clickNote(card);
    expect(card).not.toHaveAttribute("data-editing");
    expect(
      screen.getByRole("dialog", { name: "選んだ付箋" }),
    ).toBeInTheDocument();
  });

  it("タイマーが止まっている間は選んでも「直す」を出さない", () => {
    mockPhoneWidth();
    setup({
      phase: buildPhaseStep(2),
      notes: [buildNote({ id: "note-1", content: "元の本文", authorId: ME })],
      timer: { status: "paused", remainingMs: 30_000, durationMs: 60_000 },
    });
    clickNote(screen.getByTestId("note-card"));
    expect(
      screen.queryByRole("button", { name: "直す" }),
    ).not.toBeInTheDocument();
  });
});

describe("スマホ縦のマイ付箋（下のシートと「出す」）", () => {
  const privateNote = buildNote({
    id: "private-1",
    visibility: "private",
    content: "出したい付箋",
  });
  function setupOwnTurn(onPublish = vi.fn(), currentIndex = 0) {
    setup({
      phase: buildPhaseStep(2),
      notes: [],
      interactions: {
        ...buildInteractions([], [privateNote]),
        onPrivateNotePublishToView: onPublish,
      },
      sharing: buildSharingState({ status: "active", currentIndex }),
    });
    return onPublish;
  }
  function selectPrivateNote() {
    const list = screen.getByTestId("private-notes-list");
    clickNote(within(list).getByTestId("note-card"));
  }

  it("自分の番は、シートの代わりに下へ並べた自分の付箋を押すと盤面へ出す（案 B）", () => {
    mockPhoneWidth();
    const onPublish = setupOwnTurn();
    expect(screen.queryByTestId("private-notes-dock")).not.toBeInTheDocument();
    expect(screen.queryByText("自分だけに表示")).not.toBeInTheDocument();
    fireEvent.click(
      within(screen.getByTestId("phone-own-notes-strip")).getByRole("button", {
        name: "「出したい付箋」を出す",
      }),
    );
    expect(onPublish).toHaveBeenCalledWith("private-1");
  });

  it("聞く番は自分の付箋もシートも出さない（案 B）", () => {
    mockPhoneWidth();
    setupOwnTurn(vi.fn(), 1);
    expect(screen.queryByTestId("private-notes-dock")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("phone-own-notes-strip"),
    ).not.toBeInTheDocument();
  });

  // 2 軸マップの共有（3-2）の自分の番は、置き先を選ぶので今のまま下のシートで見る。
  function setupMapOwnTurn() {
    setup({
      phase: buildPhaseStep(2, 3),
      notes: [],
      interactions: buildInteractions([], [privateNote]),
      sharing: buildSharingState({ status: "active", currentIndex: 0 }),
    });
  }

  it("2 軸マップの共有（3-2）も、聞く番はマイ付箋のシートを出さない", () => {
    mockPhoneWidth();
    setup({
      phase: buildPhaseStep(2, 3),
      notes: [],
      interactions: buildInteractions([], [privateNote]),
      sharing: buildSharingState({ status: "active", currentIndex: 1 }),
    });
    expect(screen.queryByTestId("private-notes-dock")).not.toBeInTheDocument();
  });

  it("マイ付箋の欄は下のシートになり、少しだけ見せる・全部見せるを切り替えられる", () => {
    mockPhoneWidth();
    setupMapOwnTurn();
    const toolbar = screen.getByTestId("private-notes-toolbar");
    expect(toolbar).toHaveAttribute("data-sheet", "true");
    const toggle = within(toolbar).getByRole("button", {
      name: "マイ付箋を全部見る",
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    // 少しだけ見せる間も、付箋は 1 段見えて選べる。
    expect(screen.getByTestId("private-notes-list")).toBeVisible();
    fireEvent.click(toggle);
    expect(
      within(toolbar).getByRole("button", { name: "マイ付箋を全部見る" }),
    ).toHaveAttribute("aria-expanded", "true");
  });

  it("つまみを指で引き上げると全部見せ、引き下げると少しだけ見せる", () => {
    mockPhoneWidth();
    setupMapOwnTurn();
    const toolbar = screen.getByTestId("private-notes-toolbar");
    const toggle = within(toolbar).getByRole("button", {
      name: "マイ付箋を全部見る",
    });
    const swipe = (fromY: number, toY: number) => {
      fireEvent.pointerDown(toggle, {
        pointerId: 7,
        pointerType: "touch",
        isPrimary: true,
        button: 0,
        clientX: 200,
        clientY: fromY,
      });
      fireEvent.pointerMove(toggle, {
        pointerId: 7,
        pointerType: "touch",
        isPrimary: true,
        clientX: 200,
        clientY: toY,
      });
      fireEvent.pointerUp(toggle, {
        pointerId: 7,
        pointerType: "touch",
        isPrimary: true,
        clientX: 200,
        clientY: toY,
      });
      // 指を離した後にブラウザが送る click では、もう一度切り替えない。
      fireEvent.click(toggle);
    };
    swipe(600, 540);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    swipe(540, 520);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    swipe(520, 600);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("タイマーが止まっている間は、自分の付箋を押しても出さない", () => {
    mockPhoneWidth();
    setup({
      phase: buildPhaseStep(2),
      notes: [],
      interactions: {
        ...buildInteractions([], [privateNote]),
        onPrivateNotePublishToView: vi.fn(),
      },
      sharing: buildSharingState({ status: "active", currentIndex: 0 }),
      timer: { status: "paused", remainingMs: 30_000, durationMs: 60_000 },
    });
    expect(
      screen.getByRole("button", { name: "「出したい付箋」を出す" }),
    ).toBeDisabled();
  });

  it.each([
    [1, 1],
    [2, 1],
    [3, 1],
  ] as const)(
    "%i-%i（個人ステップ）はスマホ縦でもシートにしない",
    (phaseNumber, step) => {
      mockPhoneWidth();
      setup({
        phase: buildPhaseStep(step, phaseNumber),
        notes: [],
        interactions: buildInteractions([], [privateNote]),
      });
      const toolbar = screen.queryByTestId("private-notes-toolbar");
      if (toolbar) expect(toolbar).not.toHaveAttribute("data-sheet");
    },
  );

  it("広い幅では今までどおり右の欄のままで、「出す」は出さない", () => {
    const onPublish = setupOwnTurn();
    expect(screen.getByTestId("private-notes-toolbar")).not.toHaveAttribute(
      "data-sheet",
    );
    selectPrivateNote();
    expect(
      screen.queryByRole("button", { name: "この付箋を出す" }),
    ).not.toBeInTheDocument();
    expect(onPublish).not.toHaveBeenCalled();
  });
});

describe("スマホ縦の 2 軸マップ（選んで置き先をタップ）", () => {
  it("3-3 でマップの付箋を選ぶと置き先を選ぶシートを出し、マップのタップで置く", () => {
    mockPhoneWidth();
    const onNotePlaceOnMap = vi.fn(() => true);
    const note = buildNote({ id: "note-1", content: "科目別の匿名質問箱" });
    setup({
      phase: buildPhaseStep(3, 3),
      notes: [note],
      interactions: { ...buildInteractions([note], []), onNotePlaceOnMap },
    });
    clickNote(screen.getByTestId("note-card"));
    const sheet = screen.getByRole("dialog", { name: "置き先を選ぶ" });
    expect(within(sheet).getByTestId("board-sheet-note")).toHaveTextContent(
      "科目別の匿名質問箱",
    );
    expect(sheet).toHaveTextContent("マップの置きたい所をタップ");
    fireEvent.click(screen.getByTestId("idea-value-feasibility-map-plane"), {
      clientX: 120,
      clientY: 80,
    });
    expect(onNotePlaceOnMap).toHaveBeenCalledWith("note-1", 120, 80);
    expect(
      screen.queryByRole("dialog", { name: "置き先を選ぶ" }),
    ).not.toBeInTheDocument();
  });

  it("スマホ縦の 3-3 も PC と同じマップの形で、下のカード（何枚目・あとで）を出さない", () => {
    mockPhoneWidth();
    const notes = [
      buildNote({ id: "note-1", content: "科目別の匿名質問箱", x: 50, y: 50 }),
      buildNote({ id: "note-2", content: "朝の5分で振り返る" }),
    ];
    setup({
      phase: buildPhaseStep(3, 3),
      notes,
      interactions: buildInteractions(notes, []),
    });
    expect(
      screen.getByTestId("idea-value-feasibility-map-plane"),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("idea-map-card-deck")).not.toBeInTheDocument();
    expect(screen.queryByText(/枚目/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "あとで" }),
    ).not.toBeInTheDocument();
  });

  it("指で押した背景のタップは、パンの開始として扱われても、動かさずに離せば置き先にする", () => {
    mockPhoneWidth();
    const onNotePlaceOnMap = vi.fn(() => true);
    const note = buildNote({ id: "note-1" });
    setup({
      phase: buildPhaseStep(3, 3),
      notes: [note],
      interactions: {
        ...buildInteractions([note], []),
        onNotePlaceOnMap,
        // 背景を指で押すと、カメラはパンを始めてクリックを抑える。
        consumePanClick: () => true,
      },
    });
    clickNote(screen.getByTestId("note-card"));
    const plane = screen.getByTestId("idea-value-feasibility-map-plane");
    // 押してから指を大きく動かした（パンした）ときは置かない。
    fireEvent.pointerDown(plane, {
      pointerId: 7,
      pointerType: "touch",
      isPrimary: true,
      clientX: 40,
      clientY: 40,
    });
    fireEvent.click(plane, { clientX: 120, clientY: 80, detail: 1 });
    expect(onNotePlaceOnMap).not.toHaveBeenCalled();
    // パンで選択が外れたら、選び直してから置く。
    clickNote(screen.getByTestId("note-card"));
    fireEvent.pointerDown(plane, {
      pointerId: 8,
      pointerType: "touch",
      isPrimary: true,
      clientX: 121,
      clientY: 79,
    });
    fireEvent.click(plane, { clientX: 120, clientY: 80, detail: 1 });
    expect(onNotePlaceOnMap).toHaveBeenCalledWith("note-1", 120, 80);
  });

  it("選んだ付箋の選択を外した後は、マップをタップしても置かない", async () => {
    mockPhoneWidth();
    const onNotePlaceOnMap = vi.fn(() => true);
    const note = buildNote({ id: "note-1" });
    setup({
      phase: buildPhaseStep(3, 3),
      notes: [note],
      interactions: { ...buildInteractions([note], []), onNotePlaceOnMap },
    });
    clickNote(screen.getByTestId("note-card"));
    await userEvent.click(
      within(screen.getByRole("dialog", { name: "置き先を選ぶ" })).getByRole(
        "button",
        { name: "閉じる" },
      ),
    );
    expect(
      screen.queryByRole("dialog", { name: "置き先を選ぶ" }),
    ).not.toBeInTheDocument();
    const plane = screen.getByTestId("idea-value-feasibility-map-plane");
    fireEvent.pointerDown(plane, {
      pointerType: "touch",
      clientX: 120,
      clientY: 80,
    });
    fireEvent.click(plane, { clientX: 120, clientY: 80, detail: 1 });
    expect(onNotePlaceOnMap).not.toHaveBeenCalled();
  });

  it("付箋を運んでいる途中のタップでは置かず、置けなかったときは選んだままにする", () => {
    mockPhoneWidth();
    const onNotePlaceOnMap = vi.fn(() => false);
    const note = buildNote({ id: "note-1" });
    const { rerender, props } = setup({
      phase: buildPhaseStep(3, 3),
      notes: [note],
      interactions: { ...buildInteractions([note], []), onNotePlaceOnMap },
    });
    clickNote(screen.getByTestId("note-card"));
    rerender(
      <RoomBoardView
        {...props}
        interactions={{ ...props.interactions, isNoteDragging: true }}
      />,
    );
    const plane = screen.getByTestId("idea-value-feasibility-map-plane");
    fireEvent.click(plane, { clientX: 120, clientY: 80, detail: 1 });
    expect(onNotePlaceOnMap).not.toHaveBeenCalled();
    rerender(<RoomBoardView {...props} />);
    // 運んでいる途中のタップで選択が外れていれば選び直す。
    if (!screen.queryByRole("dialog", { name: "置き先を選ぶ" }))
      clickNote(screen.getByTestId("note-card"));
    expect(
      screen.getByRole("dialog", { name: "置き先を選ぶ" }),
    ).toBeInTheDocument();
    fireEvent.click(plane, { clientX: 120, clientY: 80, detail: 1 });
    expect(onNotePlaceOnMap).toHaveBeenCalledWith("note-1", 120, 80);
    expect(
      screen.getByRole("dialog", { name: "置き先を選ぶ" }),
    ).toBeInTheDocument();
  });

  it("3-2 の自分の番にマイ付箋を選ぶと、マップのタップで出せると案内し、タップで出す", () => {
    mockPhoneWidth();
    const onNotePlaceOnMap = vi.fn(() => true);
    const privateNote = buildNote({
      id: "private-1",
      visibility: "private",
      content: "出したい案",
    });
    setup({
      phase: buildPhaseStep(2, 3),
      notes: [],
      interactions: {
        ...buildInteractions([], [privateNote]),
        onNotePlaceOnMap,
      },
      sharing: buildSharingState({ status: "active", currentIndex: 0 }),
    });
    const toolbar = screen.getByTestId("private-notes-toolbar");
    expect(toolbar).toHaveAttribute("data-sheet", "true");
    clickNote(
      within(screen.getByTestId("private-notes-list")).getByTestId("note-card"),
    );
    expect(toolbar).toHaveTextContent(
      "マップの置きたい所をタップすると出せます",
    );
    fireEvent.click(screen.getByTestId("idea-value-feasibility-map-plane"), {
      clientX: 120,
      clientY: 80,
    });
    expect(onNotePlaceOnMap).toHaveBeenCalledWith("private-1", 120, 80);
  });

  it("3-2 でマイ付箋を指で引いて出した後は、置き先のシートで盤面を隠さない", () => {
    mockPhoneWidth();
    const own = buildNote({
      id: "private-1",
      visibility: "private",
      content: "出したい案",
    });
    const { rerender, props } = setup({
      phase: buildPhaseStep(2, 3),
      notes: [],
      interactions: {
        ...buildInteractions([], [own]),
        onNotePlaceOnMap: vi.fn(() => true),
      },
      sharing: buildSharingState({ status: "active", currentIndex: 0 }),
    });
    const surface = getNoteSurface(
      within(screen.getByTestId("private-notes-list")).getByTestId("note-card"),
    );
    const pointer = { pointerId: 1, pointerType: "touch", buttons: 1 };
    fireEvent.pointerDown(surface, { ...pointer, clientX: 10, clientY: 60 });
    fireEvent.pointerMove(surface, { ...pointer, clientX: 10, clientY: 0 });
    const shared = { ...own, visibility: "shared" as const };
    rerender(
      <TestBoardView
        {...props}
        notes={[shared]}
        interactions={{
          ...props.interactions,
          ...buildInteractions([shared], []),
          onNotePlaceOnMap: vi.fn(() => true),
        }}
      />,
    );
    expect(screen.queryByTestId("selected-note-sheet")).toBeNull();
    expect(screen.queryByRole("dialog", { name: "置き先を選ぶ" })).toBeNull();
  });

  it("3-2 のスマホ縦は、1 段だけ見せるシートに常時の案内文を出さず、全部見せると出す", async () => {
    mockPhoneWidth();
    const privateNote = buildNote({ id: "private-1", visibility: "private" });
    setup({
      phase: buildPhaseStep(2, 3),
      notes: [],
      interactions: buildInteractions([], [privateNote]),
      sharing: buildSharingState({ status: "active", currentIndex: 0 }),
    });
    const toolbar = screen.getByTestId("private-notes-toolbar");
    // マップを収める高さを残すため。自分の番は上の案内で、置き方は付箋を選んだ後に示す。
    expect(toolbar).not.toHaveTextContent(
      "2軸マップの置きたい所をタップして出し",
    );
    await userEvent.click(
      within(toolbar).getByRole("button", { name: "マイ付箋を全部見る" }),
    );
    expect(toolbar).toHaveTextContent("2軸マップの置きたい所をタップして出し");
  });

  it("スマホ縦では発表の案内でマップを覆わない（今の発表者は上の帯の右端で示す。案 B）", () => {
    mockPhoneWidth();
    setup({
      phase: buildPhaseStep(2, 3),
      notes: [],
      sharing: buildSharingState({ status: "active", currentIndex: 0 }),
    });
    expect(screen.queryByTestId("sharing-current-presenter")).toBeNull();
  });

  it("広い幅でも発表の案内を全体表示の占有に数え、マップの上端の付箋を隠さない（#2468）", () => {
    setup({
      phase: buildPhaseStep(2, 3),
      notes: [],
      sharing: buildSharingState({ status: "active", currentIndex: 0 }),
    });
    expect(
      screen
        .getByTestId("sharing-current-presenter")
        .closest("[data-board-fit-edge]"),
    ).toHaveAttribute("data-board-fit-edge", "top");
  });

  it("広い幅ではマップの付箋を選んでもシートを出さず、タップで動かさない", () => {
    const onNotePlaceOnMap = vi.fn(() => true);
    const note = buildNote({ id: "note-1" });
    setup({
      phase: buildPhaseStep(3, 3),
      notes: [note],
      interactions: { ...buildInteractions([note], []), onNotePlaceOnMap },
    });
    clickNote(screen.getByTestId("note-card"));
    expect(
      screen.queryByRole("dialog", { name: "置き先を選ぶ" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("idea-value-feasibility-map-plane"));
    expect(onNotePlaceOnMap).not.toHaveBeenCalled();
  });
});

describe("スマホ縦の 1-3（選んだ付箋をグループへ移動）", () => {
  const groupA = [
    buildNote({ id: "a1", x: 0, y: 0, content: "通知が多すぎる" }),
    buildNote({ id: "a2", x: 220, y: 0, content: "大事な通知が埋もれる" }),
  ];
  const groupB = [
    buildNote({ id: "b1", x: 1000, y: 0, content: "朝の準備が遅れる" }),
    buildNote({ id: "b2", x: 1220, y: 0, content: "忘れ物をする" }),
  ];
  const lone = buildNote({ id: "lone", x: 500, y: 800, content: "ひとり" });
  const notes = [...groupA, ...groupB, lone];
  const cardOf = (id: string) => {
    const card = screen
      .getAllByTestId("note-card")
      .find((element) => element.getAttribute("data-note-id") === id);
    if (!card) throw new Error(`${id} の付箋がありません`);
    return card;
  };

  it("付箋を選ぶとシートにグループの一覧を出し、選んだグループの隣へ動かす", async () => {
    mockPhoneWidth();
    const onNoteMoveTo = vi.fn(() => true);
    setup({
      phase: buildPhaseStep(3),
      notes,
      groups: [{ id: "g-a", name: "通知の悩み", noteIds: ["a1", "a2"] }],
      interactions: { ...buildInteractions(notes, []), onNoteMoveTo },
    });
    clickNote(cardOf("lone"));
    const sheet = screen.getByRole("dialog", { name: "選んだ付箋" });
    const list = within(sheet).getByRole("group", { name: "グループへ移動" });
    expect(
      within(list).getByRole("button", { name: "通知の悩み" }),
    ).toBeInTheDocument();
    // 名前の無いグループは、盤面の枠と同じ「グループ A」で示す。
    await userEvent.click(
      within(list).getByRole("button", { name: "グループ A" }),
    );
    expect(onNoteMoveTo).toHaveBeenCalledTimes(1);
    const [id, x, y] = onNoteMoveTo.mock.calls[0] as unknown as [
      string,
      number,
      number,
    ];
    expect(id).toBe("lone");
    // 名前の無いグループ（b1・b2）の隣で、a のグループからは離れた所。
    expect(x).toBeGreaterThan(900);
    expect(y).toBeGreaterThanOrEqual(-200);
    // 動かした後も選んだままにし、どこへ動かしたかを知らせる（行き先が画面の外でも分かる）。
    expect(
      screen.getByRole("dialog", { name: "選んだ付箋" }),
    ).toHaveTextContent("「グループ A」へ動かしました");
  });

  it("指で引いて動かした付箋ではシートを出さず、タップすると出す", () => {
    mockPhoneWidth();
    setup({ phase: buildPhaseStep(3), notes });
    const surface = getNoteSurface(cardOf("lone"));
    const pointer = { pointerId: 1, pointerType: "touch", buttons: 1 };
    fireEvent.pointerDown(surface, { ...pointer, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(surface, { ...pointer, clientX: 60, clientY: 60 });
    fireEvent.pointerUp(surface, {
      ...pointer,
      buttons: 0,
      clientX: 60,
      clientY: 60,
    });
    expect(screen.queryByRole("dialog", { name: "選んだ付箋" })).toBeNull();
    clickNote(cardOf("lone"));
    expect(
      screen.getByRole("dialog", { name: "選んだ付箋" }),
    ).toBeInTheDocument();
  });

  it("スマホ縦の盤面は文字を選ばせず、書く欄の文字だけ選べるようにする。広い幅は変えない", () => {
    const setPhone = mockSwitchablePhoneWidth(true);
    setup({ phase: buildPhaseStep(3), notes });
    const root = screen.getByTestId("room-board-view-root");
    expect(root).toHaveClass("select-none", "[&_textarea]:select-text");
    act(() => setPhone(false));
    expect(root).not.toHaveClass("select-none");
  });

  it("3-1 の「考えるヒント」は、ヒントのボタンのシートから開く", async () => {
    mockPhoneWidth();
    const onOpenChange = vi.fn();
    setup({
      phase: buildPhaseStep(1, 3),
      notes: [],
      help: {
        kind: "idea",
        isOpen: false,
        tab: "write",
        onOpenChange,
        onTabChange: vi.fn(),
      },
    });
    await userEvent.click(screen.getByTestId("board-hint-button"));
    await userEvent.click(
      within(screen.getByTestId("board-hint-sheet")).getByRole("button", {
        name: "考えるヒント",
      }),
    );
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  it("「考えるヒント」を Escape で閉じると、消える札ではなくヒントのボタンへフォーカスを戻す", () => {
    mockPhoneWidth();
    const help = {
      kind: "idea" as const,
      isOpen: true,
      tab: "write" as const,
      onOpenChange: vi.fn(),
      onTabChange: vi.fn(),
    };
    const { rerender, props } = setup({
      phase: buildPhaseStep(1, 3),
      notes: [],
      help,
    });
    const toggle = screen.getByRole("button", { name: "考えるヒントを閉じる" });
    act(() => toggle.focus());
    fireEvent.keyDown(toggle, { key: "Escape" });
    expect(help.onOpenChange).toHaveBeenCalledWith(false);
    rerender(<TestBoardView {...props} help={{ ...help, isOpen: false }} />);
    expect(screen.getByTestId("board-hint-button")).toHaveFocus();
  });

  it("近くに置ける所が無いときは、指で引いて動かすよう知らせる", async () => {
    mockPhoneWidth();
    const onNoteMoveTo = vi.fn(() => true);
    // 行き先（a）の隣に置ける帯のすぐ外を、ほかの付箋の輪で囲む（輪は別のまとまり）。
    const h = getNoteHeight("", 16);
    const left = -224 - 30 - 200;
    const right = 420 + 224 + 30;
    const top = -(h + 24) - 30 - h;
    const bottom = h + (h + 24) + 30;
    const ring: ReturnType<typeof buildNote>[] = [];
    for (let x = left; x <= right; x += 220) {
      ring.push(buildNote({ id: `top-${x}`, x, y: top }));
      ring.push(buildNote({ id: `bottom-${x}`, x, y: bottom }));
    }
    for (let y = top; y <= bottom; y += h + 20) {
      ring.push(buildNote({ id: `left-${y}`, x: left, y }));
      ring.push(buildNote({ id: `right-${y}`, x: right, y }));
    }
    const crowded = [...groupA, ...ring, { ...lone, y: 1200 }];
    setup({
      phase: buildPhaseStep(3),
      notes: crowded,
      groups: [{ id: "g-a", name: "通知の悩み", noteIds: ["a1", "a2"] }],
      interactions: { ...buildInteractions(crowded, []), onNoteMoveTo },
    });
    clickNote(cardOf("lone"));
    const sheet = screen.getByRole("dialog", { name: "選んだ付箋" });
    await userEvent.click(
      within(
        within(sheet).getByRole("group", { name: "グループへ移動" }),
      ).getByRole("button", { name: "通知の悩み" }),
    );
    expect(onNoteMoveTo).not.toHaveBeenCalled();
    expect(sheet).toHaveTextContent("指で引いて動かしてください");
  });

  it("移動を元に戻している間は、グループの一覧を出さない", () => {
    mockPhoneWidth();
    setup({
      phase: buildPhaseStep(3),
      notes,
      groups: [],
      interactions: {
        ...buildInteractions(notes, []),
        onNoteMoveTo: vi.fn(() => true),
      },
      moveHistory: {
        undo: { label: "戻す", reason: null, disabled: false },
        redo: { label: "やり直す", reason: null, disabled: true },
        pending: true,
        onUndo: vi.fn(),
        onRedo: vi.fn(),
      },
    });
    clickNote(cardOf("lone"));
    expect(
      screen.queryByRole("group", { name: "グループへ移動" }),
    ).not.toBeInTheDocument();
  });

  it("広い幅では選んでもシートを出さない", () => {
    setup({
      phase: buildPhaseStep(3),
      notes,
      groups: [],
      interactions: {
        ...buildInteractions(notes, []),
        onNoteMoveTo: vi.fn(() => true),
      },
    });
    clickNote(cardOf("lone"));
    expect(
      screen.queryByRole("dialog", { name: "選んだ付箋" }),
    ).not.toBeInTheDocument();
  });
});

describe("スマホ縦の上段（ヒントくんと進め方をシートへ）", () => {
  // 終了時刻はテストごとに作る。ファイルを読み込んだ時刻から数えると、このファイルの実行が
  // 3 分を超えたとき（マシンが重いとき）に時間切れ後の表示になり、ヒントの文が変わって落ちる。
  const running = () => ({
    status: "running" as const,
    endsAt: Date.now() + 180_000,
    durationMs: 180_000,
  });

  it("広い幅では、先生の吹き出しを盤面に出し、ヒントのボタンは出さない", () => {
    setup({ phase: buildPhaseStep(1), timer: running() });
    expect(screen.getByTestId("board-character-bubble")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "ヒントと進め方" }),
    ).not.toBeInTheDocument();
  });

  it("広い幅では、ひらめはステップの裏からのぞき、話す間はそこを離れていつも1匹だけにする", () => {
    const visibleHirame = () =>
      screen
        .getAllByTestId("hirame")
        .filter((fish) => !fish.closest('[data-state="away"]'));
    setup({ phase: buildPhaseStep(1), timer: running() });
    const bar = within(screen.getByTestId("board-step-bar"));
    expect(bar.getByTestId("hirame-peek")).toHaveAttribute(
      "data-state",
      "away",
    );
    expect(visibleHirame()).toHaveLength(1);
  });

  it("誰かが発表している間は、発表者の案内と重なるのでのぞかせない", () => {
    setup({
      phase: buildPhaseStep(2),
      sharing: buildSharingState({ status: "active", currentIndex: 0 }),
    });
    expect(screen.getByTestId("board-step-bar")).toBeInTheDocument();
    expect(screen.queryByTestId("hirame-peek")).not.toBeInTheDocument();
  });

  it("誰かが発表している間は、一言が終わっても番が替わっても、ひらめが左上に居続ける", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const { rerender, props } = setup({
      phase: buildPhaseStep(2),
      sharing: buildSharingState({ status: "active", currentIndex: 0 }),
    });
    const actor = screen.getByTestId("board-character-actor");
    expect(screen.getByTestId("board-character-bubble")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(16_000));
    expect(
      screen.queryByTestId("board-character-bubble"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("board-character-actor")).toBe(actor);
    rerender(
      <TestBoardView
        {...props}
        sharing={buildSharingState({ status: "active", currentIndex: 1 })}
      />,
    );
    expect(screen.getByTestId("board-character-actor")).toBe(actor);
    expect(screen.getAllByTestId("hirame")).toHaveLength(1);
  });

  it("フェーズ2の最初の個人のステップでは、左下のヒントに居るのでのぞかせない", () => {
    setup({ phase: buildPhaseStep(1, 2), timer: { status: "idle" } });
    expect(screen.getByTestId("board-step-bar")).toBeInTheDocument();
    expect(screen.queryByTestId("hirame-peek")).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId("hmw-hint-hud")).getByTestId("hirame"),
    ).toBeInTheDocument();
  });

  it("スマホ縦では、先生を現在地の右の小さなボタンにし、押すとヒントと進め方をシートで出す", async () => {
    mockPhoneWidth();
    setup({ phase: buildPhaseStep(1), timer: running() });
    // 盤面の上に吹き出しの段を作らない。
    expect(screen.queryByTestId("board-character")).not.toBeInTheDocument();
    const button = screen.getByRole("button", { name: "ヒントと進め方" });
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    await userEvent.click(button);
    const sheet = screen.getByRole("dialog", { name: "ヒント" });
    expect(sheet).toHaveTextContent("最近困ったこと");
    await userEvent.click(
      within(sheet).getByRole("button", { name: "進め方を見る" }),
    );
    expect(
      screen.queryByRole("dialog", { name: "ヒント" }),
    ).not.toBeInTheDocument();
  });
});

// スマホ縦の投票は PC と同じシールの置き場を下に出し、シールを選んでから付箋をタップして貼る。
// カードをはらう投票はやめた（2026-12-07 のオーナーの実機での指摘）。
describe("スマホ縦の投票（シールを選んで付箋をタップ）", () => {
  function tapNote(index = 0) {
    const card = screen.getAllByTestId("note-card")[index];
    card.getBoundingClientRect = () => new DOMRect(100, 100, 200, 150);
    const surface = card.querySelector<HTMLElement>(
      "[data-canvas-note-surface]",
    );
    if (!surface) throw new Error("付箋の面がありません");
    fireEvent.click(surface, { clientX: 150, clientY: 175 });
  }

  it("下にシールの置き場を出し、カードは出さない", () => {
    mockPhoneWidth();
    setup({
      phase: buildPhaseStep(4, 3),
      notes: [buildNote({ id: "note-1" })],
    });
    expect(screen.getByTestId("vote-palette-hud")).toBeInTheDocument();
    expect(screen.queryByTestId("vote-swipe-deck")).not.toBeInTheDocument();
  });

  it("シールを選ぶと貼るモードになり、同じ付箋を続けてタップすると 1 枚に何票も貼れる", () => {
    mockPhoneWidth();
    const { props } = setup({
      phase: buildPhaseStep(4, 3),
      notes: [buildNote({ id: "note-1" }), buildNote({ id: "note-2" })],
    });
    fireEvent.click(
      screen.getByRole("button", { name: /客観 需要ありそうシール 残り/ }),
    );
    tapNote(0);
    tapNote(0);
    expect(props.onNoteVote).toHaveBeenCalledTimes(2);
    expect(props.onNoteVote).toHaveBeenNthCalledWith(
      2,
      "note-1",
      "objective",
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("シールを選んだまま自分のシールの上を指でタップしても、取り消さずに同じ付箋へもう 1 票貼る", () => {
    mockPhoneWidth();
    const { props } = setup({
      phase: buildPhaseStep(4, 3),
      notes: [
        buildNote({
          id: "note-1",
          dotVoteStickers: [
            { id: "own-sticker", kind: "objective", x: 0.25, y: 0.5 },
          ],
          dotVotes: {
            subjective: { ownCount: 0, votedByMe: false },
            objective: { ownCount: 1, votedByMe: true },
          },
        }),
      ],
    });
    fireEvent.click(
      screen.getByRole("button", { name: /客観 需要ありそうシール 残り/ }),
    );
    const card = screen.getByTestId("note-card");
    card.getBoundingClientRect = () => new DOMRect(100, 100, 200, 150);
    // 票の札は付箋の重なりと別の、前の層に描く（2 軸マップでも同じ）。
    const sticker = document.querySelector<HTMLElement>(
      '[data-testid^="board-vote-badge-"] [data-vote-own-badge] button:has([data-vote-sticker-id="own-sticker"])',
    );
    if (!sticker) throw new Error("自分のシールがありません");
    // 札の層の枠は付箋と同じ位置・大きさに置く。押した位置は、この枠から付箋の中の割合に直す。
    const frame = sticker.closest<HTMLElement>("[data-note-id]");
    if (!frame) throw new Error("札の枠がありません");
    frame.getBoundingClientRect = () => new DOMRect(100, 100, 200, 150);
    for (let tap = 0; tap < 2; tap += 1) {
      fireEvent.pointerDown(sticker, {
        pointerId: 9 + tap,
        pointerType: "touch",
        clientX: 150,
        clientY: 175,
      });
      fireEvent.pointerUp(sticker, {
        pointerId: 9 + tap,
        pointerType: "touch",
        clientX: 150,
        clientY: 175,
      });
      fireEvent.click(sticker, { clientX: 150, clientY: 175, detail: 1 });
    }
    expect(props.onNoteVoteStickerRemove).not.toHaveBeenCalled();
    expect(props.onNoteVoteRemove).not.toHaveBeenCalled();
    expect(props.onNoteVote).toHaveBeenCalledTimes(2);
    expect(props.onNoteVote).toHaveBeenLastCalledWith(
      "note-1",
      "objective",
      0.25,
      0.5,
    );
  });

  it("マウスで自分のシールの「取り消す」を押したときは、シールを選んでいても票を足さずに取り消す", () => {
    mockPhoneWidth();
    const { props } = setup({
      phase: buildPhaseStep(4, 3),
      notes: [
        buildNote({
          id: "note-1",
          dotVoteStickers: [
            { id: "own-sticker", kind: "objective", x: 0.25, y: 0.5 },
          ],
          dotVotes: {
            subjective: { ownCount: 0, votedByMe: false },
            objective: { ownCount: 1, votedByMe: true },
          },
        }),
      ],
    });
    fireEvent.click(
      screen.getByRole("button", { name: /客観 需要ありそうシール 残り/ }),
    );
    // 票の札は付箋の重なりと別の、前の層に描く（2 軸マップでも同じ）。
    const sticker = document.querySelector<HTMLElement>(
      '[data-testid^="board-vote-badge-"] [data-vote-own-badge] button:has([data-vote-sticker-id="own-sticker"])',
    );
    if (!sticker) throw new Error("自分のシールがありません");
    fireEvent.pointerDown(sticker, {
      pointerId: 12,
      pointerType: "mouse",
      clientX: 150,
      clientY: 175,
    });
    fireEvent.pointerUp(sticker, {
      pointerId: 12,
      pointerType: "mouse",
      clientX: 150,
      clientY: 175,
    });
    fireEvent.click(sticker, { clientX: 150, clientY: 175, detail: 1 });
    expect(props.onNoteVote).not.toHaveBeenCalled();
    expect(props.onNoteVoteStickerRemove).toHaveBeenCalledWith("own-sticker");
  });

  it("自分で手放したシールは、同じステップの間は持ち直さず、ステップに入り直すとまた持つ", () => {
    mockPhoneWidth();
    const note = buildNote({ id: "note-1" });
    const { props, rerender } = setup({
      phase: buildPhaseStep(4, 3),
      phaseRevision: 1,
      notes: [note],
    });
    const sticker = () =>
      screen.getByRole("button", { name: /主観 イチオシ！シール 残り/ });
    expect(sticker()).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(sticker(), { detail: 1 });
    rerender(<TestBoardView {...props} notes={[{ ...note, x: 40 }]} />);
    expect(sticker()).toHaveAttribute("aria-pressed", "false");
    rerender(<TestBoardView {...props} phaseRevision={2} />);
    expect(sticker()).toHaveAttribute("aria-pressed", "true");
  });

  it("指でタップして貼ったあと、指の位置にシールの影を残さない", () => {
    mockPhoneWidth();
    const { props } = setup({
      phase: buildPhaseStep(4, 3),
      notes: [buildNote({ id: "note-1" })],
    });
    const palette = screen.getByRole("button", {
      name: /客観 需要ありそうシール 残り/,
    });
    fireEvent.pointerDown(palette, {
      pointerId: 6,
      pointerType: "touch",
      clientX: 200,
      clientY: 780,
    });
    fireEvent.pointerUp(palette, {
      pointerId: 6,
      pointerType: "touch",
      clientX: 200,
      clientY: 780,
    });
    fireEvent.click(palette, { clientX: 200, clientY: 780, detail: 1 });
    expect(screen.queryByTestId("vote-stamp-cursor")).toBeNull();
    const card = screen.getAllByTestId("note-card")[0];
    card.getBoundingClientRect = () => new DOMRect(100, 100, 200, 150);
    const surface = card.querySelector<HTMLElement>(
      "[data-canvas-note-surface]",
    );
    if (!surface) throw new Error("付箋の面がありません");
    fireEvent.pointerDown(surface, {
      pointerId: 7,
      pointerType: "touch",
      clientX: 150,
      clientY: 175,
    });
    fireEvent.pointerUp(surface, {
      pointerId: 7,
      pointerType: "touch",
      clientX: 150,
      clientY: 175,
    });
    fireEvent.click(surface, { clientX: 150, clientY: 175, detail: 1 });
    expect(props.onNoteVote).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("vote-stamp-cursor")).toBeNull();
  });

  it("シールを選んでいない間は、付箋をタップしても貼らない", () => {
    mockPhoneWidth();
    const { props } = setup({
      phase: buildPhaseStep(4, 3),
      notes: [buildNote({ id: "note-1" })],
    });
    // 入ると持つイチオシを、押して手放す。
    fireEvent.click(
      screen.getByRole("button", { name: "主観 イチオシ！シール 残り1票" }),
    );
    tapNote(0);
    expect(props.onNoteVote).not.toHaveBeenCalled();
  });

  it("入るとイチオシを持ち、使い切ると客観のシールに持ち替えて、パレットを押さずに貼り続けられる", () => {
    mockPhoneWidth();
    const note = buildNote({ id: "note-1" });
    const { props, rerender } = setup({
      phase: buildPhaseStep(4, 3),
      notes: [note],
    });
    expect(
      screen.getByRole("button", { name: "主観 イチオシ！シール 残り1票" }),
    ).toHaveAttribute("aria-pressed", "true");
    tapNote(0);
    expect(props.onNoteVote).toHaveBeenLastCalledWith(
      "note-1",
      "subjective",
      expect.any(Number),
      expect.any(Number),
    );
    const votedNote = {
      ...note,
      dotVotes: {
        ...note.dotVotes,
        subjective: { ownCount: 1, votedByMe: true },
      },
    };
    rerender(
      <TestBoardView
        {...props}
        notes={[votedNote]}
        interactions={{ ...props.interactions, notes: [votedNote] }}
      />,
    );
    expect(
      screen.getByRole("button", { name: "客観 需要ありそうシール 残り3票" }),
    ).toHaveAttribute("aria-pressed", "true");
    tapNote(0);
    expect(props.onNoteVote).toHaveBeenLastCalledWith(
      "note-1",
      "objective",
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("広い画面では、入ってもシールを持たない", () => {
    setup({ phase: buildPhaseStep(4, 3), notes: [buildNote()] });
    expect(
      screen.getByRole("button", { name: "主観 イチオシ！シール 残り1票" }),
    ).toHaveAttribute("aria-pressed", "false");
  });
});

describe("盤面の寸法の変数を書く場所", () => {
  // 盤面の根元の変数は付箋の層まで引き継がれ、書くたびに付箋を含む中身全部のスタイルを
  // 計算し直させる（300 枚・CPU 等倍で 1 回約 9ms）。付箋の層が使わない変数は、使う入れ物へ書く。
  it("現在地・ヒントくん・左上の欄の位置は、根元でなく使う入れ物へ書く", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        switch (this.dataset.testid) {
          case "board-frame":
            return new DOMRect(0, 100, 1280, 700);
          case "board-location-slot":
            return new DOMRect(12, 110, 200, 40);
          case "board-control-hud":
            return new DOMRect(900, 110, 300, 56);
          default:
            return new DOMRect(0, 0, 0, 0);
        }
      },
    );

    setup({ phase: buildPhaseStep(1, 3) });

    const root = screen.getByTestId("room-board-view-root");
    const character = screen.getByTestId("board-character-slot");
    const header = screen.getByTestId("board-header-row");
    for (const name of [
      "--board-location-top",
      "--board-location-right",
      "--board-location-bottom",
      "--board-character-left",
      "--board-context-top",
    ])
      expect(root.style.getPropertyValue(name)).toBe("");
    expect(character.style.getPropertyValue("--board-location-top")).toBe(
      "110px",
    );
    expect(character.style.getPropertyValue("--board-location-right")).toBe(
      "212px",
    );
    expect(character.style.getPropertyValue("--board-character-left")).not.toBe(
      "",
    );
    expect(header.style.getPropertyValue("--board-context-top")).not.toBe("");
  });
});

describe("フリーボードで板の付箋をその場で直す", () => {
  it("ほかの人が書いた付箋も、選んでもう一度押すと付箋の中で直せ、Enter で確定する", () => {
    const onNoteContentChange = vi.fn();
    setup({
      phase: { kind: "free" },
      notes: [buildNote({ authorId: "someone-else", content: "最初" })],
      onNoteContentChange,
    });
    const [card] = screen.getAllByTestId("note-card");
    clickNote(card);
    clickNote(card);
    expect(card).toHaveAttribute("data-editing");
    const textarea = within(card).getByRole("textbox");
    fireEvent.change(textarea, { target: { value: "直した" } });
    fireEvent.keyDown(textarea, { key: "Enter" });

    expect(onNoteContentChange).toHaveBeenCalledWith("note-1", "直した");
  });

  it("票が入った付箋（直せない印）は編集に入らない", () => {
    setup({
      phase: { kind: "free" },
      notes: [buildNote({ contentLocked: true })],
    });
    const [card] = screen.getAllByTestId("note-card");
    clickNote(card);
    clickNote(card);
    expect(card).not.toHaveAttribute("data-editing");
  });
});

// 板の図形と文字。送った操作をそのまま受け取ったことにして、置いた物を手元の状態に反映する（RoomDO の代わり）。
function ShapeBoardHarness(props: RoomBoardViewProps) {
  const [shapes, setShapes] = useState<BoardShape[]>([]);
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
              authorId: "11111111-1111-4111-8111-111111111111",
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
    <TestBoardView
      {...props}
      shapeBoard={{ shapes: controller.shapes, controller }}
    />
  );
}

describe("フリーボードの図形と文字", () => {
  function prepareShapes() {
    const notes = buildNotes(1);
    const { props, rerender } = setup({
      notes,
      interactions: buildInteractions(notes, []),
      phase: { kind: "free" },
      onAddStroke: vi.fn(),
    });
    rerender(<ShapeBoardHarness {...props} />);
    return { props, rerender };
  }
  function placedShapes() {
    return [
      ...screen.getByTestId("board-shapes").querySelectorAll("[data-shape-id]"),
    ];
  }

  it("図形の道具で押すと既定の大きさで置き、選択の道具に戻って置いた物が選ばれる", () => {
    prepareShapes();
    fireEvent.click(screen.getByRole("button", { name: "図形" }));
    const bar = screen.getByTestId("shape-tool-options");
    fireEvent.click(within(bar).getByRole("button", { name: "三角" }));
    const surface = screen.getByTestId("shape-surface");
    fireEvent.pointerDown(surface, {
      pointerId: 1,
      clientX: 200,
      clientY: 200,
    });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 200, clientY: 200 });
    expect(placedShapes()).toHaveLength(1);
    expect(placedShapes()[0]).toHaveAttribute("data-shape-kind", "triangle");
    expect(screen.getByTestId("board-scroller")).toHaveAttribute(
      "data-interaction-tool",
      "select",
    );
    expect(screen.queryByTestId("shape-surface")).toBeNull();
    // 左の「図形」の絵は最後に使った形になり、選んだ物のメニューが出る。
    expect(screen.getByTestId("board-shape-actions")).toBeInTheDocument();
  });

  it("スマホ縦では、2段の選んだ物のメニューが上の帯に隠れるなら図形の下に出す", () => {
    mockPhoneWidth();
    prepareShapes();
    fireEvent.click(screen.getByRole("button", { name: "図形" }));
    const surface = screen.getByTestId("shape-surface");
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 60, clientY: 150 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 160, clientY: 250 });
    expect(screen.getByTestId("board-shape-actions-anchor")).toHaveAttribute(
      "data-placement",
      "below",
    );
  });

  it("選んだ物のメニューで色を変え、消すで消す", () => {
    prepareShapes();
    fireEvent.click(screen.getByRole("button", { name: "図形" }));
    const surface = screen.getByTestId("shape-surface");
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 120, clientY: 90 });
    const menu = screen.getByTestId("board-shape-actions");
    fireEvent.click(within(menu).getByRole("button", { name: "赤" }));
    expect(within(menu).getByRole("button", { name: "赤" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(within(menu).getByRole("button", { name: "消す" }));
    expect(placedShapes()).toHaveLength(0);
    expect(screen.queryByTestId("board-shape-actions")).toBeNull();
  });

  it("文字の道具で押すとその場で打てる。変換の確定の Enter では置かず、空なら置かない", () => {
    prepareShapes();
    fireEvent.click(screen.getByRole("button", { name: "文字" }));
    const surface = screen.getByTestId("shape-surface");
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 50, clientY: 50 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 50, clientY: 50 });
    const field = screen.getByRole("textbox", { name: "文字" });
    fireEvent.change(field, { target: { value: "にほんご" } });
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });
    expect(placedShapes()).toHaveLength(0);
    fireEvent.change(field, { target: { value: "日本語" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(placedShapes()).toHaveLength(1);
    expect(placedShapes()[0]).toHaveTextContent("日本語");

    // 空のまま打ち終えたら置かない。
    fireEvent.click(screen.getByRole("button", { name: "文字" }));
    const next = screen.getByTestId("shape-surface");
    fireEvent.pointerDown(next, { pointerId: 2, clientX: 300, clientY: 300 });
    fireEvent.pointerUp(next, { pointerId: 2, clientX: 300, clientY: 300 });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "文字" }), {
      key: "Escape",
    });
    expect(placedShapes()).toHaveLength(1);
  });

  it("置いた文字をダブルクリックで直せる", () => {
    prepareShapes();
    fireEvent.click(screen.getByRole("button", { name: "文字" }));
    const surface = screen.getByTestId("shape-surface");
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 50, clientY: 50 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 50, clientY: 50 });
    const field = screen.getByRole("textbox", { name: "文字" });
    fireEvent.change(field, { target: { value: "まえ" } });
    fireEvent.keyDown(field, { key: "Enter" });
    fireEvent.doubleClick(placedShapes()[0]);
    const editor = screen.getByRole("textbox", { name: "文字" });
    expect(editor).toHaveValue("まえ");
    fireEvent.change(editor, { target: { value: "あと" } });
    fireEvent.keyDown(editor, { key: "Enter" });
    expect(placedShapes()).toHaveLength(1);
    expect(placedShapes()[0]).toHaveTextContent("あと");
  });

  it("選択の道具のまま何もない所をダブルクリックすると、その場で文字を打てる", () => {
    prepareShapes();
    fireEvent.doubleClick(screen.getByTestId("board-canvas"), {
      clientX: 300,
      clientY: 200,
    });
    const field = screen.getByRole("textbox", { name: "文字" });
    fireEvent.change(field, { target: { value: "メモ" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(placedShapes()).toHaveLength(1);
    expect(placedShapes()[0]).toHaveTextContent("メモ");
  });

  it("打っている途中に別の所で文字を始めても、打っていた文字は置く", () => {
    prepareShapes();
    fireEvent.click(screen.getByRole("button", { name: "文字" }));
    const surface = screen.getByTestId("shape-surface");
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 50, clientY: 50 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 50, clientY: 50 });
    fireEvent.change(screen.getByRole("textbox", { name: "文字" }), {
      target: { value: "まえ" },
    });
    // 欄の外を押しても blur が起きない端末（iPad）を考え、blur を起こさずに次の所を押す。
    fireEvent.click(screen.getByRole("button", { name: "文字" }));
    const next = screen.getByTestId("shape-surface");
    fireEvent.pointerDown(next, { pointerId: 2, clientX: 300, clientY: 300 });
    fireEvent.pointerUp(next, { pointerId: 2, clientX: 300, clientY: 300 });
    expect(placedShapes()).toHaveLength(1);
    expect(placedShapes()[0]).toHaveTextContent("まえ");
    const field = screen.getByRole("textbox", { name: "文字" });
    expect(field).toHaveValue("");
    fireEvent.change(field, { target: { value: "あと" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(placedShapes()).toHaveLength(2);
  });

  it("流れに沿って進めるときは、文字と図形の道具を出さない", () => {
    const { props, rerender } = prepareShapes();
    expect(screen.getByRole("button", { name: "図形" })).toBeInTheDocument();
    rerender(<ShapeBoardHarness {...props} phase={buildPhaseStep(3)} />);
    expect(screen.queryByRole("button", { name: "図形" })).toBeNull();
    expect(screen.queryByRole("button", { name: "文字" })).toBeNull();
  });
});

// 付箋のコメント（ADR 0070）。書く・共有のステップ以外で、道具の列から付箋に補足を書き添える。
// 付箋には件数だけを常に出し、中身は印を押すか、コメントの道具で付箋を押したときだけ出す。
describe("付箋のコメント", () => {
  const OTHERS = NOTE_COMMENT_OTHERS_FIXTURE;
  const MINE = NOTE_COMMENT_MINE_FIXTURE;
  function commentedNotes() {
    const [first, second] = buildNotes(2);
    return [{ ...first, comments: [OTHERS, MINE] }, second] as Note[];
  }
  function setupComments(
    overrides: Partial<Parameters<typeof RoomBoardView>[0]> = {},
  ) {
    return setup({
      phase: buildPhaseStep(3),
      notes: commentedNotes(),
      onNoteCommentAdd: vi.fn(),
      onNoteCommentDelete: vi.fn(),
      ...overrides,
    });
  }

  it.each([
    ["整理", 3, true],
    ["投票", 4, true],
    ["決定", 5, true],
    ["書く", 1, false],
    ["共有", 2, false],
  ] as const)("%sのステップの道具の列と付箋の印", (_name, step, available) => {
    setupComments({ phase: buildPhaseStep(step) });
    expect(screen.queryAllByRole("button", { name: "コメント" })).toHaveLength(
      available ? 1 : 0,
    );
    expect(
      screen.queryAllByRole("button", { name: "コメント 2 件" }),
    ).toHaveLength(available ? 1 : 0);
  });

  it("付箋には件数だけを出し、コメントの無い付箋には印を出さず、中身は押すまで出さない", () => {
    setupComments();
    expect(screen.getAllByTestId("note-comment-badge")).toHaveLength(1);
    expect(screen.queryByText("通学中の話です")).not.toBeInTheDocument();
    expect(screen.queryByText("週 3 回くらい")).not.toBeInTheDocument();
  });

  it("印を押すとその付箋のコメントが出て、自分のコメントだけ消せる", () => {
    const { props } = setupComments();
    fireEvent.click(screen.getByRole("button", { name: "コメント 2 件" }));
    const panel = screen.getByRole("dialog", { name: "付箋のコメント" });
    expect(
      within(panel)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["通学中の話です", "週 3 回くらい"]);
    // 誰が書いたかの手がかり（参加者の名前）を欄に出さない。
    for (const member of props.members)
      expect(within(panel).queryByText(member.name)).not.toBeInTheDocument();
    const remove = within(panel).getAllByRole("button", {
      name: "コメントを消す",
    });
    expect(remove).toHaveLength(1);
    fireEvent.click(remove[0] as HTMLElement);
    expect(props.onNoteCommentDelete).toHaveBeenCalledExactlyOnceWith(MINE.id);
  });

  it("コメントを開いた数を、読むために開いたか書くために開いたかだけで数える（本文は送らない）", () => {
    captureAnalyticsEvent.mockClear();
    setupComments();
    fireEvent.click(screen.getByRole("button", { name: "コメント 2 件" }));
    expect(captureAnalyticsEvent).toHaveBeenCalledExactlyOnceWith(
      "note_comment_opened",
      { mode: "read" },
    );
    fireEvent.click(screen.getByRole("button", { name: "コメント" }));
    fireEvent.click(
      screen.getByRole("button", { name: "付箋 2 にコメントを書く" }),
    );
    expect(captureAnalyticsEvent).toHaveBeenLastCalledWith(
      "note_comment_opened",
      { mode: "write" },
    );
    expect(JSON.stringify(captureAnalyticsEvent.mock.calls)).not.toContain(
      "通学中の話です",
    );
  });

  it("印から開いて書く欄に入ったあとでも、同じ印を押すと閉じる", () => {
    setupComments({ onNoteCommentAdd: vi.fn() });
    const badge = screen.getByRole("button", { name: "コメント 2 件" });
    fireEvent.click(badge);
    const panel = screen.getByRole("dialog", { name: "付箋のコメント" });
    act(() =>
      within(panel).getByRole("textbox", { name: "コメントを書く" }).focus(),
    );
    fireEvent.pointerDown(badge);
    act(() => badge.focus());
    fireEvent.click(badge);
    expect(
      screen.queryByRole("dialog", { name: "付箋のコメント" }),
    ).not.toBeInTheDocument();
  });

  it("コメントの道具を選んで付箋を押すと、その付箋に書いて送れる", () => {
    const { props } = setupComments();
    const tool = screen.getByRole("button", { name: "コメント" });
    fireEvent.click(tool);
    expect(tool).toHaveAttribute("aria-pressed", "true");
    // コメントのまだ無い付箋にも書ける。
    fireEvent.click(
      screen.getByRole("button", { name: "付箋 2 にコメントを書く" }),
    );
    const panel = screen.getByRole("dialog", { name: "付箋のコメント" });
    const input = within(panel).getByRole("textbox", {
      name: "コメントを書く",
    });
    fireEvent.change(input, { target: { value: "補足です" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(props.onNoteCommentAdd).toHaveBeenCalledExactlyOnceWith(
      "note-2",
      "補足です",
    );
  });

  it("コメントの道具をもう一度押すか Escape で、書くモードを抜ける", () => {
    setupComments();
    const tool = screen.getByRole("button", { name: "コメント" });
    fireEvent.click(tool);
    expect(
      screen.getAllByRole("button", { name: /にコメントを書く$/ }),
    ).toHaveLength(2);
    fireEvent.click(tool);
    expect(tool).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.queryByRole("button", { name: /にコメントを書く$/ }),
    ).not.toBeInTheDocument();
    fireEvent.click(tool);
    fireEvent.keyDown(tool, { key: "Escape" });
    expect(tool).toHaveAttribute("aria-pressed", "false");
  });

  it("決定のステップでコメントの道具を持っている間は、付箋を押しても決めない", () => {
    const { props } = setupComments({ phase: buildPhaseStep(5) });
    fireEvent.click(screen.getByRole("button", { name: "コメント" }));
    fireEvent.click(
      screen.getByRole("button", { name: "付箋 1 にコメントを書く" }),
    );
    expect(props.onNoteDecide).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "付箋のコメント" }),
    ).toBeInTheDocument();
  });

  // ほかの人の盤面には自分のカーソルが名前つきで出る。書いている間も出すと、
  // コメントが付いた瞬間に付箋の上にいた人が分かってしまう。
  it("コメントを書いている間は、自分のカーソルをほかの人の盤面から隠す", () => {
    const notes = commentedNotes();
    const onCursorHiddenChange = vi.fn();
    const interactions = {
      ...buildInteractions(notes, []),
      onCursorHiddenChange,
    };
    setupComments({ notes, interactions });
    expect(onCursorHiddenChange).toHaveBeenLastCalledWith(false);
    const tool = screen.getByRole("button", { name: "コメント" });
    fireEvent.click(tool);
    expect(onCursorHiddenChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(tool);
    expect(onCursorHiddenChange).toHaveBeenLastCalledWith(false);
    // 印から開いて読み書きしている間も同じ。閉じると元に戻る。
    const badge = screen.getByRole("button", { name: "コメント 2 件" });
    fireEvent.click(badge);
    expect(onCursorHiddenChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(badge);
    expect(onCursorHiddenChange).toHaveBeenLastCalledWith(false);
  });

  it("つながっていない間は読むだけで、書く欄と消すボタンを出さない", () => {
    setupComments({ connectionStatus: "connecting" });
    fireEvent.click(screen.getByRole("button", { name: "コメント 2 件" }));
    const panel = screen.getByRole("dialog", { name: "付箋のコメント" });
    expect(within(panel).getByText("通学中の話です")).toBeInTheDocument();
    expect(within(panel).queryByRole("textbox")).not.toBeInTheDocument();
    expect(
      within(panel).queryByRole("button", { name: "コメントを消す" }),
    ).not.toBeInTheDocument();
  });

  // スマホ縦のシートは外を押しても閉じないので、ほかのシートを開いたらコメントのシートを閉じる。
  it("スマホ縦の決定のステップで、コメントのシートを開いたまま候補を押すと、シートを挟まずに決める", () => {
    mockPhoneWidth();
    const { props } = setupComments({ phase: buildPhaseStep(5) });
    fireEvent.click(screen.getByRole("button", { name: "コメント 2 件" }));
    expect(screen.getByTestId("note-comment-sheet")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "採用する付箋: 付箋 2" }),
    );
    expect(props.onNoteDecide).toHaveBeenCalledOnce();
    expect(
      screen.queryByRole("dialog", { name: "採用する付箋" }),
    ).not.toBeInTheDocument();
  });

  it("スマホ縦のフリーボードで、コメントのシートを開いたまま付箋を選ぶと、選んだ付箋のシートだけを出す", () => {
    mockPhoneWidth();
    const [first, second] = buildNotes(2);
    setupComments({
      phase: { kind: "free" },
      notes: [
        { ...first, comments: [OTHERS] },
        { ...second, authorId: ME },
      ] as Note[],
    });
    fireEvent.click(screen.getByRole("button", { name: "コメント 1 件" }));
    expect(screen.getByTestId("note-comment-sheet")).toBeInTheDocument();
    clickNote(screen.getAllByTestId("note-card")[1] as HTMLElement);
    expect(
      screen.getByRole("dialog", { name: "選んだ付箋" }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("note-comment-sheet")).not.toBeInTheDocument();
  });

  it("スマホ縦のフリーボードで、コメントのシートを開いたままペンに持ち替えられ、シートは閉じる", () => {
    mockPhoneWidth();
    setupComments({ phase: { kind: "free" }, onAddStroke: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: "コメント 2 件" }));
    expect(screen.getByTestId("note-comment-sheet")).toBeInTheDocument();
    const pen = screen.getByRole("button", { name: "ペン" });
    fireEvent.click(pen);
    expect(pen).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByTestId("note-comment-sheet")).not.toBeInTheDocument();
  });

  it("スマホ縦では、道具の列のコメントから付箋を押すと下のシートで書ける", () => {
    mockPhoneWidth();
    const { props } = setupComments();
    fireEvent.click(screen.getByRole("button", { name: "コメント" }));
    fireEvent.click(
      screen.getByRole("button", { name: "付箋 1 にコメントを書く" }),
    );
    const sheet = screen.getByTestId("note-comment-sheet");
    expect(within(sheet).getByText("通学中の話です")).toBeInTheDocument();
    const input = within(sheet).getByRole("textbox", {
      name: "コメントを書く",
    });
    fireEvent.change(input, { target: { value: "スマホから" } });
    fireEvent.click(
      within(sheet).getByRole("button", { name: "コメントを送る" }),
    );
    expect(props.onNoteCommentAdd).toHaveBeenCalledExactlyOnceWith(
      "note-1",
      "スマホから",
    );
  });
});

// 案 B：スマホ縦の聞く番は、フォロー中の帯と画面のふちの色を出さない。
// 自分で盤面を動かしたときだけ、下に「発表に戻る」を出す。
describe("スマホ縦の発表の追従（案 B）", () => {
  const sharing = buildSharingState({ status: "active", currentIndex: 1 });

  it("フォロー中の帯と画面のふちの色を出さない", () => {
    mockPhoneWidth();
    setup({
      phase: buildPhaseStep(2),
      sharing,
      isFollowingPresenterView: true,
      presenterViewName: "発表する人",
      presenterViewColor: "blue",
      onUnfollowPresenterView: vi.fn(),
    });
    expect(screen.queryByText("発表する人さんをフォロー中")).toBeNull();
    expect(screen.queryByRole("button", { name: "フォローを外す" })).toBeNull();
    expect(screen.queryByTestId("presenter-view-frame")).toBeNull();
  });

  it("発表者にも「みんなもこの画面を見ています」を出さない", () => {
    mockPhoneWidth();
    setup({
      phase: buildPhaseStep(2),
      sharing,
      isPresenterViewOwner: true,
      isPresenterViewFollowedByOthers: true,
      presenterViewColor: "blue",
    });
    expect(screen.queryByText("みんなもこの画面を見ています")).toBeNull();
    expect(screen.queryByTestId("presenter-view-frame")).toBeNull();
  });

  it("フォローを外れたら「発表に戻る」で戻れる", () => {
    mockPhoneWidth();
    const onFollowPresenterView = vi.fn();
    setup({
      phase: buildPhaseStep(2),
      sharing,
      canFollowPresenterView: true,
      presenterViewColor: "blue",
      onFollowPresenterView,
    });
    expect(
      screen.queryByRole("button", { name: "発表者をフォロー" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "発表に戻る" }));
    expect(onFollowPresenterView).toHaveBeenCalledOnce();
  });

  it("広い幅では今のままフォロー中の帯を出す", () => {
    setup({
      phase: buildPhaseStep(2),
      sharing,
      isFollowingPresenterView: true,
      presenterViewName: "発表する人",
      presenterViewColor: "blue",
      onUnfollowPresenterView: vi.fn(),
    });
    expect(screen.getByText("発表する人さんをフォロー中")).toBeInTheDocument();
    expect(screen.getByTestId("presenter-view-frame")).toBeInTheDocument();
  });
});
