import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import {
  buildMembers,
  buildSharingState,
} from "@/contracts/room-protocol.fixture";
import { NOTE_COLOR_NAMES } from "@/features/room-members";
import * as facilitationGuide from "../logic/facilitation-guide";
import { stepGuideSeenStorageKey } from "../logic/step-guide-seen";
import { STEP_BAR_FOLDED_STORAGE_KEY } from "../logic/use-step-bar-folded";
import { mockPhoneWidth } from "../logic/use-wide-board.fixture";
import { StartPhaseProvider } from "../molecules/skipped-steps-context";
import { RoomBoardHeader } from "./room-board-header";

const ME = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  localStorage.setItem(stepGuideSeenStorageKey(ME, "1-1"), "seen");
  for (const step of ["1-2", "1-3", "1-4", "1-5", "2-1", "3-1", "3-3"])
    localStorage.setItem(stepGuideSeenStorageKey(ME, step), "seen");
});

// 接続中の参加者（進行の条件そのものを検証しないシナリオ用）。
function connectedProgress(members: ReturnType<typeof buildMembers>) {
  return {
    progressRevision: 2,
    connectedUserIds: members.map(({ userId }) => userId),
  };
}

function setupProps(
  overrides: Partial<Parameters<typeof RoomBoardHeader>[0]> = {},
) {
  return {
    hmwDecidedIssue: null,
    decidedHmw: null,
    inviteCode: "AB12CD",
    inviteUrl: "https://idea-flow.example/invite/AB12CD",
    phase: buildPhaseStep(1),
    timer: { status: "idle" } as const,
    timerServerOffsetMs: 0,

    isDisconnected: false,
    connectionStatus: "open" as const,
    members: buildMembers(2, ME),
    currentUserId: ME,

    isNextPhasePending: false,
    isNextPhaseBlocked: false as const,
    hasFinalDecision: false,
    outcomePublished: false,
    onPublishOutcome: vi.fn(),
    isLeaving: false,

    onLeaveClick: vi.fn(),
    onNextPhase: vi.fn(),
    onTimerStart: vi.fn(),
    onTimerPause: vi.fn(),
    onTimerResume: vi.fn(),
    onTimerExtend: vi.fn(),
    onTimerStop: vi.fn(),
    ...overrides,
  };
}

function setup(overrides: Partial<Parameters<typeof RoomBoardHeader>[0]> = {}) {
  const props = setupProps(overrides);
  render(<RoomBoardHeader {...props} />);
  return props;
}

function openRoomMenu() {
  fireEvent.click(screen.getByRole("button", { name: "ルームメニューを開く" }));
}

async function advanceOnboardingSlide() {
  const dialog = screen.getByRole("dialog");
  const currentTitle = within(dialog).getByRole("heading").textContent ?? "";
  const slideContent = screen.getByTestId("step-one-onboarding-slide-content");
  fireEvent.click(screen.getByRole("button", { name: "次へ" }));
  expect(slideContent).toHaveAttribute("data-slide-transition", "moving");
  expect(within(dialog).getByRole("heading")).toHaveTextContent(currentTitle);
  await waitFor(() =>
    expect(slideContent).toHaveAttribute("data-slide-transition", "idle"),
  );
}

async function returnToOnboardingSlide(index: number, title: string) {
  const slideContent = screen.getByTestId("step-one-onboarding-slide-content");
  fireEvent.click(
    screen.getByRole("button", { name: `${index + 1}枚目に戻る` }),
  );
  expect(slideContent).toHaveAttribute("data-slide-transition", "moving");
  await waitFor(() =>
    expect(slideContent).toHaveAttribute("data-slide-transition", "idle"),
  );
  expect(screen.getByRole("dialog", { name: title })).toBeVisible();
}

describe("RoomBoardHeader", () => {
  it("1-1以外は進め方ガイドを表示せず、規定時間で自動開始する", async () => {
    const props = setup({
      phase: buildPhaseStep(3),
      progress: {
        ...connectedProgress(buildMembers(2, ME)),
        connectedUserIds: [ME],
      },
    });
    expect(screen.queryByTestId("step-guide")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(props.onTimerStart).toHaveBeenCalledWith(240_000),
    );
  });
  it("アイデアから始めた部屋は、最初の 3-1 で案内を閉じてからタイマーを始める", async () => {
    localStorage.removeItem(stepGuideSeenStorageKey(ME, "3-1"));
    const props = setupProps({
      phase: buildPhaseStep(1, 3),
      progress: {
        ...connectedProgress(buildMembers(2, ME)),
        connectedUserIds: [ME],
      },
    });
    render(
      <StartPhaseProvider startPhase={3}>
        <RoomBoardHeader {...props} />
      </StartPhaseProvider>,
    );
    const guide = await screen.findByRole("dialog", {
      name: "テーマに答える解決策を、1枚に1つ書こう。",
    });
    expect(guide).toBeVisible();
    expect(props.onTimerStart).not.toHaveBeenCalled();
    fireEvent.keyDown(guide, { key: "Escape" });
    await waitFor(() => expect(props.onTimerStart).toHaveBeenCalledTimes(1));
  });
  it("待機室で変えた時間があれば、その時間で自動開始する", async () => {
    const props = setup({
      phase: buildPhaseStep(3),
      stepMinutes: { "1-3": 7, "2-3": 1 },
      progress: {
        ...connectedProgress(buildMembers(2, ME)),
        connectedUserIds: [ME],
      },
    });
    await waitFor(() =>
      expect(props.onTimerStart).toHaveBeenCalledWith(420_000),
    );
  });
  it("ホスト不在なら接続中の参加者が案内終了後に規定時間で自動開始する", async () => {
    const props = setupProps({
      phase: buildPhaseStep(3),

      progress: {
        ...connectedProgress(buildMembers(1, ME)),
      },
    });
    render(<RoomBoardHeader {...props} />);
    await waitFor(() =>
      expect(props.onTimerStart).toHaveBeenCalledExactlyOnceWith(240_000),
    );
  });
  it("案内終了後にホストが切断しても代表参加者だけが開始を引き継ぐ", async () => {
    const firstUserId = "00000000-0000-4000-8000-000000000000";
    const members = buildMembers(2, ME);
    members[1] = { ...members[1], userId: firstUserId };
    const progress = {
      ...connectedProgress(members),
      connectedUserIds: [firstUserId, ME],
    };
    const props = setupProps({
      phase: buildPhaseStep(3),

      progress,
      members,
    });
    const view = render(<RoomBoardHeader {...props} />);
    expect(screen.queryByTestId("step-guide")).not.toBeInTheDocument();
    expect(props.onTimerStart).not.toHaveBeenCalled();
    view.rerender(
      <RoomBoardHeader
        {...props}
        progress={{ ...progress, connectedUserIds: [ME] }}
      />,
    );
    await waitFor(() =>
      expect(props.onTimerStart).toHaveBeenCalledExactlyOnceWith(240_000),
    );
    view.rerender(
      <RoomBoardHeader
        {...props}
        progress={{ ...progress, connectedUserIds: [ME], progressRevision: 3 }}
      />,
    );
    expect(props.onTimerStart).toHaveBeenCalledTimes(1);
  });
  it("ホスト不在でも別の参加者が開始担当なら自動開始を送らない", async () => {
    const members = buildMembers(2, ME);
    members[1] = {
      ...members[1],
      userId: "00000000-0000-4000-8000-000000000000",
    };
    const props = setupProps({
      members,
      phase: buildPhaseStep(3),
      progress: {
        ...connectedProgress(members),
        connectedUserIds: [ME, "00000000-0000-4000-8000-000000000000"],
      },
    });
    render(<RoomBoardHeader {...props} />);
    expect(screen.queryByTestId("step-guide")).not.toBeInTheDocument();
    expect(props.onTimerStart).not.toHaveBeenCalled();
  });
  it("規定時間の案内を変更すると未開始の表示と手動開始も同じ時間になる", () => {
    const guide = facilitationGuide.getFacilitationGuide(buildPhaseStep(3));
    if (!guide) throw new Error("工程の案内がありません");
    const spy = vi
      .spyOn(facilitationGuide, "getFacilitationGuide")
      .mockReturnValue({ ...guide, durationMinutes: 9 });
    try {
      const props = setup({
        phase: buildPhaseStep(3),
      });
      expect(screen.getByRole("timer")).toHaveTextContent("09:00");
      fireEvent.click(screen.getByTestId("room-timer"));
      expect(props.onTimerStart).toHaveBeenCalledWith(540_000);
    } finally {
      spy.mockRestore();
    }
  });
  it("共有中は発表者の「次の人へ」で即時交代し、ほかの進行ボタンを表示しない", () => {
    const props = setup({
      phase: buildPhaseStep(2),
      sharing: buildSharingState({ status: "active", currentIndex: 0 }),
      timer: {
        status: "running",
        durationMs: 180_000,
        endsAt: Date.now() + 180_000,
      },
      onSharingAdvance: vi.fn(),
    });
    fireEvent.click(screen.getByRole("button", { name: "次の人へ" }));
    expect(props.onSharingAdvance).toHaveBeenCalledExactlyOnceWith("done");
    // 発表の途中は、交代の操作は「次の人へ」の1つだけにする。
    expect(screen.getAllByRole("button", { name: "次の人へ" })).toHaveLength(1);
    expect(
      screen.queryByRole("button", { name: /共有を終える|次のステップへ/ }),
    ).not.toBeInTheDocument();
  });
  describe("共有付箋を出し切った後の完了操作への誘導", () => {
    it.each([1, 2, 3] as const)(
      "%i-2では付箋を出し切った発表者を誘導し、押下で誘導を止める",
      (phase) => {
        const onSharingAdvance = vi.fn();
        const props = setupProps({
          phase: buildPhaseStep(2, phase),
          sharing: buildSharingState({ status: "active", currentIndex: 0 }),
          onSharingAdvance,
        });
        const { rerender } = render(<RoomBoardHeader {...props} />);
        const button = screen.getByRole("button", { name: "次の人へ" });

        expect(button).not.toHaveAttribute("data-sharing-completion-cue");
        rerender(<RoomBoardHeader {...props} hasNoUnsharedNotes />);

        expect(button).toHaveAttribute("data-sharing-completion-cue");
        expect(button).toBeEnabled();
        fireEvent.click(button);
        expect(onSharingAdvance).toHaveBeenCalledExactlyOnceWith("done");
        expect(button).not.toHaveAttribute("data-sharing-completion-cue");
      },
    );

    it("初めから付箋がないときは発表開始後に誘導し、付箋を戻すか発表者が替わると止める", () => {
      const sharing = buildSharingState({
        status: "active",
        currentIndex: 0,
      });
      const props = setupProps({
        phase: buildPhaseStep(2),
        sharing,
        onSharingAdvance: vi.fn(),
        hasNoUnsharedNotes: true,
      });
      const { rerender } = render(
        <RoomBoardHeader
          {...props}
          sharing={{ ...sharing, startsAt: Date.now() + 1000 }}
        />,
      );
      const button = screen.getByRole("button", { name: "次の人へ" });
      expect(button).not.toHaveAttribute("data-sharing-completion-cue");
      expect(button).toBeDisabled();

      rerender(<RoomBoardHeader {...props} />);
      expect(button).toHaveAttribute("data-sharing-completion-cue");

      rerender(<RoomBoardHeader {...props} hasNoUnsharedNotes={false} />);
      expect(button).not.toHaveAttribute("data-sharing-completion-cue");
      rerender(<RoomBoardHeader {...props} />);
      expect(button).toHaveAttribute("data-sharing-completion-cue");

      rerender(
        <RoomBoardHeader
          {...props}
          sharing={{ ...sharing, currentIndex: 1 }}
        />,
      );
      // ほかの人の番では、発表者本人の操作なので出さない。
      expect(screen.queryByRole("button", { name: "次の人へ" })).toBeNull();
    });

    it("「次の人へ」を押した後は、同じ発表中に一時切断から復帰しても誘導を出し直さない", () => {
      const props = setupProps({
        phase: buildPhaseStep(2),
        sharing: buildSharingState({ status: "active", currentIndex: 0 }),
        onSharingAdvance: vi.fn(),
        hasNoUnsharedNotes: true,
      });
      const { rerender } = render(<RoomBoardHeader {...props} />);
      const button = screen.getByRole("button", { name: "次の人へ" });
      expect(button).toHaveAttribute("data-sharing-completion-cue");
      fireEvent.click(button);

      rerender(<RoomBoardHeader {...props} isDisconnected />);
      rerender(<RoomBoardHeader {...props} />);

      expect(button).toBeEnabled();
      expect(button).not.toHaveAttribute("data-sharing-completion-cue");

      rerender(<RoomBoardHeader {...props} hasNoUnsharedNotes={false} />);
      rerender(<RoomBoardHeader {...props} />);
      expect(button).toHaveAttribute("data-sharing-completion-cue");
    });

    it.each([
      ["切断中", { isDisconnected: true }],
      ["完了操作を受け付けない状態", { onSharingAdvance: undefined }],
    ] as const)("%sでは付箋がなくても誘導しない", (_, overrides) => {
      setup({
        phase: buildPhaseStep(2),
        sharing: buildSharingState({ status: "active", currentIndex: 0 }),
        onSharingAdvance: vi.fn(),
        hasNoUnsharedNotes: true,
        ...overrides,
      });
      expect(
        screen.getByRole("button", { name: "次の人へ" }),
      ).not.toHaveAttribute("data-sharing-completion-cue");
    });
  });
  it("発表待ちの参加者には共有の完了（次の人へ）を出さない", () => {
    setup({
      phase: buildPhaseStep(2),
      sharing: buildSharingState({ status: "active", currentIndex: 1 }),
      timer: { status: "ended", durationMs: 180_000 },
      onSharingAdvance: vi.fn(),
    });
    expect(screen.queryByRole("button", { name: "次の人へ" })).toBeNull();
  });
  it.each([
    ["自分は使い切り、ほかの人の票が残っている", [ME], true],
    ["自分は 1 票だけ入れ、誰も票を使い切っていない", [], true],
    ["誰も 1 票も入れていない", [], false],
  ])(
    "接続中が 2 人の投票のステップで%sときも「次のステップへ」を押せて目立たせず、押すと onNextPhase を呼ぶ",
    (_label, completedVoterIds, hasCastVote) => {
      const members = buildMembers(2, ME);
      const { onNextPhase } = setup({
        phase: buildPhaseStep(4),
        members,
        progress: connectedProgress(members),
        completedVoterIds,
        hasCastVote,
        timer: { status: "ended", durationMs: 300_000 },
      });
      const button = screen.getByRole("button", { name: "次のステップへ" });
      expect(button).toBeEnabled();
      // 票がそろっていない間は目を引かない。
      expect(button).not.toHaveAttribute("data-emphasized");
      fireEvent.click(button);
      expect(onNextPhase).toHaveBeenCalledOnce();
    },
  );
  it("投票のステップで接続中の全員が票を使い切ると、「次のステップへ」を目立たせる", () => {
    const members = buildMembers(2, ME);
    setup({
      phase: buildPhaseStep(4),
      members,
      progress: connectedProgress(members),
      completedVoterIds: members.map(({ userId }) => userId),
    });
    const button = screen.getByRole("button", { name: "次のステップへ" });
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute("data-emphasized");
  });
  it("接続中が自分 1 人なら、1 票も入れていなくても「次のステップへ」を押せ、1 票入れると目立たせる", () => {
    const members = buildMembers(1, ME);
    const props = setupProps({
      phase: buildPhaseStep(4),
      members,
      progress: connectedProgress(members),
      completedVoterIds: [],
      hasCastVote: false,
    });
    const { rerender } = render(<RoomBoardHeader {...props} />);
    const button = screen.getByRole("button", { name: "次のステップへ" });
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute("data-emphasized");
    rerender(<RoomBoardHeader {...props} hasCastVote />);
    expect(
      screen.getByRole("button", { name: "次のステップへ" }),
    ).toHaveAttribute("data-emphasized");
    // 票を使い切ったわけではないので、投票完了の印は出さない。
    expect(screen.queryByTestId("vote-completion-indicator")).toBeNull();
  });
  it("成果公開が切断中に無効なときは強調しない", () => {
    setup({
      phase: buildPhaseStep(5, 3),
      hasFinalDecision: true,
      timer: { status: "ended", durationMs: 300_000 },
      isDisconnected: true,
    });
    const button = screen.getByRole("button", { name: "再接続中…" });
    expect(button).toBeDisabled();
    expect(button).not.toHaveAttribute("data-emphasized");
  });
  it("採用前に切断しても、1-5・2-4 と同じく再接続を待っていると示す", () => {
    setup({
      phase: buildPhaseStep(5, 3),
      hasFinalDecision: false,
      isDisconnected: true,
    });
    expect(screen.getByRole("button", { name: "再接続中…" })).toBeDisabled();
  });
  it.each([1, 3, 4].map((step) => ({ step })))(
    "step=$step : 工程固有の条件を満たしていればワンクリックで進行を求め、確認ダイアログを開かない",
    ({ step }) => {
      const members = buildMembers(3, ME);
      const props = setup({
        phase: buildPhaseStep(step),
        members,
        completedVoterIds: members.map(({ userId }) => userId),
        progress: connectedProgress(members),
      });

      fireEvent.click(screen.getByRole("button", { name: "次のステップへ" }));

      expect(props.onNextPhase).toHaveBeenCalledOnce();
      expect(screen.queryByRole("alertdialog")).toBeNull();
    },
  );

  it.each([4, 5])(
    "3-%iも問いと課題を畳んだ共通のマップ用参照欄を使う",
    (step) => {
      setup({
        phase: buildPhaseStep(step, 3),
        decidedHmw: "どうすれば全員が参加できるだろうか？",
        hmwDecidedIssue: "発言する人が偏る",
      });

      // 帯に見えている本文も、見える順で読み上げ名に含める（WCAG 2.5.3）。
      const question = screen.getByRole("button", {
        name: "決定した問い どうすれば全員が参加できるだろうか？",
      });
      const issue = screen.getByRole("button", {
        name: "決定した課題 発言する人が偏る",
      });
      expect(question).toHaveAttribute("aria-expanded", "false");
      expect(issue).toHaveAttribute("aria-expanded", "false");
      fireEvent.click(question);
      expect(
        screen.getByTestId("board-reference-hmw-popover"),
      ).toHaveTextContent("どうすれば全員が参加できるだろうか？");
      fireEvent.click(issue);
      expect(question).toHaveAttribute("aria-expanded", "false");
      expect(
        screen.getByTestId("board-reference-issue-popover"),
      ).toHaveTextContent("発言する人が偏る");
    },
  );

  it("3-2と3-3で同じマップ用ヘッダー配置を使う", () => {
    setup({ phase: buildPhaseStep(2, 3) });
    expect(screen.getByTestId("board-header-row")).toHaveAttribute(
      "data-map-workspace",
      "true",
    );
  });

  it("1-1の初回に3枚の説明スライドを順に表示し、最後の「はじめる」で閉じる", async () => {
    const inviteCode = "ONBOARD1";
    localStorage.removeItem(stepGuideSeenStorageKey(ME, "1-1"));
    const props = setupProps({
      progress: {
        ...connectedProgress(buildMembers(2, ME)),
        connectedUserIds: [ME],
      },
      inviteCode,
    });
    const { rerender } = render(
      <RoomBoardHeader {...props} phase={buildPhaseStep(1, 1)} />,
    );

    expect(
      await screen.findByRole("dialog", {
        name: "最近あった困ったことを付箋に書き出そう。",
      }),
    ).toBeVisible();
    expect(
      screen.getByRole("listitem", { name: "1枚目 / 全3枚" }),
    ).toBeVisible();
    expect(screen.queryByText("工程 1-1")).not.toBeInTheDocument();

    await advanceOnboardingSlide();
    expect(
      await screen.findByRole("dialog", {
        name: "1枚に1つ、困ったことを書こう。",
      }),
    ).toBeVisible();
    expect(
      screen.getByRole("listitem", { name: "2枚目 / 全3枚" }),
    ).toBeVisible();
    expect(
      screen.getByText(/話題が変わったら、別の付箋に書きましょう/),
    ).toBeVisible();
    expect(
      screen.getByRole("img", {
        name: "付箋を書く欄に本文を入力し、付箋を追加する操作",
      }),
    ).toBeVisible();

    await advanceOnboardingSlide();
    expect(
      await screen.findByRole("dialog", {
        name: "タイマーの時間内にできるだけ多く書き出そう",
      }),
    ).toBeVisible();
    expect(
      screen.getByRole("listitem", { name: "3枚目 / 全3枚" }),
    ).toBeVisible();
    const dialog = screen.getByRole("dialog");
    const guideButton = screen.getByTestId("step-one-onboarding-trigger");
    if (!guideButton) throw new Error("進め方ボタンが見つかりません");
    vi.spyOn(dialog, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 64, 800, 500),
    );
    vi.spyOn(guideButton, "getBoundingClientRect").mockReturnValue(
      new DOMRect(350, 0, 100, 36),
    );
    fireEvent.click(screen.getByRole("button", { name: "はじめる" }));
    expect(dialog).toHaveAttribute("data-closing-to-guide", "true");
    expect(dialog.style.getPropertyValue("--guide-target-x")).toBe("0px");
    expect(dialog.style.getPropertyValue("--guide-target-y")).toBe("-296px");
    expect(dialog).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(props.onTimerStart).toHaveBeenCalledWith(180000);
    rerender(<RoomBoardHeader {...props} phase={buildPhaseStep(1, 1)} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("一度開いたステップガイドは、別のルームで同じステップに入っても自動表示しない", async () => {
    const userId = "33333333-3333-4333-8333-333333333333";
    const firstRoom = render(
      <RoomBoardHeader
        {...setupProps({
          inviteCode: "FIRST-ROOM",
          currentUserId: userId,
          phase: buildPhaseStep(3),
        })}
      />,
    );
    expect(
      await screen.findByRole("dialog", {
        name: "似ている困りごとを集めよう。",
      }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    firstRoom.unmount();

    setup({
      inviteCode: "SECOND-ROOM",
      currentUserId: userId,
      phase: buildPhaseStep(3),
    });

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("1-1の「進め方」から初回表示後の説明スライドを再度開ける", async () => {
    const inviteCode = "MANUAL1";
    localStorage.setItem(stepGuideSeenStorageKey(ME, "1-1"), "seen");
    setup({ inviteCode, phase: buildPhaseStep(1, 1) });

    const openGuide = screen.getByRole("button", { name: "進め方" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(openGuide);
    expect(
      await screen.findByRole("dialog", {
        name: "最近あった困ったことを付箋に書き出そう。",
      }),
    ).toBeVisible();

    await advanceOnboardingSlide();
    await advanceOnboardingSlide();
    expect(
      screen.getByRole("dialog", {
        name: "タイマーの時間内にできるだけ多く書き出そう",
      }),
    ).toBeVisible();
    const dialog = screen.getByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "はじめる" }));
    expect(dialog).toHaveAttribute("data-closing-to-guide", "true");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(openGuide);
    expect(
      await screen.findByRole("dialog", {
        name: "最近あった困ったことを付箋に書き出そう。",
      }),
    ).toBeVisible();
  });

  it("タイマーが時間切れの間だけ、中央のステップバーに次への矢印を出す", () => {
    const props = setupProps({
      phase: buildPhaseStep(1, 1),
      timer: { status: "ended", durationMs: 180_000 },
    });
    const { rerender } = render(<RoomBoardHeader {...props} />);
    const trail = screen.getByTestId("phase-step-trail");
    expect(
      within(trail).getByRole("img", {
        name: "次の「共有」へ進めます",
      }),
    ).toBeVisible();

    rerender(
      <RoomBoardHeader
        {...props}
        timer={{
          status: "running",
          endsAt: Date.now() + 60_000,
          durationMs: 60_000,
        }}
      />,
    );
    expect(
      within(trail).queryByRole("img", { name: /へ進めます$/ }),
    ).not.toBeInTheDocument();
  });

  it("共有の途中で発表者の時間が切れても、次のステップへの矢印は出さない", () => {
    setup({
      phase: buildPhaseStep(2, 1),
      sharing: buildSharingState({ status: "active", currentIndex: 0 }),
      timer: { status: "ended", durationMs: 180_000 },
    });

    expect(
      within(screen.getByTestId("phase-step-trail")).queryByRole("img", {
        name: /へ進めます$/,
      }),
    ).not.toBeInTheDocument();
  });

  it("中央のステップバーの今のステップから進め方を開き、閉じるとそのステップへフォーカスを戻す", async () => {
    localStorage.setItem(stepGuideSeenStorageKey(ME, "1-1"), "seen");
    setup({ inviteCode: "TRAIL-GUIDE", phase: buildPhaseStep(1, 1) });

    const stepButton = within(screen.getByTestId("phase-step-trail")).getByRole(
      "button",
      { name: "「個人」の進め方を開く" },
    );
    fireEvent.click(stepButton);
    expect(
      await screen.findByRole("dialog", {
        name: "最近あった困ったことを付箋に書き出そう。",
      }),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(stepButton).toHaveFocus();
  });

  it("スライドの進捗から前のスライドへ戻れる", async () => {
    const inviteCode = "ONBOARD-BACK";
    localStorage.setItem(stepGuideSeenStorageKey(ME, "1-1"), "seen");
    setup({ inviteCode, phase: buildPhaseStep(1, 1) });

    fireEvent.click(screen.getByRole("button", { name: "進め方" }));
    await screen.findByRole("dialog", {
      name: "最近あった困ったことを付箋に書き出そう。",
    });
    await advanceOnboardingSlide();
    await advanceOnboardingSlide();

    await returnToOnboardingSlide(
      0,
      "最近あった困ったことを付箋に書き出そう。",
    );
    expect(
      screen.getByRole("listitem", { name: "1枚目 / 全3枚" }),
    ).toHaveAttribute("aria-current", "step");
    expect(screen.getByRole("button", { name: "次へ" })).toBeVisible();
  });

  it("スライドの進捗表示はドット列の幅を保つ", async () => {
    const inviteCode = "ONBOARD-PROGRESS-WIDTH";
    localStorage.setItem(stepGuideSeenStorageKey(ME, "1-1"), "seen");
    setup({ inviteCode, phase: buildPhaseStep(1, 1) });

    fireEvent.click(screen.getByRole("button", { name: "進め方" }));
    await screen.findByRole("dialog", {
      name: "最近あった困ったことを付箋に書き出そう。",
    });

    const progressButtons = screen.getAllByRole("button", {
      name: /枚目に戻る/,
    });
    expect(progressButtons).toHaveLength(3);
    for (const button of progressButtons) {
      expect(button).toHaveClass("w-fit");
      expect(button).not.toHaveClass("w-8");
    }
  });

  it("アニメーション終了を受け取れない環境でもスライドを長く隠さない", async () => {
    const inviteCode = "ONBOARD-QUICK";
    localStorage.setItem(stepGuideSeenStorageKey(ME, "1-1"), "seen");
    setup({ inviteCode, phase: buildPhaseStep(1, 1) });

    fireEvent.click(screen.getByRole("button", { name: "進め方" }));
    await screen.findByRole("dialog", {
      name: "最近あった困ったことを付箋に書き出そう。",
    });

    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole("button", { name: "次へ" }));
      await act(async () => {
        vi.advanceTimersByTime(300);
      });

      expect(
        screen.getByTestId("step-one-onboarding-slide-content"),
      ).toHaveAttribute("data-slide-transition", "idle");
    } finally {
      vi.useRealTimers();
    }
  });

  it("はじめるのモーションが終わった時点でスライドを閉じる", async () => {
    const inviteCode = "ONBOARD-CLOSE";
    localStorage.setItem(stepGuideSeenStorageKey(ME, "1-1"), "seen");
    setup({ inviteCode, phase: buildPhaseStep(1, 1) });

    fireEvent.click(screen.getByRole("button", { name: "進め方" }));
    await screen.findByRole("dialog", {
      name: "最近あった困ったことを付箋に書き出そう。",
    });
    await advanceOnboardingSlide();

    const dialog = screen.getByRole("dialog");
    await advanceOnboardingSlide();
    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole("button", { name: "はじめる" }));
      await act(async () => {
        vi.advanceTimersByTime(380);
      });

      expect(screen.queryByRole("dialog")).toBeNull();
      expect(dialog).toHaveInlineStyle({ animation: "none", opacity: "0" });
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["1-2", 2, 1],
    ["1-3", 3, 1],
    ["1-4", 4, 1],
    ["1-5", 5, 1],
    ["2-1", 1, 2],
    ["3-1", 1, 3],
    ["3-2", 2, 3],
    ["3-3", 3, 3],
  ] as const)("%sの初回は対象工程だけ案内を表示する", (label, step, phase) => {
    localStorage.removeItem(stepGuideSeenStorageKey(ME, label));
    setup({
      phase: buildPhaseStep(step, phase),
    });

    if (label === "3-2") {
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.getByRole("button", { name: "進め方" })).toBeVisible();
    } else {
      expect(screen.getByRole("dialog")).toBeVisible();
    }
  });

  it("初回の個人作業ではスライド案内を使い、ガイドを重ねない", () => {
    setup({ phase: buildPhaseStep(1) });

    expect(screen.queryByTestId("step-guide")).not.toBeInTheDocument();
    expect(screen.getByTestId("step-one-onboarding-trigger")).toBeVisible();
  });

  it("3-3でも共通の現在地・参照情報・ルーム操作を表示する", () => {
    setup({
      phase: buildPhaseStep(3, 3),
      decidedHmw: "どうすれば最初の一歩を踏み出せるだろうか？",
      hmwDecidedIssue: "作業を後回しにしてしまう",
    });

    expect(screen.getByRole("button", { name: /現在地/ })).toHaveTextContent(
      "③アイデア｜2軸評価",
    );
    expect(screen.getByTestId("board-control-hud")).toBeVisible();
    expect(screen.queryByTestId("step-guide")).not.toBeInTheDocument();
    const question = screen.getByRole("button", { name: /決定した問い/ });
    expect(question).toHaveAttribute("aria-expanded", "false");
    expect(question).toHaveTextContent("決定した問い");
    fireEvent.click(question);
    expect(screen.getByLabelText("決定した問いの本文")).toHaveTextContent(
      "どうすれば最初の一歩を踏み出せるだろうか？",
    );
    const issue = screen.getByRole("button", { name: /決定した課題/ });
    expect(issue).toHaveTextContent("決定した課題");
    fireEvent.click(issue);
    expect(screen.getByLabelText("決定した課題の本文")).toHaveTextContent(
      "作業を後回しにしてしまう",
    );
  });

  describe("招待情報（host 限定）", () => {
    it("host はルームメニューの招待からリンクとコードを開く", () => {
      setup({});

      expect(screen.queryByText("招待コード")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "招待" }),
      ).not.toBeInTheDocument();

      openRoomMenu();
      fireEvent.click(screen.getByRole("button", { name: "招待" }));

      expect(
        screen.getByRole("button", { name: "招待リンクをコピー" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: / 招待コードをコピー$/ }),
      ).toHaveTextContent("AB12CD");
    });

    it("成果から続けたルームでは招待を出さない（入れるのは元の成果を見返せる人だけ）", () => {
      setup({ inviteAvailable: false });
      openRoomMenu();
      expect(
        screen.queryByRole("button", { name: "招待" }),
      ).not.toBeInTheDocument();
      // 同じメニューを開けていることの対照として、ほかの項目は出ている。
      expect(screen.getByText("タイマー通知音")).toBeInTheDocument();
    });

    it("招待の中で、誰でも入室を締め切り・解除でき、今の状態を説明する", () => {
      const setLocked = vi.fn();
      const entryLock = {
        locked: false,
        supported: true,
        pending: false,
        error: null,
        disabled: false,
        setLocked,
      };
      const { rerender } = render(
        <RoomBoardHeader {...setupProps({ entryLock })} />,
      );
      openRoomMenu();
      fireEvent.click(screen.getByRole("button", { name: "招待" }));
      const toggle = screen.getByRole("switch", { name: "入室を締め切る" });
      expect(toggle).not.toBeChecked();
      expect(toggle).toHaveAccessibleDescription(
        expect.stringContaining("新しい人は入れなく"),
      );
      fireEvent.click(toggle);
      expect(setLocked).toHaveBeenCalledWith(true);

      rerender(
        <RoomBoardHeader
          {...setupProps({ entryLock: { ...entryLock, locked: true } })}
        />,
      );
      const locked = screen.getByRole("switch", { name: "入室を締め切る" });
      expect(locked).toBeChecked();
      expect(locked).toHaveAccessibleDescription(
        expect.stringContaining("締め切り中"),
      );
    });

    it("締め切りを扱えないサーバーでは切り替えを出さない", () => {
      setup({
        entryLock: {
          locked: false,
          supported: false,
          pending: false,
          error: null,
          disabled: true,
          setLocked: vi.fn(),
        },
      });
      openRoomMenu();
      fireEvent.click(screen.getByRole("button", { name: "招待" }));
      expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    });

    it("作業画面ではメニューを開かなくてもテーマを確認できる", () => {
      setup({ roomName: "J05" });
      expect(screen.getByTestId("board-room-theme")).toHaveTextContent(
        "テーマ：J05",
      );
      expect(
        screen.queryByRole("dialog", { name: "ルームメニュー" }),
      ).not.toBeInTheDocument();
    });

    it("作業画面では、テーマを付けていないルームで「テーマ未設定」を出さない", () => {
      setup({ roomName: null });
      expect(screen.queryByTestId("board-room-theme")).not.toBeInTheDocument();
      expect(screen.queryByText("テーマ未設定")).not.toBeInTheDocument();
    });

    it("作業画面ではルームの状態が届くまで「テーマ未設定」と出さない", () => {
      setup({ roomName: null, roomNameLoaded: false });
      expect(screen.getByTestId("board-room-theme")).not.toHaveTextContent(
        "テーマ未設定",
      );
    });

    it("ルームメニューの招待の「リンクをコピー」1つで、テーマ・参加リンク・招待コードを含む招待文をコピーできる", async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText },
      });
      try {
        setup({ roomName: "J05" });
        openRoomMenu();
        fireEvent.click(screen.getByRole("button", { name: "招待" }));
        const invite = screen.getByTestId("board-view-invite");
        expect(
          within(invite).queryByRole("button", { name: "招待文をコピー" }),
        ).not.toBeInTheDocument();
        await act(async () =>
          fireEvent.click(
            within(invite).getByRole("button", { name: "招待リンクをコピー" }),
          ),
        );
        expect(writeText).toHaveBeenCalledExactlyOnceWith(
          [
            "Idea Boost のルームに招待します。",
            "テーマ: J05",
            "参加リンク: https://idea-flow.example/invite/AB12CD",
            "招待コード: AB12CD",
          ].join("\n"),
        );
      } finally {
        if (original) Object.defineProperty(navigator, "clipboard", original);
        else Reflect.deleteProperty(navigator, "clipboard");
      }
    });

    it("招待ラベルの下に値を配置する", () => {
      setup({});
      openRoomMenu();
      fireEvent.click(screen.getByRole("button", { name: "招待" }));

      const invite = screen.getByTestId("board-view-invite");
      // URLの全文は出さず、「リンクをコピー」のボタンだけを置く。
      expect(within(invite).queryByText("招待URL")).not.toBeInTheDocument();
      expect(
        within(invite).getByRole("button", { name: "招待リンクをコピー" }),
      ).toHaveTextContent("リンクをコピー");
      expect(within(invite).getByText("招待コード")).toHaveClass("block");
      expect(
        within(invite).getByRole("button", { name: / 招待コードをコピー$/ }),
      ).toHaveClass("w-full", "text-left");
    });

    it("参加者にも招待情報を表示する", () => {
      setup({});

      expect(
        screen.queryByRole("button", { name: "招待" }),
      ).not.toBeInTheDocument();
      openRoomMenu();
      expect(
        screen.queryByRole("button", { name: "招待" }),
      ).toBeInTheDocument();
      expect(screen.queryByText("招待コード")).not.toBeInTheDocument();
    });

    it.each([
      ["発表者", 0],
      ["発表待ちの参加者", 1],
    ])(
      "共有中も%sはルームメニューから招待URLとコードをコピーできる",
      (_, currentIndex) => {
        setup({
          phase: buildPhaseStep(2),
          sharing: buildSharingState({ status: "active", currentIndex }),
          onSharingAdvance: vi.fn(),
        });
        openRoomMenu();
        fireEvent.click(screen.getByRole("button", { name: "招待" }));

        const invite = screen.getByTestId("board-view-invite");
        expect(
          within(invite).getByRole("button", { name: "招待リンクをコピー" }),
        ).toBeInTheDocument();
        expect(
          within(invite).getByRole("button", { name: / 招待コードをコピー$/ }),
        ).toHaveTextContent("AB12CD");
      },
    );

    it("成果を公開した後は参加できないため招待を出さない", () => {
      setup({ outcomePublished: true });
      openRoomMenu();
      expect(
        screen.queryByRole("button", { name: "招待" }),
      ).not.toBeInTheDocument();
    });

    it("共有の準備中もルームメニューから招待できる", () => {
      setup({
        phase: buildPhaseStep(2),
        sharing: buildSharingState({ status: "ready" }),
        onSharingAdvance: vi.fn(),
      });
      openRoomMenu();
      expect(screen.getByRole("button", { name: "招待" })).toBeVisible();
    });
  });

  it("ルームメニューは招待と退出操作を表示する", () => {
    setup({});
    openRoomMenu();
    expect(screen.getByRole("button", { name: "招待" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "退出する" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("招待URL")).not.toBeInTheDocument();
  });

  it("ボードがpointerdownの伝播を止めても外側クリックで閉じ、元のクリックを通す", () => {
    const onOutsideClick = vi.fn();
    render(
      <div onPointerDownCapture={(event) => event.stopPropagation()}>
        <RoomBoardHeader {...setupProps({})} />
        <button type="button" onClick={onOutsideClick}>
          ボードの外側操作
        </button>
      </div>,
    );
    openRoomMenu();
    const menu = screen.getByRole("dialog", { name: "ルームメニュー" });
    fireEvent.pointerDown(menu, { button: 0, pointerId: 1 });
    expect(menu).toBeInTheDocument();
    const outside = screen.getByRole("button", { name: "ボードの外側操作" });
    fireEvent.pointerDown(outside, { button: 0, pointerId: 2 });
    fireEvent.pointerUp(outside, { button: 0, pointerId: 2 });
    fireEvent.click(outside);
    expect(
      screen.queryByRole("dialog", { name: "ルームメニュー" }),
    ).not.toBeInTheDocument();
    expect(onOutsideClick).toHaveBeenCalledOnce();
    openRoomMenu();
    expect(
      screen.getByRole("dialog", { name: "ルームメニュー" }),
    ).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: "ルームメニュー" }),
    ).not.toBeInTheDocument();
  });

  it("現在地をキャンバス左上のフローティングHUDに表示する", () => {
    setup({ phase: buildPhaseStep(2) });

    expect(screen.getByTestId("board-header-row")).toContainElement(
      screen.getByTestId("board-context-hud"),
    );
    expect(screen.getByTestId("board-header-row")).toContainElement(
      screen.getByTestId("board-control-hud"),
    );
    expect(screen.getByTestId("board-context-hud")).not.toHaveClass("absolute");
    expect(screen.getByRole("button", { name: /現在地/ })).toHaveTextContent(
      "①課題｜共有",
    );
    expect(screen.queryByText("2/5")).not.toBeInTheDocument();
  });

  it("参加者の一覧の各行に、その人の付箋の色見本を色の名前つきで出す", () => {
    setup({ onSelectMember: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: /^参加者 2人/ }));
    const members = buildMembers(2, ME);
    for (const member of members) {
      expect(
        screen.getByText(`付箋の色：${NOTE_COLOR_NAMES[member.color]}`),
      ).toBeInTheDocument();
    }
    const other = members[1];
    expect(
      screen.getByRole("button", { name: `${other.name}：ルームから外す` }),
    ).toHaveAccessibleDescription(`付箋の色：${NOTE_COLOR_NAMES[other.color]}`);
  });

  it("参加者のボタンの名前に、見えている「+2」も含める（音声操作で見えている文字を言って押せる）", () => {
    setup({ members: buildMembers(3, ME) });
    const button = screen
      .getByTestId("member-overflow-indicator")
      .closest("button");
    expect(button).not.toHaveAttribute("aria-label");
    expect(button).toHaveAccessibleName(/^参加者 3人.*\+2$/);
  });

  it("AI の席は人の数に入れず、一覧に名前も持ち主も出さずに並べる", () => {
    setup({
      aiSeats: [
        { seatId: "33333333-3333-4333-8333-333333333333" },
        { seatId: "44444444-4444-4444-8444-444444444444" },
      ],
    });

    expect(screen.getByTestId("member-ai-seat-marks").children).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /^参加者 2人・AI 2/ }));
    const rows = screen.getAllByTestId("ai-seat-row");
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.textContent)).toEqual(["AI 1", "AI 2"]);
    for (const row of rows)
      expect(within(row).queryByRole("button")).toBeNull();
  });

  it("一覧の AI の席を、人の行と同じ操作で選んで外せる", () => {
    const onSelectMember = vi.fn();
    setup({
      onSelectMember,
      aiSeats: [
        { seatId: "33333333-3333-4333-8333-333333333333" },
        { seatId: "44444444-4444-4444-8444-444444444444" },
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: /^参加者 2人・AI 2/ }));
    fireEvent.click(
      screen.getByRole("button", { name: "AI 2：ルームから外す" }),
    );
    expect(onSelectMember).toHaveBeenCalledExactlyOnceWith(
      "44444444-4444-4444-8444-444444444444",
    );
  });

  it("AI の席が 1 つなら、番号を付けずに出す", () => {
    setup({
      aiSeats: [{ seatId: "33333333-3333-4333-8333-333333333333" }],
      onSelectMember: vi.fn(),
    });
    fireEvent.click(screen.getByRole("button", { name: /^参加者 2人・AI 1/ }));
    expect(
      screen.getByRole("button", { name: "AI：ルームから外す" }),
    ).toHaveTextContent(/^AI$/);
  });

  it("AI の席が無ければ一覧にも HUD にも出さない", () => {
    setup();

    expect(screen.queryByTestId("member-ai-seat-marks")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: /^参加者 2人(?!・AI)/ }),
    );
    expect(screen.queryByTestId("ai-seat-row")).toBeNull();
  });

  it("狭い画面では進行HUDの幅を守り、操作HUDを折り返せる", () => {
    setup({ phase: buildPhaseStep(5) });

    expect(screen.getByTestId("board-header-row")).toHaveClass(
      "max-[900px]:grid-cols-[306px_minmax(0,1fr)]",
    );
    expect(screen.getByTestId("board-context-column")).toHaveClass(
      "max-[900px]:min-w-[306px]",
    );
    expect(screen.getByTestId("board-control-hud")).toHaveClass(
      "max-[900px]:max-w-[426px]",
      "max-[900px]:flex-wrap",
    );
    expect(screen.getByRole("button", { name: /^参加者 2人/ })).toHaveClass(
      "max-[900px]:w-[52px]",
    );
  });

  it.each([
    [buildPhaseStep(3, 1), 1, "課題"],
    [buildPhaseStep(2, 2), 2, "問い"],
    [buildPhaseStep(4, 3), 3, "アイデア"],
  ] as const)(
    "開くと3フェーズの手順タブを確認でき、閉じた表示に進み具合の線を出さない",
    (phase, currentPhaseNumber, currentPhaseLabel) => {
      setup({ phase });

      fireEvent.click(screen.getByRole("button", { name: /現在地/ }));
      const phaseProgress = screen.getByTestId("board-phase-progress");
      expect(phaseProgress).toHaveAttribute(
        "aria-label",
        "3つのフェーズの手順",
      );
      expect(
        within(phaseProgress).getByRole("tab", { name: /課題/ }),
      ).toBeVisible();
      expect(
        within(phaseProgress).getByRole("tab", { name: /問い/ }),
      ).toBeVisible();
      expect(
        within(phaseProgress).getByRole("tab", { name: /アイデア/ }),
      ).toBeVisible();
      const currentPhase = within(phaseProgress).getByTestId(
        `board-phase-${currentPhaseNumber}`,
      );
      expect(currentPhase).toHaveAttribute("aria-current", "step");
      expect(screen.getByRole("button", { name: /現在地/ })).toHaveTextContent(
        currentPhaseLabel,
      );

      expect(
        screen.queryByTestId("board-progress-rail"),
      ).not.toBeInTheDocument();
      expect(screen.getByTestId("board-current-step")).toBeVisible();
    },
  );

  it("現在フェーズ以外も完了・未着手の状態を形と色で区別する", () => {
    setup({ phase: buildPhaseStep(1, 2) });
    fireEvent.click(screen.getByRole("button", { name: /現在地/ }));

    expect(screen.getByTestId("board-phase-1")).toHaveAttribute(
      "data-phase-state",
      "completed",
    );
    expect(screen.getByTestId("board-phase-2")).toHaveAttribute(
      "data-phase-state",
      "current",
    );
    expect(screen.getByTestId("board-phase-3")).toHaveAttribute(
      "data-phase-state",
      "upcoming",
    );
  });

  it("Phase 2 Step 1の現在ステップ名は契約の正式名称を表示する", () => {
    setup({ phase: buildPhaseStep(1, 2) });
    fireEvent.click(screen.getByRole("button", { name: /現在地/ }));

    expect(screen.getByTestId("board-current-step")).toHaveTextContent(
      "課題に対する問い（個人）",
    );
  });

  describe("タイマー推奨時間", () => {
    it.each([
      [buildPhaseStep(1), "03"],
      [buildPhaseStep(3), "04"],
      [buildPhaseStep(2), "06"],
      [buildPhaseStep(1, 3), "05"],
      [buildPhaseStep(3, 3), "07"],
      [buildPhaseStep(5), "10"],
    ] as const)(
      "$phase の推奨$minutes分をタイマー初期値にする",
      (phase, minutes) => {
        const onTimerStart = vi.fn();
        const inviteCode = `TIMER-DURATION-${JSON.stringify(phase)}`;
        localStorage.setItem(
          stepGuideSeenStorageKey(ME, `${phase.phase}-${phase.step}`),
          "seen",
        );
        localStorage.setItem(stepGuideSeenStorageKey(ME, "1-1"), "seen");
        setup({
          inviteCode,

          phase,
          onTimerStart,
        });

        expect(screen.getByRole("timer")).toHaveTextContent(`${minutes}:00`);
      },
    );
  });

  it("フェーズの変わり目の動きの間は決定事項を隠し、動きが終わると運んだ物と入れ替わるよう待たずに出す", () => {
    const { rerender } = render(
      <RoomBoardHeader
        {...setupProps({ phase: buildPhaseStep(2) })}
        isPhaseTransitioning
      />,
    );
    const wrapper = screen
      .getByTestId("board-context-hud")
      .closest<HTMLElement>("[data-phase-transitioning]");
    if (!wrapper) throw new Error("決定事項を包む要素が無い");
    expect(wrapper).toHaveClass("opacity-0");

    rerender(
      <RoomBoardHeader
        {...setupProps({ phase: buildPhaseStep(2) })}
        isPhaseTransitioning={false}
      />,
    );

    expect(wrapper).not.toHaveClass("opacity-0");
    // 運んだ物はその場で消えるので、ゆっくり出すと一度消えて見える。
    expect(wrapper.className).not.toMatch(/\btransition-opacity\b/);
  });

  it("フェーズの変わり目の動きの間は考えるヒントの欄を隠し、引いた盤面の名前に重ねない", () => {
    const { rerender } = render(
      <RoomBoardHeader
        {...setupProps({ phase: buildPhaseStep(3) })}
        isPhaseTransitioning
      >
        <p>考えるヒント</p>
      </RoomBoardHeader>,
    );
    const slot = screen.getByTestId("board-help-slot");
    expect(slot).toHaveClass("opacity-0");
    expect(slot).toContainElement(screen.getByText("考えるヒント"));

    rerender(
      <RoomBoardHeader
        {...setupProps({ phase: buildPhaseStep(3) })}
        isPhaseTransitioning={false}
      >
        <p>考えるヒント</p>
      </RoomBoardHeader>,
    );

    expect(slot).not.toHaveClass("opacity-0");
    // 動きは足さない。消すのも出すのもその場で行う。
    expect(slot.className).not.toMatch(/\btransition-opacity\b/);
  });

  it("折り畳んでもフェーズ名・番号が読め、概要から正式名を確認できる", () => {
    const { rerender } = render(
      <RoomBoardHeader
        {...setupProps({
          phase: buildPhaseStep(1),
        })}
      />,
    );
    const context = screen.getByTestId("board-context-hud");
    expect(
      within(context).getByRole("button", { name: /現在地/ }),
    ).toHaveTextContent("①課題｜個人");
    expect(
      within(context).queryByText("自分の課題（個人）"),
    ).not.toBeInTheDocument();
    expect(within(context).queryByText("1/5")).not.toBeInTheDocument();
    expect(within(context).queryByRole("progressbar")).not.toBeInTheDocument();
    expect(within(context).queryByText("Idea Boost")).not.toBeInTheDocument();
    expect(within(context).queryByText("フェーズ1")).not.toBeInTheDocument();
    rerender(
      <RoomBoardHeader
        {...setupProps({
          phase: buildPhaseStep(1, 2),
        })}
      />,
    );
    expect(
      within(context).getByRole("button", { name: /現在地/ }),
    ).toHaveTextContent("②問い｜個人");
    fireEvent.click(within(context).getByRole("button", { name: /現在地/ }));
    expect(within(context).getByTestId("board-phase-1")).toHaveAttribute(
      "data-phase-state",
      "completed",
    );
  });

  it("タイマーを操作HUDから独立したフローティング表示にする", () => {
    setup({});
    const controls = screen.getByRole("group", { name: "ルームの操作" });
    expect(
      within(controls).getByRole("button", { name: /^参加者 2人/ }),
    ).toBeVisible();
    expect(screen.getByTestId("timer-floating")).toBeVisible();
    expect(controls).not.toContainElement(screen.getByTestId("timer-floating"));
    expect(
      within(controls).getByRole("button", { name: "ルームメニューを開く" }),
    ).toBeVisible();
  });

  it("投票以外のステップでは、参加者のアバターに完了の印を出さない", () => {
    const members = buildMembers(2, ME);
    setup({
      phase: buildPhaseStep(1),
      members,
      completedVoterIds: [members[0]?.userId ?? ""],
      progress: connectedProgress(members),
    });

    fireEvent.click(screen.getByRole("button", { name: /^参加者 2人/ }));

    expect(
      screen.queryByTestId("member-voting-complete"),
    ).not.toBeInTheDocument();
  });

  describe("全員の投票完了表示", () => {
    it.each([buildPhaseStep(4, 1), buildPhaseStep(3, 2), buildPhaseStep(4, 3)])(
      "投票ステップ $phase-$step で全員完了を表示する",
      (phase) => {
        const members = buildMembers(4, ME);
        setup({
          phase,
          members,
          completedVoterIds: members.map(({ userId }) => userId),
          progress: connectedProgress(members),
        });

        const indicator = screen.getByTestId("vote-completion-indicator");
        expect(indicator).toHaveTextContent("全員OK");
        expect(
          screen.getByText("全員の投票が完了しました"),
        ).toBeInTheDocument();
        expect(indicator.nextElementSibling).toBe(
          screen.getByRole("button", { name: /^参加者 4人/ }),
        );
      },
    );

    it("省略表示される参加者が未完了なら表示しない", () => {
      const members = buildMembers(5, ME);
      setup({
        phase: buildPhaseStep(4),
        members,
        completedVoterIds: members.slice(0, -1).map(({ userId }) => userId),
      });

      expect(
        screen.queryByTestId("vote-completion-indicator"),
      ).not.toBeInTheDocument();
    });

    it.each([
      ["投票以外", { phase: buildPhaseStep(3) }],
      ["参加者なし", { members: [], completedVoterIds: [] }],
      ["切断中", { isDisconnected: true }],
    ])("%sでは全員完了と表示しない", (_label, overrides) => {
      const members = buildMembers(2, ME);
      setup({
        phase: buildPhaseStep(4),
        members,
        completedVoterIds: members.map(({ userId }) => userId),
        progress: connectedProgress(members),
        ...overrides,
      });

      expect(
        screen.queryByTestId("vote-completion-indicator"),
      ).not.toBeInTheDocument();
    });

    it("120msの完了表示アニメーションを抑制できる", () => {
      const members = buildMembers(2, ME);
      setup({
        phase: buildPhaseStep(4),

        members,
        completedVoterIds: members.map(({ userId }) => userId),
        progress: connectedProgress(members),
      });

      expect(screen.getByTestId("vote-completion-label")).toHaveClass(
        "transition-[max-width,opacity]",
        "duration-[120ms]",
        "starting:max-w-0",
        "starting:opacity-0",
        "motion-reduce:transition-none",
        "text-state-decided-text",
      );
    });
  });

  it("参加者にも idle タイマーをフローティング表示する", () => {
    setup({ timer: { status: "idle" } });

    const controls = screen.getByRole("group", { name: "ルームの操作" });
    expect(screen.getByTestId("timer-floating")).toBeVisible();
    expect(controls).not.toContainElement(screen.getByTestId("timer-floating"));
  });

  it("フリーボードでは左上に現在地の札を出さず、スマホ縦で空いた欄が盤面の操作を吸わない", () => {
    setup({ phase: { kind: "free" } });
    expect(screen.queryByTestId("board-location-card")).toBeNull();
    expect(screen.getByTestId("board-context-column")).not.toHaveClass(
      "max-[639px]:pointer-events-auto",
    );
    cleanup();
    setup({ phase: buildPhaseStep(5) });
    expect(screen.getByTestId("board-context-column")).toHaveClass(
      "max-[639px]:pointer-events-auto",
    );
  });

  it("フリーボードでは、右上の「タイマー・投票・決定」を札 1 つにまとめ、自動では始めない", () => {
    const members = buildMembers(2, ME);
    const props = setup({
      phase: { kind: "free" },
      timer: { status: "idle" },
      members,
      // 自動で始める人（接続中の先頭）が自分でも、フリーボードでは始めない。
      progress: { ...connectedProgress(members), connectedUserIds: [ME] },
    });

    expect(screen.queryByTestId("timer-floating")).toBeNull();
    expect(
      screen.getByRole("button", { name: "タイマー・投票・決定、05:00" }),
    ).toBeVisible();
    expect(props.onTimerStart).not.toHaveBeenCalled();
  });

  it("フリーボードのタイマーは開いて長さを選んで始められ、時間切れの後も始め直せる。投票モードもここから入る", () => {
    const props = setup({
      phase: { kind: "free" },
      timer: { status: "idle" },
      onTimerReset: vi.fn(),
      onFreeVoteToggle: vi.fn(),
    });
    fireEvent.click(
      screen.getByRole("button", { name: /^タイマー・投票・決定/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "5分で始める" }));
    expect(props.onTimerStart).toHaveBeenLastCalledWith(5 * 60_000);
    fireEvent.click(
      screen.getByRole("button", { name: /^タイマー・投票・決定/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "投票を始める" }));
    expect(props.onFreeVoteToggle).toHaveBeenCalledTimes(1);

    cleanup();
    const ended = setup({
      phase: { kind: "free" },
      timer: { status: "ended", durationMs: 60_000, extensionUsed: true },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /^タイマー・投票・決定/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "3分" }));
    fireEvent.click(screen.getByRole("button", { name: "3分で始める" }));
    expect(ended.onTimerStart).toHaveBeenCalledWith(3 * 60_000);
  });

  it("投票ステップでも投票パレットを上部HUDには表示しない", () => {
    setup({ phase: buildPhaseStep(4) });

    expect(
      screen.queryByRole("region", { name: "投票パレット" }),
    ).not.toBeInTheDocument();
  });

  describe("ステップ移行", () => {
    it("参加者にも「次のステップへ」を表示する", () => {
      setup({});
      expect(
        screen.getByRole("button", { name: "次のステップへ" }),
      ).toBeInTheDocument();
    });

    it.each([
      ["ステップ移行 pending", { isNextPhasePending: true }],
      // 決定待ち・次ステップ未実装などのブロック判定は view 側の責務。
      ["ブロック中", { isNextPhaseBlocked: true }],
    ])("%s では「次のステップへ」が無効になる", (_label, overrides) => {
      setup({ ...overrides });
      expect(
        screen.getByRole("button", { name: "次のステップへ" }),
      ).toBeDisabled();
    });

    it("未接続の間は、再接続中と出す", () => {
      setup({ isDisconnected: true });

      expect(screen.getByRole("button", { name: "再接続中…" })).toBeDisabled();
    });

    it.each([
      ["課題決定", buildPhaseStep(5, 1)],
      ["問い決定", buildPhaseStep(4, 2)],
    ])("%sで採用前は、人数より先に採用が要ることを出す", (_label, phase) => {
      const members = buildMembers(3, ME);
      setup({
        phase,
        members,
        isNextPhaseBlocked: true,
        progress: {
          ...connectedProgress(members),
        },
      });

      expect(
        screen.getByRole("button", { name: "次のステップへ" }),
      ).toBeDisabled();
    });

    it("最終ステップではホストにも「次のステップへ」を表示しない", () => {
      setup({ phase: buildPhaseStep(5, 3) });

      expect(
        screen.queryByRole("button", { name: "次のステップへ" }),
      ).not.toBeInTheDocument();
    });

    it("最終案の決定前は完了ボタンを押せない形にし、決定後に有効にする", () => {
      const onPublishOutcome = vi.fn();
      const props = setupProps({
        phase: buildPhaseStep(5, 3),
        hasFinalDecision: false,
        timer: { status: "ended", durationMs: 300_000 },
        onPublishOutcome,
      });
      const { rerender } = render(<RoomBoardHeader {...props} />);
      const completion = screen.getByRole("button", {
        name: "完了して成果を表示",
      });
      expect(completion).toBeDisabled();
      expect(screen.queryByText("採用すると完了")).toBeNull();
      fireEvent.click(completion);
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(onPublishOutcome).not.toHaveBeenCalled();
      rerender(<RoomBoardHeader {...props} hasFinalDecision />);
      expect(completion).toBeEnabled();
      expect(completion).toHaveAccessibleName("完了して成果を表示");
      fireEvent.click(completion);
      expect(onPublishOutcome).toHaveBeenCalledOnce();
    });

    it("最終完了は確認の窓を挟まずに頼み、予告が出ている間はもう一度押せない", () => {
      const onPublishOutcome = vi.fn();
      const props = setupProps({
        phase: buildPhaseStep(5, 3),
        hasFinalDecision: true,
        timer: { status: "ended", durationMs: 300_000 },
        onPublishOutcome,
      });
      const { rerender } = render(<RoomBoardHeader {...props} />);
      const completion = screen.getByRole("button", {
        name: "完了して成果を表示",
      });
      fireEvent.click(completion);
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(onPublishOutcome).toHaveBeenCalledOnce();

      rerender(<RoomBoardHeader {...props} advanceNoticeActive />);
      expect(completion).toBeDisabled();
    });

    it.each([buildPhaseStep(5), buildPhaseStep(4, 2)])(
      "%jで採用前は進行ボタンを表示したまま無効にする",
      (phase) => {
        const onNextPhase = vi.fn();
        setup({ phase, isNextPhaseBlocked: true, onNextPhase });
        const next = screen.getByRole("button", { name: "次のステップへ" });
        expect(next).toBeDisabled();
        fireEvent.click(next);
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
        expect(onNextPhase).not.toHaveBeenCalled();
      },
    );

    it("途中の結果ステップではホストに「次のステップへ」を表示する", () => {
      setup({ phase: buildPhaseStep(5) });

      expect(
        screen.getByRole("button", { name: "次のステップへ" }),
      ).toBeInTheDocument();
    });

    it("計時中でも「次のステップへ」を押すと、確認を挟まずに onNextPhase を呼ぶ", () => {
      const onNextPhase = vi.fn();
      const members = buildMembers(2, ME);
      setup({
        members,
        timer: {
          status: "running",
          durationMs: 300_000,
          endsAt: Date.now() + 300_000,
        },
        progress: connectedProgress(members),
        onNextPhase,
      });

      fireEvent.click(screen.getByRole("button", { name: "次のステップへ" }));

      expect(onNextPhase).toHaveBeenCalledOnce();
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("予告の間は「次のステップへ」をもう一度押せない", () => {
      const props = setup({ advanceNoticeActive: true });
      const next = screen.getByRole("button", { name: "次のステップへ" });
      expect(next).toBeDisabled();
      fireEvent.click(next);
      expect(props.onNextPhase).not.toHaveBeenCalled();
    });

    // 次のステップはステップバーで分かるので、ボタンの横に重ねて出さない（2026-12-03 オーナーの指摘）。
    it.each([buildPhaseStep(1), buildPhaseStep(5), buildPhaseStep(3, 3)])(
      "%o では、ボタンの横に「次は …」と次のステップを出さない",
      (phase) => {
        setup({ phase });
        expect(screen.queryByTestId("next-step-hint")).not.toBeInTheDocument();
        expect(screen.queryByText(/^次は/)).not.toBeInTheDocument();
      },
    );

    it("いつでも押せるステップでは光らせず、自分が予告を止めた後だけ光らせる", () => {
      const props = setupProps();
      const { rerender } = render(<RoomBoardHeader {...props} />);
      const next = screen.getByRole("button", { name: "次のステップへ" });
      expect(next).not.toHaveAttribute("data-emphasized");
      rerender(<RoomBoardHeader {...props} nextEmphasized />);
      expect(next).toHaveAttribute("data-emphasized", "true");
    });

    it("個人・整理・2軸評価のステップでは、完了を伝えるボタンを出さない", () => {
      for (const phase of [
        buildPhaseStep(1),
        buildPhaseStep(3),
        buildPhaseStep(3, 3),
      ]) {
        const { unmount } = render(
          <RoomBoardHeader {...setupProps({ phase })} />,
        );
        expect(
          screen.queryByRole("button", { name: /できた！|次の人へ/ }),
        ).not.toBeInTheDocument();
        unmount();
      }
    });

    it("最終ステップは、採用が決まっていれば計時中でも成果を公開できる", () => {
      setup({
        phase: buildPhaseStep(5, 3),
        hasFinalDecision: true,
        timer: {
          status: "running",
          durationMs: 300_000,
          endsAt: Date.now() + 300_000,
        },
      });
      expect(
        screen.getByRole("button", { name: "完了して成果を表示" }),
      ).toBeEnabled();
    });
  });

  describe("接続状態の表示（loading / error / success）", () => {
    it("接続確立中は接続中の表示を出す", () => {
      setup({ connectionStatus: "connecting" });
      expect(screen.getByRole("status")).toHaveTextContent("接続中");
    });

    it("切断中は再接続中の表示を出す", () => {
      setup({ connectionStatus: "closed" });
      expect(screen.getByRole("status")).toHaveTextContent("再接続");
    });

    it("接続済みならインジケータを出さない", () => {
      setup({ connectionStatus: "open" });
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });
  });

  it.each([buildPhaseStep(5), buildPhaseStep(4, 2), buildPhaseStep(5, 3)])(
    "%jで結果モーダルの再表示ボタンを出さない",
    (phase) => {
      setup({ phase });
      expect(
        screen.queryByRole("button", { name: "投票結果を表示" }),
      ).not.toBeInTheDocument();
    },
  );

  describe("退出・解散", () => {
    it("host は「退出する」、非 host は「退出する」の文言になる", () => {
      setup({});
      openRoomMenu();
      expect(
        screen.getByRole("button", { name: "退出する" }),
      ).toBeInTheDocument();
    });

    it("押下で onLeaveClick を呼ぶ", () => {
      const onLeaveClick = vi.fn();
      setup({ onLeaveClick });

      openRoomMenu();
      fireEvent.click(screen.getByRole("button", { name: "退出する" }));

      expect(onLeaveClick).toHaveBeenCalledTimes(1);
    });

    it("isLeaving 中はボタンが無効になり進行中の文言になる", () => {
      setup({ isLeaving: true });
      openRoomMenu();
      const button = screen.getByRole("button", { name: /退出/ });
      expect(button).toBeDisabled();
      expect(button).toHaveTextContent("退出中…");
    });
  });

  it("参加者を重ねたアバターと人数に圧縮し、詳細はポップオーバーで表示する", () => {
    setup({
      timer: { status: "paused", remainingMs: 30_000, durationMs: 60_000 },
    });

    expect(
      screen.getByRole("button", { name: /^参加者 2人/ }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^参加者 2人/ }));
    expect(screen.getByText("Yuki Tanaka")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("00:30");
  });

  it("参加者一覧はアバターのリング分の余白を確保する", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: /^参加者 2人/ }));

    expect(
      screen
        .getAllByRole("list")
        .find((list) => list.classList.contains("p-1")),
    ).toHaveClass("p-1");
  });
});

describe("共有の進行欄", () => {
  const sharing = {
    revision: "33333333-3333-4333-8333-333333333333",
    order: buildMembers(3, ME),
    status: "active" as const,
    currentIndex: 0,
    results: [],
    durationMs: 180000,
    startsAt: null,
  };
  it("現在の進行状況と全体の順番を表示する", () => {
    render(
      <RoomBoardHeader
        {...setupProps({
          members: sharing.order,
          phase: buildPhaseStep(2),
          timer: { status: "ended", durationMs: 180_000 },
        })}
        {...{ sharing, onSharingStart: vi.fn(), onSharingAdvance: vi.fn() }}
      />,
    );
    expect(screen.getByRole("button", { name: "次の人へ" })).toBeEnabled();
    fireEvent.click(
      screen.getByRole("button", { name: /発表者と全体の順番を確認$/ }),
    );
    expect(screen.getAllByText("これから")).toHaveLength(2);
  });
  it("「次の人へ」を押した直後の本人にだけ「自分の番に戻す」を短い間出す", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const now = Date.now();
    const onSharingReclaim = vi.fn();
    const handed = {
      ...sharing,
      order: [...sharing.order].sort((a) => (a.userId === ME ? -1 : 1)),
      currentIndex: 1,
      results: ["done" as const],
      startsAt: now + 2000,
    };
    const view = (
      overrides: Partial<Parameters<typeof setupProps>[0]>,
      state = handed,
    ) => (
      <RoomBoardHeader
        {...setupProps({
          phase: buildPhaseStep(2),
          members: handed.order,
          timer: { status: "idle" },
          ...overrides,
        })}
        sharing={state}
        onSharingStart={vi.fn()}
        onSharingAdvance={vi.fn()}
        onSharingReclaim={onSharingReclaim}
      />
    );
    const button = () =>
      screen.queryByRole("button", { name: "自分の番に戻す" });
    const { rerender } = render(view({ currentUserId: ME }));
    fireEvent.click(screen.getByRole("button", { name: "自分の番に戻す" }));
    expect(onSharingReclaim).toHaveBeenCalledOnce();

    // ほかの聞く人には出さない。
    rerender(view({ currentUserId: handed.order[2].userId }));
    expect(button()).toBeNull();

    // 次の人の発表が始まってからも少しの間は出し、その後しまう。
    rerender(
      view(
        {
          currentUserId: ME,
          timer: {
            status: "running",
            durationMs: 180_000,
            endsAt: now + 180_000,
          },
        },
        { ...handed, startsAt: null as unknown as number },
      ),
    );
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(button()).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(button()).toBeNull();
  });
  it("交代中は顔と名前を表示し、計時と進行操作を待つ", () => {
    render(
      <RoomBoardHeader
        {...setupProps({
          phase: buildPhaseStep(2),
        })}
        {...{
          sharing: { ...sharing, currentIndex: 1, startsAt: Date.now() + 2000 },
          onSharingStart: vi.fn(),
          onSharingAdvance: vi.fn(),
        }}
      />,
    );
    expect(
      screen.getByText(`${sharing.order[1].name}さんの順番です`),
    ).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("03:00");
    expect(screen.queryByRole("button", { name: "次の人へ" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "今回はパス" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("step-guide")).not.toBeInTheDocument();
  });
  it("交代が終わって発表中になっても、ボード上部に発表者の名前を出し続ける", () => {
    const active = { ...sharing, status: "active" as const, currentIndex: 1 };
    render(
      <RoomBoardHeader
        {...setupProps({ phase: buildPhaseStep(2) })}
        {...{
          sharing: active,
          onSharingStart: vi.fn(),
          onSharingAdvance: vi.fn(),
        }}
      />,
    );
    expect(screen.getByTestId("sharing-current-presenter")).toHaveTextContent(
      `${active.order[1].name}さんの順番です`,
    );
  });
  it("自分の番なら発表者の表示を「あなたの順番です」にする", () => {
    const active = { ...sharing, status: "active" as const, currentIndex: 0 };
    render(
      <RoomBoardHeader
        {...setupProps({
          phase: buildPhaseStep(2),
          currentUserId: active.order[0].userId,
        })}
        {...{
          sharing: active,
          onSharingStart: vi.fn(),
          onSharingAdvance: vi.fn(),
        }}
      />,
    );
    const banner = screen.getByTestId("sharing-current-presenter");
    expect(banner).toHaveTextContent("あなたの順番です");
    expect(banner).toHaveAttribute("data-self", "true");
    // 「次の人へ」は発表の順番の部品なので、「あなたの順番です」の中にまとめる。
    expect(
      within(banner).getByRole("button", { name: "次の人へ" }),
    ).toBeEnabled();
    expect(
      within(screen.getByTestId("board-control-hud")).queryByRole("button", {
        name: "次の人へ",
      }),
    ).toBeNull();
    // 交代の知らせの読み上げに、ボタンの名前を混ぜない。
    expect(within(banner).getByRole("status")).not.toHaveTextContent(
      "次の人へ",
    );
  });
  it.each([
    ["押した本人は今のステップへフォーカスを移す", true],
    ["ほかの人のフォーカスは動かさない", false],
  ])("最後の人が渡して発表が終わったら、%s", (_label, pressed) => {
    const last = {
      ...sharing,
      order: [...sharing.order].sort((a) => (a.userId === ME ? 1 : -1)),
      currentIndex: sharing.order.length - 1,
    };
    const view = (status: "active" | "complete") => (
      <RoomBoardHeader
        {...setupProps({
          phase: buildPhaseStep(2),
          members: last.order,
          timer: { status: "ended", durationMs: 180_000 },
        })}
        sharing={{ ...last, status }}
        onSharingStart={vi.fn()}
        onSharingAdvance={vi.fn()}
      />
    );
    const { rerender } = render(view("active"));
    if (pressed) {
      const button = screen.getByRole("button", { name: "次の人へ" });
      button.focus();
      fireEvent.click(button);
    }
    rerender(view("complete"));
    if (pressed) {
      expect(document.activeElement).toHaveAttribute(
        "data-testid",
        "phase-step-trail-guide",
      );
    } else {
      expect(document.body).toHaveFocus();
    }
  });
  it("聞く人には発表者の案内の中にリアクションを並べ、発表者本人には出さない", () => {
    const renderTurn = (presenterId: string) =>
      render(
        <RoomBoardHeader
          {...setupProps({
            phase: buildPhaseStep(2),
            members: sharing.order,
            progress: connectedProgress(sharing.order),
          })}
          sharing={{
            ...sharing,
            currentIndex: sharing.order.findIndex(
              (member) => member.userId === presenterId,
            ),
          }}
          onSharingAdvance={vi.fn()}
          sharingReactionChoices={() => (
            <button type="button">いいねを送る</button>
          )}
        />,
      );
    const other = sharing.order.find((member) => member.userId !== ME);
    const { unmount } = renderTurn(other?.userId ?? "");
    const banner = screen.getByTestId("sharing-current-presenter");
    expect(
      within(banner).getByRole("button", { name: "いいねを送る" }),
    ).toBeEnabled();
    // 交代の知らせの読み上げに、ボタンの名前を混ぜない。
    expect(within(banner).getByRole("status")).not.toHaveTextContent(
      "いいねを送る",
    );
    unmount();
    renderTurn(ME);
    expect(screen.queryByRole("button", { name: "いいねを送る" })).toBeNull();
  });
  it("「次の人へ」を押して次の人の番に移っても、フォーカスを発表者の表示に残す", () => {
    const active = { ...sharing, status: "active" as const, currentIndex: 0 };
    const props = {
      ...setupProps({
        phase: buildPhaseStep(2),
        currentUserId: active.order[0].userId,
      }),
      sharing: active,
      onSharingStart: vi.fn(),
      onSharingAdvance: vi.fn(),
    };
    const { rerender } = render(<RoomBoardHeader {...props} />);
    const handOff = screen.getByRole("button", { name: "次の人へ" });
    handOff.focus();
    fireEvent.click(handOff);
    expect(props.onSharingAdvance).toHaveBeenCalledExactlyOnceWith("done");
    rerender(
      <RoomBoardHeader
        {...props}
        sharing={{ ...active, currentIndex: 1, startsAt: Date.now() + 2000 }}
        sharingReactionChoices={() => (
          <button type="button">いいねを送る</button>
        )}
      />,
    );
    expect(document.activeElement).toBe(
      screen.getByTestId("sharing-current-presenter"),
    );
  });
  it("案内が隠れるスマホ縦では「次の人へ」を右上の操作欄に置く", () => {
    const active = { ...sharing, status: "active" as const, currentIndex: 0 };
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    try {
      render(
        <RoomBoardHeader
          {...setupProps({
            phase: buildPhaseStep(2),
            currentUserId: active.order[0].userId,
          })}
          {...{
            sharing: active,
            onSharingStart: vi.fn(),
            onSharingAdvance: vi.fn(),
          }}
        />,
      );
      expect(
        within(screen.getByTestId("board-control-hud")).getByRole("button", {
          name: "次の人へ",
        }),
      ).toBeEnabled();
      expect(
        within(screen.getByTestId("sharing-current-presenter")).queryByRole(
          "button",
          { name: "次の人へ" },
        ),
      ).toBeNull();
    } finally {
      window.matchMedia = original;
    }
  });
  it.each([
    [
      "発表者",
      0,
      "マイ付箋を出して、ひとこと説明しよう",
      "話を聞いて、リアクションを送ろう",
    ],
    [
      "聞く人",
      1,
      "話を聞いて、リアクションを送ろう",
      "マイ付箋を出して、ひとこと説明しよう",
    ],
  ])(
    "発表中は%sに今することを発表者の表示の中で示す",
    (_role, index, text, otherText) => {
      const active = { ...sharing, status: "active" as const, currentIndex: 0 };
      render(
        <RoomBoardHeader
          {...setupProps({
            phase: buildPhaseStep(2),
            currentUserId: active.order[index].userId,
          })}
          {...{
            sharing: active,
            onSharingStart: vi.fn(),
            onSharingAdvance: vi.fn(),
          }}
        />,
      );
      const banner = screen.getByTestId("sharing-current-presenter");
      expect(banner).toHaveTextContent(text);
      expect(banner).not.toHaveTextContent(otherText);
    },
  );
  it("共有が終わったら発表者の表示を消す", () => {
    render(
      <RoomBoardHeader
        {...setupProps({ phase: buildPhaseStep(2) })}
        {...{
          sharing: {
            ...sharing,
            status: "complete" as const,
            currentIndex: null,
            results: sharing.order.map(() => "done" as const),
          },
          onSharingStart: vi.fn(),
          onSharingAdvance: vi.fn(),
        }}
      />,
    );
    expect(
      screen.queryByTestId("sharing-current-presenter"),
    ).not.toBeInTheDocument();
  });
});

it("別画面で共有が開始されたらその持ち時間で交代を表示する", () => {
  const ready = buildSharingState();
  const props = {
    ...setupProps({
      phase: buildPhaseStep(2),
    }),
    sharing: ready,
    onSharingStart: vi.fn(),
  };
  const { rerender } = render(<RoomBoardHeader {...props} />);
  expect(screen.getByRole("timer")).toHaveTextContent("03:00");
  rerender(
    <RoomBoardHeader
      {...props}
      sharing={{
        ...ready,
        status: "active",
        currentIndex: 0,
        durationMs: 30000,
        startsAt: Date.now() + 2000,
      }}
    />,
  );
  expect(screen.getByRole("timer")).toHaveTextContent("00:30");
});

it("一巡後は中央の部品に次の操作を表示する", () => {
  const sharing = buildSharingState({
    status: "complete",
    results: ["done", "passed", "done"],
  });
  localStorage.setItem(
    stepGuideSeenStorageKey(sharing.order.at(-1)?.userId ?? ME, "1-2"),
    "seen",
  );
  render(
    <RoomBoardHeader
      {...setupProps({
        currentUserId: sharing.order.at(-1)?.userId ?? ME,
        phase: buildPhaseStep(2),
        timer: { status: "ended", durationMs: 180_000 },
      })}
      sharing={sharing}
    />,
  );
  expect(screen.getByText("共有完了")).toBeVisible();
  const next = within(screen.getByTestId("board-step-bar")).getByRole(
    "button",
    { name: "次のステップへ" },
  );
  expect(next).toBeEnabled();
  expect(
    screen.queryByRole("button", { name: "次の人へ" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "次の人へ" }),
  ).not.toBeInTheDocument();
});
it("共有完了後は参加者全員が完了から次工程へ進める", () => {
  const sharing = buildSharingState({
    status: "complete",
    results: ["done", "passed", "done"],
  });
  setup({
    sharing,
    phase: buildPhaseStep(2),
    timer: { status: "ended", durationMs: 180_000 },
  });

  expect(screen.queryByTestId("sharing-advance")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "次のステップへ" })).toBeEnabled();
  expect(
    screen.queryByRole("button", { name: "次の人へ" }),
  ).not.toBeInTheDocument();
});
it("発表者以外は完了を押せず、計時中でも順番メニューから今の発表者をパスできる", () => {
  const sharing = buildSharingState({ status: "active", currentIndex: 1 });
  const onSharingAdvance = vi.fn();
  render(
    <RoomBoardHeader
      {...setupProps({
        phase: buildPhaseStep(2),
        timer: {
          status: "running",
          durationMs: 180_000,
          endsAt: Date.now() + 60_000,
        },
      })}
      sharing={sharing}
      onSharingAdvance={onSharingAdvance}
    />,
  );
  expect(screen.queryByRole("button", { name: "次の人へ" })).toBeNull();
  expect(
    screen.queryByRole("button", { name: "今回はパス" }),
  ).not.toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: /発表者と全体の順番を確認$/ }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: `${sharing.order[1].name}をパスする` }),
  );
  fireEvent.click(screen.getByRole("button", { name: "パスする" }));
  expect(onSharingAdvance).toHaveBeenCalledExactlyOnceWith("passed");
});

it.each([{ phaseRevision: 2 }, { isDisconnected: true }])(
  "共有中のメニューで開いた確認も状態変更 %j で破棄する",
  (changed) => {
    const props = setupProps({
      phase: buildPhaseStep(2),
      phaseRevision: 1,
      sharing: buildSharingState(),
    });
    const { rerender } = render(<RoomBoardHeader {...props} />);
    openRoomMenu();
    // 始まる前は発表者がいないので、「次の人へ」を出さない。
    expect(screen.queryByRole("button", { name: "次の人へ" })).toBeNull();
    rerender(<RoomBoardHeader {...props} {...changed} />);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(props.onNextPhase).not.toHaveBeenCalled();
  },
);

describe("U03 進行の役割", () => {
  it("HUDにホストの案内を表示しない: isHost=%s", () => {
    setup({});
    const context = screen.getByTestId("board-context-hud");
    expect(context).not.toHaveTextContent("ホスト：進行はあなたが操作");
    expect(context).not.toHaveTextContent("参加者：次への進行はホストが操作");
    expect(
      within(context).queryByRole("button", { name: "ゴールと進行" }),
    ).not.toBeInTheDocument();
  });
});

it("発表者の完了で交代し、交代中・切断中・他人の番では完了できない", () => {
  const props = setupProps({
    phase: buildPhaseStep(2),
    timer: { status: "ended", durationMs: 180_000 },
    sharing: buildSharingState({ status: "active", currentIndex: 0 }),
    onSharingAdvance: vi.fn(),
  });
  const { rerender } = render(<RoomBoardHeader {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "次の人へ" }));
  expect(props.onSharingAdvance).toHaveBeenCalledExactlyOnceWith("done");
  expect(
    screen.queryByRole("button", { name: "今回はパス" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "次のステップへ" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "最初の人を開始" }),
  ).not.toBeInTheDocument();
  rerender(
    <RoomBoardHeader
      {...props}
      sharing={buildSharingState({
        status: "active",
        currentIndex: 0,
        startsAt: Date.now() + 2000,
      })}
    />,
  );
  expect(screen.getByRole("button", { name: "次の人へ" })).toBeDisabled();
  rerender(<RoomBoardHeader {...props} isDisconnected />);
  expect(screen.getByRole("button", { name: "次の人へ" })).toBeDisabled();
  rerender(
    <RoomBoardHeader
      {...props}
      sharing={buildSharingState({ status: "active", currentIndex: 1 })}
    />,
  );
  expect(screen.queryByRole("button", { name: "次の人へ" })).toBeNull();
});

it("最後の発表中は発表完了操作だけを表示する", () => {
  const onNextPhase = vi.fn();
  const sharing = buildSharingState({ status: "active", currentIndex: 2 });
  setup({
    phase: buildPhaseStep(2),
    sharing,
    currentUserId: sharing.order[2].userId,
    onNextPhase,
  });

  expect(screen.queryByTestId("sharing-advance")).not.toBeInTheDocument();
  const finishSharing = screen.getByRole("button", { name: "次の人へ" });
  expect(finishSharing).toBeInTheDocument();
  expect(finishSharing).toHaveAccessibleDescription(
    "発表を終えて共有を完了します",
  );

  openRoomMenu();
  expect(
    within(screen.getByRole("dialog", { name: "ルームメニュー" })).queryByRole(
      "button",
      { name: "次のステップへ" },
    ),
  ).not.toBeInTheDocument();
  expect(onNextPhase).not.toHaveBeenCalled();
});

it("招待PopoverからURLのみを共有する", async () => {
  const share = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "share", {
    configurable: true,
    value: share,
  });
  try {
    setup({ hmwDecidedIssue: "非公開内容をpayloadへ入れない" });
    openRoomMenu();
    fireEvent.click(screen.getByRole("button", { name: "招待" }));
    expect(share).not.toHaveBeenCalled();
    fireEvent.click(
      await screen.findByRole("button", { name: "招待リンクを共有" }),
    );
    expect(share).toHaveBeenCalledExactlyOnceWith({
      url: "https://idea-flow.example/invite/AB12CD",
    });
  } finally {
    Reflect.deleteProperty(navigator, "share");
  }
});

it("成果公開後は本人の編集案内と鉛筆を消し、編集を実行しない", () => {
  const onEditSelf = vi.fn();
  const props = setupProps({ onEditSelf });
  const { rerender } = render(<RoomBoardHeader {...props} />);
  fireEvent.click(screen.getByRole("button", { name: /^参加者 2人/ }));
  const row = screen.getByTestId(`member-row-${ME}`);
  expect(
    within(row).getByRole("button", { name: /表示名を変更/ }),
  ).toBeInTheDocument();
  expect(row.querySelector("svg.lucide-pencil")).not.toBeNull();

  rerender(<RoomBoardHeader {...props} outcomePublished />);
  expect(within(row).queryByRole("button")).not.toBeInTheDocument();
  expect(row.querySelector("svg.lucide-pencil")).toBeNull();
  fireEvent.click(row);
  expect(onEditSelf).not.toHaveBeenCalled();
});

it("参加者一覧のほかの人の行は、押すとルームから外す確認へ進むことが名前で分かる", () => {
  const onSelectMember = vi.fn();
  const members = buildMembers(2, ME);
  const other = members.find((member) => member.userId !== ME);
  if (!other) throw new Error("ほかの参加者がいない");
  render(<RoomBoardHeader {...setupProps({ members, onSelectMember })} />);
  fireEvent.click(screen.getByRole("button", { name: /^参加者 2人/ }));
  fireEvent.click(
    screen.getByRole("button", { name: `${other.name}：ルームから外す` }),
  );
  expect(onSelectMember).toHaveBeenCalledExactlyOnceWith(other.userId);
});

it("右上のルームメニューからフィードバックを開き、常設入口へ復帰先を渡す", () => {
  const onOpenFeedback = vi.fn();
  setup({ onOpenFeedback });
  expect(
    screen.queryByRole("button", { name: "フィードバック" }),
  ).not.toBeInTheDocument();
  const trigger = screen.getByRole("button", { name: "ルームメニューを開く" });
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("button", { name: "フィードバック" }));
  expect(onOpenFeedback).toHaveBeenCalledWith(trigger);
  expect(
    screen.queryByRole("dialog", { name: "ルームメニュー" }),
  ).not.toBeInTheDocument();
});

it("復元可能な戻り先がある参加者に戻る操作を提供する", () => {
  const props = setupProps({});
  const { rerender } = render(
    <RoomBoardHeader
      {...props}
      rollbackTarget={buildPhaseStep(1, 1)}
      onRollbackPhase={vi.fn()}
    />,
  );
  openRoomMenu();
  expect(
    screen.getByRole("button", { name: "直前のステップに戻る" }),
  ).toBeVisible();
  rerender(
    <RoomBoardHeader
      {...props}
      rollbackTarget={buildPhaseStep(1, 1)}
      onRollbackPhase={vi.fn()}
    />,
  );
  expect(
    screen.getByRole("button", { name: "直前のステップに戻る" }),
  ).toBeVisible();
});

it("参加者はルームメニューで現在名と変更入口を確認でき、完了後は変更できない", () => {
  const onRenameRoom = vi.fn();
  const props = setupProps({
    roomName: "J05",
    onRenameRoom,
    onEditSelf: vi.fn(),
  });
  const { rerender } = render(<RoomBoardHeader {...props} />);
  openRoomMenu();
  const roomNameText = within(
    screen.getByRole("dialog", { name: "ルームメニュー" }),
  ).getByText("J05");
  expect(roomNameText).toBeInTheDocument();
  // 行全体をボタンにしても、今のテーマ名が読み上げに残る。
  expect(
    screen.getByRole("button", { name: "テーマ：J05" }),
  ).toHaveAccessibleDescription("テーマを変更");
  // テーマのテキスト自体をクリックしても変更モーダルを開ける。
  fireEvent.click(roomNameText);
  expect(onRenameRoom).toHaveBeenCalledOnce();
  openRoomMenu();
  const selfButton = screen.getByRole("button", { name: /表示名を変更/ });
  expect(selfButton).toHaveClass("py-2");
  expect(selfButton).not.toHaveClass("border-b");
  expect(selfButton).not.toHaveClass("pb-3");
  rerender(<RoomBoardHeader {...props} outcomePublished />);
  openRoomMenu();
  expect(screen.queryByTitle("テーマを変更")).not.toBeInTheDocument();
});

describe("今のフェーズのステップの並び", () => {
  it("開く操作なしに、済んだステップを完了・今のステップを現在として並べる", () => {
    setup({ phase: buildPhaseStep(2, 1) });
    const trail = screen.getByRole("list", { name: "①課題のステップ" });
    const items = within(trail).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "個人",
      "共有",
      "整理",
      "投票",
      "決定",
    ]);
    expect(within(items[0]).getByRole("img", { name: "完了" })).toBeTruthy();
    expect(items[1].getAttribute("aria-current")).toBe("step");
    expect(within(items[1]).queryByRole("img", { name: "完了" })).toBeNull();
    expect(items[2].getAttribute("aria-current")).toBeNull();
    expect(within(items[2]).queryByRole("img", { name: "完了" })).toBeNull();
  });

  it("3つ目のフェーズでは、そのフェーズのステップだけを並べる", () => {
    setup({ phase: buildPhaseStep(3, 3) });
    const trail = screen.getByRole("list", { name: "③アイデアのステップ" });
    const items = within(trail).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "個人",
      "共有",
      "2軸評価",
      "投票",
      "決定",
    ]);
    expect(within(trail).getAllByRole("img", { name: "完了" })).toHaveLength(2);
    expect(items[2].getAttribute("aria-current")).toBe("step");
  });
});

describe("発表者の接続が切れたときの中央の表示（#1431）", () => {
  const sharing = buildSharingState({ status: "active", currentIndex: 1 });
  const presenter = sharing.order[1];
  const progressWith = (connectedUserIds: string[]) => ({
    ...connectedProgress(sharing.order),
    connectedUserIds,
  });
  it("聞く人の中央に接続が切れたことを出し、その場でパスできる", () => {
    const onSharingAdvance = vi.fn();
    render(
      <RoomBoardHeader
        {...setupProps({
          phase: buildPhaseStep(2),
          progress: progressWith([ME]),
        })}
        sharing={sharing}
        onSharingAdvance={onSharingAdvance}
      />,
    );
    const banner = screen.getByTestId("sharing-current-presenter");
    expect(banner).toHaveTextContent(
      `${presenter.name}さんの接続が切れています`,
    );
    expect(banner).not.toHaveTextContent("話を聞いて、リアクションを送ろう");
    fireEvent.click(
      within(banner).getByRole("button", {
        name: `${presenter.name}をパスする`,
      }),
    );
    expect(onSharingAdvance).toHaveBeenCalledExactlyOnceWith("passed");
  });
  it("発表者が戻ったら元の表示に戻す", () => {
    const props = {
      ...setupProps({
        phase: buildPhaseStep(2),
        progress: progressWith([ME]),
      }),
      sharing,
      onSharingAdvance: vi.fn(),
    };
    const { rerender } = render(<RoomBoardHeader {...props} />);
    rerender(
      <RoomBoardHeader
        {...props}
        progress={{
          ...progressWith([ME, presenter.userId]),
          progressRevision: 3,
        }}
      />,
    );
    const banner = screen.getByTestId("sharing-current-presenter");
    expect(banner).toHaveTextContent(`${presenter.name}さんの順番です`);
    expect(
      within(banner).queryByRole("button", { name: /パス/ }),
    ).not.toBeInTheDocument();
  });
  it.each([
    ["自分の接続が切れている間", { isDisconnected: true }],
    ["接続の状態をまだ受け取っていない間", {}],
  ])("%sは、発表者の接続切れを出さない", (_label, overrides) => {
    render(
      <RoomBoardHeader
        {...setupProps({
          phase: buildPhaseStep(2),
          progress:
            "isDisconnected" in overrides
              ? progressWith([ME])
              : { ...progressWith([]), progressRevision: 0 },
          ...overrides,
        })}
        sharing={sharing}
        onSharingAdvance={vi.fn()}
      />,
    );
    expect(screen.getByTestId("sharing-current-presenter")).toHaveTextContent(
      `${presenter.name}さんの順番です`,
    );
  });
});

describe("2軸マップのステップのタイマー", () => {
  it.each([2, 3, 4, 5])(
    "3-%iでは全体表示がタイマーを右の欄として避ける",
    (step) => {
      setup({ phase: buildPhaseStep(step, 3) });
      expect(screen.getByTestId("timer-floating")).toHaveAttribute(
        "data-board-fit-edge",
        "right",
      );
      expect(screen.getByTestId("timer-floating")).toHaveAttribute(
        "data-board-fit-movable",
        "true",
      );
    },
  );

  it("2軸マップ以外のステップでは、全体表示の範囲にタイマーを数えない", () => {
    setup({ phase: buildPhaseStep(3, 1) });
    expect(screen.getByTestId("timer-floating")).not.toHaveAttribute(
      "data-board-fit-edge",
    );
  });
});

// 案B（#1680）：広い画面では、テーマ・ステップの帯・次へを中央の 1 つの部品にまとめる。
describe("中央のステップの部品", () => {
  it("テーマ・ステップの帯・次への矢印を 1 つにまとめ、右上の操作欄から次へを外す", () => {
    setup({ roomName: "J05", phase: buildPhaseStep(3) });
    const bar = screen.getByTestId("board-step-bar");
    expect(within(bar).getByTestId("board-room-theme")).toHaveTextContent(
      "テーマ：J05",
    );
    expect(within(bar).getByTestId("phase-step-trail")).toBeInTheDocument();
    const next = within(bar).getByRole("button", { name: "次のステップへ" });
    expect(next).toBeEnabled();
    expect(next).not.toHaveTextContent("次のステップへ");
    expect(
      within(screen.getByTestId("board-control-hud")).queryByRole("button", {
        name: "次のステップへ",
      }),
    ).toBeNull();
  });

  it("テーマを付けていないルームでは、帯だけを出す", () => {
    setup({ roomName: null, phase: buildPhaseStep(3) });
    const bar = screen.getByTestId("board-step-bar");
    expect(within(bar).queryByTestId("board-room-theme")).toBeNull();
    expect(within(bar).getByTestId("phase-step-trail")).toBeInTheDocument();
  });

  it("押せない間も待ちの理由の文は出さず、矢印を押せない形にする", () => {
    setup({ phase: buildPhaseStep(5), isNextPhaseBlocked: true });
    const bar = screen.getByTestId("board-step-bar");
    expect(
      within(bar).getByRole("button", { name: "次のステップへ" }),
    ).toBeDisabled();
    expect(screen.queryByTestId("next-step-reason")).toBeNull();
    expect(screen.queryByText("採用すると次へ")).toBeNull();
  });

  it("3-5 の完了は上部中央の帯の矢印の位置に置き、右上の操作欄には出さない", () => {
    setup({ phase: buildPhaseStep(5, 3), hasFinalDecision: true });
    const bar = screen.getByTestId("board-step-bar");
    const completion = within(bar).getByRole("button", {
      name: "完了して成果を表示",
    });
    expect(completion).toBeEnabled();
    expect(completion).toHaveAttribute("data-final-completion", "true");
    expect(
      within(screen.getByTestId("board-control-hud")).queryByRole("button", {
        name: "完了して成果を表示",
      }),
    ).toBeNull();
  });
});

// 盤面を広く使えるよう、中央の部品はたたんで上端のつまみだけにできる。たたんでも次へは押せる。
describe("中央のステップの部品をたたむ", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(STEP_BAR_FOLDED_STORAGE_KEY);
  });

  function fold() {
    fireEvent.click(
      within(screen.getByTestId("board-step-bar")).getByRole("button", {
        name: "ステップの表示をたたむ",
      }),
    );
  }

  it("たたむとテーマとステップを隠して開くつまみだけを残し、次へは右上の操作欄に出す", () => {
    setup({ roomName: "J05", phase: buildPhaseStep(3) });
    fold();

    const bar = screen.getByTestId("board-step-bar");
    expect(within(bar).queryByTestId("phase-step-trail")).toBeNull();
    expect(within(bar).queryByTestId("board-room-theme")).toBeNull();
    expect(within(bar).getAllByRole("button")).toHaveLength(1);
    expect(
      within(bar).getByRole("button", { name: "ステップの表示を開く" }),
    ).toHaveAttribute("aria-expanded", "false");
    expect(
      within(screen.getByTestId("board-control-hud")).getByRole("button", {
        name: "次のステップへ",
      }),
    ).toBeEnabled();
  });

  it("3-5 の完了も、たたんだ間は右上の操作欄から押せる", () => {
    setup({ phase: buildPhaseStep(5, 3), hasFinalDecision: true });
    fold();

    expect(
      within(screen.getByTestId("board-control-hud")).getByRole("button", {
        name: "完了して成果を表示",
      }),
    ).toBeEnabled();
  });

  it("たたむ・開くを押すと、入れ替わった先のボタンへフォーカスを移す", () => {
    setup({ phase: buildPhaseStep(3) });
    fold();
    const bar = screen.getByTestId("board-step-bar");
    const unfold = within(bar).getByRole("button", {
      name: "ステップの表示を開く",
    });
    expect(unfold).toHaveFocus();

    fireEvent.click(unfold);
    expect(
      within(bar).getByRole("button", { name: "ステップの表示をたたむ" }),
    ).toHaveFocus();
  });

  it("たたんだ間に自動で開いた進め方を閉じると、開くつまみへ戻る", async () => {
    localStorage.setItem(STEP_BAR_FOLDED_STORAGE_KEY, "true");
    localStorage.removeItem(stepGuideSeenStorageKey(ME, "3-1"));
    // 広い画面では左上の現在地カード（狭い画面だけの部品）は描かれず、ほかの部品は描かれる。
    vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(
      function (this: HTMLElement) {
        const rendered = !this.closest('[data-narrow-only="true"]');
        return (rendered ? [new DOMRect(0, 0, 10, 10)] : []) as never;
      },
    );
    render(
      <StartPhaseProvider startPhase={3}>
        <RoomBoardHeader
          {...setupProps({
            phase: buildPhaseStep(1, 3),
            progress: {
              ...connectedProgress(buildMembers(2, ME)),
              connectedUserIds: [ME],
            },
          })}
        />
      </StartPhaseProvider>,
    );
    const guide = await screen.findByRole("dialog", {
      name: "テーマに答える解決策を、1枚に1つ書こう。",
    });
    fireEvent.keyDown(guide, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(
      screen.getByRole("button", { name: "ステップの表示を開く" }),
    ).toHaveFocus();
  });

  it("たたんだことをこの端末に覚え、開き直すまでたたんだまま出す", () => {
    setup({ phase: buildPhaseStep(3) });
    fold();
    cleanup();

    setup({ phase: buildPhaseStep(4) });
    const bar = screen.getByTestId("board-step-bar");
    expect(within(bar).queryByTestId("phase-step-trail")).toBeNull();

    fireEvent.click(
      within(bar).getByRole("button", { name: "ステップの表示を開く" }),
    );
    expect(within(bar).getByTestId("phase-step-trail")).toBeInTheDocument();
    expect(
      within(screen.getByTestId("board-control-hud")).queryByRole("button", {
        name: "次のステップへ",
      }),
    ).toBeNull();
    expect(localStorage.getItem(STEP_BAR_FOLDED_STORAGE_KEY)).not.toBe("true");
  });
});

describe("狭い画面の次へ", () => {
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

  it("中央の部品を出さず、右上の操作欄に文言つきの次へを出す", () => {
    setup({ roomName: "J05", phase: buildPhaseStep(3) });
    expect(screen.queryByTestId("board-step-bar")).toBeNull();
    const next = within(screen.getByTestId("board-control-hud")).getByRole(
      "button",
      { name: "次のステップへ" },
    );
    expect(next).toHaveTextContent("次のステップへ");
    expect(next).toHaveClass("max-[900px]:px-2", "max-[900px]:text-sm");
    expect(screen.getByTestId("board-room-theme")).toHaveTextContent(
      "テーマ：J05",
    );
  });
});

describe("スマホ縦の上の帯（案 B）", () => {
  it("PC と同じステップの並びと右端の「→」を上に置き、押すと確かめずに進める", () => {
    mockPhoneWidth();
    const onNextPhase = vi.fn();
    setup({ phase: buildPhaseStep(3, 3), onNextPhase });
    const bar = screen.getByTestId("board-phone-step-bar");
    expect(within(bar).getByTestId("phase-step-trail")).toBeInTheDocument();
    fireEvent.click(
      within(bar).getByRole("button", { name: "次のステップへ" }),
    );
    expect(onNextPhase).toHaveBeenCalledOnce();
    expect(screen.queryByText("引き上げて 次へ")).not.toBeInTheDocument();
  });

  it("参加者の顔と自分の AI の入口は出さない", () => {
    mockPhoneWidth();
    setup({ phase: buildPhaseStep(3, 3) });
    expect(
      screen.queryByRole("button", { name: /参加者/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /AI をつなぐ/ }),
    ).not.toBeInTheDocument();
  });

  it("参加者一覧は「…」のメニューから開ける", async () => {
    mockPhoneWidth();
    setup({ phase: buildPhaseStep(3, 3) });
    fireEvent.click(
      screen.getByRole("button", { name: "ルームメニューを開く" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: /^参加者 / }));
    expect(
      await screen.findByRole("dialog", { name: "参加者一覧" }),
    ).toBeInTheDocument();
  });

  it("自分の発表の番は、「→」の場所に「次の人へ」を出し、発表の順番の帯は出さない", () => {
    mockPhoneWidth();
    const onSharingAdvance = vi.fn();
    setup({
      phase: buildPhaseStep(2),
      sharing: buildSharingState({ status: "active", currentIndex: 0 }),
      onSharingAdvance,
    });
    const bar = screen.getByTestId("board-phone-step-bar");
    fireEvent.click(within(bar).getByRole("button", { name: /次の人へ/ }));
    expect(onSharingAdvance).toHaveBeenCalledWith("done");
    expect(
      screen.queryByRole("button", { name: "発表者と全体の順番を確認" }),
    ).not.toBeInTheDocument();
  });

  it("聞く番は、右端に発表者の顔だけを出し、順番の案内は出さない", () => {
    mockPhoneWidth();
    const active = buildSharingState({ status: "active", currentIndex: 1 });
    setup({ phase: buildPhaseStep(2), sharing: active });
    const bar = screen.getByTestId("board-phone-step-bar");
    expect(
      within(bar).getByRole("img", {
        name: `${active.order[1].name}さんの順番です`,
      }),
    ).toBeInTheDocument();
    expect(
      within(bar).queryByRole("button", { name: "次のステップへ" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("sharing-current-presenter"),
    ).not.toBeInTheDocument();
  });

  it("自分の発表の番も、順番の案内は出さない", () => {
    mockPhoneWidth();
    setup({
      phase: buildPhaseStep(2),
      sharing: buildSharingState({ status: "active", currentIndex: 0 }),
    });
    expect(
      screen.queryByTestId("sharing-current-presenter"),
    ).not.toBeInTheDocument();
  });

  it("発表者の接続が切れたときは、パスできる案内を出す", () => {
    mockPhoneWidth();
    const active = buildSharingState({ status: "active", currentIndex: 1 });
    setup({
      phase: buildPhaseStep(2),
      sharing: active,
      progress: { progressRevision: 2, connectedUserIds: [ME] },
      onSharingAdvance: vi.fn(),
    });
    expect(screen.getByTestId("sharing-current-presenter")).toHaveTextContent(
      "接続が切れています",
    );
  });

  it("広い幅では上の帯を出さない", () => {
    setup({ phase: buildPhaseStep(3, 3) });
    expect(
      screen.queryByTestId("board-phone-step-bar"),
    ).not.toBeInTheDocument();
  });
});

// スマホ縦では、上端の進み具合の線と浮いた丸いタイマーをやめ、上端のゲージ 1 本で残り時間を示す
// （2026-12-07 のオーナーの実機での指摘：タイマーで上部の配置が崩れ、進み具合の帯は要らない）。
describe("スマホ縦のタイマーのゲージ", () => {
  it("上端に残り時間のゲージと秒数を出し、浮いた丸いタイマーと進み具合の線は出さない", () => {
    mockPhoneWidth();
    const endsAt = Date.now() + 90_000;
    setup({
      phase: buildPhaseStep(1, 3),
      timer: { status: "running", durationMs: 180_000, endsAt },
    });
    const gauge = screen.getByTestId("timer-gauge");
    const bar = within(gauge).getByRole("progressbar");
    expect(Number(bar.getAttribute("aria-valuenow"))).toBeGreaterThan(45);
    expect(Number(bar.getAttribute("aria-valuenow"))).toBeLessThanOrEqual(50);
    expect(gauge).toHaveTextContent(/01:(29|30)/);
    expect(screen.queryByTestId("timer-floating")).not.toBeInTheDocument();
    expect(screen.queryByTestId("board-progress-rail")).not.toBeInTheDocument();
  });

  it("未開始のゲージを押すと設定時間で始め、止まっている間は再開できる", () => {
    mockPhoneWidth();
    const props = setup({ phase: buildPhaseStep(1, 3) });
    fireEvent.click(screen.getByTestId("room-timer"));
    expect(props.onTimerStart).toHaveBeenCalledOnce();
    cleanup();
    const paused = setup({
      phase: buildPhaseStep(1, 3),
      timer: { status: "paused", durationMs: 180_000, remainingMs: 60_000 },
    });
    expect(screen.getByTestId("timer-gauge")).toHaveTextContent("01:00");
    fireEvent.click(screen.getByRole("button", { name: /再開/ }));
    expect(paused.onTimerResume).toHaveBeenCalledOnce();
  });

  it("時間切れでは延長できる", () => {
    mockPhoneWidth();
    const props = setup({
      phase: buildPhaseStep(1, 3),
      timer: { status: "ended", durationMs: 180_000 },
    });
    fireEvent.click(
      within(screen.getByTestId("timer-gauge")).getByRole("button", {
        name: /延長/,
      }),
    );
    expect(props.onTimerExtend).toHaveBeenCalledOnce();
  });
});
