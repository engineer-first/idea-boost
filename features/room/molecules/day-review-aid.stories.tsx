import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { userEvent, within } from "storybook/test";
import { DayReviewAid } from "./day-review-aid";

const meta = {
  title: "Room/DayReviewAid",
  component: DayReviewAid,
  args: {
    draft: {
      color: "yellow",
      value: "",
      onValueChange: () => {},
      saving: false,
      canPaste: false,
      paste: () => {},
    },
  },
} satisfies Meta<typeof DayReviewAid>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Writing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "1日をふり返る" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "昼" }));
    await userEvent.click(canvas.getByRole("button", { name: "待った" }));
  },
};
