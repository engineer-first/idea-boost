import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { Button } from "@/components/ui/button";
import { BoardSheet, BoardSheetNote } from "./board-sheet";

const meta = {
  title: "Room/BoardSheet",
  component: BoardSheet,
  parameters: { layout: "fullscreen" },
  args: {
    label: "選んだ付箋",
    onClose: fn(),
    children: (
      <div className="flex flex-col gap-3">
        <BoardSheetNote
          color="yellow"
          content="空きコマに一緒に勉強する仲間が見つからない"
          placeholder="（未入力）"
        />
        <Button type="button" className="h-12 w-full text-base">
          操作
        </Button>
      </div>
    ),
  },
  decorators: [
    (Story) => (
      <div className="relative h-[640px] w-[390px] overflow-hidden bg-canvas">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BoardSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithNote: Story = {};

export const LongNote: Story = {
  args: {
    children: (
      <BoardSheetNote
        color="blue"
        content={"長い本文の付箋。".repeat(30)}
        placeholder="（未入力）"
      />
    ),
  },
};
