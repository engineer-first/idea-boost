import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { BoardImageActions } from "./board-image-actions";

const meta = {
  title: "Room/BoardImageActions",
  component: BoardImageActions,
  args: {
    count: 1,
    canArrange: false,
    onArrange: fn(),
    onOpen: fn(),
    onDelete: fn(),
  },
} satisfies Meta<typeof BoardImageActions>;
export default meta;
type Story = StoryObj<typeof meta>;

// 1 枚を選ぶと、大きく見る・消すが出る。
export const One: Story = { name: "1 枚を選んだ" };

// 2 枚以上を選ぶと、横に並べるが出る。
export const Many: Story = {
  name: "2 枚以上を選んだ",
  args: { count: 2, canArrange: true },
};

// つながっていないときは、並べる・消すを押せない。
export const Disabled: Story = {
  name: "つながっていない",
  args: { count: 2, canArrange: true, disabled: true },
};
