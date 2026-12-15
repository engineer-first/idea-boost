import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { recommendedFlowSteps } from "@/contracts/flow-steps";
import { FlowStepTrack } from "./flow-step-track";

const meta = {
  title: "Room/FlowStepTrack",
  component: FlowStepTrack,
  args: { skippedSteps: [] },
} satisfies Meta<typeof FlowStepTrack>;
export default meta;
type Story = StoryObj<typeof meta>;

export const AllSteps: Story = {};

export const WithPhaseNames: Story = {
  args: { phaseNames: { 1: "課題", 2: "問い", 3: "アイデア" } },
};

// 問いのフェーズにもグループ化を持つ並び（見本「課題からアイデアまで」）。
export const WithQuestionGrouping: Story = {
  args: {
    steps: recommendedFlowSteps(1),
    phaseNames: { 1: "課題", 2: "問い", 3: "アイデア" },
  },
};

// 外せるステップをすべて外すと、各フェーズは書く・共有・決定だけになる。
export const MinimalSteps: Story = {
  args: { skippedSteps: ["1-3", "1-4", "2-3", "3-3", "3-4"] },
};

// 狭い所では、フェーズごとに行を分けて並べる。
export const Stacked: Story = { args: { layout: "stack" } };

// アイデアだけ出す部屋は、アイデアのフェーズだけを並べる。
export const IdeasOnly: Story = {
  args: { startPhase: 3, phaseNames: { 1: "課題", 2: "問い", 3: "アイデア" } },
};
export const IdeasOnlyStacked: Story = {
  args: {
    startPhase: 3,
    phaseNames: { 1: "課題", 2: "問い", 3: "アイデア" },
    layout: "stack",
  },
};
