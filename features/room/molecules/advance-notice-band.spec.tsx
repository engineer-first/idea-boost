import { act, fireEvent, render, screen } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";
import { AdvanceNoticeBand } from "./advance-notice-band";

const NOW = 1_000_000;

function bandProps(
  overrides: Partial<Parameters<typeof AdvanceNoticeBand>[0]> = {},
) {
  const props = {
    cause: "member" as const,
    initiatorName: "あおい",
    phase: { kind: "step", phase: 1, step: 1 } as const,
    endsAt: NOW + 5000,
    serverOffsetMs: 0,
    stop: { kind: "hold" as const, onStop: vi.fn() },
    ...overrides,
  };
  return props;
}

function setup(
  overrides: Partial<Parameters<typeof AdvanceNoticeBand>[0]> = {},
) {
  const props = bandProps(overrides);
  render(<AdvanceNoticeBand {...props} />);
  return props;
}

// 予告の間は押せなくなる「次のステップへ」を、帯の外に置く。
function renderWithNextStepButton(
  overrides: Partial<Parameters<typeof AdvanceNoticeBand>[0]> = {},
) {
  const props = bandProps(overrides);
  const { rerender } = render(
    <div>
      <button type="button">次のステップへ</button>
    </div>,
  );
  const nextStep = screen.getByRole("button", { name: "次のステップへ" });
  nextStep.focus();
  rerender(
    <div>
      <button type="button" disabled>
        次のステップへ
      </button>
      <AdvanceNoticeBand {...props} />
    </div>,
  );
  return props;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("AdvanceNoticeBand", () => {
  it("押した人・次のステップ・そこでやること・いまの目安を、1つの status にまとめて出す", () => {
    setup();
    const band = screen.getByRole("status", { name: "次のステップへ進む予告" });
    expect(band).toHaveTextContent("あおいさんが進めます");
    expect(band).toHaveTextContent("1-2 共有");
    expect(band).toHaveTextContent("付箋を順番に出して、ひとことずつ話す");
    expect(band).toHaveTextContent("いまは、話せる付箋が1枚あれば大丈夫");
  });

  it.each([
    ["self", "あなたが進めます", "まって！", "hold"],
    ["votes", "全員の投票がそろいました", "まって！", "hold"],
    ["sharing", "全員の発表が終わりました", "まって！", "hold"],
    ["timer", "時間になりました", "＋1分", "extend"],
  ] as const)(
    "きっかけが %s のときは「%s」と出し、止めるボタンは「%s」にする",
    (cause, who, label, kind) => {
      const props = setup({
        cause,
        initiatorName: undefined,
        stop: { kind, onStop: vi.fn() },
      });
      expect(screen.getByRole("status")).toHaveTextContent(who);
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(props.stop?.onStop).toHaveBeenCalledOnce();
    },
  );

  it.each([
    ["ふつう", {}],
    ["押せない間", { stop: { kind: "hold", onStop: vi.fn(), disabled: true } }],
    [
      "完成の予告",
      { phase: { kind: "step", phase: 3, step: 5 }, completes: true },
    ],
  ] as const)(
    "%sでも、「まって！」の後ろ（下）には文言を置かない",
    (_state, overrides) => {
      setup(overrides);
      const band = screen.getByRole("status");
      expect(band.textContent).toMatch(/まって！$/);
    },
  );

  it("1 人で投票するステップでは、1 票で進めるので、いまの目安も 1 票にする", () => {
    setup({ phase: { kind: "step", phase: 1, step: 4 }, soloVoting: true });
    const band = screen.getByRole("status");
    expect(band).toHaveTextContent("いまは、1票入っていれば大丈夫");
    expect(band).not.toHaveTextContent("票を使い切って");
  });

  it("2 人以上で投票するステップでは、票を使い切る目安のまま", () => {
    setup({ phase: { kind: "step", phase: 1, step: 4 } });
    expect(screen.getByRole("status")).toHaveTextContent(
      "いまは、票を使い切っていれば大丈夫",
    );
  });

  it("フェーズの最後のステップでは、次のフェーズの最初のステップを次として出す", () => {
    setup({ phase: { kind: "step", phase: 1, step: 5 } });
    expect(screen.getByRole("status")).toHaveTextContent("2-1 個人");
  });

  it("残り秒は終了時刻とサーバー時刻の差から出し、時間とともに減らす", () => {
    // 手元の時計がサーバーより2秒進んでいる。
    setup({ endsAt: NOW + 3000, serverOffsetMs: -2000 });
    expect(screen.getByTestId("advance-notice-seconds")).toHaveTextContent("5");
    act(() => {
      vi.advanceTimersByTime(2100);
    });
    expect(screen.getByTestId("advance-notice-seconds")).toHaveTextContent("3");
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getByTestId("advance-notice-seconds")).toHaveTextContent("0");
  });

  it("短い予告（展示のデモ）の輪は、その長さを満杯として出す", () => {
    setup({ endsAt: NOW + 3000, durationMs: 3000 });
    const ratio = () =>
      Number(
        screen
          .getByTestId("advance-notice-seconds")
          .parentElement?.style.getPropertyValue("--left-ratio"),
      );
    expect(ratio()).toBe(1);
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(ratio()).toBeCloseTo(0.5, 1);
  });

  // 輪の減り方は、どの理由の予告でも同じ 5 秒（ADVANCE_NOTICE_MS）で出す。
  it.each(["member", "self", "votes", "timer"] as const)(
    "%s の予告の輪は、5 秒を満杯として残り時間の分だけ残す",
    (cause) => {
      setup({ cause });
      const ratio = () =>
        Number(
          screen
            .getByTestId("advance-notice-seconds")
            .parentElement?.style.getPropertyValue("--left-ratio"),
        );
      expect(ratio()).toBe(1);
      act(() => {
        vi.advanceTimersByTime(2600);
      });
      expect(ratio()).toBeCloseTo(0.48, 1);
      act(() => {
        vi.advanceTimersByTime(2600);
      });
      expect(ratio()).toBe(0);
    },
  );

  // 輪は数字の更新（0.2 秒ごと）を待たず、描画のたびに少しずつ減らす（かくかくさせない）。
  it("輪は数字の更新の間も、描画ごとに滑らかに減る", () => {
    setup({ endsAt: NOW + 5000 });
    const ratio = () =>
      Number(
        screen
          .getByTestId("advance-notice-seconds")
          .parentElement?.style.getPropertyValue("--left-ratio"),
      );
    const seen: number[] = [];
    for (let frame = 0; frame < 10; frame += 1) {
      act(() => {
        vi.advanceTimersByTime(16);
      });
      seen.push(ratio());
    }
    // 160ms の間に、輪は何度も違う値を通る。
    expect(new Set(seen).size).toBeGreaterThan(5);
    expect(seen.at(-1)).toBeCloseTo(1 - 160 / 5000, 2);
  });

  it("残り秒は読み上げの対象にしない", () => {
    setup();
    expect(screen.getByTestId("advance-notice-seconds")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("延長を使った後の時間切れでは、止めるボタンの代わりにこのまま進むことを伝える", () => {
    setup({ cause: "timer", initiatorName: undefined, stop: null });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "延長は使いました。このまま進みます。",
    );
  });

  it("止める操作を受け付けられない間は、止めるボタンを押せなくする", () => {
    const props = setup({
      stop: { kind: "hold", onStop: vi.fn(), disabled: true },
    });
    const button = screen.getByRole("button", { name: "まって！" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(props.stop?.onStop).not.toHaveBeenCalled();
  });

  it("自分が押した予告では、押せなくなった「次のステップへ」から「まって！」へフォーカスを移す", () => {
    renderWithNextStepButton({
      cause: "self",
      initiatorName: undefined,
      stop: { kind: "hold", onStop: vi.fn() },
    });
    expect(screen.getByRole("button", { name: "まって！" })).toHaveFocus();
  });

  it.each([
    ["ほかの人が押した", "まって！", "member", "hold"],
    ["全員の投票がそろった", "まって！", "votes", "hold"],
    ["全員の発表が終わった", "まって！", "sharing", "hold"],
    ["時間切れの", "＋1分", "timer", "extend"],
  ] as const)(
    "%s予告では、フォーカスが行き場を失っていても「%s」へ移さない",
    (_situation, label, cause, kind) => {
      renderWithNextStepButton({ cause, stop: { kind, onStop: vi.fn() } });
      expect(screen.getByRole("button", { name: label })).not.toHaveFocus();
    },
  );

  it("自分が押した予告でも、付箋の入力などにフォーカスがあれば動かさない", () => {
    const outside = document.createElement("input");
    document.body.append(outside);
    onTestFinished(() => outside.remove());
    outside.focus();
    setup({
      cause: "self",
      initiatorName: undefined,
      stop: { kind: "hold", onStop: vi.fn() },
    });
    expect(outside).toHaveFocus();
  });
});

describe("フリーボードからの予告", () => {
  it("次は決定で（投票は板の上でいつでもできる）、そこでやることと、全員が押せる「まって！」を出す", () => {
    const props = setup({ phase: { kind: "free" } });
    const band = screen.getByTestId("advance-notice-band");
    expect(band).toHaveTextContent("3-5 決定");
    expect(band).toHaveTextContent("結果を見て、アイデアを1つ決める");
    expect(band).toHaveTextContent("いまは、話せる付箋が出ていれば大丈夫");
    fireEvent.click(screen.getByRole("button", { name: "まって！" }));
    expect(props.stop?.onStop).toHaveBeenCalledOnce();
  });
});

describe("完了の予告", () => {
  it("行き先を完成として示し、ステップの説明は出さない。止めるのは「まって！」", () => {
    const props = setup({
      phase: { kind: "step", phase: 3, step: 5 },
      completes: true,
      endsAt: Date.now() + 5000,
    });
    const band = screen.getByRole("status");
    expect(band).toHaveTextContent("次はアイデアの完成");
    expect(band).not.toHaveTextContent("3-5");
    fireEvent.click(screen.getByRole("button", { name: "まって！" }));
    expect(props.stop?.onStop).toHaveBeenCalledOnce();
  });
});

describe("決選投票の予告", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("行き先を決選投票として示し、次のステップの名前と説明は出さない。止めるのは「まって！」", () => {
    const props = setup({
      phase: { kind: "step", phase: 1, step: 5 },
      runoff: true,
    });
    const band = screen.getByRole("status");
    expect(band).toHaveTextContent("決選投票");
    expect(band).not.toHaveTextContent("2-1");
    fireEvent.click(screen.getByRole("button", { name: "まって！" }));
    expect(props.stop?.onStop).toHaveBeenCalledOnce();
  });
});
