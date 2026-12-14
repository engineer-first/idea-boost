import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { PrdViewSwitch } from "./prd-view-switch";

const meta = {
  title: "Room/PrdViewSwitch",
  component: PrdViewSwitch,
  args: { current: "board", onChange: fn() },
} satisfies Meta<typeof PrdViewSwitch>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 盤面の札から、横・全画面へ。 */
export const FromBoard: Story = { name: "盤面の札から" };

/** 横の欄から、盤面の札・全画面へ。 */
export const FromSide: Story = { name: "横から", args: { current: "side" } };

/** スマホ縦の全画面。横は出さない。 */
export const PhoneFull: Story = {
  name: "横に並べられない",
  args: { current: "full", sideAvailable: false },
};
