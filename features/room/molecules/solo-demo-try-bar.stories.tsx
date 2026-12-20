import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import { SoloDemoTryBar } from "./solo-demo-try-bar";

const meta = {
  title: "Room/SoloDemoTryBar",
  component: SoloDemoTryBar,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof SoloDemoTryBar>;

export default meta;

export const Default: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("link", { name: "自分のテーマで試す" }),
    ).toHaveAttribute("href", "/home");
  },
};
