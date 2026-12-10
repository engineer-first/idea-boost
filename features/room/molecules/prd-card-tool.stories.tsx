import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PrdCardTool } from "./prd-card-tool";

const meta = {
  title: "Room/PrdCardTool",
  component: PrdCardTool,
  decorators: [
    (Story) => (
      <TooltipProvider>
        <div className="inline-flex rounded-xl border border-border bg-background p-1 shadow-tool">
          <Story />
        </div>
      </TooltipProvider>
    ),
  ],
  args: { buttonClassName: "size-11", side: "right", onPress: fn() },
} satisfies Meta<typeof PrdCardTool>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 押すと札を置く。もうあれば札へ移る。 */
export const Default: Story = { name: "道具の列の PRD" };

export const Disabled: Story = {
  name: "つながっていない",
  args: { disabled: true },
};
