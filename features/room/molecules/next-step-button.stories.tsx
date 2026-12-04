import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { NextStepButton } from "./next-step-button";

const meta = {
  title: "Room/NextStepButton",
  component: NextStepButton,
  args: {
    disabled: false,
    onPress: fn(),
  },
} satisfies Meta<typeof NextStepButton>;

export default meta;
type Story = StoryObj<typeof meta>;

// いつでも押せる。押すと確認を挟まずに進行を求める（全員に予告が出る）。
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "次のステップへ" }),
    );
    await expect(args.onPress).toHaveBeenCalledOnce();
  },
};

// 条件がそろった直後や、自分が「まって！」で止めた後は光らせて目を向ける。
export const Emphasized: Story = {
  args: { emphasized: true },
};

// 予告の間や、投票・採用を待つ間。理由の文は出さず、押せない形だけで示す。
export const Disabled: Story = {
  args: { disabled: true },
};

// 通信が戻るのを待つ間だけ、ボタンに「再接続中…」と出す。
export const Reconnecting: Story = {
  args: { disabled: true, waiting: { kind: "connection" } },
};
