import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { BoardAlert } from "./board-alert";

const meta = {
  title: "Room/BoardAlert",
  component: BoardAlert,
  decorators: [
    (Story) => (
      <div className="relative h-96 bg-canvas">
        <Story />
      </div>
    ),
  ],
  args: { kind: null },
} satisfies Meta<typeof BoardAlert>;
export default meta;
type Story = StoryObj<typeof meta>;

// 通信しないローカルUIなので loading / error は持たない。
export const Hidden: Story = {};
export const OneMinute: Story = { args: { kind: "oneMinute" } };
export const OneMinuteWriting: Story = {
  args: { kind: "oneMinute", isWriting: true },
};
export const TimeUp: Story = { args: { kind: "timeUp" } };
export const YourTurn: Story = { args: { kind: "yourTurn" } };
