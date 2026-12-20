import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import { DemoAgainBar } from "./demo-again-bar";

const meta = {
  title: "Room/DemoAgainBar",
  component: DemoAgainBar,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof DemoAgainBar>;

export default meta;

export const Default: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("link", { name: "次のデモ" }),
    ).toHaveAttribute("href", "/demo");
  },
};
