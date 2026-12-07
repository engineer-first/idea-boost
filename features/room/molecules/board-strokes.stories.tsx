import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { buildStroke, ellipsePoints } from "@/contracts/board-stroke.fixture";
import { BoardStrokes } from "./board-strokes";

const meta = {
  title: "Room/BoardStrokes",
  component: BoardStrokes,
  decorators: [
    (Story) => (
      <div
        style={{
          position: "relative",
          width: 480,
          height: 280,
          background: "var(--ib-color-canvas)",
        }}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BoardStrokes>;
export default meta;
type Story = StoryObj<typeof meta>;

// 4 色と 3 つの太さ。囲む・つなぐ・書き足す線の見え方。
export const ColorsAndWidths: Story = {
  name: "色と太さ",
  args: {
    strokes: [
      buildStroke({
        id: "a",
        color: "black",
        width: 2,
        points: [20, 30, 200, 30],
      }),
      buildStroke({
        id: "b",
        color: "red",
        width: 4,
        points: [20, 70, 200, 70],
      }),
      buildStroke({
        id: "c",
        color: "blue",
        width: 8,
        points: [20, 120, 200, 120],
      }),
      buildStroke({
        id: "d",
        color: "green",
        width: 4,
        points: ellipsePoints(340, 140, 110, 80),
      }),
    ],
  },
};
