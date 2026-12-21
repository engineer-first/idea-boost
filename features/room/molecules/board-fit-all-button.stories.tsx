import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { BoardFitAllButton } from "./board-fit-all-button";

// スマホ縦で寄っている間だけ、見えている範囲の右下に出す「全体を表示」（案 B）。
const meta = {
  title: "Room/BoardFitAllButton",
  component: BoardFitAllButton,
  parameters: { layout: "fullscreen" },
  args: {
    live: undefined,
    camera: { zoom: 0.8, x: 8, y: 128 },
    worldBounds: { x: 0, y: 0, width: 1200, height: 400 },
    getArea: () => ({ left: 0, top: 120, right: 390, bottom: 640 }),
    onFitAll: fn(),
  },
  decorators: [
    (Story) => (
      <div className="relative h-[640px] w-[390px] overflow-hidden bg-canvas">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BoardFitAllButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ZoomedIn: Story = {};
