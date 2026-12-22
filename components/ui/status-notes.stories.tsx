import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { StatusNotes } from "./status-notes";

const meta = {
  title: "UI/StatusNotes",
  component: StatusNotes,
  args: { kind: "waiting" },
} satisfies Meta<typeof StatusNotes>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Waiting: Story = {};
export const Missing: Story = { args: { kind: "missing" } };
export const SmallWaiting: Story = { args: { size: "small" } };
export const SmallMissing: Story = { args: { kind: "missing", size: "small" } };
