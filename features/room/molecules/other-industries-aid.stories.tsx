import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { userEvent, within } from "storybook/test";
import { OtherIndustriesAid } from "./other-industries-aid";

const meta = {
  title: "Room/OtherIndustriesAid",
  component: OtherIndustriesAid,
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
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: "ほかの業界の工夫を見る",
      }),
    );
  },
} satisfies Meta<typeof OtherIndustriesAid>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Writing: Story = {
  play: async (context) => {
    await meta.play(context);
    await userEvent.click(
      within(context.canvasElement).getByRole("button", { name: "回転寿司" }),
    );
  },
};
