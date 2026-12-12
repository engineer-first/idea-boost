import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { ShapeToolOptions } from "./shape-tool-options";

const meta = {
  title: "Room/ShapeToolOptions",
  component: ShapeToolOptions,
} satisfies Meta<typeof ShapeToolOptions>;
export default meta;
type Story = StoryObj<typeof meta>;

const shapeArgs = {
  mode: "shape",
  shapeKind: "rect",
  fill: "none",
  color: "black",
  disabled: false,
  onShapeKindChange: fn(),
  onFillChange: fn(),
  onColorChange: fn(),
} as const;

const textArgs = {
  mode: "text",
  textSize: "m",
  color: "blue",
  disabled: false,
  onTextSizeChange: fn(),
  onColorChange: fn(),
} as const;

// 図形：四角・丸・三角｜線・矢印｜色｜うすく塗る。
export const Shapes: Story = { name: "図形", args: shapeArgs };
// うすく塗る を選んだ丸。
export const FilledEllipse: Story = {
  name: "うすく塗る丸",
  args: { ...shapeArgs, shapeKind: "ellipse", fill: "light", color: "green" },
};
// 線・矢印には塗りが無いので、うすく塗る は押せない。
export const Arrow: Story = {
  name: "矢印",
  args: { ...shapeArgs, shapeKind: "arrow", color: "red" },
};
// 文字：大きさ 3 つ｜色。
export const Text: Story = { name: "文字", args: textArgs };
export const Disabled: Story = {
  name: "使えない",
  args: { ...shapeArgs, disabled: true },
};
// スマホ縦。
export const Phone: Story = {
  name: "スマホ縦",
  args: shapeArgs,
  parameters: { viewport: { defaultViewport: "mobile1" } },
};
export const PhoneText: Story = {
  name: "スマホ縦の文字",
  args: textArgs,
  parameters: { viewport: { defaultViewport: "mobile1" } },
};
