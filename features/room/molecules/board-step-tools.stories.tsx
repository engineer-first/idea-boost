import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, within } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BoardStepTools } from "./board-step-tools";

const autoGrouping = {
  status: "ready",
  reason: null,
  pending: false,
  connected: true,
  open: false,
  previewing: false,
  proposal: null,
  proposalError: null,
  onPreview: fn(),
  onClose: fn(),
  onApply: fn(),
} as const;
const demoNotes = { added: [], disabled: false, onAdd: fn() };

const meta = {
  title: "Room/BoardStepTools",
  component: BoardStepTools,
  args: {
    phaseKey: "1-3",
    autoGrouping,
    autoGroupEntrance: { ready: false, entering: false },
    demoNotes: undefined,
    disabled: false,
  },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <div className="flex min-h-40 items-end justify-center p-4">
          <Story />
        </div>
      </TooltipProvider>
    ),
  ],
} satisfies Meta<typeof BoardStepTools>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AutoGroupOnly: Story = {};

/** 発表用の「デモの付箋」も出す。 */
export const WithDemoNotes: Story = { args: { demoNotes } };

/** つながっていない間は、どちらも押せない。 */
export const Disabled: Story = {
  args: { demoNotes, disabled: true },
  play: async ({ canvasElement }) => {
    for (const button of within(canvasElement).getAllByRole("button"))
      await expect(button).toBeDisabled();
  },
};
