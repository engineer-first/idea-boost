import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { SAMPLE_SCREEN_SHAPES } from "./board-shape.fixture";
import { BoardShapeLayer } from "./board-shape-layer";

const meta = {
  title: "Room/BoardShapeLayer",
  component: BoardShapeLayer,
  decorators: [
    (Story) => (
      <div
        style={{
          position: "relative",
          width: 680,
          height: 360,
          background: "var(--ib-color-canvas)",
        }}
      >
        <Story />
      </div>
    ),
  ],
  args: {
    shapes: SAMPLE_SCREEN_SHAPES,
    selectedIds: new Set<string>(),
    interactive: true,
    zoom: 1,
    editing: null,
    onSelect: fn(),
    onClearSelection: fn(),
    onUpdate: fn(),
    onDelete: fn(),
    onEditText: fn(),
    onCommitText: fn(),
  },
} satisfies Meta<typeof BoardShapeLayer>;
export default meta;
type Story = StoryObj<typeof meta>;

// 四角の枠・見出し・ボタン・矢印の注釈で描いた粗い画面イメージ。塗り・透明度・丸・三角・線も混ぜる。
export const ScreenSketch: Story = { name: "粗い画面イメージ" };

// 四角を 1 つ選んだ。破線の枠と、大きさを変える 4 つの角を出す。
export const BoxSelected: Story = {
  name: "四角を選んだ",
  args: { selectedIds: new Set([SAMPLE_SCREEN_SHAPES[0].id]) },
};

// 矢印を選んだ。両端を動かせる。
export const ArrowSelected: Story = {
  name: "矢印を選んだ",
  args: { selectedIds: new Set([SAMPLE_SCREEN_SHAPES[5].id]) },
};

// いくつか選んだ。枠だけを出し、角は出さない。
export const ManySelected: Story = {
  name: "いくつか選んだ",
  args: {
    selectedIds: new Set([
      SAMPLE_SCREEN_SHAPES[3].id,
      SAMPLE_SCREEN_SHAPES[4].id,
    ]),
  },
};

// 置いてある文字を直している。欄が文字の場所に重なる。
export const EditingText: Story = {
  name: "文字を直している",
  args: {
    editing: {
      id: SAMPLE_SCREEN_SHAPES[1].id,
      x: 64,
      y: 60,
      size: "l",
      color: "black",
      text: "ログイン",
    },
  },
};

// 新しい文字をその場で打ち始めた。
export const NewText: Story = {
  name: "新しい文字を打つ",
  args: {
    editing: {
      id: null,
      x: 420,
      y: 40,
      size: "m",
      color: "purple",
      text: "",
    },
  },
};
