import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { ShapeSurface } from "./shape-surface";

const meta = {
  title: "Room/ShapeSurface",
  component: ShapeSurface,
  decorators: [
    (Story) => (
      <div
        style={{
          position: "relative",
          width: 640,
          height: 360,
          background: "var(--ib-color-canvas)",
        }}
      >
        <Story />
      </div>
    ),
  ],
  args: {
    camera: { x: 0, y: 0, zoom: 1 },
    mode: "shape",
    shapeKind: "rect",
    color: "black",
    fill: "none",
    onPlaceShape: fn(),
    onPlaceText: fn(),
  },
} satisfies Meta<typeof ShapeSurface>;
export default meta;
type Story = StoryObj<typeof meta>;

// 引いた範囲で図形を置く。押しただけなら既定の大きさで置く。
export const Shape: Story = { name: "図形を置く" };
// 押した所で文字を打ち始める（文字の欄は盤面が出す）。
export const Text: Story = { name: "文字を置く", args: { mode: "text" } };
export const Disabled: Story = { name: "使えない", args: { disabled: true } };
