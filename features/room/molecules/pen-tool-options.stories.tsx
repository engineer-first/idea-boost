import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { PenToolOptions } from "./pen-tool-options";

const meta = {
  title: "Room/PenToolOptions",
  component: PenToolOptions,
  args: {
    color: "black",
    width: 4,
    erasing: false,
    canUndo: true,
    disabled: false,
    onColorChange: fn(),
    onWidthChange: fn(),
    onErasingChange: fn(),
    onUndo: fn(),
  },
} satisfies Meta<typeof PenToolOptions>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Drawing: Story = { name: "描く" };
// 消しゴムを選ぶと、色と太さの選択は外れて見える。
export const Erasing: Story = { name: "消しゴム", args: { erasing: true } };
// 自分の線がまだないときは取り消せない。
export const NothingToUndo: Story = {
  name: "取り消す線がない",
  args: { canUndo: false },
};
export const Disabled: Story = { name: "使えない", args: { disabled: true } };
