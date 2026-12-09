import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { BoardFailureNotice } from "./board-failure-notice";

const meta = {
  title: "Room/BoardFailureNotice",
  component: BoardFailureNotice,
  args: {
    message: "進行の記録を保存できませんでした。もう一度お試しください。",
    onDismiss: fn(),
    className:
      "board-hud w-max max-w-full rounded-xl border border-border bg-background px-4 py-2",
  },
} satisfies Meta<typeof BoardFailureNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SaveFailed: Story = {};

export const StrokeLimit: Story = {
  args: {
    message:
      "板に描ける線がいっぱいです。いらない線を消してから描いてください。",
  },
};
