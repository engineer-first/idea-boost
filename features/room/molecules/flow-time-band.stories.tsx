import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { getLobbyFlowOverview } from "../logic/lobby-flow";
import { FlowTimeBand } from "./flow-time-band";

function phasesOf(skipped: string[] = [], startPhase: 1 | 3 = 1) {
  return getLobbyFlowOverview("ja", {}, skipped, startPhase).phases.map(
    (phase) => ({
      phase: phase.phase,
      steps: phase.steps
        .filter((step) => !step.skipped)
        .map((step) => ({
          key: step.number,
          kind: step.kind,
          minutes: step.minutes,
        })),
    }),
  );
}

const meta = {
  title: "Room/FlowTimeBand",
  component: FlowTimeBand,
  args: { phases: phasesOf() },
  decorators: [
    (Story) => (
      <div style={{ width: 520 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FlowTimeBand>;
export default meta;
type Story = StoryObj<typeof meta>;

// 課題からアイデアまで（80分）。
export const AllSteps: Story = {};

// 外せるステップをすべて外すと、書く・共有・決定だけの帯になる。
export const MinimalSteps: Story = {
  args: { phases: phasesOf(["1-3", "1-4", "2-3", "3-3", "3-4"]) },
};

// アイデアだけ出す。
export const IdeasOnly: Story = { args: { phases: phasesOf([], 3) } };
