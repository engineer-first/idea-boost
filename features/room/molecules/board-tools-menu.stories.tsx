import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { BoardToolsMenu } from "./board-tools-menu";

const meta = {
  title: "Room/BoardToolsMenu",
  component: BoardToolsMenu,
  args: { features: { pen: true }, disabled: false, onChange: fn() },
  decorators: [
    (Story) => (
      <div style={{ padding: 16, height: 200 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BoardToolsMenu>;
export default meta;
type Story = StoryObj<typeof meta>;

// 開いたところ。使っている道具に印が付く。
export const Open: Story = {
  name: "開いたところ",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "ほかの道具" }));
    await expect(
      within(document.body).getByRole("checkbox", { name: "ペン" }),
    ).toBeChecked();
  },
};

// ペンを外したところ。
export const PenOff: Story = {
  name: "ペンを外した",
  args: { features: { pen: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "ほかの道具" }));
    await expect(
      within(document.body).getByRole("checkbox", { name: "ペン" }),
    ).not.toBeChecked();
  },
};
