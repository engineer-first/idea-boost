import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  BoardPictureCursor,
  BoardPictureGroup,
  BoardPictureNote,
  BoardPictureTrail,
} from "./board-picture-pieces";

const meta = {
  title: "Room/BoardPicturePieces",
  component: BoardPictureNote,
  args: {
    id: "story",
    color: "yellow",
    children: "予定が合わない",
    style: { width: 200, height: 130, padding: 14 },
  },
  decorators: [
    (Story) => (
      <div className="p-16">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BoardPictureNote>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Note: Story = { name: "付箋" };
export const AiNote: Story = {
  name: "AI の付箋",
  args: { aiAuthored: true },
};
export const Voted: Story = {
  name: "票つき",
  args: { color: "cyan", votes: { subjective: 2, objective: 1 } },
};
export const Decided: Story = {
  name: "決定",
  args: { color: "cyan", decided: "frame" },
};
export const DecidedReference: Story = {
  name: "決めた後に見返す付箋",
  args: { color: "pink", decided: "stamp" },
};
export const Group: Story = {
  name: "グループの枠",
  render: () => (
    <div className="relative">
      <BoardPictureGroup width={320} height={160} />
    </div>
  ),
};
export const Cursor: Story = {
  name: "カーソル",
  render: () => (
    <div className="relative">
      <BoardPictureCursor name="ゆい" color="yellow" />
    </div>
  ),
};
export const Trail: Story = {
  name: "ステップの帯",
  render: () => (
    <BoardPictureTrail phase={{ kind: "step", phase: 1, step: 3 }} />
  ),
};
