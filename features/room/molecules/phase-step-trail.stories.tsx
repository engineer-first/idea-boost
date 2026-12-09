import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn, userEvent, within } from "storybook/test";
import { defaultFlowSteps } from "@/contracts/flow-steps";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { PhaseStepTrail } from "./phase-step-trail";
import { SkippedStepsProvider } from "./skipped-steps-context";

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
