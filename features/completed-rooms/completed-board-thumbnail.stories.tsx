import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { completedSceneBoardFixture } from "@/contracts/completed-rooms.fixture";
import { CompletedBoardThumbnail } from "./completed-board-thumbnail";

const meta = {
  title: "CompletedRooms/BoardThumbnail",
  component: CompletedBoardThumbnail,
  args: { board: completedSceneBoardFixture("problem-grouping") },
  decorators: [
    (Story) => (
      <div className="h-20 w-48 border bg-canvas p-1">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CompletedBoardThumbnail>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Grouping: Story = {};
export const Mapping: Story = {
  args: { board: completedSceneBoardFixture("idea-mapping") },
};
// 決めた付箋は緑の太い縁で、決める前の絵と見分ける。
export const Decided: Story = {
  args: { board: completedSceneBoardFixture("idea-decision") },
};
