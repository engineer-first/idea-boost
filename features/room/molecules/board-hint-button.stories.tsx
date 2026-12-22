import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn, userEvent, within } from "storybook/test";
import { BoardHintButton } from "./board-hint-button";

const meta = {
  title: "Room/BoardHintButton",
  component: BoardHintButton,
  args: {
    message: "思いついたアイデアを、1枚に1つずつ書こう。",
    hasGuide: () => true,
    onOpenGuide: fn(),
  },
} satisfies Meta<typeof BoardHintButton>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};

const openSheet: Story["play"] = async ({ canvasElement }) => {
  await userEvent.click(within(canvasElement).getByRole("button"));
};
export const Open: Story = { play: openSheet };
// 3-1 だけ、「考えるヒント」もここから開く。
export const OpenWithHelp: Story = {
  args: { onOpenHelp: fn() },
  play: openSheet,
};
