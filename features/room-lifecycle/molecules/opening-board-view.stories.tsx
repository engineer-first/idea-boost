import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { OpeningBoardView } from "./opening-board-view";

const meta = {
  title: "RoomLifecycle/OpeningBoardView",
  component: OpeningBoardView,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof OpeningBoardView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 成果を開いてから盤面に入るまで。 */
export const Default: Story = {};
