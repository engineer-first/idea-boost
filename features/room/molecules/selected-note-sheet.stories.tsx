import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { SelectedNoteSheet } from "./selected-note-sheet";

// スマホ縦で盤面の付箋をタップで選んだときの下のシート（C1）。
const meta = {
  title: "Room/SelectedNoteSheet",
  component: SelectedNoteSheet,
  parameters: { layout: "fullscreen" },
  args: {
    note: {
      color: "yellow",
      content: "空きコマに一緒に勉強する仲間が見つからない",
    },
    onEdit: fn(),
    onClose: fn(),
  },
  decorators: [
    (Story) => (
      <div className="relative h-[640px] w-[390px] overflow-hidden bg-canvas">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SelectedNoteSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CanEdit: Story = {};

export const EmptyNote: Story = {
  args: { note: { color: "green", content: "" } },
};

/** 直せないときは操作を出さない（今はこの形では使わないが、部品としての形を残す）。 */
export const WithoutActions: Story = { args: { onEdit: undefined } };
