import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { BoardAreaStart } from "./board-area-start";

const meta = {
  title: "Room/BoardAreaStart",
  component: BoardAreaStart,
  parameters: { layout: "fullscreen" },
  args: {
    area: "mockup",
    bounds: { x: 24, y: 24, width: 640, height: 400 },
    onStart: fn(),
  },
  decorators: [
    (Story) => (
      <div className="relative h-[460px] w-[700px] bg-muted/40">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BoardAreaStart>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 空いたモックアップの区画。 */
export const Mockup: Story = {};

/** 空いた AI の区画。 */
export const Ai: Story = { args: { area: "ai" } };

/** 空いた PRD の区画。 */
export const Prd: Story = { args: { area: "prd" } };

/** つながっていない間。 */
export const Disabled: Story = { args: { area: "prd", disabled: true } };
