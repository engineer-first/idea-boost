import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { NoteEditCard } from "./note-edit-card";

// スマホ縦で盤面の付箋を直す大きなカード（C1）。実機ではキーボードのすぐ上に出る。
const meta = {
  title: "Room/NoteEditCard",
  component: NoteEditCard,
  parameters: { layout: "fullscreen" },
  args: {
    noteId: "note-1",
    color: "yellow",
    initialContent: "空きコマに一緒に勉強する仲間が見つからない",
    onDraftChange: fn(),
    onDraftCompositionStart: fn(),
    onDraftCompositionEnd: fn(),
    onDone: fn(),
  },
  decorators: [
    (Story) => (
      <div className="relative h-[640px] w-[390px] overflow-hidden bg-canvas">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NoteEditCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Yellow: Story = {};

export const Blue: Story = { args: { color: "blue" } };

export const Empty: Story = { args: { initialContent: "" } };

export const LongContent: Story = {
  args: {
    initialContent: "空きコマに一緒に勉強する仲間が見つからない。".repeat(12),
  },
};
