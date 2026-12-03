import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { AutoGroupButton } from "./auto-group-button";

const meta = {
  title: "Room/AutoGroupButton",
  component: AutoGroupButton,
  args: {
    status: "ready",
    reason: null,
    pending: false,
    connected: true,
    onApply: fn(),
  },
  decorators: [
    (Story) => (
      <div className="flex justify-center p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AutoGroupButton>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Ready: Story = {};
export const Computing: Story = { args: { status: "computing" } };
export const Pending: Story = { args: { pending: true } };
export const Failed: Story = { args: { status: "failed" } };
export const Disabled: Story = {
  args: { status: "unavailable", reason: "disabled" },
};
export const LimitReached: Story = {
  args: { status: "unavailable", reason: "limit" },
};
