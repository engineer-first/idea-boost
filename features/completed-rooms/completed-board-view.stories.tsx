import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  completedBoardFixture,
  completedSceneBoardFixture,
} from "@/contracts/completed-rooms.fixture";
import { CompletedBoardView } from "./completed-board-view";
import { completedMapBoardFixture } from "./completed-history.fixture";

const meta = {
  title: "CompletedRooms/Board",
  component: CompletedBoardView,
  args: { board: completedBoardFixture() },
  // 盤面は置き場の幅と 1 画面の高さ（--completed-board-screen）に合わせて縮むので、それを決めて見る。
  decorators: [
    (Story) => (
      <div className="relative w-full max-w-5xl border bg-canvas [--completed-board-screen:520px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CompletedBoardView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Grouping: Story = {};
export const Empty: Story = {
  args: { board: completedBoardFixture({ notes: [], groups: [] }) },
};
export const Mapping: Story = {
  args: {
    board: completedBoardFixture({
      phase: 3,
      kind: "idea-mapping",
      groups: [],
      notes: completedBoardFixture().notes.map((note, index) => ({
        ...note,
        x: 25 + index * 40,
        y: 70 - index * 30,
      })),
    }),
  },
};
export const LongContent: Story = {
  args: {
    board: completedBoardFixture({
      notes: completedBoardFixture().notes.map((note) => ({
        ...note,
        content: "付箋の全文が長くても読めます。".repeat(100),
      })),
    }),
  },
};
export const Decided: Story = {
  args: { board: completedSceneBoardFixture("question-decision") },
};
// 淡い作者色（薄い水色・薄い黄色）の付箋も、縁で配置図の地から形が分かる。
export const PaleColors: Story = {
  args: {
    board: completedBoardFixture({
      notes: completedBoardFixture().notes.map((note, index) => ({
        ...note,
        color: index % 2 === 0 ? "orange" : "slate",
      })),
    }),
  },
};
// 2 軸の四隅に散った付箋も、空きを詰めて押さずに読める大きさで出す。
export const MappingSpread: Story = {
  args: {
    board: completedMapBoardFixture(
      [
        [5, 95],
        [95, 95],
        [30, 70],
        [50, 3],
      ],
      (index) => `見本の案 ${index + 1}：昼休みに試せる小さな工夫`,
    ),
  },
};
// 付箋が多い 2 軸は、読めない大きさまで縮めず、盤面を縦に伸ばして全体を見せる。
export const MappingCrowded: Story = {
  args: {
    board: completedMapBoardFixture(
      24,
      (index) => `見本の案 ${index + 1}：昼休みに試せる小さな工夫`,
    ),
  },
};
// 除外した付箋は破線の縁と淡い地で見分け、本文はどの色でも読める濃さで出す。
export const Excluded: Story = {
  args: {
    board: completedBoardFixture({
      notes: completedBoardFixture().notes.map((note, index) => ({
        ...note,
        color: index % 2 === 0 ? "blue" : "purple",
        excluded: index % 2 === 1,
      })),
    }),
  },
};
