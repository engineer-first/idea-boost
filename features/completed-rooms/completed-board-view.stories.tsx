import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  completedBoardFixture,
  completedSceneBoardFixture,
} from "@/contracts/completed-rooms.fixture";
import { CompletedBoardView } from "./completed-board-view";

const meta = {
  title: "CompletedRooms/Board",
  component: CompletedBoardView,
  args: { board: completedBoardFixture() },
  // 盤面は置き場の大きさに合わせて縮むので、置き場の大きさを決めて見る。
  decorators: [
    (Story) => (
      <div className="relative h-[520px] w-full max-w-5xl border bg-canvas">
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
