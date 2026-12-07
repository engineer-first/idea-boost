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

// つながっていない間は押せない。
export const Disabled: Story = {
  name: "押せない",
  args: { count: 3, disabled: true },
};
