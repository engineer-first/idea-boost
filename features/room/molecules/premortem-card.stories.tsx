import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { followThroughPlanFixture } from "@/contracts/outcome-follow-through.fixture";
import { PremortemCard } from "./premortem-card";

const saved = fn(async () => true);
const plan = followThroughPlanFixture();
const meta = {
  title: "Room/PremortemCard",
  component: PremortemCard,
  args: {
    reasons: plan.premortem,
    inMap: new Set(
      plan.assumptions.items.flatMap((item) =>
        item.fromPremortem ? [item.fromPremortem] : [],
      ),
    ),
    saving: null,
    feedback: null,
    onChange: saved,
    onToAssumption: saved,
  },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-3xl p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PremortemCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Written: Story = {};
export const Empty: Story = { args: { reasons: [], inMap: new Set() } };
export const SaveError: Story = {
  args: { feedback: { section: "premortem", kind: "error" } },
};
export const Saving: Story = { args: { saving: "premortem" } };
