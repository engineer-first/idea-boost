import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { fn, userEvent, within } from "storybook/test";
import { defaultFlowSteps } from "@/contracts/flow-steps";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { PhaseStepTrail } from "./phase-step-trail";
import {
  SkippedStepsProvider,
  StartPhaseProvider,
} from "./skipped-steps-context";

const meta = {
  title: "Room/PhaseStepTrail",
  component: PhaseStepTrail,
  args: { phase: buildPhaseStep(2, 1), onOpenGuide: fn() },
} satisfies Meta<typeof PhaseStepTrail>;
export default meta;
type Story = StoryObj<typeof meta>;

export const FirstStep: Story = { args: { phase: buildPhaseStep(1, 1) } };
export const MiddleStep: Story = {};
export const QuestionPhase: Story = { args: { phase: buildPhaseStep(3, 2) } };
export const LongStepName: Story = { args: { phase: buildPhaseStep(3, 3) } };
export const LastStep: Story = { args: { phase: buildPhaseStep(5, 3) } };
// 接続が切れているなど進め方を開けない間は、今のステップを押せない。
export const WithoutGuide: Story = { args: { onOpenGuide: undefined } };
// フェーズ名を押して全体の流れを開いた状態。手順の多いフェーズで枠に収まるかを見る。
export const FlowOpen: Story = {
  args: { phase: buildPhaseStep(3, 1) },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByTestId("phase-step-trail-phase"),
    );
  },
};
// タイマーが時間切れの間は、今のステップから次への矢印を動かす。
export const TimeUp: Story = { args: { timeUp: true } };
// フェーズの最後のステップの時間切れは、帯の端に次のフェーズへの矢印を出す。
export const TimeUpLastStep: Story = {
  args: { phase: buildPhaseStep(5, 3), timeUp: true },
};

// アイデアのフェーズで投票を2軸評価の前へ動かしたルーム（ADR 0045）。並びの順に並べ、
// 3番目の位置にある投票を今として示し、時間切れの矢印は次の「2軸評価」を指す。
const arranged = defaultFlowSteps([], 1);
const mapIndex = arranged.findIndex((step) => step.id === "3-3");
[arranged[mapIndex], arranged[mapIndex + 1]] = [
  arranged[mapIndex + 1],
  arranged[mapIndex],
];
export const ArrangedRoom: Story = {
  args: {
    phase: { kind: "step", phase: 3, step: 3, stepKind: "vote", stepId: "3-4" },
    timeUp: true,
  },
  decorators: [
    (Story) => (
      <SkippedStepsProvider skippedSteps={[]} flowSteps={arranged}>
        <Story />
      </SkippedStepsProvider>
    ),
  ],
};

// 共有を終えて戻れる間は、終えた「個人」のタイルを青い枠と戻る印にして押せるようにする。
export const RestartWriting: Story = {
  args: {
    phase: buildPhaseStep(3, 3),
    restartWriting: {
      resetKey: "1",
      disabled: false,
      pending: false,
      onConfirm: fn(),
    },
  },
};
// 接続が切れているなどで戻れない間は、破線の枠と灰色の印にする。
export const RestartWritingDisabled: Story = {
  args: {
    phase: buildPhaseStep(3, 3),
    restartWriting: {
      resetKey: "1",
      disabled: true,
      pending: false,
      onConfirm: fn(),
    },
  },
};
// アイデアから始めた部屋は、上の段に通るフェーズ（アイデア）だけを並べる。
export const IdeaStartRoom: Story = {
  args: { phase: buildPhaseStep(2, 3) },
  decorators: [
    (Story) => (
      <StartPhaseProvider startPhase={3}>
        <Story />
      </StartPhaseProvider>
    ),
  ],
};

// ステップを進めると、今を示す面が次のタイルへ滑る。途中で続けて進めても、最後のタイルに止まる。
export const Advancing: Story = {
  args: { phase: buildPhaseStep(1, 1) },
  render: function Render(args) {
    const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
    return (
      <div className="flex items-start gap-4">
        <PhaseStepTrail {...args} phase={buildPhaseStep(step, 1)} />
        <button
          type="button"
          onClick={() =>
            setStep((current) =>
              current === 5 ? 1 : ((current + 1) as 1 | 2 | 3 | 4 | 5),
            )
          }
        >
          進める
        </button>
      </div>
    );
  },
};
