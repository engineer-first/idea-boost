import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SoloDemoStarting } from "./solo-demo-starting";

const meta = {
  title: "Room/SoloDemoStarting",
  component: SoloDemoStarting,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="h-96">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SoloDemoStarting>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
