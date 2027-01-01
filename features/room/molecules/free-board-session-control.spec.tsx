import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { Profiler } from "react";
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
  const open = () => fireEvent.click(chip());
  const panel = () =>
    screen.getByRole("dialog", { name: "タイマー・投票・決定" });
  return { props, open, panel };
}

// 右上の札。タイマー・投票・決定の入口は、この 1 つだけ。
function chip() {
  return screen.getByRole("button", { name: /^タイマー・投票・決定/ });
}

const DECIDE = {
  deciding: false,
  decisionContent: null,
  canStart: true,
  onToggle: () => {},
};

describe("FreeBoardSessionControl", () => {
  it("右上は「タイマー・投票・決定」の札 1 つにし、閉じている間はタイマーの長さを出す", () => {
    setup({ decide: DECIDE });
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(chip()).toHaveTextContent("05:00");
    expect(chip()).toHaveAttribute("aria-expanded", "false");
  });

  it("開いてしばらくたってから始まっても、始まった最初の 1 コマから残り時間を出す", () => {
    const shown: (string | null)[] = [];
    let current = NOW;
    const now = () => current;
    // 画面に描くたびに、札に出ている文を控える（後から直っても、途中の 1 コマを見逃さない）。
    const view = (timer: TimerState) => (
      <Profiler id="chip" onRender={() => shown.push(chip().textContent)}>
        <FreeBoardSessionControl
          timer={timer}
          serverOffsetMs={0}
          disabled={false}
          now={now}
          voting={false}
          onStart={vi.fn()}
          onPause={vi.fn()}
          onResume={vi.fn()}
          onExtend={vi.fn()}
          onReset={vi.fn()}
          onVoteToggle={vi.fn()}
        />
      </Profiler>
    );
    const { rerender } = render(view({ status: "idle" }));
    current = NOW + 38_000;
    shown.length = 0;
    rerender(
      view({
        status: "running",
        durationMs: 300_000,
        endsAt: current + 300_000,
      }),
    );
    expect(new Set(shown)).toEqual(new Set(["05:00"]));
  });

  it("札の読み上げ名には、見えている時刻をいつも含める（音声操作で見えている文字を言って押せる）", () => {
    setup({ decide: DECIDE });
    expect(chip()).toHaveAccessibleName("タイマー・投票・決定、05:00");

    cleanup();
    setup({ timer: { status: "ended", durationMs: 300_000 } });
    expect(chip()).toHaveAccessibleName("タイマー・投票・決定、時間切れ");
  });

  it("欄の節は、どこから開いてもいつも同じ順に並ぶ", () => {
    const { open, panel } = setup({ decide: DECIDE });
    open();
    expect(
      within(panel())
        .getAllByRole("region")
        .map((section) => section.getAttribute("aria-label")),
    ).toEqual(["タイマー", "投票", "決定"]);
    expect(chip()).toHaveAttribute("aria-expanded", "true");
  });

  it("キーボードで開くと、タイマーの「始める」へ移る", () => {
    const { panel } = setup();
    fireEvent.keyDown(chip(), { key: "Enter" });
    fireEvent.click(chip());
    expect(
      within(panel()).getByRole("button", { name: "5分で始める" }),
    ).toHaveFocus();
  });

  it("外から道具を開くよう頼まれると、欄を開く。節の順は変えない", () => {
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
      "タイマー",
    );
  });

  it("開いた札をもう一度押すと閉じる", () => {
    const { open } = setup();
    open();
    open();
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
    expect(chip()).toHaveTextContent("04:30");
    open();
    fireEvent.click(within(panel()).getByRole("button", { name: "+1 分" }));
    expect(props.onExtend).toHaveBeenCalledTimes(1);
    fireEvent.click(within(panel()).getByRole("button", { name: "一時停止" }));
    expect(props.onPause).toHaveBeenCalledTimes(1);
    fireEvent.click(within(panel()).getByRole("button", { name: "リセット" }));
    expect(props.onReset).toHaveBeenCalledTimes(1);
  });

  it("止めている間は、札に一時停止の形と止めた残り時間が出て、読み上げにも一時停止中と出る", () => {
    setup({
      timer: { status: "paused", remainingMs: 150_000, durationMs: 300_000 },
    });
    expect(chip()).toHaveAttribute("data-status", "paused");
    expect(chip()).toHaveTextContent("02:30");
    expect(chip()).toHaveAccessibleName(
      "タイマー・投票・決定、02:30、一時停止中",
    );
  });

  it("時間切れの後は、札も時間切れの形になる", () => {
    setup({ timer: { status: "ended", durationMs: 300_000 } });
    expect(chip()).toHaveAttribute("data-status", "ended");
  });

  it("キーボードで開いた後に欄の外の書く欄を押すと、欄は閉じ、フォーカスを札へ引き戻さない", async () => {
    const outside = document.createElement("textarea");
    document.body.append(outside);
    try {
      setup();
      fireEvent.keyDown(chip(), { key: "Enter" });
      fireEvent.click(chip());
      fireEvent.pointerDown(outside);
      fireEvent.mouseDown(outside);
      outside.focus();
      fireEvent.click(outside);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(outside).toHaveFocus();
    } finally {
      outside.remove();
    }
  });

  it("マウスで開いたときは、欄の中のボタンに選ばれた枠を出さない（キーボードで開いたときだけ最初のボタンへ移る）", () => {
    const { open, panel } = setup({
      timer: { status: "running", endsAt: NOW + 270_000, durationMs: 300_000 },
    });
    fireEvent.pointerDown(chip());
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
    expect(chip()).toHaveTextContent("時間切れ");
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
    expect(chip()).toHaveAccessibleName("タイマー・投票・決定、05:00、投票中");
    open();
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
      expect(chip()).toHaveAccessibleName(
        "タイマー・投票・決定、05:00、決定中",
      );
      open();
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
