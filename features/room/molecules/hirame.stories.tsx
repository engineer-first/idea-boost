import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Hirame } from "./hirame";

const meta = {
  title: "Room/Hirame",
  component: Hirame,
  args: { className: "w-40" },
} satisfies Meta<typeof Hirame>;
export default meta;
type Story = StoryObj<typeof meta>;

// 通信しない絵なので loading / error / empty は持たない。
export const Idle: Story = {};
export const Happy: Story = { args: { mood: "happy" } };
export const UpsideDownHappy: Story = {
  args: { mood: "happy", upsideDown: true, className: "w-40 rotate-180" },
};
