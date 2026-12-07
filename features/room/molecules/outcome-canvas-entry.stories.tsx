import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { OutcomeCanvasEntry } from "./outcome-canvas-entry";

const meta = {
  title: "Room/OutcomeCanvasEntry",
  component: OutcomeCanvasEntry,
  args: { href: "/completed-rooms/room/graph" },
} satisfies Meta<typeof OutcomeCanvasEntry>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 成果画面の ③ AI と PRD を作る段。 */
export const Default: Story = {};
