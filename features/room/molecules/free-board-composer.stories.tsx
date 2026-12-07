import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { FreeBoardComposer } from "./free-board-composer";

const meta = {
  title: "Room/FreeBoardComposer",
  component: FreeBoardComposer,
  args: { onAdd: () => null, disabled: false },
  decorators: [
    (Story) => (
      <div style={{ width: 560, padding: 16 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FreeBoardComposer>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = { name: "空" };

// 書くと、送るボタンが主色になる。
export const Filled: Story = {
  name: "書いた後",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      canvas.getByRole("textbox", { name: "付箋を書く" }),
      "駅前で朝市",
    );
    await expect(
      canvas.getByRole("button", { name: "板に出す" }),
    ).toBeEnabled();
  },
};

// つながっていない間は書けない。送るボタンは薄くなる。
export const Disabled: Story = { name: "書けない", args: { disabled: true } };

// 長い文は欄が縦に伸び、決まった高さを超えると中でスクロールする。
export const Long: Story = {
  name: "長い文",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("textbox", { name: "付箋を書く" });
    await userEvent.click(input);
    await userEvent.paste(
      "駅前の空き店舗を週末だけ借りて、地元の農家さんと一緒に朝市を開く。".repeat(
        6,
      ),
    );
  },
};
