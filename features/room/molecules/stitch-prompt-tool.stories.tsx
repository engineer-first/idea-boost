import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import { StitchPromptTool } from "./stitch-prompt-tool";

const meta = {
  title: "Room/StitchPromptTool",
  component: StitchPromptTool,
  decorators: [
    (Story) => (
      <TooltipProvider>
        <div className="inline-flex rounded-xl border border-border bg-background p-1 shadow-tool">
          <Story />
        </div>
      </TooltipProvider>
    ),
  ],
  args: {
    buttonClassName: "size-11",
    side: "right",
    open: false,
    onToggle: fn(),
  },
} satisfies Meta<typeof StitchPromptTool>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = { name: "閉じている" };

// 欄を開いている間は、押している形で示す。
export const Open: Story = { name: "欄を開いている", args: { open: true } };
