import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { MoveToOutcomeBoardView } from "./move-to-outcome-board-view";

const meta = {
  title: "RoomLifecycle/MoveToOutcomeBoardView",
  component: MoveToOutcomeBoardView,
  args: { pending: false, onOpen: fn() },
} satisfies Meta<typeof MoveToOutcomeBoardView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 盤面に入らなかった人が読む成果の「盤面を開く」。 */
export const Default: Story = {};

/** 続きのルームを用意している間。ほかの人が先に押したときも、待ってから同じルームへ入る。 */
export const Pending: Story = {
  name: "用意している間",
  args: { pending: true },
};

/** 入れなかったときは、ボタンのすぐ下に理由を出す。 */
export const Failed: Story = {
  name: "入れなかった",
  args: { message: "キャンバスを開けませんでした。もう一度お試しください。" },
};
