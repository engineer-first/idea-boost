import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { MoveHistoryControls } from "./move-history-controls";

const meta = {
  title: "Room/MoveHistoryControls",
  component: MoveHistoryControls,
  args: {
    undo: {
      label: "2枚の付箋の移動（note-a, note-b）",
      reason: null,
      disabled: false,
    },
    redo: {
      label: "移動をやり直す",
      reason: "",
      disabled: true,
    },
    pending: false,
    onUndo: fn(),
    onRedo: fn(),
  },
  decorators: [
    (Story) => (
      <div className="p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MoveHistoryControls>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Available: Story = {};
export const Empty: Story = {
  args: {
    undo: {
      label: "移動を元に戻す",
      reason: "",
      disabled: true,
    },
  },
};
export const Pending: Story = { args: { pending: true } };
export const Conflict: Story = {
  args: {
    undo: {
      label: "2枚の付箋の移動（note-a, note-b）",
      reason: "対象の付箋が変更されました。新しく移動してからお試しください。",
      disabled: true,
    },
  },
};
export const Disconnected: Story = {
  args: {
    undo: {
      label: "2枚の付箋の移動（note-a, note-b）",
      reason: "再接続するまで移動を戻せません",
      disabled: true,
    },
    redo: {
      label: "やり直す移動",
      reason: "再接続するまで移動を戻せません",
      disabled: true,
    },
  },
};

// フリーボードで、戻せる移動が無く、消した付箋を戻す番のとき。名前は「元に戻す」になる。
export const UndeleteNotes: Story = {
  args: {
    undo: { label: "消した付箋を戻す（2枚）", reason: null, disabled: false },
    redo: { label: "移動をやり直す", reason: "", disabled: true },
    pending: false,
    undoName: "元に戻す",
    undoDescription: "Restore the notes you just deleted",
  },
};

// マインドマップの部屋で、枝の操作・書き換えを戻した後。やり直すは「やり直す」と名乗る。
export const MindMapRedo: Story = {
  args: {
    undo: {
      label: "マインドマップの操作を元に戻す",
      reason: null,
      disabled: false,
    },
    redo: {
      label: "マインドマップの操作をやり直す",
      reason: null,
      disabled: false,
    },
    pending: false,
    undoName: "元に戻す",
    undoDescription: "Undo the last mind map change",
    redoName: "やり直す",
    redoDescription: "Redo the mind map change",
  },
};
