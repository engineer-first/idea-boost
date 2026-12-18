import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { RunoffStartButton } from "./runoff-start-button";
import { SkippedStepsProvider } from "./skipped-steps-context";

const meta = {
  title: "Room/RunoffStartButton",
  component: RunoffStartButton,
  args: {
    phaseNumber: 1,
    appearance: "band",
    disabled: false,
    onStart: fn(),
  },
  decorators: [
    (Story) => (
      <SkippedStepsProvider skippedSteps={[]}>
        <div className="flex items-center gap-2 p-4">
          <Story />
        </div>
      </SkippedStepsProvider>
    ),
  ],
} satisfies Meta<typeof RunoffStartButton>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Band: Story = {};
export const Label: Story = { args: { appearance: "label" } };
export const Disabled: Story = { args: { disabled: true } };
