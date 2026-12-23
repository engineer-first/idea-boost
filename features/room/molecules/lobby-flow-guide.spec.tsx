import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  defaultFlowSteps,
  type FlowSteps,
  isDefaultShaped,
  recommendedFlowSteps,
} from "@/contracts/flow-steps";
import { ROOM_PHASE_STEP_LABELS } from "@/contracts/phase";
import type { SkippableStepKey } from "@/contracts/skipped-steps";
import type { StepMinutesMap } from "@/contracts/step-minutes";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import { getFacilitationGuide } from "../logic/facilitation-guide";
import { LobbyFlowGuide } from "./lobby-flow-guide";
import { NextStepButton } from "./next-step-button";

const language = vi.hoisted(() => ({ value: "ja" as "ja" | "en" }));
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  return {
    ...actual,
    useLocale: () => language.value,
    useTranslations: (namespace?: string) =>
      actual.createTranslator({
        locale: language.value,
        messages: { app: language.value === "en" ? appEn : appJa },
        namespace: namespace as never,
      }),
  };
});

afterEach(() => {
  language.value = "ja";
});

it("全体の流れはステップ名を進行の定義と同じ文言で示し、やることの説明は並べない", () => {
  render(<LobbyFlowGuide />);
  const guide = screen.getByTestId("lobby-flow-guide");
  for (const phase of [1, 2, 3] as const) {
    const labels: Record<number, string> = ROOM_PHASE_STEP_LABELS[phase];
    for (const [step, label] of Object.entries(labels)) {
      const action = getFacilitationGuide({
        kind: "step",
        phase,
        step: Number(step),
      } as Parameters<typeof getFacilitationGuide>[0])?.action;
      expect(guide).toHaveTextContent(label);
      // 説明があると文字が詰まって圧迫感が出る（2026-12-03 オーナーの指摘）。
      expect(guide).not.toHaveTextContent(action ?? "");
    }
  }
});

describe("進み方の説明", () => {
  it.each([
    ["ja", "やることをやったら「次のステップへ」", "を押して次へ"],
    ["en", "Do the task, then press“Next step”", "to move on"],
  ] as const)(
    "やることをやって次のステップのボタンを押すと、表示言語 %s で 1 文にして読み上げる",
    (locale, before, after) => {
      language.value = locale;
      render(<LobbyFlowGuide layout="timeline" />);
      const guide = screen.getByTestId("lobby-flow-guide");
      expect(guide).toHaveTextContent(before);
      expect(guide).toHaveTextContent(after);
      if (locale === "en") expect(guide.textContent).not.toMatch(/[「」]/);
    },
  );

  // 幅の境目は、部屋の中のボタンの出し分け（room-board-header）と同じ。
  it.each([
    [1440, "arrow"],
    [700, "label"],
    [402, "arrow"],
  ] as const)(
    "幅 %i px の見本は、部屋の中と同じ本物のボタン（%s）で、押せず読み上げもしない",
    (width, appearance) => {
      vi.stubGlobal("matchMedia", (query: string) => {
        const [, operator, edge] = /width (>=|<) (\d+)px/.exec(query) ?? [];
        return {
          matches:
            operator === ">="
              ? width >= Number(edge)
              : operator === "<" && width < Number(edge),
          addEventListener: () => {},
          removeEventListener: () => {},
        };
      });
      onTestFinished(() => {
        vi.unstubAllGlobals();
      });
      const real = render(
        <NextStepButton
          disabled={false}
          appearance={appearance}
          onPress={() => {}}
        />,
      );
      const html = real.container.innerHTML;
      real.unmount();
      render(<LobbyFlowGuide layout="timeline" />);
      const sample = screen.getByTestId("next-step-sample");
      expect(sample.innerHTML).toBe(html);
      expect(sample).toHaveAttribute("inert");
      expect(
        screen.queryByRole("button", { name: "次のステップへ" }),
      ).toBeNull();
    },
  );

  it("フリーボードには次のステップが無いので、説明も見本も出さない", () => {
    render(<LobbyFlowGuide layout="timeline" boardMode="free" />);
    expect(screen.queryByTestId("next-step-sample")).toBeNull();
    expect(screen.getByTestId("lobby-flow-guide")).not.toHaveTextContent(
      "やることをやったら",
    );
  });
});

describe("時間の打ち替え", () => {
  function setup(stepMinutes: StepMinutesMap = {}) {
    const onStepMinutesChange = vi.fn();
    const view = render(
      <LobbyFlowGuide
        stepMinutes={stepMinutes}
        onStepMinutesChange={onStepMinutesChange}
      />,
    );
    const input = (name: string) =>
      screen.getByRole("spinbutton", { name: `${name}の時間（分）` });
    return { onStepMinutesChange, input, ...view };
  }

  it("変えられないときは数字を文字で出し、入力欄を置かない", () => {
    render(<LobbyFlowGuide stepMinutes={{ "1-2": 8 }} />);
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(screen.getByTestId("lobby-flow-guide")).toHaveTextContent(
      "1-2 課題共有8分",
    );
  });

  it("数字を打ち替えて Enter で決め、合計は渡された時間で数え直す", async () => {
    const user = userEvent.setup();
    const { onStepMinutesChange, input, rerender } = setup();
    const field = input("1-2 課題共有");
    expect(field).toHaveValue("6");
    expect(field).toHaveAttribute("inputmode", "numeric");
    expect(field).toHaveAttribute("aria-valuemin", "1");
    expect(field).toHaveAttribute("aria-valuemax", "30");
    expect(field).toHaveAttribute("aria-valuenow", "6");
    await user.click(field);
    await user.keyboard("8a{Enter}");
    expect(onStepMinutesChange).toHaveBeenCalledWith("1-2", 8);
    expect(field).not.toHaveFocus();

    rerender(
      <LobbyFlowGuide
        stepMinutes={{ "1-2": 8 }}
        onStepMinutesChange={onStepMinutesChange}
      />,
    );
    expect(field).toHaveValue("8");
    const guide = screen.getByTestId("lobby-flow-guide");
    expect(guide).toHaveTextContent("① 課題整理28分");
    expect(guide).toHaveTextContent("3フェーズ・約82分");
  });

  it("足したステップ（同じ種類の2回目・フェーズをまたいだもの）も打ち替えられ、合計に入る", async () => {
    const user = userEvent.setup();
    const steps = [
      { id: "1-1", phase: 1, kind: "write" },
      { id: "1-4", phase: 1, kind: "vote" },
      { id: "xv2", phase: 1, kind: "vote" },
      { id: "xg3", phase: 3, kind: "group" },
      { id: "1-5", phase: 1, kind: "decide" },
    ] satisfies FlowSteps;
    const onStepMinutesChange = vi.fn();
    const props = {
      flowSteps: steps,
      onArrange: vi.fn(),
      onSkipToggle: vi.fn(),
      onStepMinutesChange,
    };
    const { rerender } = render(<LobbyFlowGuide {...props} stepMinutes={{}} />);
    const second = screen.getByRole("spinbutton", {
      name: "1-3 投票の時間（分）",
    });
    await user.clear(second);
    await user.type(second, "7{Enter}");
    expect(onStepMinutesChange).toHaveBeenLastCalledWith("xv2", 7);
    const group = screen.getByRole("spinbutton", {
      name: /3-1 .*の時間（分）/,
    });
    await user.clear(group);
    await user.type(group, "9{Enter}");
    expect(onStepMinutesChange).toHaveBeenLastCalledWith("xg3", 9);
    const before = screen.getByTestId("lobby-flow-guide").textContent;
    rerender(<LobbyFlowGuide {...props} stepMinutes={{ xv2: 7, xg3: 9 }} />);
    expect(second).toHaveValue("7");
    expect(screen.getByTestId("lobby-flow-guide").textContent).not.toBe(before);
  });

  it("範囲外は 1〜30 分に収め、空のまま離れたら元の時間に戻す", async () => {
    const user = userEvent.setup();
    const { onStepMinutesChange, input } = setup();
    const field = input("1-1 自分の課題（個人）");
    await user.click(field);
    await user.keyboard("99");
    await user.tab();
    expect(onStepMinutesChange).toHaveBeenLastCalledWith("1-1", 30);

    await user.click(field);
    await user.keyboard("0{Enter}");
    expect(onStepMinutesChange).toHaveBeenLastCalledWith("1-1", 1);

    onStepMinutesChange.mockClear();
    await user.click(field);
    await user.keyboard("{Backspace}");
    expect(field).toHaveValue("");
    await user.tab();
    expect(onStepMinutesChange).not.toHaveBeenCalled();
    expect(field).toHaveValue("3");
  });

  it("↑↓ で 1 分ずつ変え、Esc で打ちかけを取り消す", async () => {
    const user = userEvent.setup();
    const { onStepMinutesChange, input } = setup({ "3-5": 30 });
    const field = input("3-5 アイデアを決定");
    await user.click(field);
    await user.keyboard("{ArrowDown}");
    expect(onStepMinutesChange).toHaveBeenLastCalledWith("3-5", 29);
    onStepMinutesChange.mockClear();
    await user.keyboard("{ArrowUp}");
    expect(onStepMinutesChange).not.toHaveBeenCalledWith("3-5", 31);

    onStepMinutesChange.mockClear();
    await user.keyboard("12{Escape}");
    expect(field).toHaveValue("30");
    await user.tab();
    expect(onStepMinutesChange).not.toHaveBeenCalled();
  });

  it("押しただけで打たずに離れたら、その間にほかの人が変えた時間を戻さない", async () => {
    const user = userEvent.setup();
    const { onStepMinutesChange, input, rerender } = setup();
    const field = input("1-2 課題共有");
    await user.click(field);
    rerender(
      <LobbyFlowGuide
        stepMinutes={{ "1-2": 8 }}
        onStepMinutesChange={onStepMinutesChange}
      />,
    );
    expect(field).toHaveValue("8");
    await user.tab();
    expect(onStepMinutesChange).not.toHaveBeenCalled();
    expect(field).toHaveValue("8");
  });

  it("数字の横の「分」を押しても欄に入り、数字が選ばれる（タッチで狙いやすくする）", async () => {
    const user = userEvent.setup();
    const { input } = setup();
    const field = input("1-2 課題共有") as HTMLInputElement;
    // 「分」は入力欄と同じ枠の中の文字。枠を押すと欄に入る。
    const target = field.parentElement;
    expect(target).toHaveTextContent(/^分$/);
    await user.click(target as HTMLElement);
    expect(field).toHaveFocus();
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 1]);
  });

  it("操作できない間は入力欄を止める", () => {
    render(
      <LobbyFlowGuide
        stepMinutes={{}}
        onStepMinutesChange={vi.fn()}
        stepMinutesDisabled
      />,
    );
    for (const field of screen.getAllByRole("spinbutton"))
      expect(field).toBeDisabled();
  });
});

it("2軸の設定を渡されたときだけ、2軸評価のステップの中に軸の名前の入口を出す", () => {
  const { rerender } = render(<LobbyFlowGuide />);
  expect(screen.queryByTestId("idea-map-settings-trigger")).toBeNull();
  rerender(
    <LobbyFlowGuide
      ideaMapSettings={{
        axisLabels: { y: "効果", x: "手軽さ" },
        background: "grid",
      }}
      onIdeaMapSettingsChange={vi.fn()}
    />,
  );
  const trigger = screen.getByTestId("idea-map-settings-trigger");
  expect(trigger).toHaveAccessibleName(/効果.*手軽さ/);
  expect(trigger.closest("li")).toHaveAttribute("data-kind", "map");
});

it("軸の名前を変えたら、2軸評価のステップ名も同じ軸で示す", () => {
  render(
    <LobbyFlowGuide
      ideaMapSettings={{
        axisLabels: { y: "効果", x: "手軽さ" },
        background: "grid",
      }}
      onIdeaMapSettingsChange={vi.fn()}
    />,
  );
  const step = screen.getByTestId("idea-map-settings-trigger").closest("li");
  expect(step).toHaveTextContent("3-3 効果×手軽さで評価");
  expect(step).not.toHaveTextContent("価値×実現のしやすさ");
});

it("軸の名前を変えたら、2軸評価の時間の入力欄も同じステップ名で読み上げる", () => {
  render(
    <LobbyFlowGuide
      ideaMapSettings={{
        axisLabels: { y: "効果", x: "手軽さ" },
        background: "grid",
      }}
      onIdeaMapSettingsChange={vi.fn()}
      onStepMinutesChange={vi.fn()}
    />,
  );
  expect(
    screen.getByRole("spinbutton", {
      name: "3-3 効果×手軽さで評価の時間（分）",
    }),
  ).toBeInTheDocument();
});

// 外す・足すをその場で反映する、開始待ちと同じ持ち方。
function StatefulGuide({
  initial = [],
  boardSample = false,
}: {
  initial?: SkippableStepKey[];
  boardSample?: boolean;
}) {
  const [skipped, setSkipped] = useState<SkippableStepKey[]>(initial);
  return (
    <LobbyFlowGuide
      boardSample={boardSample}
      skippedSteps={skipped}
      onSkipToggle={(step) =>
        setSkipped((current) =>
          current.includes(step)
            ? current.filter((key) => key !== step)
            : [...current, step],
        )
      }
    />
  );
}

// 持って動かせる行（フォーカスでき、キーで外せる）。
// 持って動かせる行（tabindex を持つ。Tab で止まるのは外せる行だけ）。
const movableRows = () =>
  Array.from(
    screen
      .getByTestId("lobby-flow-guide")
      .querySelectorAll<HTMLElement>("li[data-flow-step][tabindex]"),
  );
const row = (key: string) => {
  const found = movableRows().find((item) => item.dataset.flowStep === key);
  if (!found) throw new Error(`${key} の行が無い`);
  return found;
};

describe("ステップを外す", () => {
  it("外せるグループ化・投票・2軸評価にだけ外すボタンを置き、押すとそのステップを渡す", async () => {
    const onSkipToggle = vi.fn();
    render(<LobbyFlowGuide skippedSteps={[]} onSkipToggle={onSkipToggle} />);
    const buttons = screen.getAllByRole("button", { name: /を外す$/ });
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "1-3 グループ化を外す",
      "1-4 投票を外す",
      "2-3 投票を外す",
      "3-3 価値×実現のしやすさで評価を外す",
      "3-4 ドット投票を外す",
    ]);
    expect(
      screen.queryByRole("button", { name: /課題共有を外す/ }),
    ).not.toBeInTheDocument();
    await userEvent.click(buttons[0]);
    expect(onSkipToggle).toHaveBeenCalledWith("1-3");
  });

  it("外したステップは一覧から消えて合計から除かれ、元に戻すで同じステップを渡す", async () => {
    const user = userEvent.setup();
    const onSkipToggle = vi.fn();
    const { rerender } = render(
      <LobbyFlowGuide skippedSteps={[]} onSkipToggle={onSkipToggle} />,
    );
    const total = () =>
      Number(
        screen.getByText(/^3フェーズ・約/).textContent?.match(/約(\d+)/)?.[1] ??
          Number.NaN,
      );
    const before = total();
    await user.click(
      screen.getByRole("button", { name: "1-3 グループ化を外す" }),
    );
    expect(onSkipToggle).toHaveBeenLastCalledWith("1-3");
    rerender(
      <LobbyFlowGuide skippedSteps={["1-3"]} onSkipToggle={onSkipToggle} />,
    );
    const guide = screen.getByTestId("lobby-flow-guide");
    expect(guide.querySelector('li[data-kind="group"]')).toBeNull();
    expect(total()).toBe(before - 4);
    expect(screen.getByRole("status")).toHaveTextContent(
      "1-3 グループ化を外しました",
    );
    await user.click(screen.getByRole("button", { name: "元に戻す" }));
    expect(onSkipToggle).toHaveBeenLastCalledWith("1-3");
  });

  it("行の間の＋は外したステップが入る所にだけ置き、選んだステップを渡す", async () => {
    const user = userEvent.setup();
    const onSkipToggle = vi.fn();
    render(
      <LobbyFlowGuide
        skippedSteps={["1-3", "1-4"]}
        onSkipToggle={onSkipToggle}
      />,
    );
    const plus = screen.getAllByRole("button", { name: /の後ろに足す$/ });
    expect(plus.map((button) => button.getAttribute("aria-label"))).toEqual([
      "1-2 課題共有の後ろに足す",
    ]);
    await user.click(plus[0]);
    expect(
      screen.getByRole("button", { name: "1-3 グループ化を足す" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "1-4 投票を足す" }));
    expect(onSkipToggle).toHaveBeenCalledWith("1-4");
    expect(screen.getByRole("status")).toHaveTextContent(
      "1-4 投票を足しました",
    );
  });

  it("部品の一覧は、外した種類だけを押せ、入る所が 1 つならそこへ、2 つ以上なら選んで足す", async () => {
    const user = userEvent.setup();
    const onSkipToggle = vi.fn();
    const { rerender } = render(
      <LobbyFlowGuide skippedSteps={["2-3"]} onSkipToggle={onSkipToggle} />,
    );
    const parts = screen.getByRole("group", { name: "持って足す" });
    expect(
      within(parts).getByRole("button", { name: "グループ化を足す" }),
    ).toBeDisabled();
    await user.click(within(parts).getByRole("button", { name: "投票を足す" }));
    expect(onSkipToggle).toHaveBeenLastCalledWith("2-3");

    rerender(
      <LobbyFlowGuide
        skippedSteps={["1-4", "3-4"]}
        onSkipToggle={onSkipToggle}
      />,
    );
    onSkipToggle.mockClear();
    await user.click(within(parts).getByRole("button", { name: "投票を足す" }));
    expect(onSkipToggle).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole("button", { name: "3-4 ドット投票を足す" }),
    );
    expect(onSkipToggle).toHaveBeenLastCalledWith("3-4");
  });

  it("見えるつまみは置かず、Tab で止まるのは外せる行だけで、行で Delete を押すと外せる行だけ外す", async () => {
    const user = userEvent.setup();
    const onSkipToggle = vi.fn();
    render(<LobbyFlowGuide skippedSteps={[]} onSkipToggle={onSkipToggle} />);
    expect(movableRows()).toHaveLength(14);
    const stops = movableRows().filter((item) => item.tabIndex === 0);
    expect(stops.map((item) => item.dataset.flowStep)).toEqual([
      "1-3",
      "1-4",
      "2-3",
      "3-3",
      "3-4",
    ]);
    for (const item of stops)
      expect(item).toHaveAccessibleDescription(/Delete/);
    expect(row("1-1")).not.toHaveAccessibleDescription();
    expect(
      screen.queryByRole("button", { name: /を持って動かす$/ }),
    ).toBeNull();
    row("1-1").focus();
    await user.keyboard("{Delete}");
    expect(onSkipToggle).not.toHaveBeenCalled();
    row("1-3").focus();
    await user.keyboard("{Delete}");
    expect(onSkipToggle).toHaveBeenCalledWith("1-3");
  });

  it("足したのを元に戻すと、そのステップを足せる行の間の＋へフォーカスを移す", async () => {
    const user = userEvent.setup();
    render(<StatefulGuide initial={["1-3"]} />);
    await user.click(
      screen.getByRole("button", { name: "1-2 課題共有の後ろに足す" }),
    );
    await user.click(
      screen.getByRole("button", { name: "1-3 グループ化を足す" }),
    );
    await user.click(screen.getByRole("button", { name: "元に戻す" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "1-2 課題共有の後ろに足す" }),
      ).toHaveFocus(),
    );
  });

  it("行の中から開いた小窓（＋のメニュー）の上で押して動かしても、行を持たない", async () => {
    const user = userEvent.setup();
    render(<StatefulGuide initial={["1-3"]} />);
    const press = (target: Element) => {
      fireEvent.pointerDown(target, {
        button: 0,
        isPrimary: true,
        pointerType: "mouse",
        pointerId: 1,
        clientX: 0,
        clientY: 0,
      });
      fireEvent.pointerMove(document, {
        pointerId: 1,
        clientX: 20,
        clientY: 20,
      });
    };
    const dragging = () =>
      screen.getByTestId("lobby-flow-guide").querySelector("li[data-dragging]");
    // 行の名前の上なら持てる（対照）。
    press(within(row("1-4")).getByText("投票"));
    await waitFor(() => expect(dragging()).not.toBeNull());
    fireEvent.pointerUp(document, { pointerId: 1 });
    await waitFor(() => expect(dragging()).toBeNull());

    await user.click(
      screen.getByRole("button", { name: "1-2 課題共有の後ろに足す" }),
    );
    const menu = screen
      .getByRole("button", { name: "1-3 グループ化を足す" })
      .closest('[data-slot="popover-content"]');
    if (!menu) throw new Error("＋のメニューが無い");
    press(menu);
    expect(dragging()).toBeNull();
  });

  it("外して行が消えたら元に戻すへ、足したら足した行へフォーカスを移す", async () => {
    const user = userEvent.setup();
    render(<StatefulGuide />);
    row("1-3").focus();
    await user.keyboard("{Delete}");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "元に戻す" })).toHaveFocus(),
    );
    await user.click(
      screen.getByRole("button", { name: "1-2 課題共有の後ろに足す" }),
    );
    await user.click(
      screen.getByRole("button", { name: "1-3 グループ化を足す" }),
    );
    await waitFor(() => expect(row("1-3")).toHaveFocus());
  });

  it("外す操作を渡されないときは、持てる行・＋・部品の一覧を置かない", () => {
    render(<LobbyFlowGuide skippedSteps={["1-3"]} />);
    expect(movableRows()).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /の後ろに足す$/ })).toBeNull();
    expect(screen.queryByRole("group", { name: "持って足す" })).toBeNull();
  });

  it("2軸評価を外しても、3-2 から2軸マップは出るので、軸の名前の入口は残す", () => {
    render(
      <LobbyFlowGuide
        skippedSteps={["3-3"]}
        onSkipToggle={vi.fn()}
        ideaMapSettings={{ axisLabels: null, background: "grid" }}
        onIdeaMapSettingsChange={vi.fn()}
      />,
    );
    expect(screen.getByTestId("idea-map-settings-trigger")).toBeInTheDocument();
  });

  it("変えられない間は外すボタンを止める", () => {
    render(
      <LobbyFlowGuide skippedSteps={[]} onSkipToggle={vi.fn()} skipDisabled />,
    );
    for (const button of screen.getAllByRole("button", { name: /を外す$/ }))
      expect(button).toBeDisabled();
    for (const button of screen.getAllByRole("button", { name: /を足す$/ }))
      expect(button).toBeDisabled();
    expect(movableRows()).toHaveLength(0);
  });
});

it("全体の流れの見出しの下に、通るステップを時間に比例した種類ごとの色の帯で示し、外したステップは帯から消える", () => {
  const { rerender } = render(<LobbyFlowGuide skippedSteps={[]} />);
  const band = () => screen.getByTestId("lobby-flow-band");
  const segments = () =>
    Array.from(band().querySelectorAll<HTMLElement>("[data-kind]"));
  expect(segments()).toHaveLength(14);
  expect(segments()[0]).toHaveAttribute("data-minutes", "3");
  rerender(
    <LobbyFlowGuide skippedSteps={["1-3", "3-3"]} stepMinutes={{ "1-1": 9 }} />,
  );
  expect(segments()).toHaveLength(12);
  expect(band().querySelector('[data-kind="map"]')).toBeNull();
  expect(segments()[0]).toHaveAttribute("data-minutes", "9");
});

describe("盤面の見本", () => {
  const listed = (key: string) => {
    const found = document.querySelector<HTMLElement>(
      `li[data-flow-step="${key}"]`,
    );
    if (!found) throw new Error(`${key} の行が無い`);
    return found;
  };

  it("見本を渡さないときは出さない", () => {
    render(<StatefulGuide />);
    expect(screen.queryByTestId("flow-board-sample")).toBeNull();
  });

  it("狭い幅では選んだ行の下に見本を出し、行を押すとその行の画面に変わり、行に印が付く", () => {
    render(
      <LobbyFlowGuide skippedSteps={[]} onSkipToggle={vi.fn()} boardSample />,
    );
    const sample = () => screen.getByTestId("flow-board-sample");
    expect(sample()).toHaveAttribute("data-scene", "1-1");
    expect(listed("1-1").contains(sample())).toBe(true);
    expect(listed("1-1")).toHaveAttribute("data-previewed", "true");
    fireEvent.click(listed("1-4"));
    expect(sample()).toHaveAttribute("data-scene", "1-4");
    expect(listed("1-4").contains(sample())).toBe(true);
    expect(listed("1-4")).toHaveAttribute("data-previewed", "true");
    expect(listed("1-1")).not.toHaveAttribute("data-previewed");
  });

  it("広い幅では見本を右の列に置き、マウスを行に乗せるとその行の画面に変わる", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const width = vi
      .spyOn(HTMLElement.prototype, "clientWidth", "get")
      .mockReturnValue(1000);
    onTestFinished(() => width.mockRestore());
    render(
      <LobbyFlowGuide skippedSteps={[]} onSkipToggle={vi.fn()} boardSample />,
    );
    expect(
      listed("1-1").contains(screen.getByTestId("flow-board-sample")),
    ).toBe(false);
    fireEvent.pointerEnter(listed("2-2"), { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByTestId("flow-board-sample")).toHaveAttribute(
      "data-scene",
      "2-2",
    );
  });

  it("行にフォーカスが入ると、その行の画面に変わる", () => {
    render(
      <LobbyFlowGuide skippedSteps={[]} onSkipToggle={vi.fn()} boardSample />,
    );
    act(() => listed("1-3").focus());
    expect(screen.getByTestId("flow-board-sample")).toHaveAttribute(
      "data-scene",
      "1-3",
    );
  });

  it("見ている行を外すと、先頭の画面に戻る", () => {
    render(<StatefulGuide boardSample />);
    fireEvent.click(listed("1-4"));
    fireEvent.click(screen.getByRole("button", { name: "1-4 投票を外す" }));
    expect(screen.getByTestId("flow-board-sample")).toHaveAttribute(
      "data-scene",
      "1-1",
    );
  });
});

it("狭い幅で見本の印を押すと、見本が移った先の同じ印にフォーカスが残る", () => {
  render(
    <LobbyFlowGuide skippedSteps={[]} onSkipToggle={vi.fn()} boardSample />,
  );
  fireEvent.click(
    screen.getByRole("button", {
      name: "2-1 課題に対する問い（個人）の画面を見る",
    }),
  );
  const dot = screen.getByRole("button", {
    name: "2-1 課題に対する問い（個人）の画面を見る",
  });
  expect(dot).toHaveFocus();
  expect(
    document.querySelector('li[data-flow-step="2-1"]')?.contains(dot),
  ).toBe(true);
});

it("狭い幅で見本の印の上で矢印キーを押すと、見本が移った先の次の印にフォーカスがある", () => {
  render(
    <LobbyFlowGuide skippedSteps={[]} onSkipToggle={vi.fn()} boardSample />,
  );
  const first = screen.getByRole("button", { name: /^1-1 .*の画面を見る$/ });
  first.focus();
  fireEvent.keyDown(first, { key: "ArrowRight" });
  const next = screen.getByRole("button", { name: /^1-2 .*の画面を見る$/ });
  expect(next).toHaveFocus();
  expect(
    document.querySelector('li[data-flow-step="1-2"]')?.contains(next),
  ).toBe(true);
});

function ModeGuide() {
  const [boardMode, setBoardMode] = useState<"flow" | "free">("flow");
  return (
    <LobbyFlowGuide
      skippedSteps={[]}
      onSkipToggle={() => {}}
      boardSample
      boardMode={boardMode}
      onBoardModeChange={setBoardMode}
    />
  );
}

describe("盤面の見本の行き来", () => {
  const listed = (key: string) => {
    const found = document.querySelector<HTMLElement>(
      `li[data-flow-step="${key}"]`,
    );
    if (!found) throw new Error(`${key} の行が無い`);
    return found;
  };
  const wide = () => {
    const spy = vi
      .spyOn(HTMLElement.prototype, "clientWidth", "get")
      .mockReturnValue(1000);
    onTestFinished(() => spy.mockRestore());
  };

  it("狭い幅で行の中の × にフォーカスが入っても、見本は動かない", () => {
    render(
      <LobbyFlowGuide skippedSteps={[]} onSkipToggle={vi.fn()} boardSample />,
    );
    act(() =>
      screen.getByRole("button", { name: "1-3 グループ化を外す" }).focus(),
    );
    expect(
      listed("1-1").contains(screen.getByTestId("flow-board-sample")),
    ).toBe(true);
  });

  it("フリーボードから流れに戻しても、広い幅では見本を右の列に置く", () => {
    // 外れた要素は幅 0 と知らせる、本物の ResizeObserver に似せた見張り。
    const width = vi
      .spyOn(HTMLElement.prototype, "clientWidth", "get")
      .mockImplementation(function (this: HTMLElement) {
        return this.isConnected ? 1000 : 0;
      });
    onTestFinished(() => width.mockRestore());
    const observers = new Set<() => void>();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private callback: () => void) {}
        observe() {
          observers.add(this.callback);
        }
        disconnect() {
          observers.delete(this.callback);
        }
      },
    );
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const notify = () =>
      act(() => {
        for (const callback of [...observers]) callback();
      });
    render(<ModeGuide />);
    fireEvent.click(screen.getByRole("radio", { name: /フリーボード/ }));
    notify();
    fireEvent.click(
      screen.getByRole("radio", { name: /課題からアイデアまで/ }),
    );
    notify();
    const sample = screen.getByTestId("flow-board-sample");
    expect(listed("1-1").contains(sample)).toBe(false);
  });

  it("狭い幅で通しで見るを止めると、見本が移った先の「通しで見る」にフォーカスが残る", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    render(
      <LobbyFlowGuide skippedSteps={[]} onSkipToggle={vi.fn()} boardSample />,
    );
    fireEvent.click(screen.getByRole("button", { name: "通しで見る" }));
    act(() => vi.advanceTimersByTime(2600));
    // 見本の予告の帯は、ルームと同じ 5 秒で次の画面へ進む。
    act(() => vi.advanceTimersByTime(5000));
    const stop = screen.getByRole("button", { name: "止める" });
    act(() => stop.focus());
    fireEvent.click(stop);
    const play = screen.getByRole("button", { name: "通しで見る" });
    expect(listed("1-2").contains(play)).toBe(true);
    expect(play).toHaveFocus();
  });

  it("広い幅で通しで見ている間に行を押すと、止めてその行を見せる", () => {
    wide();
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    render(
      <LobbyFlowGuide skippedSteps={[]} onSkipToggle={vi.fn()} boardSample />,
    );
    fireEvent.click(screen.getByRole("button", { name: "通しで見る" }));
    fireEvent.click(listed("2-2"));
    expect(screen.queryByRole("button", { name: "止める" })).toBeNull();
    expect(screen.getByTestId("flow-board-sample")).toHaveAttribute(
      "data-scene",
      "2-2",
    );
  });
});

it("狭い幅で行をマウスで押してフォーカスが入っても、押している間は見本を動かさない", () => {
  render(
    <LobbyFlowGuide skippedSteps={[]} onSkipToggle={vi.fn()} boardSample />,
  );
  const target = document.querySelector<HTMLElement>(
    'li[data-flow-step="1-4"]',
  );
  if (!target) throw new Error("1-4 の行が無い");
  fireEvent.pointerDown(target, { pointerType: "mouse", button: 0 });
  act(() => target.focus());
  expect(screen.getByTestId("flow-board-sample")).toHaveAttribute(
    "data-scene",
    "1-1",
  );
  fireEvent.pointerUp(target, { pointerType: "mouse" });
  fireEvent.click(target);
  expect(screen.getByTestId("flow-board-sample")).toHaveAttribute(
    "data-scene",
    "1-4",
  );
});

// 開始待ちの容れ物と同じく、プリセットの順に戻った並びは外したステップとして持つ。
function Arrangeable({
  initial = defaultFlowSteps([], 1),
  onArrange,
  onSkipToggle,
  remote,
}: {
  initial?: FlowSteps;
  onArrange?: (steps: FlowSteps) => void;
  onSkipToggle?: (key: SkippableStepKey) => void;
  // ほかの人がルームの並びを変えたことを、テストから起こす。
  remote?: { set?: (update: (current: FlowSteps) => FlowSteps) => void };
}) {
  const [steps, setSteps] = useState<FlowSteps>(initial);
  if (remote) remote.set = setSteps;
  const skipped = defaultFlowSteps([], 1)
    .map((step) => step.id)
    .filter(
      (id) => !steps.some((step) => step.id === id),
    ) as SkippableStepKey[];
  return (
    <LobbyFlowGuide
      skippedSteps={skipped}
      flowSteps={steps}
      onSkipToggle={(key) => {
        onSkipToggle?.(key);
        setSteps((current) =>
          current.some((step) => step.id === key)
            ? current.filter((step) => step.id !== key)
            : defaultFlowSteps(
                skipped.filter((id) => id !== key),
                1,
              ),
        );
      }}
      onArrange={(next) => {
        onArrange?.(next);
        setSteps(next);
      }}
    />
  );
}

// フェーズごとの行の識別子（足したステップは "x" で始まる）。
const phaseRows = (phase: number) =>
  Array.from(
    screen
      .getByRole("heading", {
        level: 3,
        name: new RegExp(`^${"①②③"[phase - 1]}`),
      })
      .closest("li")
      ?.querySelectorAll<HTMLElement>("li[data-flow-step]") ?? [],
  ).map((item) => item.dataset.flowStep ?? "");
const phaseItem = (phase: number) =>
  screen
    .getByRole("heading", {
      level: 3,
      name: new RegExp(`^${"①②③"[phase - 1]}`),
    })
    .closest("li") as HTMLElement;
const removeButtonOf = (key: string) =>
  within(row(key)).getByRole("button", { name: /を外す$/ });

describe("ステップを並べ替える（ADR 0045）", () => {
  it("Alt＋↓・↑で行を1つずつ動かし、動かしたことを知らせ、行にフォーカスを残す", async () => {
    const user = userEvent.setup();
    const onArrange = vi.fn();
    render(<Arrangeable onArrange={onArrange} />);
    row("1-3").focus();
    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
    expect(phaseRows(1)).toEqual(["1-1", "1-2", "1-4", "1-3", "1-5"]);
    expect(onArrange).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent(
      "1-3 グループ化を4番目へ動かしました",
    );
    expect(row("1-3")).toHaveFocus();
    // 決定より後へも動かせる。
    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
    expect(phaseRows(1)).toEqual(["1-1", "1-2", "1-4", "1-5", "1-3"]);
    await user.keyboard("{Alt>}{ArrowUp}{/Alt}");
    await user.keyboard("{Alt>}{ArrowUp}{/Alt}");
    expect(phaseRows(1)).toEqual(["1-1", "1-2", "1-3", "1-4", "1-5"]);
  });

  it("書く・共有・決定も動かせ、フェーズの端から先へ動かすと隣のフェーズへ入る", async () => {
    const user = userEvent.setup();
    const onArrange = vi.fn();
    render(<Arrangeable onArrange={onArrange} />);
    row("1-1").focus();
    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
    expect(phaseRows(1)).toEqual(["1-2", "1-1", "1-3", "1-4", "1-5"]);
    row("1-5").focus();
    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
    // 問いのフェーズには既定の決定（2-4）があるので、足したステップとして先頭へ入る。
    expect(phaseRows(1)).toEqual(["1-2", "1-1", "1-3", "1-4"]);
    const [moved] = phaseRows(2);
    expect(moved).toMatch(/^x/);
    expect(row(moved)).toHaveFocus();
    expect(onArrange.mock.lastCall?.[0]).toContainEqual({
      id: moved,
      phase: 2,
      kind: "decide",
    });
    // 課題のフェーズに決定が無くなったことを、控えめに知らせる（拒まない）。
    expect(
      within(phaseItem(1)).getByText(
        "決定のステップがありません。何も決めずに次へ進みます",
      ),
    ).toBeInTheDocument();
    // 始めるフェーズより前へは動かさない。
    row("1-2").focus();
    await user.keyboard("{Alt>}{ArrowUp}{/Alt}");
    expect(phaseRows(1)[0]).toBe("1-2");
  });

  it("どの種類も外せ、部品の一覧から書く・共有・決定も足せる。同じ種類の2回目は同じ種類の後ろへ入る", async () => {
    const user = userEvent.setup();
    render(<Arrangeable />);
    await user.click(removeButtonOf("2-1"));
    expect(phaseRows(2)).toEqual(["2-2", "2-3", "2-4"]);
    expect(
      within(phaseItem(2)).getByText("書くステップがありません"),
    ).toBeInTheDocument();
    for (const kind of [
      "書く",
      "共有",
      "グループ化",
      "投票",
      "2軸評価",
      "決定",
    ])
      expect(
        screen.getByRole("button", { name: `${kind}を足す` }),
      ).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "投票を足す" }));
    await user.click(
      screen.getByRole("button", { name: "② 問いの整理に投票を足す" }),
    );
    const rows = phaseRows(2);
    expect(rows.slice(0, 2)).toEqual(["2-2", "2-3"]);
    expect(rows[2]).toMatch(/^x/);
    expect(rows[3]).toBe("2-4");
    expect(row(rows[2])).toHaveFocus();
  });

  it("「おすすめの並びに戻す」は、並べ替えも外したステップも戻したおすすめの並びにし、戻した後は押せない", async () => {
    const user = userEvent.setup();
    render(<Arrangeable initial={recommendedFlowSteps(1)} />);
    const reset = screen.getByRole("button", { name: "おすすめの並びに戻す" });
    expect(reset).toBeDisabled();
    row("3-3").focus();
    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
    await user.click(removeButtonOf("1-3"));
    expect(phaseRows(1)).toEqual(["1-1", "1-2", "1-4", "1-5"]);
    await user.click(reset);
    expect(phaseRows(3)).toEqual(["3-1", "3-2", "3-3", "3-4", "3-5"]);
    expect(phaseRows(1)).toEqual(["1-1", "1-2", "1-3", "1-4", "1-5"]);
    expect(row("1-1")).toHaveFocus();
    expect(reset).toBeDisabled();
  });

  it("問いのグループ化を持たない並びは、「おすすめの並びに戻す」で問いの共有と投票の間にグループ化が入る", async () => {
    const user = userEvent.setup();
    render(<Arrangeable />);
    const reset = screen.getByRole("button", { name: "おすすめの並びに戻す" });
    expect(phaseRows(2)).toEqual(["2-1", "2-2", "2-3", "2-4"]);
    await user.click(reset);
    expect(phaseRows(2)).toEqual(["2-1", "2-2", "xgroup2", "2-3", "2-4"]);
    expect(reset).toBeDisabled();
  });

  it("動かした後の「元に戻す」で、動かす前の順に戻る", async () => {
    const user = userEvent.setup();
    render(<Arrangeable />);
    row("3-4").focus();
    await user.keyboard("{Alt>}{ArrowUp}{/Alt}");
    expect(phaseRows(3)).toEqual(["3-1", "3-2", "3-4", "3-3", "3-5"]);
    await user.click(screen.getByRole("button", { name: "元に戻す" }));
    expect(phaseRows(3)).toEqual(["3-1", "3-2", "3-3", "3-4", "3-5"]);
    expect(row("3-4")).toHaveFocus();
  });

  it("フェーズをまたいで動かした後の「元に戻す」で、元のフェーズの元の識別子へ戻る", async () => {
    const user = userEvent.setup();
    render(<Arrangeable />);
    row("2-1").focus();
    await user.keyboard("{Alt>}{ArrowUp}{/Alt}");
    expect(phaseRows(2)[0]).toBe("2-2");
    await user.click(screen.getByRole("button", { name: "元に戻す" }));
    expect(phaseRows(1)).toEqual(["1-1", "1-2", "1-3", "1-4", "1-5"]);
    expect(phaseRows(2)[0]).toBe("2-1");
    expect(row("2-1")).toHaveFocus();
  });

  it("並べ替えた後に外した・足したステップは、並びとして送り、順を崩さない", async () => {
    const user = userEvent.setup();
    const onArrange = vi.fn();
    render(<Arrangeable onArrange={onArrange} />);
    row("1-3").focus();
    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
    await user.click(removeButtonOf("1-4"));
    expect(phaseRows(1)).toEqual(["1-1", "1-2", "1-3", "1-5"]);
    await user.click(screen.getByRole("button", { name: "元に戻す" }));
    expect(phaseRows(1)).toEqual(["1-1", "1-2", "1-4", "1-3", "1-5"]);
    expect(onArrange).toHaveBeenCalledTimes(3);
  });

  it("並べ替えた後に外した後、ほかの人が並びを変えていたら、「元に戻す」は外した行だけを戻す", async () => {
    const user = userEvent.setup();
    const remote: {
      set?: (update: (current: FlowSteps) => FlowSteps) => void;
    } = {};
    render(<Arrangeable remote={remote} />);
    row("1-3").focus();
    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
    await user.click(removeButtonOf("1-4"));
    act(() =>
      remote.set?.((current) => current.filter((step) => step.id !== "3-4")),
    );
    await user.click(screen.getByRole("button", { name: "元に戻す" }));
    // 外した行は外す前の所へ戻り、ほかの人が外した 3-4 は外れたまま。
    expect(phaseRows(1)).toEqual(["1-1", "1-2", "1-4", "1-3", "1-5"]);
    expect(phaseRows(3)).toEqual(["3-1", "3-2", "3-3", "3-5"]);
  });

  it("動かした行がほかの人に外されていたら、後でその行が戻ってもフォーカスを奪わない", async () => {
    const user = userEvent.setup();
    const remote: {
      set?: (update: (current: FlowSteps) => FlowSteps) => void;
    } = {};
    render(<Arrangeable remote={remote} />);
    row("1-3").focus();
    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
    let arranged: FlowSteps = [];
    act(() =>
      remote.set?.((current) => {
        arranged = current;
        return current.filter((step) => step.id !== "1-3");
      }),
    );
    await user.click(screen.getByRole("button", { name: "元に戻す" }));
    row("2-3").focus();
    act(() => remote.set?.(() => arranged));
    expect(row("2-3")).toHaveFocus();
  });

  it("並びを送れるときは、プリセットの順のままの外す・元に戻すも並びとして送る（外したステップに直すのは渡した側）", async () => {
    const user = userEvent.setup();
    const onArrange = vi.fn();
    const onSkipToggle = vi.fn();
    render(<Arrangeable onArrange={onArrange} onSkipToggle={onSkipToggle} />);
    await user.click(removeButtonOf("1-3"));
    await user.click(screen.getByRole("button", { name: "元に戻す" }));
    expect(onArrange.mock.calls.map(([steps]) => steps.length)).toEqual([
      13, 14,
    ]);
    expect(onSkipToggle).not.toHaveBeenCalled();
  });

  it("並べ替えを送れない（並びを配らない旧サーバー）ときは、キーで動かさない", async () => {
    const user = userEvent.setup();
    render(<LobbyFlowGuide skippedSteps={[]} onSkipToggle={vi.fn()} />);
    row("1-3").focus();
    await user.keyboard("{Alt>}{ArrowDown}{/Alt}");
    expect(phaseRows(1)).toEqual(["1-1", "1-2", "1-3", "1-4", "1-5"]);
    expect(isDefaultShaped(defaultFlowSteps([], 1))).toBe(true);
  });
});

it("AI に相談の欄はステップの並びの下に置き、見本のチップは全体の流れの上に残す", () => {
  render(
    <LobbyFlowGuide
      consult={<section aria-label="相談の欄" />}
      recipes={<fieldset aria-label="見本のチップ" />}
    />,
  );
  const consult = screen.getByRole("region", { name: "相談の欄" });
  const recipes = screen.getByRole("group", { name: "見本のチップ" });
  const flowHeading = screen.getByRole("heading", { name: "全体の流れ" });
  const steps = screen.getByRole("list", { name: "全体の流れ" });
  // 見た目の順と、キーボード・読み上げの順（DOM の順）をそろえる。
  expect(
    recipes.compareDocumentPosition(flowHeading) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    steps.compareDocumentPosition(consult) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});
