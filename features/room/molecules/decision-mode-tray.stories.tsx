import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { DecisionModeTray } from "./decision-mode-tray";

const meta = {
  title: "Room/DecisionModeTray",
  component: DecisionModeTray,
  args: { mode: "decide", onModeChange: fn() },
  decorators: [
    (Story) => (
      <div className="flex min-h-40 items-end justify-center bg-muted/30 p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DecisionModeTray>;
export default meta;
type Story = StoryObj<typeof meta>;
export const HoldingDecide: Story = {};
export const HoldingExclude: Story = { args: { mode: "exclude" } };
export const EmptyHand: Story = { args: { mode: "normal" } };
export const NoCandidates: Story = {
  args: { mode: "normal", decideDisabled: true },
};
export const Disabled: Story = { args: { disabled: true } };
