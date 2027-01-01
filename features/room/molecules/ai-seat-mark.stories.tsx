import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { AiSeatMark } from "./ai-seat-mark";

const meta = {
  title: "Room/AiSeatMark",
  component: AiSeatMark,
  parameters: { layout: "centered" },
  args: { size: 32 },
} satisfies Meta<typeof AiSeatMark>;
export default meta;
type Story = StoryObj<typeof meta>;
export const InList: Story = {};
export const InHeader: Story = { args: { size: 28 } };
