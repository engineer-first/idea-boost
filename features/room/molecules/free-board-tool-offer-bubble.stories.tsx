import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { FreeBoardToolOfferBubble } from "./free-board-tool-offer-bubble";

const meta = {
  title: "Room/FreeBoardToolOfferBubble",
  component: FreeBoardToolOfferBubble,
  args: { offer: "write", noteCount: 0, onTake: fn(), onClose: fn() },
  decorators: [
    (Story) => (
      // 吹き出しはキャラの右へ伸びるので、右に場所を空ける。
      <div className="min-h-48 p-4 pr-96">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FreeBoardToolOfferBubble>;
export default meta;
type Story = StoryObj<typeof meta>;

// 盤面が空のとき。付箋を書くことを差し出す。
export const Write: Story = {};
// 案が増えたとき。投票を差し出す。
export const Vote: Story = { args: { offer: "vote", noteCount: 8 } };
// 書く手が止まったとき。タイマーを差し出す。
export const Timer: Story = { args: { offer: "timer", noteCount: 3 } };
