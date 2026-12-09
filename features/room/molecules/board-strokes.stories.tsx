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

// 色と 3 つの太さ。囲む・つなぐ・書き足す線の見え方。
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

// 8 色のペン、その上に引いた蛍光ペン（下の線が透ける）、速く描いた 16 点の丸（角が出ない）。
export const PaletteAndHighlighter: Story = {
  name: "8 色と蛍光ペン",
  args: {
    strokes: [
      ...(
        [
          "black",
          "gray",
          "red",
          "orange",
          "yellow",
          "green",
          "blue",
          "purple",
        ] as const
      ).map((color, i) =>
        buildStroke({
          id: `pen-${color}`,
          color,
          width: 4,
          points: [20, 24 + i * 22, 220, 24 + i * 22],
        }),
      ),
      buildStroke({
        id: "marker-yellow",
        kind: "highlighter",
        color: "yellow",
        width: 4,
        points: [10, 46, 230, 46],
      }),
      buildStroke({
        id: "marker-green",
        kind: "highlighter",
        color: "green",
        width: 8,
        points: [120, 10, 120, 190],
      }),
      buildStroke({
        id: "fast-circle",
        color: "blue",
        width: 4,
        points: Array.from({ length: 17 }, (_, i) => {
          const angle = (i / 16) * Math.PI * 2;
          return [340 + Math.cos(angle) * 70, 100 + Math.sin(angle) * 70];
        }).flat(),
      }),
    ],
  },
};
