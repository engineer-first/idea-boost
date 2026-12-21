import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { getIdeaMapWorldLayout } from "../logic/idea-value-feasibility-map";
import { IdeaMapEdgeLabels } from "./idea-map-edge-labels";

// スマホ縦で 2 軸マップに寄っている間の、画面の端の軸の名前と「全体を表示」（案 B）。
const { plane } = getIdeaMapWorldLayout(0);
const area = { left: 0, top: 120, right: 390, bottom: 640 };

const meta = {
  title: "Room/IdeaMapEdgeLabels",
  component: IdeaMapEdgeLabels,
  parameters: { layout: "fullscreen" },
  args: {
    live: undefined,
    camera: {
      zoom: 0.8,
      x: 390 - 8 - (plane.x + plane.width) * 0.8,
      y: 128 - plane.y * 0.8,
    },
    sizeLevel: 0,
    getArea: () => area,
    onFitAll: fn(),
  },
  decorators: [
    (Story) => (
      <div className="relative h-[640px] w-[390px] overflow-hidden bg-canvas">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof IdeaMapEdgeLabels>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Zoomed: Story = {};

export const CustomAxes: Story = {
  args: {
    settings: { axisLabels: { y: "効果", x: "手軽さ" }, background: "grid" },
  },
};
