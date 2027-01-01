import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { PhaseLoopControls } from "./phase-loop-controls";

const meta = {
  title: "Room/PhaseLoopControls",
  component: PhaseLoopControls,
  args: {
    phase: buildPhaseStep(5),
    mode: "decide",
    decisionContent: null,
    candidateCount: 3,
    hasExcludedNotes: false,
    disabled: false,
    runoffPicking: null,
    onModeChange: fn(),
    onClearDecision: fn(),
  },
  decorators: [
    (Story) => (
      <div className="flex min-h-64 items-end justify-center bg-muted/30 p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PhaseLoopControls>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Deciding: Story = {};
export const Normal: Story = { args: { mode: "normal" } };
export const Excluding: Story = { args: { mode: "exclude" } };
export const NoCandidates: Story = {
  args: { candidateCount: 0, hasExcludedNotes: true, mode: "normal" },
};
export const QuestionStep: Story = {
  args: { phase: buildPhaseStep(4, 2) },
};
export const PickingRunoff: Story = {
  args: { runoffPicking: { count: 5, onStart: fn(), onCancel: fn() } },
};
export const PickingRunoffTooFew: Story = {
  args: { runoffPicking: { count: 1, onStart: fn(), onCancel: fn() } },
};
export const Disconnected: Story = { args: { disabled: true } };
export const Decided: Story = {
  args: {
    decisionContent: "初参加の人が発言しやすい場を作る",
  },
};
