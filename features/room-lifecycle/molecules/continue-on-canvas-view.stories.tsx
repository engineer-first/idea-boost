import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { ContinueOnCanvasView } from "./continue-on-canvas-view";

const meta = {
  title: "RoomLifecycle/ContinueOnCanvasView",
  component: ContinueOnCanvasView,
  args: { pending: false, onContinue: fn() },
} satisfies Meta<typeof ContinueOnCanvasView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 成果の画面の「キャンバスで続ける」の段。 */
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
