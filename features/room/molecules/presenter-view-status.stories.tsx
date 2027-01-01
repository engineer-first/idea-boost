import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { PresenterViewStatus } from "./presenter-view-status";

const meta = {
  title: "Room/PresenterViewStatus",
  component: PresenterViewStatus,
  args: {
    kind: "follow",
    presenterName: "あおい",
    presenterColor: "blue",
    onFollow: fn(),
    onUnfollow: fn(),
  },
} satisfies Meta<typeof PresenterViewStatus>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 発表が始まり、まだ追っていない。 */
export const Follow: Story = {};

/** 追っている。「やめる」で自分の見ていた所に戻れる。 */
export const Following: Story = {
  args: { kind: "following" },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole("button"));
    await expect(args.onUnfollow).toHaveBeenCalledOnce();
    await expect(args.onFollow).not.toHaveBeenCalled();
  },
};

/** 自分が発表し、ほかの人が自分の画面を見ている。 */
export const FollowedByOthers: Story = { args: { kind: "followed" } };

/** スマホ縦で、自分で盤面を動かして外れた。 */
export const Return: Story = { args: { kind: "return" } };
