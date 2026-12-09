import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { PenToolOptions } from "./pen-tool-options";

const meta = {
  title: "Room/PenToolOptions",
  component: PenToolOptions,
  args: {
    kind: "pen",
    color: "black",
    width: 4,
    erasing: false,
    canUndo: true,
    disabled: false,
    onKindChange: fn(),
    onColorChange: fn(),
    onWidthChange: fn(),
    onErasingChange: fn(),
    onUndo: fn(),
  },
} satisfies Meta<typeof PenToolOptions>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Drawing: Story = { name: "描く" };
// 蛍光ペンは黄から始め、ペンとは別に色を覚える。
export const Highlighter: Story = {
  name: "蛍光ペン",
  args: { kind: "highlighter", color: "yellow", width: 8 },
};
// 消しゴムを選ぶと、ペン・蛍光ペン・色・太さの選択は外れて見える。
export const Erasing: Story = { name: "消しゴム", args: { erasing: true } };
// 自分の線がまだないときは取り消せない。
export const NothingToUndo: Story = {
  name: "取り消す線がない",
  args: { canUndo: false },
};
export const Disabled: Story = { name: "使えない", args: { disabled: true } };
// スマホ縦。1 段目にペン・蛍光ペン・消しゴム・太さ・取り消し、2 段目に 8 色を並べる。
export const Phone: Story = {
  name: "スマホ縦",
  parameters: { viewport: { defaultViewport: "mobile1" } },
};
