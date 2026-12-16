import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { BoardCharacter } from "./board-character";
import {
  FreeBoardToolOfferActions,
  useFreeBoardToolOfferMessage,
} from "./free-board-tool-offer-actions";

const meta = {
  title: "Room/FreeBoardToolOfferActions",
  component: FreeBoardToolOfferActions,
  args: { offer: "write", onTake: fn(), onClose: fn() },
  decorators: [
    (Story) => (
      // 吹き出しはキャラの右へ伸びるので、右に場所を空ける。
      <div className="min-h-48 p-4 pr-96">
        <Story />
      </div>
    ),
  ],
  // 盤面と同じく、キャラの吹き出しに添えて見せる。
  render: function Render(args) {
    const message = useFreeBoardToolOfferMessage(
      args.offer,
      args.offer === "vote" ? 8 : 3,
    );
    return (
      <BoardCharacter
        message={message}
        actions={<FreeBoardToolOfferActions {...args} />}
      />
    );
  },
} satisfies Meta<typeof FreeBoardToolOfferActions>;
export default meta;
type Story = StoryObj<typeof meta>;

// 盤面が空のとき。付箋を書くことを差し出す。
export const Write: Story = {};
// 案が増えたとき。投票を差し出す。
export const Vote: Story = { args: { offer: "vote" } };
// 書く手が止まったとき。タイマーを差し出す。
export const Timer: Story = { args: { offer: "timer" } };
