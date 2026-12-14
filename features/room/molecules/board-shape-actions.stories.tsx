import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { BoardShapeActions } from "./board-shape-actions";

const meta = {
  title: "Room/BoardShapeActions",
  component: BoardShapeActions,
  args: {
    color: "black",
    opacity: 100,
    onColorChange: fn(),
    onOpacityChange: fn(),
    onTextSizeChange: fn(),
    onFillChange: fn(),
    onBringToFront: fn(),
    onSendToBack: fn(),
    onDelete: fn(),
  },
} satisfies Meta<typeof BoardShapeActions>;
export default meta;
type Story = StoryObj<typeof meta>;

// 四角を選んだ：色｜うすく塗る｜透明度｜前へ・後ろへ・消す。
export const Box: Story = { name: "図形を選んだ", args: { fill: "none" } };
// 文字を選んだ：色｜大きさ｜透明度｜前へ・後ろへ・消す。
export const Text: Story = {
  name: "文字を選んだ",
  args: { textSize: "l", color: "blue", opacity: 75 },
};
// 線・矢印：色｜透明度｜前へ・後ろへ・消す。
export const Line: Story = { name: "線を選んだ", args: { opacity: 50 } };
// 色のばらばらな物をいくつか選んだ。どの色も押された見た目にしない。
export const Mixed: Story = {
  name: "ばらばらの物を選んだ",
  args: { color: null, opacity: null, fill: null, textSize: null },
};
export const Disabled: Story = {
  name: "使えない",
  args: { disabled: true, fill: "light" },
};
// スマホ縦。入りきらない分は折り返す。
export const Phone: Story = {
  name: "スマホ縦",
  args: { fill: "light" },
  parameters: { viewport: { defaultViewport: "mobile1" } },
};
