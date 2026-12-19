import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { HiramePeek } from "./hirame-peek";

const meta = {
  title: "Room/HiramePeek",
  component: HiramePeek,
  decorators: [
    (Story) => (
      <div className="relative isolate mt-8 ml-8 w-96">
        <Story />
        <div className="h-20 rounded-2xl border border-border bg-background shadow-tool" />
      </div>
    ),
  ],
  args: { away: false },
} satisfies Meta<typeof HiramePeek>;
export default meta;
type Story = StoryObj<typeof meta>;

// 通信しない絵なので loading / error / empty は持たない。
export const Peeking: Story = {};
export const Happy: Story = { args: { happy: true } };
export const Away: Story = { args: { away: true } };
