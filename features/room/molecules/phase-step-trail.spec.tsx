import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { defaultFlowSteps } from "@/contracts/flow-steps";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { PhaseStepTrail } from "./phase-step-trail";
import {
  SkippedStepsProvider,
  StartPhaseProvider,
} from "./skipped-steps-context";

describe("PhaseStepTrail", () => {
  it("上の段に通るフェーズを順に並べ、下の段では今のステップだけ名前を見せる", () => {
    render(<PhaseStepTrail phase={buildPhaseStep(3, 2)} />);

    expect(screen.getByTestId("phase-step-trail-phase")).toHaveTextContent(
      /課題.*問い.*アイデア/,
    );
    const steps = within(
      screen.getByRole("list", { name: "②問いのステップ" }),
    ).getAllByRole("listitem");
    const current = steps.find(
      (step) => step.getAttribute("aria-current") === "step",
    );
    expect(current).toHaveTextContent("投票");
    // ほかのステップは絵だけで見せ、名前は読み上げにだけ渡す。
    for (const step of steps.filter((step) => step !== current)) {
      expect(within(step).getByText(/.+/)).toHaveClass("sr-only");
    }
  });

  it("ルームの並びが後から届いても、今を示す面を今のステップに置く", () => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(80);
    const trail = (known: boolean) => (
      <SkippedStepsProvider skippedSteps={[]} known={known}>
        <PhaseStepTrail phase={buildPhaseStep(4, 1)} />
      </SkippedStepsProvider>
    );
    const { container, rerender } = render(trail(false));
    rerender(trail(true));

    expect(container.querySelector("[data-plate]")).toHaveStyle({
      width: "80px",
    });
    vi.restoreAllMocks();
  });

  it("フェーズのボタンの名前は、見えているフェーズ名から始め、今のフェーズと押した結果を足す", () => {
    render(<PhaseStepTrail phase={buildPhaseStep(3, 2)} />);

    const button = screen.getByTestId("phase-step-trail-phase");
    expect(button).not.toHaveAttribute("aria-label");
    expect(button).toHaveAccessibleName(
      "課題・問い・アイデア（今は②問い）：全体の流れを開く",
    );
  });

  it("アイデアから始めた部屋では、通らないフェーズを並べない", () => {
    render(
      <StartPhaseProvider startPhase={3}>
        <PhaseStepTrail phase={buildPhaseStep(1, 3)} />
      </StartPhaseProvider>,
    );

    const phases = screen.getByTestId("phase-step-trail-phase");
    expect(phases).toHaveTextContent("アイデア");
    expect(phases).not.toHaveTextContent(/課題|問い/);
  });

  it("時間切れの間は、今のステップから次のステップへの矢印を出す", () => {
    render(<PhaseStepTrail phase={buildPhaseStep(1, 2)} timeUp />);

    expect(
      screen.getByRole("img", { name: "次の「共有」へ進めます" }),
    ).toBeVisible();
  });

  it("時間切れでないときは、次への矢印を出さない", () => {
    render(<PhaseStepTrail phase={buildPhaseStep(1, 2)} />);

    expect(
      screen.queryByRole("img", { name: /へ進めます$/ }),
    ).not.toBeInTheDocument();
  });

  it("フェーズの最後のステップで時間切れになると、次のフェーズへの矢印を出す", () => {
    render(<PhaseStepTrail phase={buildPhaseStep(5, 1)} timeUp />);

    expect(
      screen.getByRole("img", { name: "次の「問い」へ進めます" }),
    ).toBeVisible();
  });

  it("今のステップを押すと、そのステップの進め方を開く", () => {
    const onOpenGuide = vi.fn();
    render(
      <PhaseStepTrail phase={buildPhaseStep(1, 2)} onOpenGuide={onOpenGuide} />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "「個人」の進め方を開く" }),
    );

    expect(onOpenGuide).toHaveBeenCalledTimes(1);
  });

  it("進め方を開けないときは、今のステップを押せる部品にしない", () => {
    render(<PhaseStepTrail phase={buildPhaseStep(1, 2)} />);

    expect(
      screen.queryByRole("button", { name: "「個人」の進め方を開く" }),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "②問いのステップ" })).getByText(
        "個人",
      ),
    ).toBeVisible();
  });

  it("終わったステップと先のステップは押せない", () => {
    render(
      <PhaseStepTrail phase={buildPhaseStep(2, 2)} onOpenGuide={vi.fn()} />,
    );

    const steps = screen.getByRole("list", { name: "②問いのステップ" });
    expect(within(steps).getAllByRole("button")).toHaveLength(1);
  });

  it("フェーズ名を押すと全体の流れを開き、今のステップを示す", () => {
    render(
      <PhaseStepTrail phase={buildPhaseStep(3, 2)} onOpenGuide={vi.fn()} />,
    );

    const phaseButton = screen.getByRole("button", {
      name: "課題・問い・アイデア（今は②問い）：全体の流れを開く",
    });
    expect(phaseButton).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(phaseButton);

    const flow = screen.getByRole("region", { name: "全体の流れと手順" });
    expect(
      within(flow).getByRole("tab", { name: "② 問いの手順", selected: true }),
    ).toBeVisible();
    expect(within(flow).getByTestId("board-current-step")).toHaveTextContent(
      "投票",
    );
    expect(phaseButton).toHaveAttribute("aria-expanded", "true");
  });

  it("全体の流れを開いたままステップが進むと閉じる", () => {
    const { rerender } = render(
      <PhaseStepTrail phase={buildPhaseStep(5, 1)} onOpenGuide={vi.fn()} />,
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "課題・問い・アイデア（今は①課題）：全体の流れを開く",
      }),
    );
    expect(
      screen.getByRole("region", { name: "全体の流れと手順" }),
    ).toBeVisible();

    rerender(
      <PhaseStepTrail phase={buildPhaseStep(1, 2)} onOpenGuide={vi.fn()} />,
    );

    expect(
      screen.queryByRole("region", { name: "全体の流れと手順" }),
    ).not.toBeInTheDocument();
  });

  it("全体の流れを開いたまま進んだ後に元のステップへ戻っても、閉じたまま", () => {
    const { rerender } = render(
      <PhaseStepTrail phase={buildPhaseStep(4, 1)} onOpenGuide={vi.fn()} />,
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "課題・問い・アイデア（今は①課題）：全体の流れを開く",
      }),
    );
    rerender(
      <PhaseStepTrail phase={buildPhaseStep(5, 1)} onOpenGuide={vi.fn()} />,
    );
    rerender(
      <PhaseStepTrail phase={buildPhaseStep(4, 1)} onOpenGuide={vi.fn()} />,
    );

    expect(
      screen.queryByRole("region", { name: "全体の流れと手順" }),
    ).not.toBeInTheDocument();
  });

  it("並べ替えたルームでは、ルームの並びの順に並べ、今の位置のステップを今として示す", () => {
    const moved = defaultFlowSteps([], 1);
    const map = moved.findIndex((step) => step.id === "3-3");
    [moved[map], moved[map + 1]] = [moved[map + 1], moved[map]];
    render(
      <SkippedStepsProvider skippedSteps={[]} flowSteps={moved}>
        <PhaseStepTrail
          phase={{
            kind: "step",
            phase: 3,
            step: 3,
            stepKind: "vote",
            stepId: "3-4",
          }}
        />
      </SkippedStepsProvider>,
    );

    const steps = within(
      screen.getByRole("list", { name: "③アイデアのステップ" }),
    ).getAllByRole("listitem");
    expect(steps.map((step) => step.textContent)).toEqual([
      "個人",
      "共有",
      "投票",
      "2軸評価",
      "決定",
    ]);
    expect(steps[2]).toHaveAttribute("aria-current", "step");
  });

  it("戻れないときは、終えた「個人」を押せない完了の印のまま出す", () => {
    render(<PhaseStepTrail phase={buildPhaseStep(2, 1)} />);

    const personal = within(
      screen.getByRole("list", { name: /のステップ$/ }),
    ).getAllByRole("listitem")[0];
    expect(within(personal).getByRole("img", { name: "完了" })).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "個人に戻って書き足す" }),
    ).toBeNull();
  });

  it("戻れるときは、終えた「個人」を押して確認の後に個人へ戻れる", async () => {
    const onConfirm = vi.fn();
    render(
      <PhaseStepTrail
        phase={buildPhaseStep(2, 1)}
        restartWriting={{
          resetKey: "1",
          disabled: false,
          pending: false,
          onConfirm,
        }}
      />,
    );

    const personal = within(
      screen.getByRole("list", { name: /のステップ$/ }),
    ).getAllByRole("listitem")[0];
    const back = within(personal).getByRole("button", {
      name: "個人に戻って書き足す",
    });
    // 常に出す文字は増やさず、名前はホバーのヒントで出す。
    expect(back).toHaveTextContent(/^個人$/);
    fireEvent.pointerMove(back, { pointerType: "mouse" });
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "個人に戻って書き足す",
    );
    expect(within(personal).queryByRole("img", { name: "完了" })).toBeNull();

    fireEvent.click(back);
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(
      within(
        screen.getByRole("alertdialog", {
          name: "全員で「個人」に戻って、付箋を書き足しますか？",
        }),
      ).getByRole("button", { name: "個人に戻って書き足す" }),
    );
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("戻る操作を止めている間は、終えた「個人」を押せない", () => {
    render(
      <PhaseStepTrail
        phase={buildPhaseStep(2, 1)}
        restartWriting={{
          resetKey: "1",
          disabled: true,
          pending: false,
          onConfirm: vi.fn(),
        }}
      />,
    );

    expect(
      screen.getByRole("button", { name: "個人に戻って書き足す" }),
    ).toBeDisabled();
  });
});

// ルームの状態が届く前は、外したステップ・並びが分からない。既定の並びを仮に描くと、
// 「投票だけで決める」などの部屋で通らないステップが一瞬見える（2026-12-12 オーナーの指摘）。
describe("ステップの並びが届く前", () => {
  it("ステップを並べず、フェーズの名前だけを出す", () => {
    render(
      <SkippedStepsProvider skippedSteps={[]} known={false}>
        <PhaseStepTrail phase={buildPhaseStep(1, 1)} />
      </SkippedStepsProvider>,
    );
    expect(
      within(
        screen.getByRole("list", { name: "①課題のステップ" }),
      ).queryAllByRole("listitem"),
    ).toEqual([]);
    expect(screen.getByTestId("phase-step-trail-phase")).toHaveTextContent(
      "課題",
    );
  });
});
