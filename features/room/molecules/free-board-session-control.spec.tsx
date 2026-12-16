import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  TIMER_MAX_DURATION_MS,
  type TimerState,
} from "@/contracts/room-protocol";
import {
  FreeBoardSessionControl,
  type FreeBoardSessionControlProps,
} from "./free-board-session-control";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

const NOW = 1_720_000_000_000;
beforeEach(() => captureAnalyticsEvent.mockClear());

function setup(overrides: Partial<FreeBoardSessionControlProps> = {}) {
  const props: FreeBoardSessionControlProps = {
    timer: { status: "idle" },
    serverOffsetMs: 0,
    disabled: false,
    now: () => NOW,
    voting: false,
    onStart: vi.fn(),
    onPause: vi.fn(),
    onResume: vi.fn(),
    onExtend: vi.fn(),
    onReset: vi.fn(),
    onVoteToggle: vi.fn(),
    ...overrides,
  };
  render(<FreeBoardSessionControl {...props} />);
  const open = (tool: "タイマー" | "投票" | "決定" = "タイマー") =>
    fireEvent.click(toolButton(tool));
  const panel = () =>
    screen.getByRole("dialog", { name: "タイマー・投票・決定" });
  return { props, open, panel };
}

// 右上のまとまりの中の、絵だけのボタン。名前は読み上げとホバーのヒントで出す。
function toolButton(tool: "タイマー" | "投票" | "決定") {
  return within(
    screen.getByRole("group", { name: "タイマー・投票・決定" }),
  ).getByRole("button", { name: new RegExp(`^${tool}`) });
}

describe("FreeBoardSessionControl", () => {
  it("タイマー・投票・決定は、1 つのまとまりの中の絵だけのボタン 3 つにする", () => {
    setup({
      decide: {
        deciding: false,
        decisionContent: null,
        canStart: true,
        onToggle: vi.fn(),
      },
    });
    const group = screen.getByRole("group", { name: "タイマー・投票・決定" });
    expect(
      within(group)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual(["タイマー", "投票", "決定"]);
    expect(group).toHaveTextContent("");
  });

  it("どの絵を押しても同じ欄が開き、押した道具の節を先頭に出す", () => {
    const { open, panel } = setup({
      decide: {
        deciding: false,
        decisionContent: null,
        canStart: true,
        onToggle: vi.fn(),
      },
    });
    open("投票");
    expect(
      within(panel())
        .getAllByRole("region")
        .map((section) => section.getAttribute("aria-label")),
    ).toEqual(["投票", "タイマー", "決定"]);
    expect(toolButton("投票")).toHaveAttribute("aria-expanded", "true");
    expect(toolButton("タイマー")).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toolButton("決定"));
    expect(within(panel()).getAllByRole("region")[0]).toHaveAccessibleName(
      "決定",
    );
  });

  it("キーボードで投票の絵から開くと、先頭の投票の節の「投票を始める」へ移る", () => {
    const { panel } = setup();
    fireEvent.keyDown(toolButton("投票"), { key: "Enter" });
    fireEvent.click(toolButton("投票"));
    expect(
      within(panel()).getByRole("button", { name: "投票を始める" }),
    ).toHaveFocus();
  });

  it("外から道具を開くよう頼まれると、その道具の節を先頭にして欄を開く", () => {
    const props: FreeBoardSessionControlProps = {
      timer: { status: "idle" },
      serverOffsetMs: 0,
      disabled: false,
      now: () => NOW,
      voting: false,
      onStart: vi.fn(),
      onPause: vi.fn(),
      onResume: vi.fn(),
      onExtend: vi.fn(),
      onReset: vi.fn(),
      onVoteToggle: vi.fn(),
    };
    const { rerender } = render(<FreeBoardSessionControl {...props} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    rerender(
      <FreeBoardSessionControl
        {...props}
        openRequest={{ tool: "vote", key: 1 }}
      />,
    );
    const panel = screen.getByRole("dialog", { name: "タイマー・投票・決定" });
    expect(within(panel).getAllByRole("region")[0]).toHaveAccessibleName(
      "投票",
    );
  });

  it("開いた道具の絵をもう一度押すと閉じる", () => {
    const { open } = setup();
    open("投票");
    open("投票");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("開いて「始める」の 2 回で、5 分のタイマーを始める", () => {
    const { props, open, panel } = setup();
    open();
    fireEvent.click(
      within(panel()).getByRole("button", { name: "5分で始める" }),
    );
    expect(props.onStart).toHaveBeenCalledWith(300_000);
  });

  it("始める前に「+1 分」「-1 分」と長さの候補で長さを変えられる。始めると欄を閉じる", () => {
    const { props, open, panel } = setup();
    open();
    fireEvent.click(within(panel()).getByRole("button", { name: "+1 分" }));
    fireEvent.click(
      within(panel()).getByRole("button", { name: "6分で始める" }),
    );
    expect(props.onStart).toHaveBeenLastCalledWith(360_000);
    expect(
      screen.queryByRole("dialog", { name: "タイマー・投票・決定" }),
    ).toBeNull();
    open();
    fireEvent.click(within(panel()).getByRole("button", { name: "3分" }));
    fireEvent.click(within(panel()).getByRole("button", { name: "-1 分" }));
    fireEvent.click(
      within(panel()).getByRole("button", { name: "2分で始める" }),
    );
    expect(props.onStart).toHaveBeenLastCalledWith(120_000);
    expect(props.onExtend).not.toHaveBeenCalled();
  });

  it("1 分より短くはできない", () => {
    const { open, panel } = setup();
    open();
    fireEvent.click(within(panel()).getByRole("button", { name: "1分" }));
    expect(
      within(panel()).getByRole("button", { name: "-1 分" }),
    ).toBeDisabled();
  });

  it("計っている間は、閉じていても残り時間がボタンに出て、開くと +1 分・一時停止・リセットができる", () => {
    const timer: TimerState = {
      status: "running",
      endsAt: NOW + 270_000,
      durationMs: 300_000,
    };
    const { props, open, panel } = setup({ timer });
    expect(toolButton("タイマー")).toHaveTextContent("04:30");
    open();
    fireEvent.click(within(panel()).getByRole("button", { name: "+1 分" }));
    expect(props.onExtend).toHaveBeenCalledTimes(1);
    fireEvent.click(within(panel()).getByRole("button", { name: "一時停止" }));
    expect(props.onPause).toHaveBeenCalledTimes(1);
    fireEvent.click(within(panel()).getByRole("button", { name: "リセット" }));
    expect(props.onReset).toHaveBeenCalledTimes(1);
  });

  it("閉じたボタンと欄の残り時間に、流れのタイマーと同じ時計を出す。止めている間は時計が一時停止の形になる", () => {
    const { open, panel } = setup({
      timer: { status: "paused", remainingMs: 150_000, durationMs: 300_000 },
    });
    const trigger = toolButton("タイマー");
    const chipClock = within(trigger).getByTestId("free-board-session-clock");
    expect(chipClock).toHaveAttribute("data-status", "paused");
    expect(
      within(trigger).getByTestId("free-board-session-clock-hand"),
    ).toHaveStyle({ transform: "rotate(180deg)" });
    open();
    expect(
      within(panel()).getByTestId("free-board-session-panel-clock"),
    ).toHaveAttribute("data-status", "paused");
  });

  it("時間切れの後は、時計も時間切れの形になる", () => {
    setup({ timer: { status: "ended", durationMs: 300_000 } });
    expect(screen.getByTestId("free-board-session-clock")).toHaveAttribute(
      "data-status",
      "ended",
    );
  });

  it("マウスで開いたときは、欄の中のボタンに選ばれた枠を出さない（キーボードで開いたときだけ最初のボタンへ移る）", () => {
    const { open, panel } = setup({
      timer: { status: "running", endsAt: NOW + 270_000, durationMs: 300_000 },
    });
    fireEvent.pointerDown(toolButton("タイマー"));
    open();
    expect(
      within(panel()).getByRole("button", { name: "+1 分" }),
    ).not.toHaveFocus();
  });

  it("1 分足すと長さの上限（99:59）を超えるときは「+1 分」を押せない", () => {
    const { open, panel } = setup({
      timer: {
        status: "running",
        endsAt: NOW + 90_000,
        durationMs: TIMER_MAX_DURATION_MS - 30_000,
      },
    });
    open();
    expect(
      within(panel()).getByRole("button", { name: "+1 分" }),
    ).toBeDisabled();
  });

  it("止めている間は「再開」で続ける", () => {
    const { props, open, panel } = setup({
      timer: { status: "paused", remainingMs: 90_000, durationMs: 300_000 },
    });
    open();
    fireEvent.click(within(panel()).getByRole("button", { name: "再開" }));
    expect(props.onResume).toHaveBeenCalledTimes(1);
  });

  it("時間切れの後は、もう一度長さを選んで始められる", () => {
    const { props, open, panel } = setup({
      timer: { status: "ended", durationMs: 300_000 },
    });
    expect(toolButton("タイマー")).toHaveTextContent("時間切れ");
    open();
    fireEvent.click(
      within(panel()).getByRole("button", { name: "5分で始める" }),
    );
    expect(props.onStart).toHaveBeenCalledWith(300_000);
  });

  it("開いて「投票を始める」の 2 回で投票モードに入り、ボタンに投票中と出る", () => {
    const { props, open, panel } = setup();
    open();
    fireEvent.click(
      within(panel()).getByRole("button", { name: "投票を始める" }),
    );
    expect(props.onVoteToggle).toHaveBeenCalledTimes(1);
  });

  it("投票中は、閉じていても投票中と分かり、「投票を終える」で抜ける", () => {
    const { props, open, panel } = setup({ voting: true });
    expect(toolButton("投票")).toHaveAccessibleName("投票、投票中");
    open("投票");
    fireEvent.click(
      within(panel()).getByRole("button", { name: "投票を終える" }),
    );
    expect(props.onVoteToggle).toHaveBeenCalledTimes(1);
  });

  it("タイマーの操作の種類と長さ（分）を数える。投票の出入りは投票モードの側で数える", () => {
    const { open, panel } = setup();
    open();
    fireEvent.click(
      within(panel()).getByRole("button", { name: "5分で始める" }),
    );
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("free_board_timer", {
      action: "start",
      minutes: "5",
    });
    cleanup();
    const running = setup({
      timer: { status: "running", endsAt: NOW + 60_000, durationMs: 300_000 },
    });
    running.open();
    for (const [name, action] of [
      ["+1 分", "extend"],
      ["一時停止", "pause"],
      ["リセット", "reset"],
    ] as const) {
      fireEvent.click(within(running.panel()).getByRole("button", { name }));
      expect(captureAnalyticsEvent).toHaveBeenLastCalledWith(
        "free_board_timer",
        { action },
      );
    }
  });

  it("つながっていないときは、タイマーも投票も押せない", () => {
    const { open, panel } = setup({ disabled: true });
    open();
    expect(
      within(panel()).getByRole("button", { name: "5分で始める" }),
    ).toBeDisabled();
    expect(
      within(panel()).getByRole("button", { name: "投票を始める" }),
    ).toBeDisabled();
  });

  describe("決定", () => {
    const decide = (
      overrides: Partial<
        NonNullable<FreeBoardSessionControlProps["decide"]>
      > = {},
    ) => ({
      deciding: false,
      decisionContent: null,
      canStart: true,
      onToggle: vi.fn(),
      onClear: vi.fn(),
      ...overrides,
    });

    it("開いて「決定する」の 2 回で決定するモードに入り、欄を閉じる", () => {
      const props = decide();
      const { open, panel } = setup({ decide: props });
      open();
      fireEvent.click(
        within(panel()).getByRole("button", { name: "決定する" }),
      );
      expect(props.onToggle).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("決定するモードの間は、閉じたボタンに「決定中」が出て、欄から抜けられる", () => {
      const props = decide({ deciding: true });
      const { open, panel } = setup({ decide: props });
      expect(toolButton("決定")).toHaveAccessibleName("決定、決定中");
      open("決定");
      fireEvent.click(
        within(panel()).getByRole("button", { name: "決定をやめる" }),
      );
      expect(props.onToggle).toHaveBeenCalledTimes(1);
    });

    it("決めた後は、決めたアイデアと「決定を取り消す」が出る", () => {
      const props = decide({ decisionContent: "古着の交換会" });
      const { open, panel } = setup({ decide: props });
      open();
      expect(panel()).toHaveTextContent("古着の交換会");
      expect(
        within(panel()).queryByRole("button", { name: "決定する" }),
      ).toBeNull();
      fireEvent.click(
        within(panel()).getByRole("button", { name: "決定を取り消す" }),
      );
      expect(props.onClear).toHaveBeenCalledTimes(1);
    });

    it("決められる付箋が無いときは「決定する」を押せない", () => {
      const { open, panel } = setup({ decide: decide({ canStart: false }) });
      open();
      expect(
        within(panel()).getByRole("button", { name: "決定する" }),
      ).toBeDisabled();
    });
  });

  it("「発表を始める」で発表を始めて欄を閉じ、発表中は「発表をやめる」になる", () => {
    const onStart = vi.fn();
    const onStop = vi.fn();
    const { open, panel } = setup({
      presentation: { presenting: false, onStart, onStop },
    });
    open();
    const section = within(panel()).getByRole("region", { name: "発表" });
    fireEvent.click(
      within(section).getByRole("button", { name: "発表を始める" }),
    );
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();

    const again = setup({
      presentation: { presenting: true, onStart, onStop },
    });
    again.open();
    fireEvent.click(
      within(again.panel()).getByRole("button", { name: "発表をやめる" }),
    );
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("発表を渡さなければ、発表の欄は出ない", () => {
    const { open, panel } = setup();
    open();
    expect(within(panel()).queryByRole("region", { name: "発表" })).toBeNull();
  });

  it("「発表ごとに投資する」を選ぶと、持ち金（既定 $20）を選んで投資つきで始める", () => {
    const onStart = vi.fn();
    const { open, panel } = setup({
      presentation: {
        presenting: false,
        investing: false,
        onStart,
        onStop: vi.fn(),
      },
    });
    open();
    const section = within(panel()).getByRole("region", { name: "発表" });
    // 選ばなければ ③ のままの発表。持ち金の候補も出ない。
    expect(within(section).queryByRole("button", { name: "$50" })).toBeNull();
    fireEvent.click(
      within(section).getByRole("switch", { name: "発表ごとに投資する" }),
    );
    expect(
      within(section).getByRole("button", { name: "$20" }),
    ).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(section).getByRole("button", { name: "$50" }));
    fireEvent.click(
      within(section).getByRole("button", { name: "発表を始める" }),
    );
    expect(onStart).toHaveBeenLastCalledWith(50);
    cleanup();

    const plain = setup({
      presentation: {
        presenting: false,
        investing: false,
        onStart,
        onStop: vi.fn(),
      },
    });
    plain.open();
    fireEvent.click(
      within(plain.panel()).getByRole("button", { name: "発表を始める" }),
    );
    expect(onStart).toHaveBeenLastCalledWith(undefined);
  });

  it("投票の間は投資つきを選べず、投資の間は投票を始められない", () => {
    const voting = setup({
      voting: true,
      presentation: {
        presenting: false,
        investing: false,
        onStart: vi.fn(),
        onStop: vi.fn(),
      },
    });
    voting.open();
    expect(
      within(voting.panel()).getByRole("switch", {
        name: "発表ごとに投資する",
      }),
    ).toBeDisabled();
    expect(
      within(voting.panel()).getByText(
        "投票の間は、投資つきの発表は始められません",
      ),
    ).toBeInTheDocument();
    // 投票を終えるのは、いつでもできる。
    expect(
      within(voting.panel()).getByRole("button", { name: "投票を終える" }),
    ).toBeEnabled();
    cleanup();

    const investing = setup({
      presentation: {
        presenting: true,
        investing: true,
        onStart: vi.fn(),
        onStop: vi.fn(),
      },
    });
    investing.open();
    expect(
      within(investing.panel()).getByRole("button", { name: "投票を始める" }),
    ).toBeDisabled();
    expect(
      within(investing.panel()).getByText("投資の間は、投票を始められません"),
    ).toBeInTheDocument();
  });
});
