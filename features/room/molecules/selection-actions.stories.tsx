import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, within } from "storybook/test";
import { SelectionActions } from "./selection-actions";

const meta = {
  title: "Room/SelectionActions",
  component: SelectionActions,
  args: {
    count: 1,
    disabled: false,
    onDuplicate: fn(),
    onArrange: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ padding: 16 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SelectionActions>;
export default meta;
type Story = StoryObj<typeof meta>;

// 1 枚選んだとき。複製だけ。
export const Single: Story = {
  name: "1 枚",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "複製" })).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: "横に並べる" }),
    ).toBeNull();
  },
};

// 2 枚以上選んだとき。横・縦に並べる操作が増える。
export const Multiple: Story = {
  name: "2 枚以上",
  args: { count: 3 },
};

// フリーボードで 2 枚以上選んだとき。グループにする操作が増える。
export const WithGroup: Story = {
  name: "グループにする",
  args: { count: 2, group: { onGroup: fn(), onUngroup: null } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("button", { name: "グループにする" }),
    ).toBeVisible();
  },
};

// グループの付箋を選んだとき。グループを解く操作が出る。
export const WithUngroup: Story = {
  name: "グループを解く",
  args: { count: 2, group: { onGroup: null, onUngroup: fn() } },
};

// 自分の付箋だけを選んでいるとき。付箋を消すボタンが端に出る。
export const WithDelete: Story = {
  name: "付箋を消す",
  args: { count: 2, onDelete: fn() },
  play: async ({ canvasElement, args }) => {
    const button = within(canvasElement).getByRole("button", {
      name: "付箋を消す",
    });
    button.click();
    await expect(args.onDelete).toHaveBeenCalled();
  },
};

// つながっていない間は押せない。
export const Disabled: Story = {
  name: "押せない",
  args: { count: 3, disabled: true, onDelete: fn() },
};

// フリーボードで枝を使えるとき、1 枚選ぶと伸ばす・並べ直す・外すが増える。
export const WithBranch: Story = {
  name: "枝（1 枚）",
  args: {
    branch: {
      actions: { grow: "a", disconnect: "a", arrange: "a", connect: null },
      onGrow: () => true,
      onAscend: () => true,
      parentLabel: "新しい機能",
      onConnect: fn(),
      onDisconnect: fn(),
      onArrange: fn(),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getByRole("button", { name: "枝を伸ばす" }).click();
    await expect(
      await canvas.findByRole("textbox", { name: "枝の先に書く" }),
    ).toHaveFocus();
  },
};

// 2 枚選ぶと、左の付箋を親にしてつなげる。
export const WithBranchConnect: Story = {
  name: "枝（2 枚）",
  args: {
    count: 2,
    branch: {
      actions: {
        grow: null,
        disconnect: null,
        arrange: null,
        connect: { parentId: "a", childId: "b" },
      },
      onGrow: () => true,
      onConnect: fn(),
      onDisconnect: fn(),
      onArrange: fn(),
    },
  },
};

// マインドマップの真ん中の付箋で始めたときは、枝の欄を開いたまま始める。
export const BranchContinuing: Story = {
  name: "枝（欄を開いたまま始まる）",
  args: {
    branch: {
      actions: { grow: "a", disconnect: null, arrange: null, connect: null },
      onGrow: () => true,
      startOpen: true,
      parentLabel: "新しい機能",
      onConnect: fn(),
      onDisconnect: fn(),
      onArrange: fn(),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("textbox", { name: "枝の先に書く" }),
    ).toHaveFocus();
  },
};
